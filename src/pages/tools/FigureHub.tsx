import { useQuery } from "@tanstack/react-query";
import {
  ChartColumn,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Cog,
  Database,
  Download,
  Grid2x2,
  LayoutTemplate,
  Paperclip,
  PenTool,
  RefreshCw,
  RotateCcw,
  Upload,
  WandSparkles,
  Ruler,
  Workflow,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { ApiError, api, userCancelled } from "@/lib/api";
import { readLocale } from "@/lib/locale";
import { useUploadProgress } from "@/lib/useUpload";
import { cn } from "@/lib/utils";
import { blobToDataUrl } from "@/lib/download";
import { GeneratedLabel } from "@/components/GeneratedLabel";
import { pngDataUrlToPdfBlob } from "@/lib/watermark";
import { Button } from "@/components/ui/button";
import { PayTag } from "@/features/billing/PayTag";
import { Disclosure } from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/infotip";
import { Input } from "@/components/ui/input";
import { MoreMenu, type MoreMenuItem } from "@/components/ui/more-menu";
import { LongWait } from "@/components/ui/long-wait";
import { UploadProgress } from "@/components/ui/upload-progress";
import { Segmented } from "@/components/ui/segmented";
import { SummaryRow } from "@/components/ui/summary-row";
import { ActionBar, Surface } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { postForFile, safeFilename, saveFile } from "@/features/diagrams/diagramApi";
import { writeHandoff } from "@/features/draw/figureHandoff";
import { CanvasStylePicker, type CanvasStyleInfo } from "@/components/CanvasStylePicker";
import { ChartEngineSelect, useRememberedChartEngine, type ChartEngine } from "@/components/ChartEngineSelect";
import { FileGlyph } from "@/components/ui/icon-chip";

/** 一键画图：一个入口，系统替学生选工具（backend/figure_router.py）。绘图工具（/draw）的首页上半截就是它。
 *
 *  一个大输入框（说要画什么，或者把数据、表格、建表 SQL、论文段落粘进来 / 拖进来）→「出图」→ 系统判断画成统计图、
 *  分析框架图、结构图、E-R 图、机械工程图、设计类图版还是工程与仿真图，底层调各类图自己的工具，图型、配色都不用选
 *  （统计图的出图软件默认按专业，也能在结果旁自己选）。结果区左图右动作：下载、在画布里改、换一种画法；输入改了就自动重画
 *  （沿用刚才的画法）。各类图的专门工具页是"精细调整"：带着这一版的数据 / 规格 / 参数过去，表单预填。
 *  工程与仿真图缺简单参数（跨度、荷载……）时在结果区就地问，补上就按参数真算；结构复杂的带去专门工具页填。
 *
 *  还没出图（没在画、没出错）时不摆空的结果区：那块地方给页面自己放东西（idle，绘图首页放「按图型新建」和「我的图」最近几张，
 *  pages/draw/DrawHome.tsx）。以前这里是一张网格纸 + 七个能力图标，点图标去各类图自己的页面——现在那件事由按图型新建的卡片做。
 *  地址带 ?example=mech（左栏、卡片上的「机械工程图」）：输入框里填一个传动方案示例、光标放进去，机械工程图没有专门页面。 */

type Kind = "chart" | "framework" | "er" | "structure" | "mech" | "design" | "engineering";
type Candidate = { id: string; kind: string; choice: string; label: string };
type Need = { key: string; label: string; placeholder: string };
type Blocked = { message: string; action: string };
type StyleMeta = { major: string; family: string; engine: string; engine_label: string; monochrome: boolean; engine_choice?: string };
type ChartSeries = { name: string; field: string; unit: string; period?: string; data: Array<number | null> };
type ChartSpec = {
  title?: string; x_label?: string; y_label?: string; period?: string; source_note?: string;
  categories?: string[]; series?: ChartSeries[];
};
type Payload = {
  v: number;
  current?: string;
  source?: { text?: string };
  chart?: { spec?: ChartSpec };
  framework?: { specs?: Record<string, Record<string, unknown>> };
  [key: string]: unknown;
};
/** 精细调整带过去的东西：设计类图版的规格与整理说明、工程与仿真图读出的参数与还缺的几项（服务端给，原样写进 figureHandoff） */
type HubHandoff = {
  tool: string; kind?: string; spec?: Record<string, unknown>; notes?: string[]; params?: Record<string, unknown>; missing?: string[];
};
type FigureReply = {
  ok: boolean; id: string; kind: Kind; kind_label: string; engine: string; choice: string; label: string; title: string;
  image_base64: string; width: number; height: number; watermarked: boolean;
  candidates: Candidate[]; notes: string[]; needs: Need[]; blocked: Blocked | null; formats: string[]; canvas: boolean;
  advanced: { route: string; label: string } | null; handoff?: HubHandoff | null; style: StyleMeta | null; source_note: string;
  /** 画布出的结构图 / 概念图：能选的配色风格与当前那种（服务端 figure_router.canvas_style_info）；别的图没有 */
  canvas_style?: CanvasStyleInfo | null;
  route: { by: string; reason: string }; payload: Payload;
};
type Examples = { major: string; family: string; family_label: string; items: { label: string; text: string }[] };

const ACCEPT = ".xlsx,.xls,.csv,.tsv,.txt,.md,.sql,.docx";
const KIND_ICON: Record<string, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  chart: ChartColumn, framework: Grid2x2, structure: Workflow, er: Database, mech: Cog, design: LayoutTemplate,
  engineering: Ruler,
};
/** 地址里 ?example=<名字> 填进输入框的示例：没有专门页面的那类图从这里起头（新建图「工程与仿真图 → 机械」里的「带式输送机传动方案图」） */
const SEEDS: Record<string, { text: string; note: string }> = {
  mech: {
    text: "带式输送机传动装置设计：输送带拉力 F=3000 N，带速 v=1.5 m/s，滚筒直径 D=400 mm，画传动方案简图",
    note: "带式输送机传动方案图：写上输送带的拉力、带速、滚筒直径就能出（传动方案简图、轴的弯扭矩图、齿轮结构图都行）。示例里的数换成你自己的，再点「出图」。",
  },
};
const FORMAT_LABELS: Record<string, { label: string; hint: string }> = {
  svg: { label: "SVG 矢量图", hint: "放大不糊" },
  pdf: { label: "PDF", hint: "" },
  docx: { label: "表结构说明", hint: "Word" },
  dxf: { label: "CAD 源文件", hint: "DXF" },
  step: { label: "三维模型", hint: "STEP" },
  drawio: { label: "源文件", hint: ".drawio" },
};
const FRAMEWORK_NAMES: Record<string, string> = {
  swot: "SWOT", tows: "TOWS", pest: "PEST", five_forces: "波特五力", value_chain: "价值链", bcg: "BCG 矩阵",
  fishbone: "鱼骨图", risk_matrix: "风险矩阵", pdca: "PDCA", mckinsey_7s: "麦肯锡 7S", dupont: "杜邦分析", bsc: "平衡计分卡",
};

