import { useMutation, useQuery } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { api, userCancelled } from "@/lib/api";
import { useUploadProgress } from "@/lib/useUpload";
import { cn } from "@/lib/utils";
import { LoadError } from "@/components/ui/load-error";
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
import { useDrawCatalog } from "@/lib/drawCatalog";
import {
  FigureWorkbench, KindField, KindGallery, OptionChips, PreviewStage, StyleRow, WorkbenchAction, WorkbenchAsk, WorkbenchStyle,
} from "@/features/draw/workbench/FigureWorkbench";

/** 分析框架图：选框架 → 填条目（或让系统先起草）→ 出图 → 下载 / 放到画布继续改。
 *
 * 表单不是每种框架手写一份，而是按 FIELDS 里的字段描述搭出来：文本、多行条目、命名分组、表格四种控件
 * 就够覆盖十种框架。渲染规则（几条以内、几个象限必须齐）在后端渲染器里，出错时它的原话直接显示。
 *
 * 版式是六类图共用的骨架（2026-12-06，features/draw/workbench/FigureWorkbench.tsx）：左栏「要画什么」（材料，下面折着条目表单）
 * →「样式」（图型、配色）→「生成」；右栏固定大小的预览，没出图时是这种框架在这套配色下的示例，点一下看大图。 */

type CatalogItem = { id: string; name: string; guidance: string; example: Record<string, unknown> };
/** 「用示例试一试」按需取的虚构示例条目与一段示例正文（GET /tools/frameworks/sample/{kind}；目录里不带） */
type Sample = { sample: Record<string, unknown>; sample_text: string };
type StyleItem = { id: string; name: string; hint: string; colors?: string[] };

type Field =
  | { key: string; label: string; kind: "text"; hint?: string; placeholder?: string }
  | { key: string; label: string; kind: "number"; hint?: string; placeholder?: string }
  | { key: string; label: string; kind: "lines"; hint?: string; placeholder?: string }
  /** 命名分组：每组一串条目（fixed 给了就只有这些组；否则组名可增删）；single 表示每组一句话 */
  | { key: string; label: string; kind: "map"; fixed?: Array<[string, string]>; defaults?: string[]; single?: boolean; hint?: string }
  | { key: string; label: string; kind: "table"; columns: Array<{ key: string; label: string; number?: boolean; optional?: boolean }>; hint?: string };

const FIELDS: Record<string, Field[]> = {
  swot: [
    { key: "quadrants", label: "四个象限", kind: "map", fixed: [["S", "优势 S"], ["W", "劣势 W"], ["O", "机会 O"], ["T", "威胁 T"]], hint: "每格 3–5 条，单条不超过 18 个汉字，一格都不能空" },
  ],
  tows: [
    { key: "strategies", label: "四类交叉策略", kind: "map", fixed: [["SO", "SO 增长型"], ["ST", "ST 多元型"], ["WO", "WO 扭转型"], ["WT", "WT 防御型"]], hint: "每条开头用（S1+O2）标明依据的两条" },
  ],
  pest: [
    { key: "subject", label: "分析对象", kind: "text", placeholder: "如：新能源汽车行业" },
    { key: "factors", label: "各维度", kind: "map", defaults: ["政治", "经济", "社会", "技术"], hint: "四维就是 PEST，加上环境、法律就是 PESTEL；最多六个维度" },
  ],
  five_forces: [
    { key: "center", label: "中心：行业内竞争", kind: "text", placeholder: "行业内现有竞争者的竞争程度" },
    { key: "forces", label: "四个外力", kind: "map", fixed: [["供应商议价能力", "供应商议价能力"], ["购买者议价能力", "购买者议价能力"], ["新进入者威胁", "新进入者威胁"], ["替代品威胁", "替代品威胁"]], hint: "每个外力 1–3 条具体因素" },
    { key: "intensity", label: "各外力强度", kind: "map", single: true, fixed: [["供应商议价能力", "供应商议价能力"], ["购买者议价能力", "购买者议价能力"], ["新进入者威胁", "新进入者威胁"], ["替代品威胁", "替代品威胁"]], hint: "填 强 / 中 / 弱，可不填" },
  ],
  value_chain: [
    { key: "support", label: "支持活动", kind: "lines", placeholder: "企业基础设施\n人力资源管理\n技术开发\n采购", hint: "最多 6 条" },
    { key: "primary", label: "基本活动", kind: "lines", placeholder: "内部后勤\n生产运营\n外部后勤\n市场营销\n服务", hint: "最多 7 项" },
    { key: "margin", label: "右端楔形的字", kind: "text", placeholder: "利润" },
  ],
  bcg: [
    { key: "items", label: "各业务 / 产品", kind: "table", columns: [{ key: "name", label: "名称" }, { key: "share", label: "相对市场份额", number: true }, { key: "growth", label: "市场增长率 %", number: true }, { key: "size", label: "规模（可选）", number: true, optional: true }], hint: "份额必须大于 0；规模要么全填要么全不填" },
    { key: "shareBoundary", label: "份额分界线", kind: "number", placeholder: "1.0" },
    { key: "growthBoundary", label: "增长率分界线 %", kind: "number", placeholder: "10" },
  ],
  fishbone: [
    { key: "problem", label: "要分析的问题", kind: "text", placeholder: "产品不良率偏高" },
    { key: "categories", label: "大类与原因", kind: "map", defaults: ["人员", "机器", "材料", "方法", "环境"], hint: "3–8 个大类，每类最多 4 条" },
  ],
  risk_matrix: [
    { key: "levels", label: "等级名", kind: "lines", placeholder: "很低\n低\n中\n高\n很高", hint: "3 档或 5 档" },
    { key: "risks", label: "风险清单", kind: "table", columns: [{ key: "name", label: "风险" }, { key: "probability", label: "发生概率（1–档数）", number: true }, { key: "impact", label: "影响程度（1–档数）", number: true }] },
  ],
  pdca: [
    { key: "stages", label: "四个阶段", kind: "map", fixed: [["计划 Plan", "计划 Plan"], ["执行 Do", "执行 Do"], ["检查 Check", "检查 Check"], ["处理 Act", "处理 Act"]], hint: "每段最多 3 条要点" },
  ],
  mckinsey_7s: [
    { key: "elements", label: "七个要素", kind: "map", single: true, fixed: [["战略", "战略"], ["结构", "结构"], ["制度", "制度"], ["共同价值观", "共同价值观"], ["风格", "风格"], ["人员", "人员"], ["技能", "技能"]], hint: "每个要素一句话，不超过 30 字" },
  ],
};

