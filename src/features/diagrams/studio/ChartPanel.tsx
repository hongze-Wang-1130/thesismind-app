import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import { api } from "@/lib/api";
import { CHART_ENGINES } from "@/components/ChartEngineSelect";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/infotip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

/** 绘图工作台左栏：统计图面板（2026-12-06）。
 *
 * 统计图送进画布时是一张图片节点，但节点自己身上带着出图请求（图型、数据、配色、出图软件，属性名 tgChart）。
 * 在画布里点中它，这里就摆出同一套「数据 / 样式」：改完点「重画」，服务端按新请求重画一张，原位换掉节点的图——
 * 位置、宽度不变（高度按新图的比例走），撤销（Ctrl+Z）能退回去，节点上的出图请求一并更新。
 *
 * 只在同源画布里能用（要拿画布的图模型）；前端部署包里画布跨源，拿不到模型，这个面板不出现。 */

export const CHART_ATTR = "tgChart";

type CellValue = { getAttribute?: (name: string) => string | null; setAttribute?: (name: string, value: string) => void; cloneNode?: (deep: boolean) => CellValue };
export type ChartCell = { id?: string; value?: CellValue | string | null };
type Geometry = { width: number; height: number; clone: () => Geometry };
export type ChartModel = {
  cells?: Record<string, ChartCell>;
  beginUpdate: () => void;
  endUpdate: () => void;
  getStyle: (cell: ChartCell) => string | null;
  setStyle: (cell: ChartCell, style: string) => void;
  setValue: (cell: ChartCell, value: unknown) => void;
  getGeometry: (cell: ChartCell) => Geometry | null;
  setGeometry: (cell: ChartCell, geometry: Geometry) => void;
};
export type ChartGraph = {
  getModel: () => ChartModel;
  getSelectionCell: () => ChartCell | null;
  getSelectionCount?: () => number;
  setSelectionCell?: (cell: ChartCell) => void;
  scrollCellToVisible?: (cell: ChartCell) => void;
  getSelectionModel: () => { addListener: (name: string, handler: () => void) => void; removeListener?: (handler: () => void) => void };
};

type Series = { name?: string; field?: string; unit?: string; period?: string; data?: unknown[] };
type ChartMeta = { type: string; spec: Record<string, unknown>; style?: string; engine?: string };
type CatalogItem = { id: string; name: string; mode: string };
type StyleItem = { id: string; name: string };

const PLAIN_KEYS = new Set(["type", "title", "x_label", "y_label", "period", "source_note", "categories", "series"]);
const PLAIN_SERIES_KEYS = new Set(["name", "field", "unit", "data", "period"]);

/** 节点上的出图请求；不是统计图节点返回 null。 */
export function chartMetaOf(cell: ChartCell | null | undefined): ChartMeta | null {
  const value = cell?.value;
  if (!value || typeof value === "string" || typeof value.getAttribute !== "function") return null;
  const raw = value.getAttribute(CHART_ATTR);
  if (!raw) return null;
  try {
    const meta = JSON.parse(raw) as ChartMeta;
    return meta && typeof meta.type === "string" && meta.spec && typeof meta.spec === "object" ? meta : null;
  } catch {
    return null;
  }
}

/** 画布里所有的统计图节点。 */
export function chartCells(graph: ChartGraph | null | undefined): ChartCell[] {
  try {
    const cells = graph?.getModel().cells ?? {};
    return Object.values(cells).filter((cell) => chartMetaOf(cell));
  } catch {
    return [];
  }
}

/** 类别 × 系列的表才摆成能改的文本表；带别的字段的图型（森林图、桑基图…）数据回统计图页改。 */
function isPlain(spec: Record<string, unknown>): boolean {
  if (!Object.keys(spec).every((key) => PLAIN_KEYS.has(key))) return false;
  if (!Array.isArray(spec.categories) || !Array.isArray(spec.series) || !spec.series.length) return false;
  return (spec.series as Series[]).every((row) => row && typeof row === "object" && Object.keys(row).every((key) => PLAIN_SERIES_KEYS.has(key)) && Array.isArray(row.data));
}

function toTable(spec: Record<string, unknown>): string {
  const categories = (spec.categories as unknown[]).map((item) => String(item ?? ""));
  const series = spec.series as Series[];
  const head = [String(spec.x_label || "类别"), ...series.map((row) => (row.unit ? `${row.name ?? ""}(${row.unit})` : String(row.name ?? "")))];
  const lines = categories.map((name, index) => [name, ...series.map((row) => (row.data?.[index] === null || row.data?.[index] === undefined ? "" : String(row.data[index])))].join("\t"));
  return [head.join("\t"), ...lines].join("\n");
}