/** 系统为什么这样画：一句话，放进 ⓘ */
function reasonText(reply: FigureReply): string {
  const reason = reply.route?.reason || "";
  if (reason === "sql") return "认出了建表 SQL，按陈氏画法画 E-R 图";
  if (reason === "mech_params") return "认出了带式输送机的设计参数：先按教材公式算出传动装置，再按计算结果画工程图";
  if (reason === "table" || reason === "data") return "认出了一张数据表，按数据的样子挑图型";
  if (reason === "numbers") return "认出了一组数据，按数据的样子挑图型";
  if (reason === "named_chart") return "你点名了图型";
  if (reason === "arrows") return "写成了一步一步的，按流程画";
  if (reason.startsWith("framework:")) return `你点名了${FRAMEWORK_NAMES[reason.slice(10)] ?? "分析框架"}`;
  if (reason.startsWith("named:")) return `你点名了${reason.slice(6)}`;
  if (reason === "model") return "系统读了你的描述，判断这样画最合适";
  if (reason === "chart_without_numbers") return "你想要统计图，但还没给数据";
  if (reason === "design_board:blank") return "你点名了设计类图版，还没写调研内容：先出栏目齐全、标着「待调研」的设计稿";
  if (reason === "design_board:draft") return "你点名了设计类图版：按你写的内容整理进各栏，没写到的留空，找不到依据的标「假设」";
  if (reason === "design_board:headings") return "你点名了调研图版：按你写的小标题分组，记录原样照搬";
  if (reason.startsWith("design_board")) return "你点名了设计类图版：要用你的调研内容来填";
  if (reason.startsWith("engineering")) {
    if (reply.choice.startsWith("plc")) return "你点名了 PLC 梯形图：照你写的 I/O 分配和控制逻辑画，不替你编逻辑";
    if (reply.choice.startsWith("mcu")) return "你点名了单片机：按你写的主控和模块型号画，引脚按数据手册";
    if (reason === "engineering:model") return "你点名了要计算的工程图：系统从你的描述里整理出计算参数（每个数都核对过原文），按参数真算出图";
    return "你点名了要计算的工程图：从你写的话里读出计算参数，按参数真算出图";
  }
  return "按你描述里的关键词判断的";
}

function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** 统计图带进「科研统计图」：和它自己分析完数据的样子一样（表头 + 行 + 提议） */
function chartHandoff(reply: FigureReply, image: string) {
  const spec = reply.payload.chart?.spec ?? {};
  const series = spec.series ?? [];
  const categories = spec.categories ?? [];
  return {
    tool: "science-charts" as const,
    header: [spec.x_label || "类别", ...series.map((s) => (s.unit ? `${s.name}(${s.unit})` : s.name))],
    rows: categories.map((category, r) => [category, ...series.map((s) => (s.data[r] == null ? "" : String(s.data[r])))]),
    proposal: {
      type: reply.choice, title: spec.title ?? "", x_label: spec.x_label ?? "", y_label: spec.y_label ?? "",
      period: spec.period ?? "", source_note: spec.source_note ?? "", category_column: 0, categories,
      series: series.map((s, index) => ({ column: index + 1, name: s.name, field: s.field, unit: s.unit, period: s.period ?? "", data: s.data })),
      model_used: false,
    },
    image,
  };
}

/* ── 小部件 ─────────────────────────────────────────────────────────────── */