// ---------- 图标：单色线条，和绘图工作台的图型卡一套 ----------

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const node = { fill: "var(--kg-node)", stroke: "currentColor", strokeWidth: 1.6 };

const ICONS: Record<string, () => React.JSX.Element> = {
  swot: () => (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="7" y="7" width="15" height="15" rx="2" className="kg-node" {...node} />
      <rect x="26" y="7" width="15" height="15" rx="2" className="kg-node" {...node} />
      <rect x="7" y="26" width="15" height="15" rx="2" className="kg-node" {...node} />
      <rect x="26" y="26" width="15" height="15" rx="2" className="kg-node" {...node} />
    </svg>
  ),
  tows: () => (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="14" y="14" width="27" height="27" rx="2" {...node} />
      <path className="kg-edge" d="M14 27.5h27M27.5 14v27" {...stroke} />
      <path d="M7 20h5M7 34h5M20 7v5M34 7v5" {...stroke} />
    </svg>
  ),
  pest: () => (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <circle cx="24" cy="24" r="16" {...node} />
      <path className="kg-edge" d="M8 24h32M24 8v32" {...stroke} />
      <circle cx="24" cy="24" r="5" className="kg-node" {...node} />
    </svg>
  ),
  five_forces: () => (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="17" y="17" width="14" height="14" rx="2" className="kg-node" {...node} />
      <path className="kg-edge" d="M24 6v9M24 33v9M6 24h9M33 24h9" {...stroke} />
      <path d="M21 12l3 3 3-3M21 36l3-3 3 3M12 21l3 3-3 3M36 21l-3 3 3 3" {...stroke} />
    </svg>
  ),
  value_chain: () => (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path d="M6 10h28l8 14-8 14H6z" {...node} />
      <path className="kg-edge" d="M6 24h28M15 10v28M24 24v14" {...stroke} />
    </svg>
  ),
  bcg: () => (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path d="M8 8v32h32" {...stroke} />
      <path className="kg-edge" d="M8 24h32M24 8v32" {...stroke} strokeDasharray="3 3" />
      <circle cx="16" cy="16" r="4" className="kg-node" {...node} />
      <circle cx="32" cy="18" r="6" className="kg-node" {...node} />
      <circle cx="30" cy="33" r="3" className="kg-node" {...node} />
    </svg>
  ),
  fishbone: () => (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path className="kg-edge" d="M6 24h28" {...stroke} />
      <rect x="34" y="18" width="9" height="12" rx="2" className="kg-node" {...node} />
      <path d="M12 12l8 12M22 12l8 12M12 36l8-12M22 36l8-12" {...stroke} />
    </svg>
  ),
  risk_matrix: () => (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="8" y="8" width="32" height="32" rx="2" {...node} />
      <path className="kg-edge" d="M8 18.5h32M8 29.5h32M18.5 8v32M29.5 8v32" {...stroke} />
      <circle cx="34.5" cy="13.5" r="2.5" fill="currentColor" />
      <circle cx="13.5" cy="34.5" r="2.5" fill="currentColor" />
    </svg>
  ),
  pdca: () => (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path className="kg-edge" d="M24 8a16 16 0 1 1-11.3 4.7" {...stroke} />
      <path d="M12.7 6.5v6.2h6.2" {...stroke} />
      <rect x="19" y="19" width="10" height="10" rx="2" className="kg-node" {...node} />
    </svg>
  ),
  mckinsey_7s: () => (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path className="kg-edge" d="M24 7l15 8.5v17L24 41 9 32.5v-17z" {...stroke} />
      <circle cx="24" cy="24" r="5" className="kg-node" {...node} />
      <circle cx="24" cy="7" r="2.5" fill="currentColor" />
      <circle cx="39" cy="15.5" r="2.5" fill="currentColor" />
      <circle cx="39" cy="32.5" r="2.5" fill="currentColor" />
      <circle cx="24" cy="41" r="2.5" fill="currentColor" />
      <circle cx="9" cy="32.5" r="2.5" fill="currentColor" />
      <circle cx="9" cy="15.5" r="2.5" fill="currentColor" />
    </svg>
  ),
};

