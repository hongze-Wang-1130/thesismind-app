import { useQuery } from "@tanstack/react-query";
import { Calculator, CircleAlert, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { api } from "@/lib/api";
import { blobToDataUrl } from "@/lib/download";
import { pngDataUrlToPdfBlob } from "@/lib/watermark";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { WaitLine } from "@/components/ui/long-wait";
import { postForFile, safeFilename, saveFile } from "@/features/diagrams/diagramApi";
import { takeHandoff, type EngineeringHandoff } from "@/features/draw/figureHandoff";
import {
  FigureWorkbench, KindField, OptionChips, PreviewStage, StyleRow, WorkbenchAction, WorkbenchAsk, WorkbenchError, WorkbenchStyle, scrollToPreview,
} from "@/features/draw/workbench/FigureWorkbench";

import { BEAM_EMPTY, BeamForm, beamFromSpec, beamToSpec } from "@/features/draw/engineering/BeamForm";
import { FRAME_EMPTY, FrameForm, FrameSketch, frameFromSpec, frameToSpec } from "@/features/draw/engineering/FrameForm";
import { GenericForm, genericEmpty, genericFromSpec, genericMissing, genericToSpec } from "@/features/draw/engineering/GenericForm";
import { KindPicker } from "@/features/draw/engineering/KindPicker";
import { PLANE_EMPTY, PlaneForm, RegionSketch, THERMAL_EMPTY, planeFromSpec, planeToSpec } from "@/features/draw/engineering/PlaneForm";
import { PLAN_EMPTY, PlanForm, planFromSpec, planToSpec } from "@/features/draw/engineering/PlanForm";
import { MCU_EMPTY, McuForm, mcuFromSpec, mcuToSpec } from "@/features/draw/engineering/McuForm";
import { PLC_EMPTY, PlcForm, plcFromSpec, plcToSpec } from "@/features/draw/engineering/PlcForm";
import { FigureDownloads, FigureTabs, ResultDetails, StaleNote } from "@/features/draw/engineering/ResultPanel";
import {
  CIRCUIT_EMPTY, CONTROL_EMPTY, CircuitForm, ControlForm, DRIVE_EMPTY, DriveForm, FLUID_EMPTY, FluidForm, SFC_EMPTY, SfcForm,
  circuitFromSpec, circuitToSpec, controlFromSpec, controlToSpec, driveFromSpec, driveToSpec, fluidFromSpec, fluidToSpec, sfcFromSpec, sfcToSpec,
} from "@/features/draw/engineering/SystemForms";
import type { Catalog, ComputeReply, Kind, KindItem, Spec } from "@/features/draw/engineering/types";

/** 工程与仿真图（backend/engineering_figure_routes.py）：选专业 → 选图型 → 填参数（或用示例试一试再改数）→「计算并出图」→ 看图、
 *  关键结果、计算说明 → 下载。图和数都来自计算，不编；参数不够服务端会说缺什么。
 *
 *  图型两类：老的十二种各有手写表单（engineering/*Form.tsx）；后来按专业加的（目录项带 generic）只写后端，表单照它声明的
 *  字段通用地搭（engineering/GenericForm.tsx）。选图型按专业组 → 小类归好（engineering/KindPicker.tsx），可以搜。
 *
 *  版式是六类图共用的骨架（2026-12-06，features/draw/workbench/FigureWorkbench.tsx）：左栏「要画什么」（参数表单，手写的也好、
 *  按字段搭的也好，都塞在同一个槽位里）→「样式」（图型在对话框里换、风格是这种图的出图样式）→「生成」；右栏固定大小的预览，
 *  没算时是这种图在选中风格下的示例，算了就是你的图，下面跟关键结果、表和计算说明。
 *
 *  计费：每次「计算并出图」计一次（会花钱的动作不自动触发，改参数不会自己重算）；下载不计，但要用这次计算回的凭证——
 *  参数改了要重新算才能下载新图。 */

type Forms = Record<Kind, Spec>;
type Results = Record<Kind, { reply: ComputeReply; sent: string }>;
/** 出图样式（第九十四批）：目录里按种类列出可选样式（第一个是缺省），选了非缺省的才写进规格的 style 字段 */
type StyleOption = { id: string; name: string; colors?: string[] };
type StyledCatalog = Catalog & { styles?: Record<Kind, StyleOption[]> };

/** 老的十二种的空表单 */
const EMPTY: Record<Kind, Spec> = {
  beam: BEAM_EMPTY, frame: FRAME_EMPTY, plane: PLANE_EMPTY, thermal: THERMAL_EMPTY, plan: PLAN_EMPTY, plc: PLC_EMPTY, mcu: MCU_EMPTY,
  control: CONTROL_EMPTY, sfc: SFC_EMPTY, fluid: FLUID_EMPTY, drive: DRIVE_EMPTY, circuit: CIRCUIT_EMPTY,
};
/** 种类 → 表单与规格的互转（第一百二十八批的五种在 SystemForms） */
const CONVERT: Record<Kind, { from: (spec: Spec) => Spec; to: (form: Spec) => Spec }> = {
  control: { from: controlFromSpec, to: controlToSpec },
  sfc: { from: sfcFromSpec, to: sfcToSpec },
  fluid: { from: fluidFromSpec, to: fluidToSpec },
  drive: { from: driveFromSpec, to: driveToSpec },
  circuit: { from: circuitFromSpec, to: circuitToSpec },
};

const isGeneric = (item: KindItem) => Boolean(item.generic && item.fields);

function emptyOf(item: KindItem): Spec {
  return isGeneric(item) ? genericEmpty(item.fields ?? []) : EMPTY[item.id] ?? {};
}

function fromSpec(item: KindItem, spec: Spec): Spec {
  const kind = item.id;
  if (isGeneric(item)) return genericFromSpec(item.fields ?? [], spec);
  if (kind === "beam") return beamFromSpec(spec);
  if (kind === "frame") return frameFromSpec(spec);
  if (kind === "plane" || kind === "thermal") return planeFromSpec(spec, kind);
  if (kind === "plan") return planFromSpec(spec);
  if (kind === "plc") return plcFromSpec(spec);
  if (kind === "mcu") return mcuFromSpec(spec);
  const convert = CONVERT[kind];
  if (convert) return convert.from(spec);
  return { ...spec };
}

function toSpec(item: KindItem, form: Spec): Spec {
  const kind = item.id;
  if (isGeneric(item)) return genericToSpec(item.fields ?? [], form);
  if (kind === "beam") return beamToSpec(form);
  if (kind === "frame") return frameToSpec(form);
  if (kind === "plane" || kind === "thermal") return planeToSpec(form);
  if (kind === "plan") return planToSpec(form);
  if (kind === "plc") return plcToSpec(form);
  if (kind === "mcu") return mcuToSpec(form);
  const convert = CONVERT[kind];
  if (convert) return convert.to(form);
  return { ...form };
}

/** 从「一键画图」带过来、没读出参数时的那句开头 */
function handoffLead(kind: Kind): string {
  if (kind === "plc") return "梯形图要照你的控制逻辑画";
  if (kind === "mcu") return "单片机的图要按你的主控和模块型号画";
  if (kind === "sfc") return "顺序功能图要照你的步和转换条件画";
  if (kind === "control") return "仿真曲线要按你的传递函数真算";
  if (kind === "fluid" || kind === "drive" || kind === "circuit") return "这张图要按你的组成画";
  return "工程图要按参数真算";
}

export function EngineeringFigureTool() {
  const [searchParams, setSearchParams] = useSearchParams();
  const catalog = useQuery({
    queryKey: ["engineering-figure-catalog"],
    queryFn: () => api.get<Catalog>("/tools/engineering-figures/catalog"),
    staleTime: 10 * 60 * 1000,
  });
  const items = useMemo(() => catalog.data?.items ?? [], [catalog.data]);
  const wanted = searchParams.get("kind") || "";
  const wantedGroup = searchParams.get("group") || "";
  const [kindId, setKindId] = useState<Kind>(wanted || "");
  // 没点名种类：地址里带了专业（画图首页点「机械」过来的）就先摆那个专业的第一种，否则第一种
  const kind = items.find((item) => item.id === kindId) ?? (wantedGroup ? items.find((item) => item.group === wantedGroup) : undefined) ?? items[0];
  const [groupId, setGroupId] = useState(wantedGroup);
  const group = groupId || kind?.group || "";
  // 选图型那一大块：地址里点了名种类（从一键画图带过来、刷新、别人发来的链接）就收成一行，要换再展开；选完一种也收起来，
  // 表单和结果才不会被七八十种图的格子挤到一屏以外
  // 2026-12-06：选图型收进「图型」那一项的对话框；只有带着专业过来（?group=，还没定哪一种）才一进来就摆开
  const [picking, setPicking] = useState(Boolean(wantedGroup) && !wanted);
  const [forms, setForms] = useState<Forms>({});
  const [styles, setStyles] = useState<Record<Kind, string>>({});
  const [results, setResults] = useState<Results>({});
  const [computing, setComputing] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  // 从「一键画图」带过来的：原话、那边从原话里读出了参数没有、还缺哪几项
  const [handoff, setHandoff] = useState<{ text: string; prefilled: boolean; missing: string[] } | null>(null);
  const pending = useRef<EngineeringHandoff | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  // 一次算出几张图：现在看的是哪一张（换了结果回到第一张）
  const [figureId, setFigureId] = useState("");

  useEffect(() => {
    if (wanted && wanted !== kindId) setKindId(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只认地址里的
  }, [wanted]);
  useEffect(() => {
    if (wantedGroup) {
      setGroupId(wantedGroup);
      setPicking(true);
    }
  }, [wantedGroup]);

  const pick = (id: Kind) => {
    setKindId(id);
    setGroupId("");
    setPicking(false);
    setError("");
    const next = new URLSearchParams(searchParams);
    next.set("kind", id);
    next.delete("group");
    setSearchParams(next, { replace: true });
  };

  // 从「一键画图」带过来的：选好种类；那边从原话里读出的参数预填进表单（缺的留空），原话和还缺的几项摆在上面提示一下。
  // 预填只是填表：不自动计算（计算要计次，等客户自己点）。进页面取一次，等目录回来再用（插件图型的表单要照目录里的字段搭）
  useEffect(() => {
    pending.current = takeHandoff("engineering-figures");
  }, []);
  useEffect(() => {
    const value = pending.current;
    if (!value || !items.length) return;
    pending.current = null;
    const target = items.find((item) => item.id === value.kind) ?? null;
    if (target) pick(target.id);
    const params = value.params && typeof value.params === "object" && Object.keys(value.params).length ? value.params : null;
    // 原话没点名材料的，材料栏留「还没选」（不拿表单默认的 Q235 顶上）
    const blanks: Spec = target?.id === "plane" ? { material: null } : {};
    if (target && params) {
      const base = isGeneric(target) ? {} : EMPTY[target.id] ?? {};
      setForms((prev) => ({ ...prev, [target.id]: fromSpec(target, { ...base, ...blanks, ...params }) }));
    }
    if (value.text || params) setHandoff({ text: value.text ?? "", prefilled: Boolean(target && params), missing: value.missing ?? [] });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 目录回来时用一次
  }, [items]);

  const form = kind ? forms[kind.id] ?? emptyOf(kind) : {};
  const setForm = (next: Spec) => kind && setForms((prev) => ({ ...prev, [kind.id]: next }));
  const styleOptions = kind ? (catalog.data as StyledCatalog | undefined)?.styles?.[kind.id] ?? [] : [];
  const styleNow = (kind && styles[kind.id]) || styleOptions[0]?.id || "";
  // 规格 = 表单 + 出图样式（缺省样式不写，和服务端一样：旧参数的下载凭证照常对得上）
  const specOf = (item: KindItem, values: Spec, style?: string): Spec => {
    // 平面应力 / 温度场：云图配色以「出图样式」为准（老表单里残留的 colormap 不带上，免得和选中的样式打架）
    if (item.id === "plane" || item.id === "thermal") {
      const { colormap: _legacy, ...rest } = values;
      void _legacy;
      values = rest;
    }
    const spec = toSpec(item, values);
    const chosen = style ?? styles[item.id];
    const fallback = (catalog.data as StyledCatalog | undefined)?.styles?.[item.id]?.[0]?.id;
    return chosen && chosen !== fallback ? { ...spec, style: chosen } : spec;
  };
  const current = kind ? results[kind.id] : undefined;
  const sentNow = kind ? JSON.stringify(specOf(kind, form)) : "";
  const stale = Boolean(current && current.sent !== sentNow);
  const generic = Boolean(kind && isGeneric(kind));

  const fail = (message: string) => {
    setError(message);
    // 通用表单的报错摆在表单上方：滚到看得见的地方
    if (generic) window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  // style：刚在「出图样式」里点的那一种（状态还没来得及更新，直接带进来）
  const compute = async (style?: string) => {
    if (!kind) return;
    if (generic) {
      const missing = genericMissing(kind.fields ?? [], form);
      if (missing.length) {
        fail(`还有必填的没填：${missing.join("、")}。不知道怎么填可以先点「用示例试一试」。`);
        return;
      }
    }
    const spec = specOf(kind, form, style);
    const sent = JSON.stringify(spec);
    setComputing(true);
    setError("");
    try {
      // 带上一次的凭证：参数没变、只换了出图样式时服务端只重画、不计次
      const ticket = results[kind.id]?.reply.ticket;
      const reply = await api.post<ComputeReply>("/tools/engineering-figures/compute", { kind: kind.id, spec, ...(ticket ? { ticket } : {}) });
      setResults((prev) => ({ ...prev, [kind.id]: { reply, sent } }));
      setFigureId((value) => (reply.figures.some((item) => item.id === value) ? value : reply.figures[0]?.id ?? ""));
      // 手机上预览在表单下面：算完滚过去
      scrollToPreview();
    } catch (caught) {
      fail((caught as Error).message || "这次没算出来");
    } finally {
      setComputing(false);
    }
  };

  const download = async (figure: string, format: string) => {
    if (!kind || !current) return;
    const reply = current.reply;
    const title = reply.figures.find((item) => item.id === figure)?.title || kind.name;
    setBusy(`${figure}:${format}`);
    try {
      // png@600 / png@150：同一张 PNG 换导出分辨率（服务端只认 150 / 300 / 600 三档）
      const [base, dpi] = format.split("@");
      const body = { kind: kind.id, spec: reply.spec, ticket: reply.ticket, figure, format: base === "pdf" ? "png" : base, ...(dpi ? { dpi: Number(dpi) } : {}) };
      const { blob, filename } = await postForFile("/tools/engineering-figures/export", body);
      if (format === "pdf") saveFile(safeFilename(title, "pdf"), await pngDataUrlToPdfBlob(await blobToDataUrl(blob)), "application/pdf");
      else saveFile(filename || safeFilename(title, base), blob, blob.type);
    } catch (caught) {
      toast.error("没下载下来", (caught as Error).message);
    } finally {
      setBusy("");
    }
  };

  if (catalog.isLoading) {
    return (
      <div className="space-y-5">
        <div className="flex gap-2">
          {Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-8 w-20 rounded-full" />)}
        </div>
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="aspect-[4/3] rounded-xl" />)}
        </div>
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }
  if (!kind || !catalog.data) {
    return (
      <Surface className="flex flex-col items-center gap-3 py-12 text-center">
        <CircleAlert className="size-5 text-muted-foreground" />
        <p className="text-body-lg">工程图目录没读出来</p>
        <Button variant="outline" onClick={() => void catalog.refetch()}>再试一次</Button>
      </Surface>
    );
  }

  const fill = (spec: Spec) => {
    setForm(fromSpec(kind, spec));
    setError("");
  };
  const reply = current?.reply ?? null;
  const figure = reply ? reply.figures.find((item) => item.id === figureId) ?? reply.figures[0] : undefined;
  const place = [catalog.data.groups?.find((item) => item.id === kind.group)?.name, kind.category].filter(Boolean).join(" · ");
  const samplePath = `/tools/engineering-figures/preview/${encodeURIComponent(kind.id)}?size=lg${styleNow && styleNow !== styleOptions[0]?.id ? `&style=${encodeURIComponent(styleNow)}` : ""}`;

  return (
    <FigureWorkbench
      notice={handoff && (
        <div className="flex items-start gap-2.5 rounded-xl bg-muted/60 px-3.5 py-3 text-body-sm leading-5">
          <Calculator className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1 space-y-1 break-words">
            {handoff.text && <p>{`你在「一键画图」里写的是：“${handoff.text.slice(0, 160)}${handoff.text.length > 160 ? "……" : ""}”`}</p>}
            <p>
              {handoff.prefilled
                ? handoff.missing.length
                  ? `读得出的参数已经填进下面的表单，还缺：${handoff.missing.join("；")}。补上再点「生成」。`
                  : "读出的参数已经填进下面的表单，核对一遍再点「生成」。"
                : `${handoffLead(kind.id)}：在下面填上${kind.needs || "参数"}（或先用示例试一试再改），再点「生成」。`}
            </p>
          </div>
          <button type="button" aria-label="关掉这条提示" className="-mr-1 rounded-md p-0.5 text-muted-foreground hover:text-foreground" onClick={() => setHandoff(null)}>
            <X className="size-4" />
          </button>
        </div>
      )}
      ask={(
        <WorkbenchAsk
          hint="填参数，或点示例再改成你的数。"
          tip={`${kind.name}：${kind.summary}`}
          onSample={kind.examples.length ? () => fill(kind.examples[0].spec) : undefined}
          meta={<TextButton tone="danger" onClick={() => { setForm(emptyOf(kind)); setError(""); }}>清空</TextButton>}
        >
          <div ref={formRef} className="scroll-mt-20 space-y-5">
            {/* 示例不止一个的：别的几个摆成一排，点一下填好（只填表、不计算） */}
            {kind.examples.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-caption text-muted-foreground">示例</span>
                {kind.examples.map((example, index) => (
                  <Button key={example.id ?? example.name ?? index} variant="outline" size="sm" className="press h-7 rounded-full bg-background px-2.5 text-caption" onClick={() => fill(example.spec)}>
                    {example.label ?? example.name ?? `示例 ${index + 1}`}
                  </Button>
                ))}
              </div>
            )}

            {kind.id === "frame" && (
              <div className="rounded-xl bg-muted/40 p-2 text-foreground/80">
                <FrameSketch form={form} />
              </div>
            )}
            {(kind.id === "plane" || kind.id === "thermal") && (
              <div className="rounded-xl bg-muted/40 p-2 text-foreground/80">
                <RegionSketch form={form} mode={kind.id} />
              </div>
            )}

            {generic && <GenericForm fields={kind.fields ?? []} form={form} onChange={setForm} />}
            {!generic && kind.id === "beam" && <BeamForm form={form} onChange={setForm} catalog={catalog.data} />}
            {!generic && kind.id === "frame" && <FrameForm form={form} onChange={setForm} catalog={catalog.data} />}
            {!generic && (kind.id === "plane" || kind.id === "thermal") && <PlaneForm form={form} onChange={setForm} catalog={catalog.data} mode={kind.id} />}
            {!generic && kind.id === "plan" && <PlanForm form={form} onChange={setForm} />}
            {!generic && kind.id === "plc" && <PlcForm form={form} onChange={setForm} catalog={catalog.data} />}
            {!generic && kind.id === "mcu" && <McuForm form={form} onChange={setForm} catalog={catalog.data} />}
            {!generic && kind.id === "control" && <ControlForm form={form} onChange={setForm} catalog={catalog.data} />}
            {!generic && kind.id === "sfc" && <SfcForm form={form} onChange={setForm} catalog={catalog.data} />}
            {!generic && kind.id === "fluid" && <FluidForm form={form} onChange={setForm} catalog={catalog.data} />}
            {!generic && kind.id === "drive" && <DriveForm form={form} onChange={setForm} catalog={catalog.data} />}
            {!generic && kind.id === "circuit" && <CircuitForm form={form} onChange={setForm} catalog={catalog.data} />}
          </div>
        </WorkbenchAsk>
      )}
      style={(
        <WorkbenchStyle>
          <StyleRow label="图型">
            <KindField
              name={kind.name}
              thumb={`/tools/engineering-figures/preview/${encodeURIComponent(kind.id)}`}
              version={kind.preview_v ?? ""}
              note={place}
              open={picking}
              onOpenChange={setPicking}
            >
              {() => <KindPicker catalog={catalog.data} current={kind} group={group} onGroup={setGroupId} onPick={pick} />}
            </KindField>
          </StyleRow>
          {styleOptions.length > 1 && (
            <StyleRow label="风格" tip="只换图的外观（彩色或黑白、白底或黑底），算出来的数不变；出过图以后换风格会马上按新风格重画，参数没改就不另计次。">
              <OptionChips
                label="风格"
                options={styleOptions.map((item) => ({ id: item.id, label: item.name, colors: item.colors }))}
                value={styleNow}
                disabled={computing}
                onChange={(next) => {
                  if (next === styleNow) return;
                  setStyles((prev) => ({ ...prev, [kind.id]: next }));
                  // 已经出过图、参数没再改：马上按新风格重画（带着上一次的凭证，服务端只重画、不计次）
                  if (current && !stale) void compute(next);
                }}
              />
            </StyleRow>
          )}
        </WorkbenchStyle>
      )}
      action={(
        <WorkbenchAction
          product="engineering-figures"
          onClick={() => void compute()}
          loading={computing}
          tip="按你填的参数真算再出图。每点一次「生成」计一次（参数填错、没算出来的不计）；改参数不会自动重算，下载不计次。"
          error={error && (
            <WorkbenchError>
              <CircleAlert className="mr-1.5 inline size-4 align-[-3px]" />
              {error}
            </WorkbenchError>
          )}
          status={computing && <WaitLine active label="正在计算" className="text-muted-foreground" />}
        />
      )}
      preview={(
        <PreviewStage
          key={kind.id}
          src={figure ? `data:image/png;base64,${figure.image_base64}` : undefined}
          sample={samplePath}
          alt={figure?.title ?? `${kind.name}示例`}
          updating={computing && Boolean(figure)}
          notice={stale && reply ? <StaleNote /> : undefined}
          tabs={reply ? <FigureTabs figures={reply.figures} value={figure?.id ?? ""} onChange={setFigureId} /> : undefined}
          caption={figure ? figure.title : "示例；填好参数点「生成」，这里换成你的图、关键结果和计算说明。"}
          actions={figure ? <FigureDownloads figure={figure} busy={busy} onDownload={(id, format) => void download(id, format)} /> : undefined}
        >
          {reply && <ResultDetails reply={reply} />}
        </PreviewStage>
      )}
    />
  );
}