function KindIcon({ kind, className }: { kind: string; className?: string }) {
  const Icon = KIND_ICON[kind] ?? Workflow;
  return <Icon className={className} strokeWidth={1.75} />;
}

/** 出图中：一张等待卡，说清在做什么 + 已用几秒（没有真实进度，不定态；一般要多久还没有量过，不写——不编一个范围）。
 *  以前是“识别内容 → 选图型 → 出图”三步，按 0.65 秒、1.6 秒的定时器往前跳——服务端一个请求做到底、不回报走到哪一步，
 *  那几个勾是编的（2026-10-13 改）。现在一句话说全这一趟要做的事。 */
function DrawingProgress({ redraw, switching }: { redraw: boolean; switching: string }) {
  const title = switching ? `正在换成「${switching}」` : redraw ? "内容改了，正在重画" : "正在出图";
  return (
    <LongWait
      variant="bare"
      art="chart"
      title={title}
      barLabel="出图"
      detail={switching ? "按选的画法重画。" : "识别内容、挑图型、出图。"}
    />
  );
}

/** 出图中、还没有上一张图：一张纸的骨架 */
function PaperSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-h-[300px] items-end justify-center gap-3 rounded-xl bg-muted/40 p-8 sm:min-h-[340px]" aria-hidden>
        {[38, 62, 48, 80, 58, 72].map((height, index) => (
          <span key={index} className="skeleton w-7 rounded-b-none rounded-t-md sm:w-10" style={{ height: `${height}%`, animationDelay: `${index * 90}ms` }} />
        ))}
      </div>
      <div className="hidden space-y-3 lg:block" aria-hidden>
        <span className="skeleton block h-4 w-24 rounded" />
        <span className="skeleton block h-7 w-40 rounded" />
        <span className="skeleton block h-9 w-full rounded-xl" />
      </div>
    </div>
  );
}

function Notice({ icon, children, actions }: { icon: React.ReactNode; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="view-enter flex flex-col items-center gap-4 px-2 py-10 text-center">
      <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground">{icon}</span>
      <div className="max-w-lg text-body-lg leading-7">{children}</div>
      {actions && <div className="flex flex-wrap items-center justify-center gap-3">{actions}</div>}
    </div>
  );
}

/* ── 页面 ─────────────────────────────────────────────────────────────── */

