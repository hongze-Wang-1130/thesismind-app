import { useMutation, useQuery } from "@tanstack/react-query";
import { Table2, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { api, userCancelled } from "@/lib/api";
import { useUploadProgress } from "@/lib/useUpload";
import { LoadError } from "@/components/ui/load-error";
import { type PaletteStyle } from "@/features/draw/PaletteSwatches";
import { readLocale } from "@/lib/locale";
import { Disclosure } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LongWait } from "@/components/ui/long-wait";
import { UploadProgress } from "@/components/ui/upload-progress";
import { TextButton } from "@/components/ui/text-button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { InfoTip } from "@/components/ui/infotip";
import { GeneratedLabel } from "@/components/GeneratedLabel";
import { FigureResultActions } from "@/features/draw/FigureResultActions";
import { takeHandoff } from "@/features/draw/figureHandoff";
import { CHART_ENGINES, ENGINE_INFO_WITH_PALETTE, isChartEngine, useRememberedChartEngine } from "@/components/ChartEngineSelect";
import { useDrawCatalog } from "@/lib/drawCatalog";
import {
  FigureWorkbench, KindField, KindGallery, OptionChips, PreviewStage, StyleRow, WorkbenchAction, WorkbenchAsk, WorkbenchStyle, scrollToPreview,
} from "@/features/draw/workbench/FigureWorkbench";

/** 科研统计图：一条线三步——给数据（粘一段话 / 一张表 / 上传）→ 系统分析并出图 → 不满意再换图型、换配色、改数据。
 *
 * 版式是六类图共用的骨架（2026-12-06，features/draw/workbench/FigureWorkbench.tsx）：左栏「要画什么」（贴数据 / 上传 /
 * 手工填表，读好的数在下面的「数据表」里改）→「样式」（图型、配色、出图软件，同一种控件）→「生成」；右栏是固定大小的预览，
 * 没出图时是这种图型在这套配色、这个出图软件下的示例，换哪一项示例都跟着换，点一下看大图。
 * 以前是上中下三张卡（贴数据的大框 → 图型 / 十几枚色板 / 出图软件下拉 → 很大的示例图），和流程图那一页完全两套版式。
 * 示例数据只用于预览，正式出图的数值必须来自客户自己。
 *
 * 图库里摆哪些、怎么分组、组的顺序跟绘图工具总目录走（2026-11-13，lib/drawCatalog.ts）：和首页新建区「统计图」一类同名同序；
 * 地址带 ?type=<图型>（首页 / 大类页点了某一种过来）就选好它并锁定，贴数据时只读数据、不换图型。 */

type Mode = "table" | "points" | "samples" | "json";
type CatalogItem = { id: string; name: string; guidance: string; mode: Mode; group: string; example?: string };
type StyleItem = { id: string; name: string; hint: string };
type Column = { name: string; field: string; unit: string; period: string };
type Proposal = {
  type: string; title: string; x_label: string; y_label: string; period: string; source_note: string;
  category_column: number | null; categories: string[];
  series: Array<{ column: number; name: string; field: string; unit: string; period: string; data: Array<number | null> }>;
  model_used: boolean;
};

const GROUP_ORDER = ["比较", "趋势", "构成", "关系", "分布与差异", "实证", "经管与财务", "医学与诊断", "理工", "进度与时间", "其他"];

const blankColumn = (name: string): Column => ({ name, field: name, unit: "", period: "" });

function parseNumber(cell: string): number | null {
  const text = cell.replace(/[,，%\s]/g, "");
  if (!text) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** 粘进来的是表格还是一段话：每行分隔符数量一致、且多数格是数字，才算表格 */
function looksLikeTable(text: string): boolean {
  const lines = text.replace(/\r/g, "").split("\n").filter((line) => line.trim());
  if (lines.length < 2) return false;
  const counts = lines.map((line) => (line.includes("\t") ? line.split("\t").length : line.split(/[,，;；]/).length));
  if (counts.some((count) => count < 2) || new Set(counts).size > 2) return false;
  const cells = lines.slice(1).flatMap((line) => (line.includes("\t") ? line.split("\t") : line.split(/[,，;；]/)).slice(1));
  const numeric = cells.filter((cell) => parseNumber(cell.trim()) !== null).length;
  return numeric >= Math.max(2, cells.length * 0.5);
}

/** 「用示例试一试」：图库那份虚构示例 → 编辑器里的表。形状和这种图的编辑器对得上（类别 × 系列、X–Y 点、各组观测）就填成表格；
 *  带误差、显著性、多轴这类表格装不下的，整份按 JSON 摆进编辑器，照样能改。来源一律写明是虚构示例；示例里本来不带单位的
 *  （相关系数、OR 这类无量纲的）补一个“—”，过得了“每个系列都要写单位”的闸门。 */
const SAMPLE_SOURCE = "示例数据（虚构，仅供体验）";
const PLAIN_KEYS = new Set(["type", "title", "x_label", "y_label", "period", "source_note", "categories", "series"]);
const PLAIN_SERIES_KEYS = new Set(["name", "field", "unit", "data", "period"]);
type SampleSeries = { name?: unknown; field?: unknown; unit?: unknown; period?: unknown; data?: unknown };
type SampleFill =
  | { kind: "table"; columns: Column[]; rows: string[][] }
  | { kind: "json"; json: string };

const isNum = (value: unknown) => value === null || (typeof value === "number" && Number.isFinite(value));
const cellOf = (value: unknown) => (value === null || value === undefined ? "" : String(value));
const unitOf = (value: unknown) => String(value ?? "").trim() || "—";

/** "广告投入（万元）" → 名字 + 单位 */
function splitLabel(label: string, fallback: string): Column {
  const match = /^(.*?)[（(]([^）)]*)[）)]\s*$/.exec(label.trim());
  const name = (match ? match[1] : label).trim() || fallback;
  return { name, field: name, unit: (match?.[2] ?? "").trim() || "—", period: "" };
}

