import { PackChip } from "@/features/billing/PackMeter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeftRight, FileSearch, Layers, ScanSearch, ScanText, Sparkles, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FileDrop } from "@/components/ui/file-drop";
import { IconChip } from "@/components/ui/icon-chip";
import { LoadError } from "@/components/ui/load-error";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { DetectMark } from "@/components/DetectMark";
import { NotFoundPanel, PanelLink } from "@/components/NotFound";
import { userCancelled } from "@/lib/api";
import type { Tone } from "@/lib/tones";
import { useUploadProgress } from "@/lib/useUpload";
import {
  countChars, createOrder, fetchOptions, type AigcSummary, type Options, type Order, type ProductKey, type SeenPrice, type ServiceKey,
} from "@/features/detection/api";
import {
  AigcScore, AigcSegments, ChoiceList, HistoryList, OrderStatus, Pane, PlatformChips, SideCard, SummaryCard,
} from "@/features/detection/parts";
import { PlagiarismWorkspace } from "@/pages/tools/PlagiarismWorkspace";

/** 检测与降重的工具页（/tools/similarity-check、/tools/deduplicate；2026-12-04 接外部检测服务，12-05 照服务方自己的门户重排）：
 *
 *  - 「查重复率」：先选检测系统与版本（按家筛、能搜）→ 填论文信息 → 传文件 → 右边“提交确认”看计费方式 → 读完文件报价 → 确认扣费；
 *  - 「查 AIGC 率」：左栏选语言、检测系统 → 右边“文本检测 / 文件检测 / 历史记录”，输入与结果左右两栏，下面整宽一块分段明细；
 *  - 「降重 / 降 AI 率」：左栏依次选改写类型、语言、检测系统、改写强度（每档写明每千字多少钱）、看“当前选择”→ 右边“文字改写 /
 *    上传文件 / 历史记录”，原文与改写结果左右两栏，底下一个主按钮。
 *
 *  都是先报价、确认才扣费，没做成自动退回；这一单放在地址里（?order=），刷新、后退都还在；页签也在地址里（?view= / ?tab=）。
 *  “用示例试一试”只在页面里演示一份虚构结果，不扣费、不提交。 */

const SAMPLE_TEXT =
  "近年来，随着城市老龄化程度不断加深，社区居家养老逐渐成为养老服务体系的重要组成部分。本文以某市三个社区为例，" +
  "通过问卷与访谈了解老年人在生活照料、医疗护理和精神慰藉方面的需求，分析现有服务在供给结构、人员配置和资金保障上的不足，" +
  "并从政府、社区和家庭三个层面提出优化建议，以期为完善社区居家养老服务提供参考。";

const SAMPLE_REWRITE =
  "城市人口老龄化日益加剧，社区居家养老已成为养老服务体系中不可或缺的一环。本文选取某市三个社区作为研究对象，" +
  "借助问卷调查与深度访谈，梳理老年人在日常照料、医疗护理及心理关怀等方面的实际需求，剖析当前服务在供给结构、" +
  "人员配备与经费保障上存在的短板，进而从政府、社区、家庭三个维度提出改进思路，为社区居家养老服务的完善提供借鉴。";

const SAMPLE_SUMMARY: AigcSummary = {
  rate: 31.6, risk: "medium", human_ratio: 52.1, suspect_ratio: 16.3, ai_ratio: 31.6, sentences: 4,
  segments: [
    { index: 1, text: "近年来，随着城市老龄化程度不断加深，社区居家养老逐渐成为养老服务体系的重要组成部分。", confidence: 64.2, risk: "medium", flagged: true },
    { index: 2, text: "本文以某市三个社区为例，通过问卷与访谈了解老年人在生活照料、医疗护理和精神慰藉方面的需求。", confidence: 18.5, risk: "low", flagged: false },
  ],
};