export function FigureHub({ idle }: {
  /** 还没出图、没在画、没出错时放在输入框下面的东西（绘图首页：按图型新建 + 我的图最近几张）；出了图就换成结果区 */
  idle?: React.ReactNode;
}) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const fileInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<FigureReply | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "auto" | "redraw" | "alt" | "canvas" | "export">("");
  // 带了数据文件出图：先报上传百分比（2026-12 收拢：大的 Excel / Word 在慢网上要传一阵，以前只有一枚转圈）
  const upload = useUploadProgress();
  const [switching, setSwitching] = useState("");
  const [drawn, setDrawn] = useState<{ text: string; file: File | null } | null>(null);
  const [needValues, setNeedValues] = useState<Record<string, string>>({});
  const [tick, setTick] = useState(0);
  // 自动重画走到了要重新理解内容的一步：服务端一次都没跑（不计次），等客户自己点「重新出图」
  const [needsRedraw, setNeedsRedraw] = useState("");
  // 出图软件（只对统计图）：这台浏览器上次选的；出图时带上，服务端存进 payload，换画法、导出都按它
  const [engine, setEngine] = useRememberedChartEngine();
  const seq = useRef(0);
  // 从「机械工程图」进来时输入框上面的一句提示：写什么就能出（点了出图就收起）
  const [seedNote, setSeedNote] = useState("");

  // 「新画一张」：回到一键画图的最初状态（输入框空着、下面是“按图型新建 + 我的图”）。结果不在地址里，左栏再点「一键画图」
  // 还是同一个组件、状态不变——出了图以后要有一个回去的地方（2026-10-20 门户整理）
  const startOver = () => {
    seq.current += 1;
    setBusy("");
    setSwitching("");
    setResult(null);
    setError("");
    setDrawn(null);
    setNeedsRedraw("");
    setNeedValues({});
    setFile(null);
    setText("");
    setSeedNote("");
    window.requestAnimationFrame(() => document.getElementById("figure-input")?.focus());
  };

  // ?example=mech：填示例、光标放进输入框。用过就从地址里拿掉——刷新、来回切换都不会再盖掉客户自己改过的字。
  // 页面上已经有一张图时也从头来：不然换了输入会自动按上一张的画法重画
  useEffect(() => {
    const name = searchParams.get("example");
    if (!name) return;
    const next = new URLSearchParams(searchParams);
    next.delete("example");
    setSearchParams(next, { replace: true });
    const seed = SEEDS[name];
    if (!seed) return;
    seq.current += 1;
    setBusy("");
    setSwitching("");
    setResult(null);
    setError("");
    setDrawn(null);
    setNeedsRedraw("");
    setNeedValues({});
    setFile(null);
    setText(seed.text);
    setSeedNote(seed.note);
    window.requestAnimationFrame(() => {
      const input = document.getElementById("figure-input") as HTMLTextAreaElement | null;
      if (!input) return;
      input.focus();
      input.setSelectionRange(seed.text.length, seed.text.length);
      input.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }, [searchParams, setSearchParams]);

  const examples = useQuery({
    queryKey: ["figure-examples"],
    queryFn: () => api.get<Examples>("/tools/figures/examples"),
    staleTime: 10 * 60 * 1000,
  });

  const drawing = busy === "auto" || busy === "redraw" || busy === "alt";
  const ready = Boolean(text.trim() || file);

  const draw = async (mode: "auto" | "redraw") => {
    if (!text.trim() && !file) return;
    // 自动重画只在页面上已经有图时做（沿用那张图的画法、只做不问模型的重画）；还没图就等客户点「出图」
    if (mode === "redraw" && !result?.id) return;
    const id = ++seq.current;
    const snapshot = { text, file };
    setBusy(mode);
    setSwitching("");
    setError("");
    setSeedNote("");
    if (mode === "auto") setNeedsRedraw("");
    const form = new FormData();
    form.append("text", text);
    if (file) form.append("file", file);
    form.append("lang", readLocale());
    form.append("engine", engine);
    // 改了输入自动重画：还是这一类图就沿用刚才选的画法，标成重画——服务端只做确定性的重画、不计次；
    // 要重新问模型才画得出来时回 409 redraw_needs_model，什么都没跑（会花钱的动作不许输入一停就自动触发）
    if (mode === "redraw" && result?.id) {
      form.append("prefer", result.id);
      form.append("redraw", "1");
    }
    try {
      const reply = file
        ? await upload.track(file.name, (options) => api.upload<FigureReply>("/tools/figures/auto", form, options))
        : await api.upload<FigureReply>("/tools/figures/auto", form);
      if (id !== seq.current) return;
      setResult(reply);
      setNeedValues({});
      setNeedsRedraw("");
    } catch (caught) {
      if (id !== seq.current || userCancelled(caught)) return;
      const code = caught instanceof ApiError ? String((caught.detail as { code?: unknown } | null)?.code || "") : "";
      if (code === "redraw_needs_model") setNeedsRedraw((caught as Error).message);
      else setError((caught as Error).message || "这次没画出来");
    } finally {
      if (id === seq.current) {
        setDrawn(snapshot);
        setBusy("");
        setTick((value) => value + 1);
      }
    }
  };

  // 改描述、换数据：停手 1.4 秒后自动重画（正在画时不叠请求，画完再核一次）。只做不问模型的重画，不计次；
  // 页面上还没有图（第一次没画出来）时不自动发，等客户点「出图」
  useEffect(() => {
    if (!drawn || busy || !result) return;
    if (drawn.text === text && drawn.file === file) return;
    if (!text.trim() && !file) return;
    const timer = window.setTimeout(() => void draw("redraw"), 1400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只盯输入快照与上一轮是否结束
  }, [text, file, drawn, busy, tick]);

  const switchTo = async (candidate: string, patch?: Record<string, string>, nextEngine?: ChartEngine, nextStyle?: string) => {
    if (!result) return;
    const id = ++seq.current;
    const label = result.candidates.find((item) => item.id === candidate)?.label ?? "";
    setBusy("alt");
    setSwitching(patch ? "" : label);
    try {
      const reply = await api.post<FigureReply>("/tools/figures/alternative", { payload: result.payload, candidate, patch, ...(nextEngine ? { engine: nextEngine } : {}), ...(nextStyle ? { style: nextStyle } : {}) });
      if (id !== seq.current) return;
      setResult(reply);
      setNeedValues({});
    } catch (caught) {
      if (id === seq.current) toast.error("这种画法没画出来", (caught as Error).message);
    } finally {
      if (id === seq.current) {
        setBusy("");
        setSwitching("");
      }
    }
  };

  const toCanvas = async () => {
    if (!result) return;
    setBusy("canvas");
    try {
      const doc = await api.post<{ id: string }>("/tools/figures/to-canvas", { payload: result.payload, candidate: result.id, title: result.title });
      navigate(`/diagrams/${encodeURIComponent(doc.id)}`);
    } catch (caught) {
      toast.error("没放进画布", (caught as Error).message);
      setBusy("");
    }
  };

  // 页面上的图是预览（服务端垫了浅色网格、限了分辨率、不盖水印）；下载一律向 export 要原图（盖水印，或扣一次无水印导出）
  const dataUrl = result?.image_base64 ? `data:image/png;base64,${result.image_base64}` : "";

  const exportAs = async (format: string) => {
    if (!result) return;
    setBusy("export");
    try {
      if (format === "pdf") {
        // PDF 用下载的 PNG（已经按导出处理过）在浏览器里包成单页
        const { blob } = await postForFile("/tools/figures/export", { payload: result.payload, candidate: result.id, format: "png" });
        saveFile(safeFilename(result.title, "pdf"), await pngDataUrlToPdfBlob(await blobToDataUrl(blob)), "application/pdf");
      } else {
        const { blob, filename } = await postForFile("/tools/figures/export", { payload: result.payload, candidate: result.id, format });
        saveFile(filename || safeFilename(result.title, format), blob, blob.type);
      }
    } catch (caught) {
      toast.error("没导出来", (caught as Error).message);
    } finally {
      setBusy("");
    }
  };

  const openAdvanced = () => {
    if (!result?.advanced) return;
    if (result.kind === "chart") writeHandoff(chartHandoff(result, dataUrl));
    if (result.kind === "framework") {
      const spec = result.payload.framework?.specs?.[result.choice];
      if (spec) writeHandoff({ tool: "frameworks", type: result.choice, spec, image: dataUrl, title: result.title });
    }
    if (result.kind === "er") writeHandoff({ tool: "er-designer", sql: String(result.payload.source?.text ?? "") });
    const text = String(result.payload.source?.text ?? "");
    if (result.kind === "design") {
      // 设计类图版：选好图版、这段话填进描述框；这里已经整理出一版的，那一版连同整理说明一起带过去，表单直接带出
      const kind = result.handoff?.kind || result.choice;
      writeHandoff({ tool: "design-boards", kind, text, spec: result.handoff?.spec, notes: result.handoff?.notes });
      navigate(`${result.advanced.route}?kind=${encodeURIComponent(kind)}`);
      return;
    }
    if (result.kind === "engineering") {
      // 工程与仿真图：选好种类，从这段话里读出的参数预填进表单，还缺的几项提示一下（在那边补上再算）
      const kind = result.handoff?.kind || result.choice.split(":")[0];
      writeHandoff({ tool: "engineering-figures", kind, text, params: result.handoff?.params, missing: result.handoff?.missing });
      navigate(`${result.advanced.route}?kind=${encodeURIComponent(kind)}`);
      return;
    }
    navigate(result.advanced.route);
  };

  const takeFile = (next: File | null | undefined) => {
    if (!next) return;
    if (next.size > 8 * 1024 * 1024) {
      toast.error("文件太大了", "8 MB 以内。");
      return;
    }
    setFile(next);
  };

  const formatItems: MoreMenuItem[] = (result?.formats ?? [])
    .filter((format) => FORMAT_LABELS[format])
    .map((format) => ({ key: format, label: FORMAT_LABELS[format].label, hint: FORMAT_LABELS[format].hint, onSelect: () => void exportAs(format) }));

  const needsFilled = (result?.needs ?? []).every((need) => (needValues[need.key] ?? "").trim());
  // 客户自己点了出图软件的统计图，就不再写"按专业"
  const byMajor = result?.kind !== "chart" || (result?.style?.engine_choice ?? "auto") === "auto";
  const styleLine = result?.style && (result.kind === "chart" || result.kind === "framework")
    ? `${result.kind === "chart" ? result.style.engine_label : "学术配色"}${result.style.major && byMajor ? `（按「${result.style.major}」专业）` : ""}`
    : "";

  return (
    <div className="space-y-5">
      {/* 输入：一个大框 + 上传 + 出图（拖文件进来也行） */}
      <Surface
        className={cn("relative overflow-hidden p-0 transition-[box-shadow,border-color] duration-200 focus-within:border-foreground/25 sm:p-0", dragging && "border-foreground/40 ring-4 ring-foreground/10")}
        onDragOver={(event) => {
          if (!Array.from(event.dataTransfer.types).includes("Files")) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          takeFile(event.dataTransfer.files?.[0]);
        }}
      >
        <label htmlFor="figure-input" className="sr-only">说说你要画什么</label>
        <Textarea
          id="figure-input"
          value={text}
          rows={5}
          autoFocus
          placeholder="说说你要画什么，或者把数据、表格、建表 SQL、正文里的一段话粘进来"
          className="max-h-[42vh] min-h-[148px] resize-none rounded-none border-0 bg-transparent px-5 pb-3 pt-5 text-body-lg leading-7 shadow-none focus-visible:ring-0 dark:bg-transparent sm:min-h-[164px] sm:px-6 sm:pt-6"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && ready && !drawing) {
              event.preventDefault();
              void draw("auto");
            }
          }}
        />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 border-t border-border/60 px-5 py-3 sm:px-6">
          <input ref={fileInput} type="file" accept={ACCEPT} className="hidden" onChange={(event) => { takeFile(event.target.files?.[0]); event.target.value = ""; }} />
          {file ? (
            <span className="inline-flex max-w-full items-center gap-2 rounded-lg bg-muted px-2.5 py-1 text-body-sm">
              <FileGlyph name={file.name} className="size-4" />
              <span className="min-w-0 truncate">{file.name}</span>
              <span className="shrink-0 text-muted-foreground">{fileSize(file.size)}</span>
              <button type="button" aria-label="去掉这个文件" className="-mr-1 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground" onClick={() => setFile(null)}>
                <X className="size-3.5" />
              </button>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <TextButton onClick={() => fileInput.current?.click()}>
                <Paperclip />
                上传文件
              </TextButton>
              <InfoTip text="Excel / CSV（数据）、SQL（建表脚本）、Word / TXT（正文段落）都行，也可以直接拖进这个框。统计图只画你给的真实数据，不编数。" />
            </span>
          )}
          <span className="ml-auto hidden text-caption text-muted-foreground/80 sm:inline" data-no-convert>Ctrl + Enter</span>
          <Button variant={result ? "outline" : "default"} loading={drawing && busy !== "alt"} disabled={!ready || drawing} onClick={() => void draw("auto")} className="press max-sm:ml-auto">
            <WandSparkles />
            {result ? "重新出图" : "出图"}
            <PayTag product="figures" />
          </Button>
        </div>
        {dragging && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-card/85 backdrop-blur-[2px] animate-in fade-in duration-150">
            <span className="inline-flex items-center gap-2 text-body-lg font-medium text-foreground">
              <Upload className="size-4 text-success" />
              松手就上传
            </span>
          </div>
        )}
      </Surface>

      {seedNote && (
        <p className="view-enter flex items-start gap-2 text-body-sm leading-5 text-muted-foreground">
          <Cog className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
          <span className="min-w-0">{seedNote}</span>
        </p>
      )}

      {/* 示例：按账号专业换，点一下填进输入框（各类图自己的页面在左栏和首页的「按图型新建」里） */}
      <div className="flex flex-wrap items-center gap-2">
        {(examples.data?.items?.length ?? 0) > 0 && (
          <>
          <span className="inline-flex items-center gap-1 pr-1 text-body-sm text-muted-foreground">
            试试
            <InfoTip
              text={examples.data?.major
                ? `按你的专业（${examples.data.major}）挑的几个例子。例子里的数是示例数据，换成你自己的再放进论文。`
                : "还没填专业：在「我的」里填上，例子会换成你专业常用的图。例子里的数是示例数据，换成你自己的再放进论文。"}
            />
          </span>
          {examples.data!.items.map((item, index) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setText(item.text);
                setFile(null);
                document.getElementById("figure-input")?.focus();
              }}
              style={{ animationDelay: `${index * 35}ms` }}
              className={cn(
                // 和单元对话里的建议胶囊同一套：冒出来轻浮、按下去轻缩
                "bubble-in press rounded-full border border-border bg-card px-3 py-1 text-body-sm leading-6 text-foreground/85",
                "hover:border-foreground/30 hover:bg-accent hover:text-foreground",
                "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                text === item.text && "border-foreground/60 text-foreground",
              )}
            >
              {item.label}
            </button>
          ))}
          </>
        )}
      </div>

      {/* 结果：左图右动作（窄屏上下排）。还没出图时这块地方给页面自己用（idle） */}
      {!result && !drawing && !error ? idle : (
      <Surface className="min-h-[340px]" aria-busy={drawing || undefined}>
        {drawing && (
          <div className={cn("space-y-3", result ? "mb-5" : "mb-6")}>
            <UploadProgress upload={upload} processingLabel="已上传，正在出图…" />
            <DrawingProgress redraw={busy === "redraw"} switching={switching} />
          </div>
        )}

        {!result && drawing && <PaperSkeleton />}

        {!drawing && error && !result && (
          <Notice
            icon={<CircleAlert className="size-5" />}
            actions={<Button onClick={() => void draw("auto")}><RefreshCw />再试一次</Button>}
          >
            <p>{error}</p>
          </Notice>
        )}

        {result && (
          <div className={cn("transition-opacity duration-300", drawing && "pointer-events-none opacity-50")}>
            <div className="mb-3 flex justify-end">
              <TextButton onClick={startOver} disabled={Boolean(busy)}>
                <RotateCcw />
                新画一张
              </TextButton>
            </div>
            {needsRedraw && !drawing && !error && (
              <p className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-muted px-4 py-2.5 text-body-sm text-muted-foreground">
                <CircleAlert className="size-4 shrink-0" />
                <span className="min-w-0 flex-1">{needsRedraw}</span>
                <Button size="sm" variant="outline" onClick={() => void draw("auto")}><RefreshCw />重新出图</Button>
              </p>
            )}
            {error && !drawing && (
              <p className="mb-4 flex items-center gap-2 rounded-xl bg-destructive/5 px-4 py-2.5 text-body-sm text-destructive ring-1 ring-destructive/20">
                <CircleAlert className="size-4 shrink-0" />
                {`刚才那次没画出来：${error}`}
              </p>
            )}
            <ResultView
              result={result}
              dataUrl={dataUrl}
              busy={busy}
              styleLine={styleLine}
              formatItems={formatItems}
              needValues={needValues}
              needsFilled={needsFilled}
              onNeed={(key, value) => setNeedValues((prev) => ({ ...prev, [key]: value }))}
              onFillNeeds={() => void switchTo(result.id, needValues)}
              onSwitch={(candidate) => void switchTo(candidate)}
              engine={engine}
              onEngine={(next) => {
                setEngine(next);
                void switchTo(result.id, undefined, next);
              }}
              onStyle={(next) => void switchTo(result.id, undefined, undefined, next)}
              onCanvas={() => void toCanvas()}
              onDownload={() => void exportAs("png")}
              onAdvanced={openAdvanced}
              onUpload={() => fileInput.current?.click()}
              onRetry={() => void draw("auto")}
            />
          </div>
        )}
      </Surface>
      )}
    </div>
  );
}