function sampleFill(sample: Record<string, unknown>, mode: Mode): SampleFill {
  const series = (Array.isArray(sample.series) ? sample.series : []) as SampleSeries[];
  const categories = Array.isArray(sample.categories) ? (sample.categories as unknown[]) : [];
  const plain = Object.keys(sample).every((key) => PLAIN_KEYS.has(key))
    && series.length > 0
    && series.every((item) => item && typeof item === "object" && Object.keys(item).every((key) => PLAIN_SERIES_KEYS.has(key)) && Array.isArray(item.data));
  const column = (item: SampleSeries, index: number): Column => {
    const name = String(item.name ?? "").trim() || `系列 ${index + 1}`;
    return { name, field: String(item.field ?? "").trim() || name, unit: unitOf(item.unit), period: String(item.period ?? "") };
  };
  const data = (item: SampleSeries) => item.data as unknown[];
  if (plain && mode === "table" && categories.length && series.every((item) => data(item).length === categories.length && data(item).every(isNum))) {
    return { kind: "table", columns: series.map(column), rows: categories.map((cat, r) => [String(cat), ...series.map((item) => cellOf(data(item)[r]))]) };
  }
  if (plain && mode === "points" && !categories.length && series.length === 1
    && data(series[0]).every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every(isNum))) {
    const y = column(series[0], 0);
    const xLabel = String(sample.x_label ?? "");
    return { kind: "table", columns: [splitLabel(xLabel, "X"), y], rows: (data(series[0]) as unknown[][]).map((pair) => [cellOf(pair[0]), cellOf(pair[1])]) };
  }
  if (plain && mode === "samples" && !categories.length && series.every((item) => data(item).every(isNum))) {
    const depth = Math.max(...series.map((item) => data(item).length));
    return { kind: "table", columns: series.map(column), rows: Array.from({ length: depth }, (_, r) => series.map((item) => cellOf(data(item)[r]))) };
  }
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(sample)) {
    if (["type", "title", "x_label", "y_label", "period", "source_note"].includes(key)) continue;
    rest[key] = key === "series"
      ? series.map((item) => ({ ...item, field: String(item.field ?? "").trim() || item.name, unit: unitOf(item.unit) }))
      : value;
  }
  return { kind: "json", json: JSON.stringify(rest, null, 1) };
}