// ---------- 表单状态 ----------

type MapValue = Record<string, string>;          // 组名 → 多行文本（single 时是一句话）
type TableValue = Array<Record<string, string>>;
type FormValue = Record<string, string | MapValue | TableValue>;

const splitLines = (text: string) => text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

function emptyForm(fields: Field[]): FormValue {
  const out: FormValue = { title: "" };
  for (const field of fields) {
    if (field.kind === "map") {
      const names = field.fixed ? field.fixed.map(([key]) => key) : field.defaults ?? [];
      out[field.key] = Object.fromEntries(names.map((name) => [name, ""]));
    } else if (field.kind === "table") {
      out[field.key] = [Object.fromEntries(field.columns.map((column) => [column.key, ""]))];
    } else {
      out[field.key] = "";
    }
  }
  return out;
}

/** 后端给的 spec（示例或模型起草的）→ 表单值 */
function fromSpec(fields: Field[], spec: Record<string, unknown>): FormValue {
  const out = emptyForm(fields);
  out.title = String(spec.title ?? "");
  for (const field of fields) {
    const raw = spec[field.key];
    if (raw === undefined || raw === null) continue;
    if (field.kind === "map" && typeof raw === "object" && !Array.isArray(raw)) {
      const entries = Object.entries(raw as Record<string, unknown>);
      const value: MapValue = field.fixed ? { ...(out[field.key] as MapValue) } : {};
      for (const [name, items] of entries) {
        value[name] = Array.isArray(items) ? items.map(String).join("\n") : String(items ?? "");
      }
      out[field.key] = value;
    } else if (field.kind === "table" && Array.isArray(raw)) {
      out[field.key] = (raw as Array<Record<string, unknown>>).map((row) =>
        Object.fromEntries(field.columns.map((column) => [column.key, row?.[column.key] === undefined || row?.[column.key] === null ? "" : String(row[column.key])])));
    } else if (field.kind === "lines" && Array.isArray(raw)) {
      out[field.key] = raw.map(String).join("\n");
    } else if (field.kind === "text" || field.kind === "number") {
      out[field.key] = String(raw);
    }
  }
  return out;
}

/** 表单值 → 交给渲染器的 spec。空的就不给，让渲染器按自己的规矩判缺不缺。 */
function toSpec(fields: Field[], value: FormValue): Record<string, unknown> {
  const spec: Record<string, unknown> = {};
  if (String(value.title || "").trim()) spec.title = String(value.title).trim();
  for (const field of fields) {
    const raw = value[field.key];
    if (field.kind === "map") {
      const entries = Object.entries((raw as MapValue) || {});
      const mapped: Record<string, unknown> = {};
      for (const [name, text] of entries) {
        if (!name.trim()) continue;
        if (field.single) {
          if (text.trim()) mapped[name.trim()] = text.trim();
        } else {
          const items = splitLines(text);
          if (items.length) mapped[name.trim()] = items;
        }
      }
      if (Object.keys(mapped).length) spec[field.key] = mapped;
    } else if (field.kind === "table") {
      const rows = ((raw as TableValue) || [])
        .filter((row) => Object.values(row).some((cell) => String(cell).trim()))
        .map((row) => {
          const out: Record<string, unknown> = {};
          for (const column of field.columns) {
            const cell = String(row[column.key] ?? "").trim();
            if (!cell) continue;
            out[column.key] = column.number ? Number(cell) : cell;
          }
          return out;
        });
      if (rows.length) spec[field.key] = rows;
    } else if (field.kind === "lines") {
      const items = splitLines(String(raw || ""));
      if (items.length) spec[field.key] = items;
    } else if (field.kind === "number") {
      const text = String(raw || "").trim();
      if (text) spec[field.key] = Number(text);
    } else if (String(raw || "").trim()) {
      spec[field.key] = String(raw).trim();
    }
  }
  return spec;
}