// 图标和色跟查重复率版本卡上的类别记号同一套（查重蓝、AIGC 紫，lib/detectBrands.ts 的 DETECT_KIND_TONE）
const REWRITE_TYPE_TEXT: Record<string, { title: string; desc: string; icon: LucideIcon; tone: Tone }> = {
  dedup: { title: "降重复率", desc: "查重没过时用", icon: FileSearch, tone: "blue" },
  aigc: { title: "降 AI 率", desc: "AIGC 率高时用", icon: ScanText, tone: "purple" },
  both: { title: "两项都降", desc: "一起降", icon: Layers, tone: "orange" },
};

/** 「当前选择」里的检测系统：字标 + 名字 */
function PlatformValue({ platform }: { platform?: { key: string; label: string } }) {
  if (!platform) return null;
  return (
    <span className="inline-flex items-center gap-1.5 align-middle">
      <DetectMark name={platform.key || platform.label} size="xs" decorative />
      {platform.label}
    </span>
  );
}
const REWRITE_ORDER = ["dedup", "aigc", "both"];
const STRENGTH_TEXT: Record<string, string> = {
  default: "改动最小",
  standard: "推荐",
  professional: "改得更多",
};
const TAB_SERVICE: Record<string, ServiceKey> = {
  text: "rewrite_text", file: "rewrite_file", weight: "weight", "aigc-text": "aigc_text", "aigc-file": "aigc_file",
};
const SERVICE_TAB: Record<ServiceKey, string> = {
  rewrite_text: "text", rewrite_file: "file", weight: "weight", aigc_text: "aigc-text", aigc_file: "aigc-file", plagiarism: "submit",
};

/** 地址里的页签与当前这一单：改一个、留着别的 */
function useDetectParams() {
  const [params, setParams] = useSearchParams();
  const patch = useCallback((next: Record<string, string | null>) => {
    setParams((current) => {
      const out = new URLSearchParams(current);
      for (const [key, value] of Object.entries(next)) {
        if (value) out.set(key, value);
        else out.delete(key);
      }
      return out;
    });
  }, [setParams]);
  return { view: params.get("view") ?? "", tab: params.get("tab") ?? "", orderId: params.get("order") ?? "", patch };
}

export function DetectionTool({ product }: { product: ProductKey }) {
  const options = useQuery({ queryKey: ["detection-options"], queryFn: fetchOptions, staleTime: 60_000 });
  const { view, patch } = useDetectParams();
  if (options.isLoading) return <Skeleton className="h-96 rounded-2xl" />;
  if (options.isError || !options.data) {
    return <LoadError title="没有读到可用的服务" error={options.error} retrying={options.isFetching} onRetry={() => void options.refetch()} />;
  }
  const services = options.data.services;
  const closed = (
    <NotFoundPanel title="暂未开放" actions={<PanelLink to="/features" primary>看全部功能</PanelLink>}>
      <p>这项服务还在准备中，开放以后就能直接用。</p>
    </NotFoundPanel>
  );
  if (product === "deduplicate") {
    return services.rewrite_text.open || services.rewrite_file.open || services.weight.open
      ? <RewriteWorkspace options={options.data} />
      : closed;
  }
  const plagOpen = services.plagiarism.open;
  const aigcOpen = services.aigc_text.open || services.aigc_file.open;
  if (!plagOpen && !aigcOpen) return closed;
  const current = view === "aigc" && aigcOpen ? "aigc" : plagOpen ? "plagiarism" : "aigc";
  return (
    <div className="space-y-5">
      {plagOpen && aigcOpen && (
        <Segmented
          variant="tint"
          className="glass-menu glass-flat rounded-full"
          ariaLabel="查什么"
          value={current}
          onChange={(next) => patch({ view: next === "aigc" ? "aigc" : null, tab: null, order: null })}
          options={[{ value: "plagiarism", label: "查重复率" }, { value: "aigc", label: "查 AIGC 率" }]}
        />
      )}
      {current === "plagiarism" ? <PlagiarismWorkspace options={options.data} /> : <AigcWorkspace options={options.data} />}
    </div>
  );
}