export function ScienceChartTool() {
  const [searchParams] = useSearchParams();
  const wantedType = searchParams.get("type") || "";
  const drawCatalog = useDrawCatalog();
  const gallery = useQuery({
    queryKey: ["science-chart-gallery"],
    queryFn: () => api.get<{ items: CatalogItem[]; styles: StyleItem[]; has_sample?: string[] }>("/tools/science-charts/gallery"),
    staleTime: 10 * 60 * 1000,
  });
  const items = gallery.data?.items ?? [];
  const styles = gallery.data?.styles ?? [];
  const [type, setType] = useState(() => wantedType || "bar");
  // 客户先在图库里点过图型（或从新建图点了某一种过来）→ 锁定：之后贴数据只读数据、不换图型；没点过就由系统挑
  const [typeLocked, setTypeLocked] = useState(Boolean(wantedType));
  // 地址里点名的图型：图库到了再核一遍，认不出就回到默认、交给系统挑
  useEffect(() => {
    if (!wantedType || !items.length) return;
    if (items.some((item) => item.id === wantedType)) {
      setType(wantedType);
      setTypeLocked(true);
    } else {
      setType("bar");
      setTypeLocked(false);
    }
  }, [wantedType, items]);
  const [style, setStyle] = useState("academic");
  // 出图软件：这台浏览器上次选的（和「画图」共用）；drawnBy 是服务端说的刚画那张实际是谁画的
  const [engine, setEngine] = useRememberedChartEngine();
  const [drawnBy, setDrawnBy] = useState("");
  const current = items.find((item) => item.id === type);
  const mode: Mode = current?.mode ?? "table";
  // 图库：总目录里「统计图」一类的那些（同一种图在别的工具里画得更好的，总目录只留那一处），组顺序照总目录；总目录没取到就照旧全摆
  const chartsCategory = drawCatalog.data?.categories.find((category) => category.id === "charts");
  const listed = useMemo(() => {
    const ids = drawCatalog.data?.items.filter((item) => item.category === "charts").map((item) => item.id.replace(/^chart:/, ""));
    return ids ? new Set(ids) : null;
  }, [drawCatalog.data]);
  const galleryItems = useMemo(() => (listed ? items.filter((item) => listed.has(item.id)) : items), [items, listed]);
  const groups = useMemo(
    () => (chartsCategory?.subs ?? GROUP_ORDER).filter((name) => galleryItems.some((item) => item.group === name)),
    [galleryItems, chartsCategory],
  );
  const [editorOpen, setEditorOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  // ---- 数据 ----
  const [title, setTitle] = useState("");
  const [xLabel, setXLabel] = useState("");
  const [yLabel, setYLabel] = useState("");
  const [sourceNote, setSourceNote] = useState("");
  const [period, setPeriod] = useState("");
  const [columns, setColumns] = useState<Column[]>([blankColumn("系列 1")]);
  const [rows, setRows] = useState<string[][]>([["", ""], ["", ""], ["", ""]]);
  const [json, setJson] = useState("");
  const [image, setImage] = useState<{ dataUrl: string; title: string } | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [hasData, setHasData] = useState(false);
  // 「用示例试一试」：sampled 表示编辑器里现在是虚构示例；rawJson 表示这份示例表格装不下、按 JSON 摆着
  const [sampled, setSampled] = useState(false);
  const [rawJson, setRawJson] = useState(false);
  const jsonMode = mode === "json" || rawJson;

  const [lastMode, setLastMode] = useState<Mode>("table");
  useEffect(() => {
    if (mode === lastMode) return;
    setLastMode(mode);
    setRawJson(false);
    setImage(null);
    if (mode === "points") {
      setColumns([blankColumn("X"), blankColumn("Y")]);
      setRows([["", ""], ["", ""], ["", ""]]);
    } else if (mode === "samples") {
      setColumns([blankColumn("组 1"), blankColumn("组 2")]);
      setRows([["", ""], ["", ""], ["", ""], ["", ""]]);
    } else if (mode === "table") {
      setColumns([blankColumn("系列 1")]);
      setRows([["", ""], ["", ""], ["", ""]]);
    }
  }, [mode, lastMode]);

  const hasCategoryColumn = mode === "table";
  const width = columns.length + (hasCategoryColumn ? 1 : 0);
  const normalizedRows = useMemo(() => rows.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? "")), [rows, width]);
  const setCell = (r: number, c: number, value: string) => setRows((prev) => prev.map((row, i) => (i === r ? Object.assign([...Array.from({ length: width }, (_, k) => row[k] ?? "")], { [c]: value }) : row)));
  const addRow = () => setRows((prev) => [...prev, Array.from({ length: width }, () => "")]);
  const removeRow = (r: number) => setRows((prev) => prev.filter((_, i) => i !== r));
  const addColumn = () => setColumns((prev) => [...prev, blankColumn(mode === "samples" ? `组 ${prev.length + 1}` : `系列 ${prev.length + 1}`)]);
  const removeColumn = (c: number) => {
    setColumns((prev) => prev.filter((_, i) => i !== c));
    const cellIndex = c + (hasCategoryColumn ? 1 : 0);
    setRows((prev) => prev.map((row) => row.filter((_, i) => i !== cellIndex)));
  };
  const setColumnMeta = (c: number, patch: Partial<Column>) => setColumns((prev) => prev.map((col, i) => (i === c ? { ...col, ...patch } : col)));

  const buildSpec = (): Record<string, unknown> => {
    const base: Record<string, unknown> = { source_note: sourceNote.trim() };
    if (title.trim()) base.title = title.trim();
    if (xLabel.trim()) base.x_label = xLabel.trim();
    if (yLabel.trim()) base.y_label = yLabel.trim();
    if (period.trim()) base.period = period.trim();
    if (jsonMode) {
      let parsed: Record<string, unknown> = {};
      try {
        parsed = json.trim() ? (JSON.parse(json) as Record<string, unknown>) : {};
      } catch {
        throw new Error("JSON 不合法，请检查引号与逗号");
      }
      return { ...base, ...parsed, source_note: (parsed.source_note as string) || base.source_note };
    }
    const kept = normalizedRows.filter((row) => row.some((cell) => cell.trim()));
    const meta = (col: Column) => ({ name: col.name.trim() || col.field.trim(), field: col.field.trim() || col.name.trim(), unit: col.unit.trim(), period: col.period.trim() || undefined });
    if (mode === "table") {
      base.categories = kept.map((row) => row[0].trim());
      base.series = columns.map((col, c) => ({ ...meta(col), data: kept.map((row) => parseNumber(row[c + 1])) }));
    } else if (mode === "points") {
      const [xCol, yCol] = [columns[0], columns[1] ?? columns[0]];
      base.series = [{ ...meta(yCol), name: yCol.name.trim() || "观测", data: kept.map((row) => [parseNumber(row[0]), parseNumber(row[1])]).filter((pair) => pair[0] !== null && pair[1] !== null) }];
      if (!xLabel.trim() && xCol.name.trim()) base.x_label = xCol.name.trim() + (xCol.unit.trim() ? `（${xCol.unit.trim()}）` : "");
      if (!yLabel.trim() && yCol.name.trim()) base.y_label = yCol.name.trim() + (yCol.unit.trim() ? `（${yCol.unit.trim()}）` : "");
    } else {
      base.series = columns.map((col, c) => ({ ...meta(col), data: kept.map((row) => parseNumber(row[c])).filter((value) => value !== null) }));
    }
    return base;
  };

  // 出图、下载、放进画布同一份请求体（下载以前没带出图软件，下下来的不是页面上那张，对账 P1-19）
  const requestBody = (spec: Record<string, unknown>) => ({ type, spec, style, engine, title: title || current?.name });
  // 刚画出来的那张是按哪份请求画的：同一份就不再画一遍（换配色回填、展开编辑器、回填后又触发自动重画，以前都会多画一次）
  const lastRendered = useRef("");
  const run = (path: "render" | "to-canvas") => {
    let spec: Record<string, unknown>;
    try {
      spec = buildSpec();
    } catch (error) {
      toast.error("数据还没填好", (error as Error).message);
      return null;
    }
    const body = requestBody(spec);
    return api.post<{ image_base64: string; title: string; id?: string; engine_label?: string }>(`/tools/science-charts/${path}`, body)
      .then((reply) => {
        if (path === "render") lastRendered.current = JSON.stringify(body);
        return reply;
      });
  };
  const render = useMutation({
    mutationFn: async () => {
      const request = run("render");
      if (!request) throw new Error("__skip__");
      return request;
    },
    onSuccess: (reply) => {
      setImage({ dataUrl: `data:image/png;base64,${reply.image_base64}`, title: reply.title });
      setDrawnBy(reply.engine_label ?? "");
    },
    onError: (error: Error) => {
      if (error.message !== "__skip__") toast.error("这张图还画不出来", error.message);
    },
  });

  // 换皮肤 / 换图型 / 回填数据之后自动重画
  const [pendingRender, setPendingRender] = useState(false);
  useEffect(() => {
    if (!pendingRender) return;
    setPendingRender(false);
    render.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在回填完成的那一帧触发
  }, [pendingRender, columns, rows, style, type]);

  // 一边填一边出图：编辑器里改了数据、来源、单位…，齐了就 900ms 后自动重画（出错只在图下轻声说，不弹提示）
  const [liveError, setLiveError] = useState("");
  const liveKey = JSON.stringify([columns, rows, title, xLabel, yLabel, sourceNote, period, json, type, style]);
  const liveReady = useRef(false);
  useEffect(() => {
    if (!hasData || !editorOpen) return;
    if (!liveReady.current) {
      liveReady.current = true;
      return;
    }
    const timer = window.setTimeout(async () => {
      let spec: Record<string, unknown>;
      try {
        spec = buildSpec();
      } catch (error) {
        setLiveError((error as Error).message);
        return;
      }
      if (!String(spec.source_note || "").trim()) return;
      const body = requestBody(spec);
      const key = JSON.stringify(body);
      if (key === lastRendered.current) {
        setLiveError("");
        return;
      }
      try {
        // 本机按你的数重画，不计次（对账 P0-5）
        const reply = await api.post<{ image_base64: string; title: string; engine_label?: string }>("/tools/science-charts/render", body);
        lastRendered.current = key;
        setImage({ dataUrl: `data:image/png;base64,${reply.image_base64}`, title: reply.title });
        setDrawnBy(reply.engine_label ?? "");
        setLiveError("");
      } catch (error) {
        const message = (error as Error).message || "";
        setLiveError(message.includes("缺少") || message.includes("必填") ? "填齐后自动出图" : message);
      }
    }, 900);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只盯数据快照
  }, [liveKey, hasData, editorOpen]);

  const missing = useMemo(() => {
    const list: string[] = [];
    if (!sourceNote.trim()) list.push("数据来源");
    if (!jsonMode && columns.some((col) => !col.unit.trim())) list.push("单位");
    // 数据时期选填（2026-11-28 用户：“又不是所有的图都是和年份有关系的”）：不填也能出图，填了写进图注
    return list;
  }, [sourceNote, columns, period, jsonMode]);

  /** 用示例试一试：点了才按图型取那一份虚构示例（图库里不带，海外站从国内打开图库要快），填进编辑器（来源写明虚构），
   *  本机重画——不问模型、不计次。取的时候按钮转圈；连点或取的途中换了图型，只认最后一次 */
  const [sampleLoading, setSampleLoading] = useState(false);
  const sampleSeq = useRef(0);
  const sampleCache = useRef(new Map<string, Record<string, unknown>>());
  const typeRef = useRef(type);
  useEffect(() => {
    typeRef.current = type;
  }, [type]);
  const loadSample = async (kind: string) => {
    const item = items.find((entry) => entry.id === kind);
    if (!item) return;
    const seq = ++sampleSeq.current;
    let sample = sampleCache.current.get(kind);
    if (!sample) {
      setSampleLoading(true);
      try {
        sample = (await api.get<{ sample: Record<string, unknown> }>(`/tools/science-charts/sample/${encodeURIComponent(kind)}`)).sample;
        sampleCache.current.set(kind, sample);
      } catch (error) {
        if (seq === sampleSeq.current) toast.error("示例没取到", (error as Error).message || "请稍后再试，或直接把你的数据贴进来。");
        return;
      } finally {
        if (seq === sampleSeq.current) setSampleLoading(false);
      }
    }
    if (seq !== sampleSeq.current || kind !== typeRef.current) return;
    if (!sample || !Object.keys(sample).length) {
      toast.error("这种图暂时没有示例", "把你的数据贴进来就能出图。");
      return;
    }
    const fill = sampleFill(sample, item.mode);
    setLastMode(item.mode);
    setTitle(String(sample.title ?? ""));
    setXLabel(String(sample.x_label ?? ""));
    setYLabel(String(sample.y_label ?? ""));
    setPeriod(String(sample.period ?? ""));
    setSourceNote(SAMPLE_SOURCE);
    if (fill.kind === "table") {
      setRawJson(false);
      setColumns(fill.columns);
      setRows(fill.rows);
    } else {
      setRawJson(item.mode !== "json");
      setJson(fill.json);
    }
    setSampled(true);
    setHasData(true);
    setEditorOpen(true);
    setPendingRender(true);
    scrollToPreview();
  };
  // 看示例时在图库里换了图型：跟着换成那种图型的示例（不然表里还是上一种的数，画不出来）
  const sampledType = useRef("");
  useEffect(() => {
    if (!sampled) {
      sampledType.current = "";
      return;
    }
    if (!sampledType.current) {
      sampledType.current = type;
      return;
    }
    if (sampledType.current === type) return;
    sampledType.current = type;
    void loadSample(type);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在看示例时换图型触发
  }, [type, sampled]);

  const applyProposal = (header: string[], dataRows: string[][], proposal: Proposal, dropped = 0) => {
    const item = items.find((entry) => entry.id === proposal.type);
    if (!item || item.mode !== "table") {
      toast.error("这张表的形态系统还认不准", "点「改数据」手工填一下。");
      setEditorOpen(true);
      return;
    }
    if (!typeLocked) setType(proposal.type);
    setLastMode("table");
    setRawJson(false);
    setSampled(false);
    sampleSeq.current += 1;
    setTitle(proposal.title || "");
    setXLabel(proposal.x_label || "");
    setYLabel(proposal.y_label || "");
    setPeriod(proposal.period || "");
    setSourceNote(proposal.source_note || "");
    setColumns(proposal.series.map((s) => ({ name: s.name || header[s.column] || "", field: s.field || s.name, unit: s.unit || "", period: s.period || "" })));
    setRows(dataRows.map((row, r) => [proposal.categories[r] ?? row[proposal.category_column ?? 0] ?? "", ...proposal.series.map((s) => row[s.column] ?? "")]));
    setHasData(true);
    setPasteText("");
    const lacking: string[] = [];
    if (proposal.series.some((s) => !s.unit)) lacking.push("单位");
    if (!proposal.source_note) lacking.push("数据来源");
    if (dropped) toast.success("数据读进来了", `有 ${dropped} 个数在原文里找不到，已留空，请核对。`);
    if (!lacking.length) setPendingRender(true);
    scrollToPreview();
  };
  // 上传 .xlsx / .csv：先报上传百分比，传完再进“正在分析数据”（2026-12 收拢）
  const upload = useUploadProgress();
  const analyze = useMutation({
    mutationFn: (input: { file?: File; text?: string }) => {
      const form = new FormData();
      if (input.file) form.append("file", input.file);
      if (input.text) form.append("text", input.text);
      form.append("lang", readLocale());
      if (typeLocked) form.append("preferred_type", type);
      const send = (options?: Parameters<typeof api.upload>[2]) =>
        api.upload<{ header: string[]; rows: string[][]; proposal: Proposal }>("/tools/science-charts/analyze", form, options);
      return input.file ? upload.track(input.file.name, send) : send();
    },
    onSuccess: ({ header, rows: dataRows, proposal }) => applyProposal(header, dataRows, proposal),
    onError: (error: Error) => {
      if (!userCancelled(error)) toast.error("读不出这份数据", error.message);
    },
  });
  const extract = useMutation({
    mutationFn: (text: string) => api.post<{ header: string[]; rows: string[][]; proposal: Proposal; dropped: number }>("/tools/science-charts/extract", { text, lang: readLocale(), preferred_type: typeLocked ? type : "" }),
    onSuccess: ({ header, rows: dataRows, proposal, dropped }) => applyProposal(header, dataRows, proposal, dropped),
    onError: (error: Error) => toast.error("没读出数据", error.message),
  });
  // 从「画图」的"精细调整"带过来的那张图：图库到了就回填（和自己分析完数据一样），先把那张图照原样摆上
  useEffect(() => {
    if (!items.length) return;
    const handoff = takeHandoff("science-charts");
    if (!handoff) return;
    if (handoff.image) setImage({ dataUrl: handoff.image, title: String(handoff.proposal.title || "") });
    applyProposal(handoff.header, handoff.rows, handoff.proposal as Proposal);
    setEditorOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 图库到了只取一次
  }, [items.length]);

  const smartPaste = () => {
    const text = pasteText.trim();
    if (!text) return;
    if (looksLikeTable(text)) analyze.mutate({ text });
    else extract.mutate(text);
  };
  const busy = analyze.isPending || extract.isPending;

  // 页面上的图是预览（服务端垫了浅色网格、限了分辨率、不盖水印）；下载 / 送进画布用同一份请求体向服务端要（FigureResultActions）
  const actionBody = () => {
    try {
      return requestBody(buildSpec());
    } catch (error) {
      toast.error("数据还没填好", (error as Error).message);
      return null;
    }
  };

  /** 缺来源 / 单位时，预览下面直接给一两个输入框，填完就画 */
  const fillMissing = (
    <div className="flex flex-wrap items-end gap-2 rounded-xl bg-muted/50 p-3">
      <span className="w-full text-caption text-muted-foreground">还差一点就能出图：</span>
      {missing.includes("数据来源") && (
        <div className="min-w-0 flex-1 basis-52 space-y-1">
          <Label htmlFor="sc-source" className="text-caption">数据来源</Label>
          <Input id="sc-source" value={sourceNote} placeholder="如：公司年报（2021–2023）" onChange={(event) => setSourceNote(event.target.value)} />
        </div>
      )}
      {missing.includes("单位") && columns.map((col, c) => !col.unit.trim() && (
        <div key={c} className="min-w-0 basis-32 space-y-1">
          <Label className="text-caption">{col.field || col.name || `系列 ${c + 1}`} 的单位</Label>
          <Input value={col.unit} placeholder="如 亿元 / %" onChange={(event) => setColumnMeta(c, { unit: event.target.value })} />
        </div>
      ))}
    </div>
  );

  const fileInput = useRef<HTMLInputElement>(null);
  const openEditor = () => {
    setEditorOpen(true);
    setHasData(true);
  };
  /** 主按钮：框里有刚贴的内容就先读它（要问系统，计次）；没有就按表里的数直接画（不计次） */
  const generate = () => {
    if (pasteText.trim()) smartPaste();
    else if (hasData) render.mutate();
  };
  const previewQuery = `style=${encodeURIComponent(style)}&engine=${encodeURIComponent(engine)}`;
  const samplePath = current ? `/tools/science-charts/preview/${encodeURIComponent(current.id)}?${previewQuery}&size=lg` : "";
  const hasSample = Boolean(current && (gallery.data?.has_sample ?? []).includes(current.id));

  /** 数据表：贴进来读好的、示例填的、手工填的都在这里改；改了右边自动重画 */
  const editor = hasData && (
    <Disclosure label="数据表" open={editorOpen} onOpenChange={setEditorOpen}>
      <div className="space-y-3">
        {jsonMode ? (
          <div className="space-y-1.5">
            <Label htmlFor="sc-json" className="flex items-center gap-1.5">
              数据（JSON）
              <InfoTip text="这类图的数据结构各有各的样子，按 series 里每项带 name / data / field / unit 填；结构不对时系统会用中文告诉你缺什么。" />
            </Label>
            <Textarea id="sc-json" rows={8} value={json} className="font-mono text-caption" placeholder={current?.example || '{"series":[{"name":"…","data":[…],"field":"…","unit":"…"}]}'} onChange={(event) => setJson(event.target.value)} />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="flex items-center gap-1.5">
                数据
                <InfoTip text={mode === "table" ? "第一列是类别（年份、地区、选项…），后面每一列是一个系列；表头填系列名。" : mode === "points" ? "每行一个观测：X 和 Y。" : "每一列是一组，往下填这组的观测值，各组行数可以不一样。"} />
              </Label>
              {mode !== "points" && <TextButton onClick={addColumn}>＋ 加{mode === "samples" ? "一组" : "一个系列"}</TextButton>}
            </div>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-body-sm">
                <thead className="text-left text-caption text-muted-foreground">
                  <tr>
                    {hasCategoryColumn && <th className="px-2 py-1.5 font-medium">类别</th>}
                    {columns.map((col, c) => (
                      <th key={c} className="px-1 py-1">
                        <div className="flex items-center gap-1">
                          <Input value={col.name} className="h-7 min-w-16 text-caption" placeholder={mode === "points" ? (c === 0 ? "X" : "Y") : "系列名"} onChange={(event) => setColumnMeta(c, { name: event.target.value, field: col.field === col.name ? event.target.value : col.field })} />
                          <Input value={col.unit} className="h-7 w-14 text-caption" placeholder="单位" onChange={(event) => setColumnMeta(c, { unit: event.target.value })} />
                          {mode !== "points" && columns.length > 1 && <button type="button" className="text-caption text-muted-foreground hover:text-destructive" onClick={() => removeColumn(c)} aria-label="删掉这一列">×</button>}
                        </div>
                      </th>
                    ))}
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {normalizedRows.map((row, r) => (
                    <tr key={r} className="border-t">
                      {row.map((cell, c) => (
                        <td key={c} className="px-1 py-0.5">
                          <Input value={cell} className="h-8 min-w-14" inputMode={hasCategoryColumn && c === 0 ? undefined : "decimal"} onChange={(event) => setCell(r, c, event.target.value)} />
                        </td>
                      ))}
                      <td className="px-1 text-center">
                        <button type="button" className="text-caption text-muted-foreground hover:text-destructive" onClick={() => removeRow(r)} aria-label="删掉这一行">×</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button type="button" className="w-full border-t px-2 py-1.5 text-left text-caption text-muted-foreground hover:text-foreground" onClick={addRow}>＋ 加一行</button>
            </div>
          </>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sc-title">图名</Label>
            <Input id="sc-title" value={title} placeholder="不填就用系统起的" onChange={(event) => setTitle(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sc-source2" className="flex items-center gap-1.5">
              数据来源
              <InfoTip text="会印在图下方，例如：公司 2021–2023 年年报；问卷调查（N=312）。" />
            </Label>
            <Input id="sc-source2" value={sourceNote} placeholder="如：公司年报（2021–2023）" onChange={(event) => setSourceNote(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sc-x">横轴名</Label>
            <Input id="sc-x" value={xLabel} placeholder="可不填" onChange={(event) => setXLabel(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sc-y">纵轴名</Label>
            <Input id="sc-y" value={yLabel} placeholder="如：亿元" onChange={(event) => setYLabel(event.target.value)} />
          </div>
        </div>
        <TextButton onClick={() => setMoreOpen((open) => !open)}>{moreOpen ? "收起更多" : "更多（时期、字段名）"}</TextButton>
        {moreOpen && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sc-period2">数据时期（选填）</Label>
              <Input id="sc-period2" value={period} placeholder="和时间有关才填，如 2021–2023" onChange={(event) => setPeriod(event.target.value)} />
            </div>
            {!jsonMode && columns.map((col, c) => (
              <div key={c} className="space-y-1.5">
                <Label className="text-caption">{col.name || `系列 ${c + 1}`} 的字段名</Label>
                <Input value={col.field} className="h-8 text-caption" placeholder="如 营业收入" onChange={(event) => setColumnMeta(c, { field: event.target.value })} />
              </div>
            ))}
          </div>
        )}
      </div>
    </Disclosure>
  );

  return (
    <FigureWorkbench
      ask={(
        <WorkbenchAsk
          htmlFor="sc-paste"
          hint="贴表格，或一段带数字的话。"
          tip="可以是 Excel 里复制的表格、逗号分隔的数据，也可以是正文里带数字的一段话。系统把数摆进表、挑图型、填单位；每一个数都必须在你给的内容里出现过，不会编。"
          onSample={hasSample ? () => void loadSample(type) : undefined}
          sampleLoading={sampleLoading}
          sampleDisabled={busy}
          sampled={sampled}
          tools={(
            <>
              <input
                ref={fileInput}
                type="file"
                accept=".xlsx,.xls,.csv,.tsv,.txt"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) analyze.mutate({ file });
                  event.target.value = "";
                }}
              />
              <TextButton disabled={busy} onClick={() => fileInput.current?.click()}><Upload aria-hidden />上传表格</TextButton>
              <TextButton onClick={openEditor}><Table2 aria-hidden />手工填表</TextButton>
            </>
          )}
          footer={(
            <>
              {/* 读数据、挑图型是一个请求等到底：等待卡说在做什么、已用几秒（一般要多久还没量过，不写） */}
              <UploadProgress upload={upload} processingLabel="已上传，正在分析数据…" />
              <LongWait active={busy} art="chart" title="正在分析数据" detail="读出你给的数字、单位和年份，挑合适的图型。" />
              {editor}
            </>
          )}
        >
          <Textarea
            id="sc-paste"
            rows={hasData ? 3 : 6}
            value={pasteText}
            className="text-body-lg leading-7"
            placeholder={"例如：公司 2021 年营业收入 12.1 亿元，2022 年增至 15.6 亿元，2023 年达到 18.2 亿元。\n或直接粘贴 Excel 区域（带表头）。"}
            onChange={(event) => setPasteText(event.target.value)}
          />
        </WorkbenchAsk>
      )}
      style={(
        <WorkbenchStyle>
          <StyleRow label="图型" tip="不选就由系统按数据挑；在这里点了一种，贴数据时只读数据、不换图型。">
            {gallery.isError && !gallery.data ? (
              <LoadError title="图库读不到" error={gallery.error} compact retrying={gallery.isFetching} onRetry={() => void gallery.refetch()} />
            ) : (
              <KindField
                name={current?.name ?? ""}
                thumb={current ? `/tools/science-charts/preview/${encodeURIComponent(current.id)}?style=${encodeURIComponent(style)}` : undefined}
                note={typeLocked ? <>已选定 · <TextButton className="align-baseline text-caption" onClick={() => setTypeLocked(false)}>改回自动挑</TextButton></> : "贴数据时自动挑"}
              >
                {(close) => (
                  <KindGallery
                    items={galleryItems.map((item) => ({
                      id: item.id, name: item.name, group: item.group, summary: item.guidance,
                      thumb: `/tools/science-charts/preview/${encodeURIComponent(item.id)}?style=${encodeURIComponent(style)}`,
                    }))}
                    groups={groups}
                    value={type}
                    loading={gallery.isLoading}
                    onPick={(id) => {
                      const item = items.find((entry) => entry.id === id);
                      setType(id);
                      setTypeLocked(true);
                      if (image && item && item.mode === mode && !sampled) setPendingRender(true);
                      close();
                    }}
                  />
                )}
              </KindField>
            )}
          </StyleRow>
          <StyleRow label="配色">
            <OptionChips
              label="配色"
              options={styles.map((item) => ({ id: item.id, label: item.name, colors: (item as PaletteStyle).colors, hint: item.hint }))}
              value={style}
              onChange={(id) => {
                setStyle(id);
                if (image) setPendingRender(true);
              }}
            />
          </StyleRow>
          <StyleRow label="出图软件" tip={ENGINE_INFO_WITH_PALETTE} note={image && drawnBy ? `这张图：${drawnBy}` : undefined}>
            <OptionChips
              label="出图软件"
              options={CHART_ENGINES.map((item) => ({ id: item.value, label: item.short, hint: item.hint }))}
              value={engine}
              onChange={(next) => {
                if (!isChartEngine(next)) return;
                setEngine(next);
                if (image) setPendingRender(true);
              }}
            />
          </StyleRow>
        </WorkbenchStyle>
      )}
      action={(
        <WorkbenchAction
          product="science-charts"
          onClick={generate}
          loading={busy || render.isPending}
          disabled={!pasteText.trim() && !(hasData && missing.length === 0)}
          tip="读你贴的数据、挑图型要问系统，计一次；之后改数据、换图型、换配色都是按你的数重画，不计次。"
        />
      )}
      preview={(
        <PreviewStage
          src={image?.dataUrl}
          sample={samplePath || undefined}
          alt={image?.title || current?.name || "统计图"}
          updating={render.isPending}
          caption={image
            ? (editorOpen && hasData ? (liveError === "填齐后自动出图" ? liveError : liveError ? `图暂时画不出来：${liveError}` : "改动会自动重画") : undefined)
            : hasData ? "填好缺的信息就出你的图。" : "示例数据；贴上你的数据就换成你的图。"}
          badge={image ? <GeneratedLabel /> : undefined}
          actions={image ? <FigureResultActions base="/tools/science-charts" body={actionBody} title={image.title || title || current?.name || "统计图"} editable /> : undefined}
        >
          {hasData && missing.length > 0 && fillMissing}
        </PreviewStage>
      )}
    />
  );
}