function ResultView({
  result, dataUrl, busy, styleLine, formatItems, needValues, needsFilled,
  onNeed, onFillNeeds, onSwitch, engine, onEngine, onStyle, onCanvas, onDownload, onAdvanced, onUpload, onRetry,
}: {
  result: FigureReply;
  dataUrl: string;
  busy: string;
  styleLine: string;
  formatItems: MoreMenuItem[];
  needValues: Record<string, string>;
  needsFilled: boolean;
  onNeed: (key: string, value: string) => void;
  onFillNeeds: () => void;
  onSwitch: (candidate: string) => void;
  engine: ChartEngine;
  onEngine: (next: ChartEngine) => void;
  onStyle: (next: string) => void;
  onCanvas: () => void;
  onDownload: () => void;
  onAdvanced: () => void;
  onUpload: () => void;
  onRetry: () => void;
}) {
  // 设计类图版、工程与仿真图各有专门页面：画不出来、还缺参数时都能带着这一版过去接着填
  const ownPage = (result.kind === "design" || result.kind === "engineering") && result.advanced;
  // 工程图读出了哪些参数（说明的第一条）：缺参数、带去专门页面时摆出来，客户一眼核对
  const readNotes = ownPage ? result.notes : [];

  // 画不出来但不是出错：缺数据、模型这会儿连不上、条目还差——告诉学生下一步
  if (result.blocked) {
    const action = result.blocked.action;
    return (
      <Notice
        icon={action === "data" ? <ChartColumn className="size-5" strokeWidth={1.75} />
          : result.kind === "design" ? <LayoutTemplate className="size-5" strokeWidth={1.75} />
          : result.kind === "engineering" ? <Ruler className="size-5" strokeWidth={1.75} /> : <CircleAlert className="size-5" />}
        actions={
          action === "data" ? (
            <Button onClick={onUpload}><Upload />上传数据</Button>
          ) : action === "advanced" && result.advanced ? (
            <Button onClick={onAdvanced}>{ownPage ? `去${result.advanced.label}` : "去补全条目"}<ChevronRight /></Button>
          ) : (
            <>
              <Button variant="outline" onClick={onRetry}><RefreshCw />再试一次</Button>
              {ownPage && <TextButton onClick={onAdvanced}>{`去${result.advanced!.label}`}<ChevronRight /></TextButton>}
            </>
          )
        }
      >
        <p className="text-body-sm text-muted-foreground">{`${result.kind_label}${result.label && result.label !== result.kind_label ? ` · ${result.label}` : ""}`}</p>
        <p className="mt-1">{result.blocked.message}</p>
        {readNotes.length > 0 && <NoteList notes={readNotes} className="mt-3 text-left" />}
      </Notice>
    );
  }

  // 统计图缺单位 / 时期、工程图缺跨度荷载这类简单参数：只问这几句（只有学生知道），填完就画
  if (result.needs.length > 0) {
    const engineering = result.kind === "engineering";
    return (
      <div className="view-enter mx-auto max-w-xl space-y-5 py-4">
        <div className="space-y-1.5 text-center">
          <p className="text-body-sm text-muted-foreground">{`${result.kind_label} · ${result.label}`}</p>
          <p className="flex items-center justify-center gap-1.5 text-title font-medium">
            还差一点就能出图
            <InfoTip
              text={engineering
                ? "工程图只按你给的参数算：跨度、荷载、截面这些只有你知道，系统不替你填、也不拿示例的数顶替。填好就按参数真算出图，图上的数都来自计算。"
                : "统计图只画你给的真实数据：数的单位只有你知道，系统不替你填；填好会写进图的纵轴标目与图下来源说明。"}
            />
          </p>
        </div>
        {readNotes.length > 0 && <NoteList notes={readNotes} />}
        <div className="grid gap-3 sm:grid-cols-2">
          {result.needs.map((need) => (
            <label key={need.key} className="space-y-1.5">
              <span className="block text-body-sm text-muted-foreground">{need.label}</span>
              <Input value={needValues[need.key] ?? ""} placeholder={need.placeholder} className="rounded-xl" onChange={(event) => onNeed(need.key, event.target.value)} />
            </label>
          ))}
        </div>
        <ActionBar primary={<Button className="press" disabled={!needsFilled || Boolean(busy)} onClick={onFillNeeds}><WandSparkles />出图</Button>}>
          {ownPage && (
            <span className="inline-flex items-center gap-1.5">
              <TextButton onClick={onAdvanced}>{`去${result.advanced!.label}填`}<ChevronRight /></TextButton>
              <InfoTip text="在专门页面里按表填全部参数（截面、材料、支座……都能改），已经读出的会先填好。" />
            </span>
          )}
        </ActionBar>
      </div>
    );
  }

  const options = [{ value: result.id, label: result.label }, ...result.candidates.map((item) => ({ value: item.id, label: item.label }))];
  return (
    <div className="view-enter grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-8">
      {/* 图：白纸上，深色模式也是白底（论文里就是白底） */}
      <figure className="min-w-0">
        <div className="flex min-h-[260px] items-center justify-center rounded-xl bg-white p-3 ring-1 ring-black/[0.06] sm:p-5 dark:ring-white/10">
          {dataUrl ? (
            // 换一种画法时新图轻轻浮上来（同一种画法重画不闪）
            <img key={result.id} src={dataUrl} alt={result.title} className="bubble-in max-h-[64vh] w-auto max-w-full object-contain" />
          ) : (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-body-sm text-neutral-500">
              <KindIcon kind={result.kind} className="size-6" />
              这台服务器暂时画不出预览图，点「在画布里改」能看到并编辑这张图
            </div>
          )}
        </div>
        {/* 统计图、框架图、设计类图版的图名已经画在图里；结构图、E-R 图、工程图的图里不写图名，这里写一行（放进论文时就是图题） */}
        {(result.kind === "structure" || result.kind === "er" || result.kind === "mech" || result.kind === "engineering") && (
          <figcaption className="mt-3 px-2 text-center text-body-sm leading-5 text-muted-foreground">{result.title}</figcaption>
        )}
        {/* 画图结果旁一行法定标识（结果块一个，不逐张加） */}
        <div className="mt-2 flex justify-end px-1">
          <GeneratedLabel />
        </div>
      </figure>

      <div className="flex min-w-0 flex-col gap-5">
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-body-sm text-muted-foreground">
            <KindIcon kind={result.kind} className="size-4" />
            {`${result.kind_label} · 系统选的`}
            <InfoTip text={reasonText(result)} />
          </p>
          <h2 className="text-title font-semibold leading-6 tracking-tight">{result.label}</h2>
        </div>

        {options.length > 1 && (
          <div className="space-y-2">
            <p className="flex items-center gap-1 text-body-sm text-muted-foreground">
              换一种画法
              <InfoTip text="同样适合这份内容的几种画法；换了不会改你的数据和内容。" />
            </p>
            <Segmented
              ariaLabel="换一种画法"
              value={result.id}
              options={options}
              disabled={Boolean(busy)}
              onChange={(value) => value !== result.id && onSwitch(value)}
            />
          </div>
        )}

        {/* 出图软件：只有统计图有（框架图、结构图不套工具样式）；换了就按同一份数据重画，不扣免费次数 */}
        <ChartEngineSelect kind={result.kind} value={engine} onChange={onEngine} disabled={Boolean(busy)} />

        {/* 出图风格：画布出的结构图 / 概念图有（彩色的几种 + 黑白线稿）；换了只按同一份结构重画，不扣免费次数 */}
        <CanvasStylePicker info={result.canvas_style} onChange={onStyle} disabled={Boolean(busy)} />

        {(styleLine || result.source_note) && (
          <div className="space-y-1.5">
            {styleLine && (
              <SummaryRow label="风格" info={result.kind === "chart" ? "出图软件默认按你的专业自动定（和全文里的统计图同一套），也可以在上面自己选；配色按专业，字号线宽按正文版心。" : "配色按你的专业自动定（和全文里的图同一套），字号线宽按正文版心，不用挑。"}>
                {styleLine}
              </SummaryRow>
            )}
            {result.source_note && (
              <SummaryRow label="来源" info="统计图只画你给的数；图下的数据来源请按实际出处写进正文（如：公司年报 2019—2023；问卷调查 N=312）。">
                {result.source_note}
              </SummaryRow>
            )}
          </div>
        )}

        <ActionBar
          primary={
            dataUrl ? (
              <Button className="press" loading={busy === "export"} onClick={onDownload}>
                <Download />
                下载 PNG
              </Button>
            ) : undefined
          }
        >
          {dataUrl && formatItems.length > 0 && (
            <MoreMenu items={formatItems} label="更多格式" align="start" className="h-9 w-auto gap-1 rounded-xl px-3 text-body-sm data-[popup-open]:bg-accent">
              更多格式
              <ChevronDown className="size-3.5" />
            </MoreMenu>
          )}
        </ActionBar>

        <div className="flex flex-col items-start gap-3.5">
          {result.canvas && (
            <span className="inline-flex items-center gap-1.5">
              <TextButton tone="default" loading={busy === "canvas"} disabled={Boolean(busy)} onClick={onCanvas}>
                <PenTool />
                在画布里改
              </TextButton>
              <InfoTip text="送进绘图工作台：结构图、E-R 图、设计类图版的每个框都能拖、能改字；统计图、框架图、工程图作为一张图放进去，可以加注、拼图。改好的图存在「我的图」里。" />
            </span>
          )}
          {result.advanced && (
            <TextButton onClick={onAdvanced}>
              {`精细调整（${result.advanced.label}）`}
              <ChevronRight />
            </TextButton>
          )}
        </div>

        {result.notes.length > 0 && (
          // 机械、工程图的说明（按你给的参数、关键结果）和设计类图版的待调研原因要一眼看到：默认展开
          <Disclosure label={`说明（${result.notes.length}）`} defaultOpen={["mech", "engineering", "design"].includes(result.kind) || result.notes.length === 1}>
            <NoteList notes={result.notes} />
          </Disclosure>
        )}
      </div>
    </div>
  );
}

function NoteList({ notes, className }: { notes: string[]; className?: string }) {
  return (
    <ul className={cn("space-y-1.5 text-body-sm leading-5 text-muted-foreground", className)}>
      {notes.map((note) => (
        <li key={note} className="flex gap-2">
          <span aria-hidden className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground/60" />
          <span className="min-w-0 break-words">{note}</span>
        </li>
      ))}
    </ul>
  );
}