// ---------- 控件 ----------

function MapEditor({ field, value, onChange }: { field: Extract<Field, { kind: "map" }>; value: MapValue; onChange: (next: MapValue) => void }) {
  const names = Object.keys(value);
  const labelOf = (name: string) => field.fixed?.find(([key]) => key === name)?.[1] ?? name;
  const rename = (from: string, to: string) => {
    const next: MapValue = {};
    for (const name of names) next[name === from ? to : name] = value[name];
    onChange(next);
  };
  return (
    <div className={cn("grid gap-2", field.single ? "sm:grid-cols-2" : names.length >= 4 ? "sm:grid-cols-2" : "")}>
      {names.map((name) => (
        <div key={name} className="space-y-1 rounded-lg bg-muted/50 p-2">
          <div className="flex items-center gap-2">
            {field.fixed ? (
              <span className="text-xs font-medium">{labelOf(name)}</span>
            ) : (
              <Input value={name} className="h-7 text-xs" onChange={(event) => rename(name, event.target.value)} />
            )}
            {!field.fixed && names.length > 1 && (
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-destructive"
                onClick={() => {
                  const next = { ...value };
                  delete next[name];
                  onChange(next);
                }}
              >
                删除
              </button>
            )}
          </div>
          {field.single ? (
            <Input value={value[name]} onChange={(event) => onChange({ ...value, [name]: event.target.value })} placeholder="一句话" />
          ) : (
            <Textarea rows={3} value={value[name]} placeholder="一行一条" onChange={(event) => onChange({ ...value, [name]: event.target.value })} />
          )}
        </div>
      ))}
      {!field.fixed && (
        <button
          type="button"
          className="rounded-lg border border-dashed p-2 text-xs text-muted-foreground hover:border-foreground/40 hover:text-foreground"
          onClick={() => {
            let index = names.length + 1;
            while (value[`维度 ${index}`] !== undefined) index += 1;
            onChange({ ...value, [`维度 ${index}`]: "" });
          }}
        >
          ＋ 加一组
        </button>
      )}
    </div>
  );
}

