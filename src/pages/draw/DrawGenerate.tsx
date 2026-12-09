import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Database } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";

import { GeneratedLabel } from "@/components/GeneratedLabel";
import { Button } from "@/components/ui/button";
import { LongWait } from "@/components/ui/long-wait";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { ApiError, api } from "@/lib/api";
import { readLocale } from "@/lib/locale";
import { BLANK_KIND, KIND_BY_ID, KindGlyph, useEnabledKinds, useKindStyles } from "@/features/diagrams/DiagramKinds";
import { streamAiDiagram, type AiReply, type DiagramDetail } from "@/features/diagrams/diagramApi";
import { categoryPath, generateCategory, useDrawCatalog } from "@/lib/drawCatalog";
import { DESCRIPTION_LIMIT, kindPrompt, looksLikeCreateTable } from "@/features/draw/kindPrompts";
import { writeHandoff } from "@/features/draw/figureHandoff";
import {
  FigureWorkbench, KindField, KindGallery, OptionChips, PreviewStage, StyleRow, WorkbenchAction, WorkbenchAsk, WorkbenchError, WorkbenchStyle,
  type GalleryItem,
} from "@/features/draw/workbench/FigureWorkbench";

/** 画布类图型的第一步：「描述 → 生成」（/draw/generate?kind=<画布图型>，或 ?cat=<flow | software> 在这里选图型）。
 *
 *  2026-11-28 产品负责人：“为什么 UML 图点进去是画布啊，不应该也是自动出图的吗，现在绘图工具我感觉是做的最乱的，各种各样的
 *  点进去”。以前「UML 与软件图」「流程与结构图」的卡片直接进一张空白画布，自动出图藏在画布左栏第三个页签里；同一页的 E-R 图
 *  却是贴 SQL 就出图；右上角「说一句先出结构」又是另一种进法（进画布、不带图型）。现在照 ProcessOn、飞书画板的智能生成，
 *  画布类只有两种说法——「自动生成」（这一步）和「空白画布」：
 *  写一句话（或贴一段需求 / 代码 / 表结构）→ 生成 → 系统出这种图的结构并排好版 → 存进「我的图」→ 打开画布接着改、导出。
 *
 *  - 从图型卡进来（?kind=）：图型定了，页头就是它的名字；从大类页右上角「自动生成」进来（?cat=）：输入框上面一排这一类的
 *    图型，点一种就选它（写了一半的描述不丢），没选之前不能生成；
 *  - 出结构用的就是画布里「自动出图」那两个接口（POST /diagrams/ai/stream，不通时退回 /diagrams/ai），图型带过去；
 *    计次、免费次数、付费确认、没做成退回都是那边原有的规矩，这里不另算；
 *  - 没做成（没连上、按规范画不出来）：原因写在按钮上方，描述还在，改一改再点；中途能停（停了不计次）；
 *  - 出好了但没存上：留着这张图再存一次，不重新生成、不再计次；
 *  - 老路都留着：「从空白画布开始」（原来点卡片的去处）、「用模板开始」；E-R 图另有「按建表 SQL 出图」（E-R 图工具，
 *    不问模型），贴进来的是建表 SQL 时主按钮直接走它；
 *  - 后台把这种图型关了、或者这种图型不能按描述出结构：不摆输入框，只留画布和模板两个入口（选图型那一排里不列它）。
 *  标题、「返回」（回这种图型所在的大类）、ⓘ 在外框（DrawShell.tsx）。
 *
 *  2026-12-06 版式换成六类图共用的骨架（features/draw/workbench/FigureWorkbench.tsx）：左栏「要画什么 → 样式（图型、风格）→
 *  生成」，右栏是固定大小的示例预览。用户：“出图风格切换不会带动右边示例图改变”“右边示例图太小了”——示例按选中的风格
 *  向服务端要（/tools/diagram-kinds/preview/<图型>?style=&size=lg），点一下看大图。换图型统一在「图型」那一项里换
 *  （从图型卡进来的也能换），不再只有 ?cat= 进来才有那一排胶囊。 */