/** 文本表 → categories + series；原来每列的指标口径（field）、期间按列序保留。读不成数的格子报出来，不悄悄当 0。 */
function fromTable(text: string, before: Series[]): { categories: string[]; series: Series[] } {
  const rows = text.split(/\r?\n/).map((line) => line.trimEnd()).filter((line) => line.trim())
    .map((line) => (line.includes("\t") ? line.split("\t") : line.split(/[,，]/)).map((cell) => cell.trim()));
  if (rows.length < 2) throw new Error("至少要一行表头、一行数据");
  const width = rows[0].length;
  if (width < 2) throw new Error("至少要两列：第一列是类别，后面每列一个系列");
  const series: Series[] = rows[0].slice(1).map((label, index) => {
    const hit = label.match(/^(.*?)[(（]([^()（）]+)[)）]$/);
    const keep = before[index] ?? {};
    return { ...keep, name: (hit ? hit[1] : label).trim() || `系列${index + 1}`, unit: hit ? hit[2].trim() : (label === keep.name ? keep.unit ?? "" : ""), data: [] };
  });
  const categories: string[] = [];
  rows.slice(1).forEach((cells, rowIndex) => {
    categories.push(cells[0] ?? "");
    series.forEach((row, index) => {
      const cell = (cells[index + 1] ?? "").replace(/,/g, "");
      if (!cell) {
        (row.data as unknown[]).push(null);
        return;
      }
      const number = Number(cell.replace(/%$/, ""));
      if (!Number.isFinite(number)) throw new Error(`第 ${rowIndex + 2} 行「${cell}」不是数字`);
      (row.data as unknown[]).push(number);
    });
  });
  return { categories, series };
}