function TableEditor({ field, value, onChange }: { field: Extract<Field, { kind: "table" }>; value: TableValue; onChange: (next: TableValue) => void }) {
  const blank = () => Object.fromEntries(field.columns.map((column) => [column.key, ""]));
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            {field.columns.map((column) => <th key={column.key} className="px-2 py-1.5 font-medium">{column.label}</th>)}
            <th className="w-8" />
          </tr>
        </thead>
        <tbody>
          {value.map((row, index) => (
            <tr key={index} className="border-t">
              {field.columns.map((column) => (
                <td key={column.key} className="px-1 py-1">
                  <Input
                    value={row[column.key] ?? ""}
                    inputMode={column.number ? "decimal" : undefined}
                    className="h-8"
                    onChange={(event) => {
                      const next = value.map((item, i) => (i === index ? { ...item, [column.key]: event.target.value } : item));
                      onChange(next);
                    }}
                  />
                </td>
              ))}
              <td className="px-1 text-center">
                <button type="button" className="text-xs text-muted-foreground hover:text-destructive" onClick={() => onChange(value.filter((_, i) => i !== index))} aria-label="删除这一行">×</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="w-full border-t px-2 py-1.5 text-left text-xs text-muted-foreground hover:text-foreground" onClick={() => onChange([...value, blank()])}>
        ＋ 加一行
      </button>
    </div>
  );
}

// ---------- 页面 ----------

export function FrameworkTool() {
  // 地址带 ?kind=<框架>（首页新建图 / 大类页点了某一种过来）：选好它，自动出图也按它出（不再让系统另挑）
  const [searchParams] = useSearchParams();
  const wantedKind = searchParams.get("kind") || "";
  const preset = FIELDS[wantedKind] ? wantedKind : "";
  const drawCatalog = useDrawCatalog();
  const catalog = useQuery({
    queryKey: ["framework-catalog"],
    queryFn: () => api.get<{ items: CatalogItem[]; styles?: StyleItem[] }>("/tools/frameworks/catalog"),
    staleTime: 10 * 60 * 1000,
  });
  const [type, setType] = useState(() => preset || "swot");
  // 配色皮肤：和统计图共用一套；换了皮肤，已出的图会按新皮肤重画
  const [style, setStyle] = useState("academic");
  const styles = catalog.data?.styles ?? [];
  const fields = useMemo(() => FIELDS[type] ?? [], [type]);
  const [form, setForm] = useState<FormValue>(() => emptyForm(FIELDS[preset || "swot"]));
  const [description, setDescription] = useState("");
  const [image, setImage] = useState<{ dataUrl: string; title: string } | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  // 系统按材料换了框架时，表单要在重置之后再回填起草的条目：用 ref 把"待回填"交给这个 effect
  const pendingSpecRef = useRef<{ type: string; spec: Record<string, unknown> } | null>(null);
  // 「用示例试一试」：现在表单和描述框里是不是虚构示例（看示例时换框架，跟着换成那种框架的示例）
  const [sampled, setSampled] = useState(false);
  const [sampleLoading, setSampleLoading] = useState(false);
  const sampleSeq = useRef(0);
  const sampleCache = useRef(new Map<string, Sample>());
  const typeRef = useRef(type);
  useEffect(() => {
    typeRef.current = type;
  }, [type]);
  useEffect(() => {
    const pending = pendingSpecRef.current;
    if (pending && pending.type === type) {
      pendingSpecRef.current = null;
      setForm(fromSpec(FIELDS[type] ?? [], pending.spec));
      return;
    }
    setForm(emptyForm(FIELDS[type] ?? []));
    setImage(null);
    if (sampled) void loadSample(type);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在换框架时
  }, [type]);
  const current = catalog.data?.items.find((item) => item.id === type);
  // 选框架那一排的顺序照绘图工具总目录（和首页新建区「分析框架图」一类同序：战略与环境、组合与定位、组织与运营、问题与风险）
  const orderedItems = useMemo(() => {
    const list = catalog.data?.items ?? [];
    const order = (drawCatalog.data?.items ?? []).filter((item) => item.category === "frameworks").map((item) => item.id.replace(/^fw:/, ""));
    if (!order.length) return list;
    const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
    return [...list].sort((a, b) => rank(a.id) - rank(b.id));
  }, [catalog.data, drawCatalog.data]);

  // 刚画出来的那张是按哪份请求画的：同一份就不再画一遍（自动出图后打开表单、回填条目、换皮肤又换回来，以前都会多画一次）。
  // 排版不计次（对账 P0-5），但没必要的请求一样省掉
  const lastRendered = useRef("");
  const renderKey = (kind: string, skin: string, spec: Record<string, unknown>) => JSON.stringify({ type: kind, style: skin, spec });
  const render = useMutation({
    mutationFn: () => {
      const spec = toSpec(fields, form);
      return api.post<{ image_base64: string; title: string }>("/tools/frameworks/render", { type, style, spec })
        .then((reply) => {
          lastRendered.current = renderKey(type, style, spec);
          return reply;
        });
    },
    onSuccess: (reply) => setImage({ dataUrl: `data:image/png;base64,${reply.image_base64}`, title: reply.title }),
    onError: (error: Error) => toast.error("这张图还画不出来", error.message),
  });
  // 一步出图：描述 + 可选材料 → 系统推荐框架（没选就推荐）、起草条目、直接排版；条目回填到表单里供修改
  const [material, setMaterial] = useState<File | null>(null);
  const [autoPick, setAutoPick] = useState(!preset);
  useEffect(() => {
    if (!preset) return;
    setType(preset);
    setAutoPick(false);
  }, [preset]);
  // 带了调研材料：先报上传百分比，传完再进“正在分析并出图”（2026-12 收拢）
  const upload = useUploadProgress();
  const analyze = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append("description", description);
      if (!autoPick) form.append("type", type);
      form.append("style", style);
      form.append("lang", readLocale());
      if (material) form.append("file", material);
      const send = (options?: Parameters<typeof api.upload>[2]) =>
        api.upload<{ type: string; spec: Record<string, unknown>; title: string; image_base64?: string; render_error?: string }>("/tools/frameworks/analyze", form, options);
      return material ? upload.track(material.name, send) : send();
    },
    onSuccess: (reply) => {
      setSampled(false);
      // 这张图就是按起草的条目排的：表单回填之后的自动重画认得出是同一份，不再画一遍
      if (reply.image_base64) {
        const replyFields = FIELDS[reply.type] ?? [];
        lastRendered.current = renderKey(reply.type, style, toSpec(replyFields, fromSpec(replyFields, reply.spec)));
      }
      if (reply.type === type) {
        setForm(fromSpec(FIELDS[reply.type] ?? [], reply.spec));
      } else {
        pendingSpecRef.current = { type: reply.type, spec: reply.spec };
        setType(reply.type);
      }
      if (reply.image_base64) {
        setImage({ dataUrl: `data:image/png;base64,${reply.image_base64}`, title: reply.title });
        toast.success("已出图", "不准的地方点「改条目」调一下再生成。");
      } else {
        setFormOpen(true);
        toast.error("条目起好了，但这张图还差一点", reply.render_error || "请补齐条目再生成");
      }
    },
    onError: (error: Error) => {
      if (!userCancelled(error)) toast.error("自动出图失败", error.message);
    },
  });
  const draft = useMutation({
    mutationFn: () => api.post<{ spec: Record<string, unknown> }>("/tools/frameworks/draft", { type, description, lang: readLocale() }),
    onSuccess: (reply) => {
      setSampled(false);
      setForm(fromSpec(fields, reply.spec));
      setFormOpen(true);
      toast.success("已起草一版", "条目都在下面，核对、改过之后再点「生成图」。");
    },
    onError: (error: Error) => toast.error("起草失败", error.message),
  });

  // 从「画图」的"精细调整"带过来的那张图：条目填进表单、图照原样摆上，改哪条就在下面改
  useEffect(() => {
    const handoff = takeHandoff("frameworks");
    if (!handoff || !FIELDS[handoff.type]) return;
    if (handoff.type === type) setForm(fromSpec(FIELDS[handoff.type], handoff.spec));
    else {
      pendingSpecRef.current = { type: handoff.type, spec: handoff.spec };
      setType(handoff.type);
    }
    if (handoff.image) setImage({ dataUrl: handoff.image, title: handoff.title || "" });
    setFormOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 进页面取一次
  }, []);

  const setField = (key: string, next: string | MapValue | TableValue) => setForm((prev) => ({ ...prev, [key]: next }));

  /** 用示例试一试：示例正文填进描述框、示例条目填进表单，本机排版出图——不问模型、不计次（点「自动出图」才按正文起草、计次） */
  //  点了才取那一份（取的时候按钮转圈；取的途中换了框架或又点了一次，只认最后一次、且还是这种框架才填）
  async function loadSample(kind: string) {
    const kindFields = FIELDS[kind] ?? [];
    const seq = ++sampleSeq.current;
    let item = sampleCache.current.get(kind);
    if (!item) {
      setSampleLoading(true);
      try {
        item = await api.get<Sample>(`/tools/frameworks/sample/${encodeURIComponent(kind)}`);
        sampleCache.current.set(kind, item);
      } catch (error) {
        if (seq === sampleSeq.current) toast.error("示例没取到", (error as Error).message || "请稍后再试，或在上面粘一段你的材料。");
        return;
      } finally {
        if (seq === sampleSeq.current) setSampleLoading(false);
      }
    }
    if (seq !== sampleSeq.current || kind !== typeRef.current) return;
    if (!item?.sample || !Object.keys(item.sample).length) {
      toast.error("这种框架暂时没有示例", "在上面粘一段材料，系统按你的内容起草。");
      return;
    }
    const filled = fromSpec(kindFields, item.sample);
    const spec = toSpec(kindFields, filled);
    if (item.sample_text) setDescription(item.sample_text);
    setForm(filled);
    setFormOpen(true);
    setSampled(true);
    api.post<{ image_base64: string; title: string }>("/tools/frameworks/render", { type: kind, style, spec })
      .then((reply) => {
        lastRendered.current = renderKey(kind, style, spec);
        setImage({ dataUrl: `data:image/png;base64,${reply.image_base64}`, title: reply.title });
      })
      .catch((error: Error) => toast.error("示例没画出来", error.message));
  }

  // 页面上的图是预览（服务端垫了浅色网格、限了分辨率、不盖水印）；下载 / 送进画布用同一份请求体向服务端要（FigureResultActions）
  const actionBody = () => ({ type, style, spec: toSpec(fields, form) });

  // 一边填一边重画：表单开着时改了条目，900ms 后自动排版；没填齐就在图下轻声说，不弹提示
  const [liveError, setLiveError] = useState("");
  const liveKey = JSON.stringify(form);
  const liveReady = useRef(false);
  useEffect(() => {
    if (!formOpen) {
      liveReady.current = false;
      return;
    }
    if (!liveReady.current) {
      liveReady.current = true;
      return;
    }
    const timer = window.setTimeout(async () => {
      const spec = toSpec(fields, form);
      const key = renderKey(type, style, spec);
      if (key === lastRendered.current) {
        setLiveError("");
        return;
      }
      try {
        const reply = await api.post<{ image_base64: string; title: string }>("/tools/frameworks/render", { type, style, spec });
        lastRendered.current = key;
        setImage({ dataUrl: `data:image/png;base64,${reply.image_base64}`, title: reply.title });
        setLiveError("");
      } catch (error) {
        const message = (error as Error).message || "";
        setLiveError(message.includes("缺少") ? "条目填齐后自动出图" : message);
      }
    }, 900);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只盯表单快照
  }, [liveKey, formOpen]);

  // 换皮肤：已经出了图就按新皮肤重画一张（条目不变）
  const styleReady = useRef(false);
  useEffect(() => {
    if (!styleReady.current) {
      styleReady.current = true;
      return;
    }
    if (!image) return;
    const spec = toSpec(fields, form);
    const key = renderKey(type, style, spec);
    if (key === lastRendered.current) return;
    api.post<{ image_base64: string; title: string }>("/tools/frameworks/render", { type, style, spec })
      .then((reply) => {
        lastRendered.current = key;
        setImage({ dataUrl: `data:image/png;base64,${reply.image_base64}`, title: reply.title });
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在换皮肤时重画
  }, [style]);

  const materialInput = useRef<HTMLInputElement>(null);
  const canAnalyze = Boolean(description.trim() || material);
  /** 主按钮：有材料就按材料起草并出图（要问系统，计次）；没有材料、条目自己填了，就按条目排版（不计次） */
  const generate = () => {
    if (canAnalyze) analyze.mutate();
    else render.mutate();
  };
  const samplePath = current ? `/tools/frameworks/preview/${encodeURIComponent(current.id)}?style=${encodeURIComponent(style)}&size=lg` : "";

  /** 条目：系统起草的、示例填的、自己填的都在这里改；改了右边自动重画 */
  const entries = (
    <Disclosure label={formOpen ? "条目" : image ? "改条目" : "自己填条目"} openLabel="条目" open={formOpen} onOpenChange={setFormOpen}>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="fw-title">图名</Label>
          <Input id="fw-title" value={String(form.title || "")} placeholder={current ? `如：${current.example.title ?? current.name}` : ""} onChange={(event) => setField("title", event.target.value)} />
        </div>
        {fields.map((field) => (
          <div key={field.key} className="space-y-1.5">
            <Label htmlFor={`fw-${field.key}`} className="flex items-center gap-1.5">
              {field.label}
              {field.hint && <InfoTip text={field.hint} />}
            </Label>
            {field.kind === "text" && <Input id={`fw-${field.key}`} value={String(form[field.key] || "")} placeholder={field.placeholder} onChange={(event) => setField(field.key, event.target.value)} />}
            {field.kind === "number" && <Input id={`fw-${field.key}`} inputMode="decimal" value={String(form[field.key] || "")} placeholder={field.placeholder} onChange={(event) => setField(field.key, event.target.value)} />}
            {field.kind === "lines" && <Textarea id={`fw-${field.key}`} rows={4} value={String(form[field.key] || "")} placeholder={field.placeholder ?? "一行一条"} onChange={(event) => setField(field.key, event.target.value)} />}
            {field.kind === "map" && <MapEditor field={field} value={(form[field.key] as MapValue) || {}} onChange={(next) => setField(field.key, next)} />}
            {field.kind === "table" && <TableEditor field={field} value={(form[field.key] as TableValue) || []} onChange={(next) => setField(field.key, next)} />}
          </div>
        ))}
        <TextButton loading={draft.isPending} disabled={!description.trim()} onClick={() => draft.mutate()}>按上面的材料只起草条目</TextButton>
      </div>
    </Disclosure>
  );

  return (
    <FigureWorkbench
      ask={(
        <WorkbenchAsk
          htmlFor="fw-desc"
          hint="粘一段正文，或一句话说清研究对象。"
          tip="写清研究对象、行业、阶段和你已经知道的情况，或上传调研材料（.docx / .txt）。系统按材料推荐框架、起草条目并直接排版；起草的是文字，数字不会编。出来后不准的地方在下面的「条目」里改。"
          onSample={current ? () => void loadSample(type) : undefined}
          sampleLoading={sampleLoading}
          sampleDisabled={analyze.isPending}
          sampled={sampled}
          tools={(
            <>
              <input
                ref={materialInput}
                type="file"
                accept=".docx,.txt,.md"
                className="hidden"
                onChange={(event) => {
                  setMaterial(event.target.files?.[0] ?? null);
                  event.target.value = "";
                }}
              />
              <TextButton onClick={() => materialInput.current?.click()}><Upload aria-hidden />{material ? material.name.slice(0, 18) : "上传材料"}</TextButton>
              {material && <TextButton tone="danger" onClick={() => setMaterial(null)}>去掉</TextButton>}
            </>
          )}
          footer={(
            <>
              {/* 读材料、选框架、起草条目再排版是一个请求等到底：说在做什么、已用几秒（一般要多久还没量过，不写） */}
              <UploadProgress upload={upload} processingLabel="已上传，正在分析并出图…" />
              <LongWait active={analyze.isPending} art="chart" title="正在分析并出图" detail="挑框架、起草条目、排成图。" />
              {entries}
            </>
          )}
        >
          <Textarea
            id="fw-desc"
            rows={6}
            value={description}
            className="text-body-lg leading-7"
            placeholder={"可以直接粘一段正文，例如：\n本文以某二线城市连锁社区生鲜店为研究对象。该企业门店密度高、损耗率低，但自有品牌占比低、数字化能力弱；2023 年起面对会员店下沉与租金上涨……"}
            onChange={(event) => setDescription(event.target.value)}
          />
        </WorkbenchAsk>
      )}
      style={(
        <WorkbenchStyle>
          <StyleRow label="图型" tip="SWOT、PEST、五力这些是定性分析，条目是文字，可以让系统按你的研究对象先起草一版再改；BCG 与风险矩阵里的数字（份额、增长率、概率、影响）要你自己填，系统不编数。">
            {catalog.isError && !catalog.data ? (
              <LoadError title="框架目录读不到" error={catalog.error} compact retrying={catalog.isFetching} onRetry={() => void catalog.refetch()} />
            ) : (
              <KindField
                name={current?.name ?? ""}
                thumb={current ? `/tools/frameworks/preview/${encodeURIComponent(current.id)}?style=${encodeURIComponent(style)}` : undefined}
                glyph={current && ICONS[current.id] ? <span className="kind-glyph kind-glyph-sm">{ICONS[current.id]()}</span> : undefined}
                note={autoPick ? "按材料自动挑" : <>已选定 · <TextButton className="align-baseline text-caption" onClick={() => setAutoPick(true)}>改回自动挑</TextButton></>}
              >
                {(close) => (
                  <KindGallery
                    items={orderedItems.map((item) => ({
                      id: item.id, name: item.name, summary: item.guidance,
                      thumb: `/tools/frameworks/preview/${encodeURIComponent(item.id)}?style=${encodeURIComponent(style)}`,
                    }))}
                    value={type}
                    loading={catalog.isLoading}
                    onPick={(id) => {
                      setType(id);
                      setAutoPick(false);
                      close();
                    }}
                  />
                )}
              </KindField>
            )}
          </StyleRow>
          {styles.length > 1 && (
            <StyleRow label="配色">
              <OptionChips label="配色" options={styles.map((item) => ({ id: item.id, label: item.name, colors: item.colors, hint: item.hint }))} value={style} onChange={setStyle} />
            </StyleRow>
          )}
        </WorkbenchStyle>
      )}
      action={(
        <WorkbenchAction
          product="frameworks"
          onClick={generate}
          loading={analyze.isPending || render.isPending}
          disabled={!canAnalyze && !formOpen}
          tip="按材料起草条目并出图要问系统，计一次；之后改条目、换图型、换配色都是重新排版，不计次。"
        />
      )}
      preview={(
        <PreviewStage
          src={image?.dataUrl}
          sample={samplePath || undefined}
          alt={image?.title || current?.name || "分析框架图"}
          updating={render.isPending}
          caption={image
            ? (formOpen ? (liveError === "条目填齐后自动出图" ? liveError : liveError ? `图暂时画不出来：${liveError}` : "改动会自动重画") : undefined)
            : "示例条目；你的图按你的材料起草。"}
          badge={image ? <GeneratedLabel /> : undefined}
          actions={image ? <FigureResultActions base="/tools/frameworks" body={actionBody} title={image.title || String(form.title || "") || current?.name || "框架图"} /> : undefined}
        />
      )}
    />
  );
}