// ───────────────────────── 降重 / 降 AI 率 ─────────────────────────

function RewriteWorkspace({ options }: { options: Options }) {
  const { tab, orderId, patch } = useDetectParams();
  const modes = (["rewrite_text", "rewrite_file", "weight"] as ServiceKey[]).filter((key) => options.services[key].open);
  const mode: ServiceKey | "history" = tab === "history" ? "history" : TAB_SERVICE[tab] && modes.includes(TAB_SERVICE[tab]) ? TAB_SERVICE[tab] : modes[0];
  const active: ServiceKey = mode === "history" ? modes[0] : mode;
  const service = options.services[active];
  const prices = service.prices ?? [];
  const [rewriteType, setRewriteType] = useState("both");
  const [language, setLanguage] = useState("zh");
  const [platform, setPlatform] = useState(options.platforms[0]?.key ?? "generic");
  const [strength, setStrength] = useState("standard");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [demo, setDemo] = useState(false);
  // 刚提交的这一单，按钮上写的是什么价（小额付款不再确认：对得上就不弹确认框）
  const [seen, setSeen] = useState<{ id: string; price: SeenPrice } | null>(null);
  useEffect(() => {
    if (prices.length && !prices.some((line) => line.strength === strength)) setStrength(prices[0].strength);
  }, [prices, strength]);

  const isText = active !== "rewrite_file";
  const chars = countChars(text);
  const perKilo = prices.find((line) => line.strength === strength)?.per_kilo_yuan;
  const estimate = isText && perKilo && chars > 0
    ? Math.max(Number(options.min_charge_yuan), Math.ceil(chars / 1000) * Number(perKilo)).toFixed(2)
    : null;
  const maxChars = service.max_chars ?? 100000;
  const ready = isText ? chars >= (service.min_chars ?? 20) && text.length <= maxChars : Boolean(file);

  // 传文件报价：先报上传百分比，传完服务端读文件算字数
  const upload = useUploadProgress();
  const submit = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.set("service", active);
      form.set("platform", platform);
      form.set("language", language);
      form.set("rewrite_type", rewriteType);
      form.set("strength", strength);
      if (isText) form.set("text", text);
      else if (file) form.set("file", file);
      return !isText && file ? upload.track(file.name, (options) => createOrder(form, options)) : createOrder(form);
    },
    onSuccess: (order) => { setSeen({ id: order.id, price: estimate ?? "unit" }); patch({ order: order.id }); },
  });
  const tryDemo = () => {
    if (isText) setText(SAMPLE_TEXT);
    setDemo(true);
    patch({ order: null });
    toast.info("这是示例", "内容是虚构的，仅供体验，不扣费。");
  };
  const tabOptions = [
    ...modes.map((key) => ({ value: SERVICE_TAB[key], label: key === "rewrite_text" ? "文字改写" : key === "rewrite_file" ? "上传文件" : "扩写增重" })),
    { value: "history", label: "历史记录" },
  ];
  const platformItem = options.platforms.find((item) => item.key === platform);
  const strengthLabel = prices.find((line) => line.strength === strength)?.label;

  return (
    <div className="grid gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start">
        {active !== "weight" && (
          <SideCard title="改写类型">
            <ChoiceList ariaLabel="改写类型" value={rewriteType} onChange={setRewriteType}
              items={[...options.rewrite_types].sort((a, b) => REWRITE_ORDER.indexOf(a.key) - REWRITE_ORDER.indexOf(b.key)).map((item) => {
                const meta = REWRITE_TYPE_TEXT[item.key];
                return { value: item.key, title: meta?.title ?? item.label, desc: meta?.desc, lead: meta ? <IconChip icon={meta.icon} tone={meta.tone} /> : undefined };
              })} />
          </SideCard>
        )}
        <SideCard title="论文语言">
          <Segmented ariaLabel="论文语言" className="w-full" optionClassName="flex-1" value={language} onChange={setLanguage}
            options={options.languages.map((item) => ({ value: item.key, label: item.label }))} />
        </SideCard>
        <SideCard title="目标检测系统">
          <PlatformChips value={platform} onChange={setPlatform} platforms={options.platforms} />
        </SideCard>
        {prices.length > 0 && (
          <SideCard title="改写强度">
            <ChoiceList ariaLabel="改写强度" value={strength} onChange={setStrength}
              items={prices.map((line) => ({ value: line.strength, title: line.label, desc: STRENGTH_TEXT[line.strength], extra: `¥${line.per_kilo_yuan} / 千字` }))} />
          </SideCard>
        )}
        <SummaryCard
          rows={[
            ...(active !== "weight" ? [["改写类型", REWRITE_TYPE_TEXT[rewriteType]?.title ?? ""] as [string, React.ReactNode]] : []),
            ["论文语言", options.languages.find((item) => item.key === language)?.label ?? ""],
            ["检测系统", <PlatformValue key="platform" platform={platformItem} />],
            ["改写强度", strengthLabel ?? ""],
          ]}
          price={perKilo ? <>每千字 <span className="font-medium tabular-nums">¥{perKilo}</span></> : undefined}
        />
      </aside>

      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented variant="tint" className="glass-menu glass-flat rounded-full" ariaLabel="改写方式" value={mode === "history" ? "history" : SERVICE_TAB[active]}
            onChange={(next) => { patch({ tab: next === SERVICE_TAB[modes[0]] ? null : next }); setDemo(false); }} options={tabOptions} />
          <PackChip />
        </div>
        {mode === "history" ? (
          <HistoryList product="deduplicate" services={modes} current={orderId}
            onOpen={(id) => patch({ order: id, tab: null })} />
        ) : (
          <>
            <div className="grid gap-4 xl:grid-cols-2">
              {isText ? (
                <Pane title="原文" aside={`${chars.toLocaleString()} / ${maxChars.toLocaleString()} 字`}>
                  <Textarea aria-label="原文" value={text} onChange={(event) => setText(event.target.value)}
                    className="min-h-[22rem] flex-1 resize-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
                    placeholder={`粘贴要改写的论文段落（每次 ${service.min_chars ?? 20}–${maxChars.toLocaleString()} 字）`} />
                </Pane>
              ) : (
                <Pane title="上传文件" aside="支持 .docx / .txt">
                  <div className="flex flex-1 flex-col justify-center gap-3">
                    <FileDrop label={file ? `已选：${file.name}` : "点这里选择文件，或拖到这里"} hint="最大 20 MB，.doc 请先另存为 .docx"
                      accept=".docx,.txt" onFiles={(files) => setFile(files[0] ?? null)} upload={upload} busyLabel="已上传，正在读文件算字数…" />
                  </div>
                </Pane>
              )}
              <Pane title="改写结果">
                {orderId ? (
                  <OrderStatus key={orderId} orderId={orderId} onReset={() => patch({ order: null })}
                    seenPrice={seen?.id === orderId ? seen.price : null} />
                ) : demo ? (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">示例结果（虚构，仅供体验）</p>
                    <p className="whitespace-pre-wrap text-sm leading-7">{SAMPLE_REWRITE}</p>
                  </div>
                ) : (
                  <PaneEmpty icon={ArrowLeftRight} text={isText ? "改写结果会显示在这里" : "改写完成后在这里下载文件"} />
                )}
              </Pane>
            </div>
            <ActionRow
              note={estimate
                ? <>{Math.ceil(chars / 1000)} 个千字 × ¥{perKilo}</>
                : isText ? "贴好原文就能看到价格。" : "按文件字数计价。"}
              onDemo={tryDemo}
              button={
                <Button size="lg" loading={submit.isPending} disabled={!ready} onClick={() => submit.mutate()}>
                  开始改写
                  {(estimate || perKilo) && (
                    <span className="tabular-nums opacity-80" data-testid="pay-tag">
                      {" · "}{estimate ? `¥${estimate}` : `¥${perKilo} / 千字`}
                    </span>
                  )}
                </Button>
              }
              error={submit.isError && !userCancelled(submit.error) ? (submit.error as Error).message : ""}
            />
          </>
        )}
      </div>
    </div>
  );
}