type Phase = "idle" | "running" | "saving" | "unsaved";
type Generated = { title: string; xml: string };

const DRAFT_KEY = "draw:generate:draft:v1";
/** 还没选图型时（?cat= 刚进来）描述记在哪个键下 */
const NO_KIND = "";

/** 写到一半的描述：这台浏览器这一次会话里记着（从画布退回来、刷新都还在）；存不了就不记 */
function readDraft(kind: string): string {
  try {
    const value = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "{}") as Record<string, unknown>;
    return typeof value[kind] === "string" ? (value[kind] as string) : "";
  } catch {
    return "";
  }
}

function writeDraft(kind: string, text: string) {
  try {
    const value = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "{}") as Record<string, unknown>;
    if (text) value[kind] = text.slice(0, DESCRIPTION_LIMIT);
    else delete value[kind];
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(value));
  } catch {
    /* 私密窗口：不记 */
  }
}

export function DrawGenerate() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const category = generateCategory(searchParams);
  // 从大类页右上角「自动生成」进来：还没带图型，在「图型」那一项里选
  const choosing = searchParams.has("cat");
  const enabled = useEnabledKinds();
  const wanted = searchParams.get("kind") ?? "";
  const known = wanted !== BLANK_KIND ? KIND_BY_ID[wanted] : undefined;
  const off = Boolean(known && enabled && !enabled.has(wanted));
  // 选图型的模式里，地址上带了认不出、关着、不能按描述出结构的图型：当没选
  const meta = choosing && known && (off || !known.ai) ? undefined : known;
  const kind = meta ? wanted : NO_KIND;
  const styles = useKindStyles(kind);
  const prompt = kindPrompt(kind);
  const catalog = useDrawCatalog();
  // 「图型」里能换的：这一类里能按描述出结构、后台开着的图型，顺序和小类同大类页
  const gallery = useMemo<GalleryItem[]>(
    () => (catalog.data?.items ?? [])
      .filter((item) => item.category === category && item.glyph && KIND_BY_ID[item.glyph]?.ai && (!enabled || enabled.has(item.glyph)))
      .map((item) => ({ id: item.glyph, name: item.name, group: item.sub, thumb: item.thumb, summary: item.sub })),
    [catalog.data, category, enabled],
  );
  const galleryGroups = useMemo(() => [...new Set(gallery.map((item) => item.group ?? ""))].filter(Boolean), [gallery]);

  const [text, setText] = useState(() => readDraft(kind));
  const [sampled, setSampled] = useState(false);
  const [style, setStyle] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState<{ nodes: number; edges: number } | null>(null);
  const [error, setError] = useState("");
  const [made, setMade] = useState<Generated | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  // 离开这一页：还在生成的就停掉（服务端按没做成退回次数）
  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    writeDraft(kind, text);
  }, [kind, text]);

  if (!meta && !choosing) return <Navigate to={categoryPath(category)} replace />;

  const name = meta?.name ?? "";
  if (meta && (off || !meta.ai)) {
    return (
      <FigureWorkbench
        ask={(
          <WorkbenchAsk title={`要画什么样的${name}`}>
            <p className="flex items-start gap-2 text-body leading-6">
              <CircleAlert aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" />
              {off ? `「${name}」暂时不能自动生成，可以先在画布里自己画，或者从模板开始。` : `「${name}」要在画布里自己画，或者从模板开始。`}
            </p>
          </WorkbenchAsk>
        )}
        action={<WorkbenchAction onClick={() => undefined} disabled startKind={kind} />}
        preview={<PreviewStage alt={`${name}示例`} sample={`/tools/diagram-kinds/preview/${encodeURIComponent(kind)}?size=lg`} fallback={<KindGlyph id={kind} hue={meta.hue} className="kind-glyph-lg" />} caption="进画布后每个框都能改。" />}
      />
    );
  }

  const busy = phase === "running" || phase === "saving";
  const sql = kind === "E-R 图" && looksLikeCreateTable(text);
  const ready = Boolean(meta && text.trim());

  /** 换一种图型（选图型那一排）：描述留着；示例是上一种图型的就清掉；上一张没存上的图不再留 */
  const pickKind = (next: string) => {
    if (busy || next === kind) return;
    const params = new URLSearchParams(searchParams);
    params.set("kind", next);
    setSearchParams(params, { replace: true, preventScrollReset: true });
    // 描述跟着人走到新选的图型下面（上面的 effect 会按新图型记），原来那个键下不再留一份
    writeDraft(kind, "");
    if (sampled) setText("");
    setSampled(false);
    setStyle("");
    setError("");
    setMade(null);
    setPhase("idle");
  };

  /** 把生成好的图存进「我的图」，然后打开画布；没存上留着这张图，再点只存不生成 */
  const saveAndOpen = async (result: Generated) => {
    setPhase("saving");
    setError("");
    try {
      const created = await api.post<DiagramDetail>("/diagrams", { title: result.title || name, kind, xml: result.xml, source: "ai" });
      client.invalidateQueries({ queryKey: ["diagrams"] });
      writeDraft(kind, "");
      toast.success(`${name}已生成`, "已存进「我的图」，每个框都能拖、能改字。");
      navigate(`/diagrams/${encodeURIComponent(created.id)}`);
    } catch (caught) {
      setMade(result);
      setPhase("unsaved");
      setError(`图已经生成，但没存上：${(caught as Error).message || "请再试一次"}`);
    }
  };

  const generate = async () => {
    if (busy || !ready) return;
    if (sql) {
      // 建表 SQL：交给 E-R 图工具照脚本解析出图（确定性的，不问模型、不计次），比按一段话猜结构准
      writeHandoff({ tool: "er-designer", sql: text });
      navigate("/draw/er");
      return;
    }
    setPhase("running");
    setError("");
    setProgress(null);
    setMade(null);
    const controller = new AbortController();
    abortRef.current = controller;
    const request = { type: kind, description: text.trim().slice(0, DESCRIPTION_LIMIT), lang: readLocale(), ...(style ? { style } : {}) };
    const out: { value: Generated | null } = { value: null };
    try {
      try {
        await streamAiDiagram(request, (event) => {
          if (event.event === "partial") setProgress({ nodes: event.nodes, edges: event.edges });
          else if (event.event === "done") out.value = { title: event.title, xml: event.xml };
          else if (event.event === "error") throw new Error(event.message);
        }, controller.signal);
      } catch (streamError) {
        // 流式接口不在（中间层不放 SSE、后端是老版本）就退回一次性接口：结果一样，只是看不到画到第几个框
        const status = streamError instanceof ApiError ? streamError.status : 0;
        if (controller.signal.aborted || (status !== 404 && status !== 405)) throw streamError;
        const reply = await api.post<AiReply>("/diagrams/ai", request);
        out.value = { title: reply.title, xml: reply.xml };
      }
      if (!out.value) throw new Error("这次没有生成出来，请再试一次");
    } catch (caught) {
      abortRef.current = null;
      setPhase("idle");
      if (!controller.signal.aborted) setError((caught as Error).message || "这次没有生成出来，请再试一次");
      return;
    }
    abortRef.current = null;
    if (out.value) await saveAndOpen(out.value);
  };

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase("idle");
    setProgress(null);
  };

  const useSample = () => {
    setText(prompt.sample);
    setSampled(true);
    setError("");
    setMade(null);
    if (phase === "unsaved") setPhase("idle");
    window.requestAnimationFrame(() => document.getElementById("draw-generate-input")?.focus());
  };

  const waitTitle = phase === "saving"
    ? "已生成，正在存进「我的图」并打开画布"
    : progress
      ? `正在画${name}：已画出 ${progress.nodes} 个节点、${progress.edges} 条连线`
      : `正在设计${name}的结构`;

  const styleOptions = (styles?.options ?? []).map((option) => ({ id: option.id, label: option.label, colors: option.colors }));
  const styleNow = style || styles?.current || styles?.default || styleOptions[0]?.id || "";
  const samplePath = kind
    ? `/tools/diagram-kinds/preview/${encodeURIComponent(kind)}?size=lg${styleNow ? `&style=${encodeURIComponent(styleNow)}` : ""}`
    : "";

  return (
    <FigureWorkbench
      ask={(
        <WorkbenchAsk
          title={meta ? `要画什么样的${name}` : "要画什么"}
          htmlFor="draw-generate-input"
          hint={meta ? prompt.hint : "先在下面「图型」里选一种，这里会换成那种图该怎么写的例子。"}
          onSample={meta ? useSample : undefined}
          sampleDisabled={busy}
          sampled={sampled}
          meta={<span>{`${text.length} / ${DESCRIPTION_LIMIT}`}</span>}
          footer={sql && (
            <p className="rounded-xl bg-muted px-3.5 py-2.5 text-body-sm leading-6">
              看起来贴的是建表 SQL：会交给 E-R 图工具照脚本精确出图，还能导出表结构说明。
            </p>
          )}
        >
          <Textarea
            id="draw-generate-input"
            rows={7}
            value={text}
            maxLength={DESCRIPTION_LIMIT}
            disabled={busy}
            placeholder={prompt.placeholder}
            onChange={(event) => {
              setText(event.target.value);
              setSampled(false);
              if (phase === "unsaved") {
                setPhase("idle");
                setMade(null);
                setError("");
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void generate();
            }}
            className="min-h-40 text-body-lg leading-7"
          />
        </WorkbenchAsk>
      )}
      style={(
        <WorkbenchStyle>
          <StyleRow label="图型">
            <KindField
              name={name}
              thumb={kind ? `/tools/diagram-kinds/preview/${encodeURIComponent(kind)}` : undefined}
              glyph={kind ? <KindGlyph id={kind} hue={meta?.hue ?? 220} className="kind-glyph-sm" /> : undefined}
              disabled={busy}
            >
              {(close) => (
                <KindGallery items={gallery} groups={galleryGroups} value={kind} loading={catalog.isLoading} onPick={(id) => { pickKind(id); close(); }} />
              )}
            </KindField>
          </StyleRow>
          {styleOptions.length > 1 && (
            <StyleRow label="风格" tip="只换图的颜色和外观，框、连线、文字都不动；黑白打印的论文选黑白线稿。进画布以后还能再换。">
              <OptionChips label="风格" options={styleOptions} value={styleNow} onChange={setStyle} disabled={busy} />
            </StyleRow>
          )}
        </WorkbenchStyle>
      )}
      action={(
        <WorkbenchAction
          onClick={() => void (phase === "unsaved" && made ? saveAndOpen(made) : generate())}
          label={phase === "unsaved" && made ? "再存一次并打开画布" : "生成"}
          loading={busy}
          disabled={phase === "unsaved" && made ? false : !ready}
          tip="按你的描述设计结构、排好版，存进「我的图」并打开画布，每个框都能拖、能改字。每生成一次计一次，没生成出来不计。"
          extra={phase === "running" ? <Button variant="outline" onClick={stop}>停止</Button> : phase === "unsaved" && made ? <GeneratedLabel plain /> : undefined}
          error={error && <WorkbenchError>{error}</WorkbenchError>}
          status={busy && (
            <div className="space-y-2">
              <LongWait variant="bare" art="chart" title={waitTitle} barLabel="生成" detail={`按你的描述设计${name}的结构，按标准记号排好版，再放进画布。`} />
              {phase === "saving" && <GeneratedLabel plain />}
            </div>
          )}
          startKind={kind || undefined}
          startExtra={kind === "E-R 图" && (
            <Link to="/draw/er" className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md text-body-sm leading-5 text-muted-foreground underline-offset-4 outline-none transition-colors hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <Database aria-hidden className="size-3.5" strokeWidth={1.75} />
              按建表 SQL 出图
            </Link>
          )}
        />
      )}
      preview={(
        <PreviewStage
          alt={name ? `${name}示例` : "示例"}
          sample={samplePath || undefined}
          fallback={<p className="px-6 text-center text-body-sm text-muted-foreground">选一种图型，这里摆它的示例。</p>}
          caption={meta ? "生成后进画布，每个框都能改。" : undefined}
        />
      )}
    />
  );
}