export function ChartPanel({ graph, cell, onPick, onChanged }: {
  graph: ChartGraph | null;
  /** 画布里当前选中的统计图节点；没选中是 null */
  cell: ChartCell | null;
  onPick: (cell: ChartCell) => void;
  onChanged: () => void;
}) {
  const gallery = useQuery({
    queryKey: ["science-chart-gallery"],
    queryFn: () => api.get<{ items: CatalogItem[]; styles: StyleItem[] }>("/tools/science-charts/gallery"),
    staleTime: 10 * 60 * 1000,
  });
  const meta = useMemo(() => chartMetaOf(cell), [cell]);
  const plain = Boolean(meta && isPlain(meta.spec));

  const [type, setType] = useState("");
  const [style, setStyle] = useState("academic");
  const [engine, setEngine] = useState("auto");
  const [title, setTitle] = useState("");
  const [xLabel, setXLabel] = useState("");
  const [yLabel, setYLabel] = useState("");
  const [table, setTable] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  // 换了选中的图：表单照那张图节点上存的请求回填
  useEffect(() => {
    if (!meta) return;
    setType(meta.type);
    setStyle(meta.style || "academic");
    setEngine(meta.engine || "auto");
    setTitle(String(meta.spec.title ?? ""));
    setXLabel(String(meta.spec.x_label ?? ""));
    setYLabel(String(meta.spec.y_label ?? ""));
    setTable(isPlain(meta.spec) ? toTable(meta.spec) : "");
    setError("");
    setDone(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在换了节点时回填，重画后节点没换不冲掉正在改的内容
  }, [cell]);

  if (!cell || !meta) {
    const all = chartCells(graph);
    return (
      <div className="space-y-3 text-xs text-muted-foreground" data-chart-panel="idle">
        <p>点中画布里的统计图，在这里改数据和样式。</p>
        {all.map((item, index) => {
          const itemMeta = chartMetaOf(item);
          return (
            <Button key={item.id ?? index} size="sm" variant="outline" className="w-full justify-start" onClick={() => onPick(item)}>
              <span className="truncate">{String(itemMeta?.spec.title || "") || `统计图 ${index + 1}`}</span>
            </Button>
          );
        })}
      </div>
    );
  }

  const items = gallery.data?.items ?? [];
  const current = items.find((item) => item.id === type);
  // 表格类的图互相能换（柱 ↔ 折线 ↔ 饼…）；别的图型数据形状各不相同，不在这里换
  const typeOptions = (plain ? items.filter((item) => item.mode === "table" || item.id === type) : items.filter((item) => item.id === type))
    .map((item) => ({ value: item.id, label: item.name }));
  const styleOptions = (gallery.data?.styles ?? []).map((item) => ({ value: item.id, label: item.name }));

  const redraw = async () => {
    if (!graph) return;
    setError("");
    setDone(false);
    let spec: Record<string, unknown> = { ...meta.spec };
    try {
      if (plain) spec = { ...spec, ...fromTable(table, meta.spec.series as Series[]) };
    } catch (problem) {
      setError((problem as Error).message);
      return;
    }
    for (const [key, value] of [["title", title], ["x_label", xLabel], ["y_label", yLabel]] as const) {
      if (value.trim()) spec[key] = value.trim();
      else delete spec[key];
    }
    setBusy(true);
    try {
      const reply = await api.post<{ image_base64: string; width: number; height: number; chart: ChartMeta }>(
        "/tools/science-charts/canvas-cell", { type, spec, style, engine });
      const model = graph.getModel();
      model.beginUpdate();
      try {
        const image = `image=data:image/png,${reply.image_base64}`;
        const before = String(model.getStyle(cell) || "");
        model.setStyle(cell, /(^|;)image=[^;]*/.test(before) ? before.replace(/(^|;)image=[^;]*/, `$1${image}`) : `${before}${before.endsWith(";") || !before ? "" : ";"}${image};`);
        const value = (cell.value as CellValue).cloneNode?.(true);
        if (value?.setAttribute) {
          value.setAttribute(CHART_ATTR, JSON.stringify(reply.chart));
          model.setValue(cell, value);
        }
        const geometry = model.getGeometry(cell)?.clone();
        if (geometry && reply.width > 0) {
          geometry.height = Math.round((geometry.width * reply.height) / reply.width);
          model.setGeometry(cell, geometry);
        }
      } finally {
        model.endUpdate();
      }
      setDone(true);
      onChanged();
    } catch (problem) {
      setError((problem as Error).message || "没画出来，请稍后再试");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 text-sm" data-chart-panel="editing">
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
          数据
          <InfoTip text={plain
            ? "第一行是表头，第一列是类别，后面每列一个系列；列之间用 Tab 或逗号隔开，可以直接从 Excel 粘过来。系列名后面加括号写单位，如 营业收入(亿元)。"
            : "这种图的数据不是一张简单的表，要改数回「统计图」页改好再送一次；图名、轴名和样式可以在这里改。"} />
        </div>
        {plain && (
          <Textarea
            aria-label="数据表"
            rows={7}
            wrap="off"
            value={table}
            className="font-mono text-xs"
            onChange={(event) => setTable(event.target.value)}
          />
        )}
        <div className="space-y-1">
          <Label htmlFor="chart-cell-title" className="text-xs text-muted-foreground">图名</Label>
          <Input id="chart-cell-title" className="h-8 text-xs" value={title} onChange={(event) => setTitle(event.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="chart-cell-x" className="text-xs text-muted-foreground">横轴名</Label>
            <Input id="chart-cell-x" className="h-8 text-xs" value={xLabel} onChange={(event) => setXLabel(event.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="chart-cell-y" className="text-xs text-muted-foreground">纵轴名</Label>
            <Input id="chart-cell-y" className="h-8 text-xs" value={yLabel} onChange={(event) => setYLabel(event.target.value)} />
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-xs font-medium text-foreground">样式</div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">图型</Label>
          {typeOptions.length > 1
            ? <Select size="sm" className="w-full" value={type} onValueChange={setType} options={typeOptions} />
            : <div className="text-xs">{current?.name ?? type}</div>}
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">配色</Label>
          <Select size="sm" className="w-full" value={style} onValueChange={setStyle} options={styleOptions} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">出图软件</Label>
          <Select size="sm" className="w-full" value={engine} onValueChange={setEngine} options={CHART_ENGINES.map((item) => ({ value: item.value, label: item.short }))} />
        </div>
      </div>

      <div className="space-y-1.5">
        <Button size="sm" className="w-full" loading={busy} onClick={() => void redraw()} data-chart-redraw>重画</Button>
        {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
        {done && !error && <p className="text-xs text-muted-foreground">已重画，位置和宽度没动；不满意按 Ctrl+Z 退回。</p>}
      </div>
    </div>
  );
}