// ───────────────────────── 查 AIGC 率 ─────────────────────────

function AigcWorkspace({ options }: { options: Options }) {
  const { tab, orderId, patch } = useDetectParams();
  const modes = (["aigc_text", "aigc_file"] as ServiceKey[]).filter((key) => options.services[key].open);
  const mode: ServiceKey | "history" = tab === "history" ? "history" : TAB_SERVICE[tab] && modes.includes(TAB_SERVICE[tab]) ? TAB_SERVICE[tab] : modes[0];
  const active: ServiceKey = mode === "history" ? modes[0] : mode;
  const service = options.services[active];
  const [language, setLanguage] = useState("zh");
  const [platform, setPlatform] = useState(options.platforms[0]?.key ?? "generic");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [demo, setDemo] = useState(false);
  const [done, setDone] = useState<Order | null>(null);
  const [seen, setSeen] = useState<{ id: string; price: SeenPrice } | null>(null);
  const onDone = useCallback((order: Order) => setDone(order), []);
  const isText = active === "aigc_text";
  const chars = countChars(text);
  const perKilo = service.prices?.[0]?.per_kilo_yuan;
  const maxChars = service.max_chars ?? 200000;
  const estimate = isText && perKilo && chars > 0
    ? Math.max(Number(options.min_charge_yuan), Math.ceil(chars / 1000) * Number(perKilo)).toFixed(2)
    : null;
  const ready = isText ? chars >= (service.min_chars ?? 20) && text.length <= maxChars : Boolean(file);
  // 传文件报价：先报上传百分比，传完服务端读文件算字数
  const upload = useUploadProgress();
  const submit = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.set("service", active);
      form.set("platform", platform);
      form.set("language", language);
      if (isText) form.set("text", text);
      else if (file) form.set("file", file);
      return !isText && file ? upload.track(file.name, (options) => createOrder(form, options)) : createOrder(form);
    },
    onSuccess: (order) => { setDone(null); setSeen({ id: order.id, price: estimate ?? "unit" }); patch({ order: order.id }); },
  });
  const tryDemo = () => {
    if (isText) setText(SAMPLE_TEXT);
    setDemo(true);
    setDone(null);
    patch({ order: null });
    toast.info("这是示例", "内容是虚构的，仅供体验，不扣费。");
  };
  const summary = orderId ? (done?.id === orderId ? done.summary ?? null : null) : demo ? SAMPLE_SUMMARY : null;

  return (
    <div className="grid gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start">
        <SideCard title="检测语言">
          <Segmented ariaLabel="检测语言" className="w-full" optionClassName="flex-1" value={language} onChange={setLanguage}
            options={options.languages.map((item) => ({ value: item.key, label: item.label }))} />
        </SideCard>
        <SideCard title="检测系统">
          <PlatformChips value={platform} onChange={setPlatform} platforms={options.platforms} />
        </SideCard>
        <SummaryCard
          rows={[
            ["检测语言", options.languages.find((item) => item.key === language)?.label ?? ""],
            ["检测系统", <PlatformValue key="platform" platform={options.platforms.find((item) => item.key === platform)} />],
          ]}
          price={perKilo ? <>每千字 <span className="font-medium tabular-nums">¥{perKilo}</span></> : undefined}
        />
      </aside>

      <div className="min-w-0 space-y-4">
        <Segmented variant="tint" className="glass-menu glass-flat rounded-full" ariaLabel="检测方式" value={mode === "history" ? "history" : SERVICE_TAB[active]}
          onChange={(next) => { patch({ tab: next === SERVICE_TAB[modes[0]] ? null : next }); setDemo(false); }}
          options={[
            ...modes.map((key) => ({ value: SERVICE_TAB[key], label: key === "aigc_text" ? "文本检测" : "文件检测" })),
            { value: "history", label: "历史记录" },
          ]} />
        {mode === "history" ? (
          <HistoryList product="similarity-check" services={modes} current={orderId}
            onOpen={(id) => patch({ order: id, tab: null })} />
        ) : (
          <>
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              {isText ? (
                <Pane title="文本检测" aside={`${chars.toLocaleString()} / ${maxChars.toLocaleString()} 字`}>
                  <Textarea aria-label="要检测的文本" value={text} onChange={(event) => setText(event.target.value)}
                    className="min-h-[22rem] flex-1 resize-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
                    placeholder={`粘贴要检测的论文段落（每次 ${service.min_chars ?? 20}–${maxChars.toLocaleString()} 字）`} />
                </Pane>
              ) : (
                <Pane title="文件检测" aside="支持 .docx / .txt">
                  <div className="flex flex-1 flex-col justify-center gap-3">
                    <FileDrop label={file ? `已选：${file.name}` : "点这里选择文件，或拖到这里"} hint="最大 20 MB"
                      accept=".docx,.txt" onFiles={(files) => setFile(files[0] ?? null)} upload={upload} busyLabel="已上传，正在读文件算字数…" />
                  </div>
                </Pane>
              )}
              <div className="flex flex-col gap-4">
                <Pane title="检测结果">
                  {orderId ? (
                    <OrderStatus key={orderId} orderId={orderId} onReset={() => patch({ order: null })} onDone={onDone}
                      seenPrice={seen?.id === orderId ? seen.price : null} />
                  ) : demo ? (
                    <div className="space-y-3">
                      <p className="text-xs font-medium text-muted-foreground">示例结果（虚构，仅供体验）</p>
                      <AigcScore summary={SAMPLE_SUMMARY} />
                    </div>
                  ) : (
                    <PaneEmpty icon={ScanSearch} text="检测结果会显示在这里" />
                  )}
                </Pane>
              </div>
            </div>
            <ActionRow
              note={estimate
                ? <>{Math.ceil(chars / 1000)} 个千字 × ¥{perKilo}</>
                : isText ? "贴好文本就能看到价格。" : "按文件字数计价。"}
              onDemo={tryDemo}
              button={
                <Button size="lg" loading={submit.isPending} disabled={!ready} onClick={() => submit.mutate()}>
                  开始检测
                  {(estimate || perKilo) && (
                    <span className="tabular-nums opacity-80" data-testid="pay-tag">
                      {" · "}{estimate ? `¥${estimate}` : `¥${perKilo} / 千字`}
                    </span>
                  )}
                </Button>
              }
              error={submit.isError && !userCancelled(submit.error) ? (submit.error as Error).message : ""}
            />
            {summary && (
              <Surface className="space-y-3">
                <h3 className="text-body-lg font-semibold">分段明细</h3>
                <AigcSegments summary={summary} />
              </Surface>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ───────────────────────── 小零件 ─────────────────────────

function PaneEmpty({ icon: Icon, text, sub }: { icon: typeof ScanSearch; text: string; sub?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center">
      <Icon className="size-8 text-muted-foreground/50" strokeWidth={1.5} aria-hidden />
      <p className="text-sm text-muted-foreground">{text}</p>
      {sub && <p className="max-w-xs text-xs leading-5 text-muted-foreground">{sub}</p>}
    </div>
  );
}

function ActionRow({ note, onDemo, button, error }: { note: React.ReactNode; onDemo: () => void; button: React.ReactNode; error: string }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
        {button}
        <TextButton tone="default" onClick={onDemo}>
          <Sparkles className="size-4" aria-hidden />用示例试一试
        </TextButton>
      </div>
      <p className="text-center text-sm text-muted-foreground">{note}</p>
      {error && <p role="alert" className="text-center text-sm text-destructive">{error}</p>}
      <p className="text-center text-xs text-muted-foreground">结果仅供参考，以学校检测为准。</p>
    </div>
  );
}
