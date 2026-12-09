import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  CircleAlert,
  Download,
  FileSpreadsheet,
  PenTool,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { api, userCancelled } from "@/lib/api";
import { blobToDataUrl } from "@/lib/download";
import { useUploadProgress } from "@/lib/useUpload";
import { cn } from "@/lib/utils";
import { pngDataUrlToPdfBlob } from "@/lib/watermark";
import { GeneratedLabel } from "@/components/GeneratedLabel";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/infotip";
import { Input } from "@/components/ui/input";
import { MoreMenu, type MoreMenuItem } from "@/components/ui/more-menu";
import { LongWait } from "@/components/ui/long-wait";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { Textarea } from "@/components/ui/textarea";
import { UploadProgress } from "@/components/ui/upload-progress";
import { toast } from "@/components/ui/toast";
import { postForFile, safeFilename, saveFile } from "@/features/diagrams/diagramApi";
import { takeHandoff } from "@/features/draw/figureHandoff";
import { FileGlyph } from "@/components/ui/icon-chip";
import {
  FigureWorkbench, KindField, KindGallery, PreviewStage, StyleRow, WorkbenchAction, WorkbenchAsk, WorkbenchError, WorkbenchStyle,
} from "@/features/draw/workbench/FigureWorkbench";

/** 设计类图版（backend/design_board_routes.py）：选图版 → 自己填（或粘一段描述先整理一版、上传数据）→ 预览 →
 *  下载 PNG / SVG / 源文件，或送进画布逐个改字、挪框、改颜色。
 *
 *  表单不是每种图版手写一份：字段从目录接口来（text / textarea / lines / select / axis / table / stages / phases / groups 九种控件）。
 *  调研发现那几栏（画像、痛点、情绪分、竞品位置、KANO 频数、访谈记录……）旁边标「调研」：只填真实调研得到的，没调研就空着，
 *  图上留空位、角上标「待调研」；先写设想的在条目前加「假设：」。排版不计次，改一个字自动重画；只有按材料整理（「生成」）要计次。
 *
 *  版式是六类图共用的骨架（2026-12-06，features/draw/workbench/FigureWorkbench.tsx）：左栏「要画什么」（调研材料，下面是按字段搭的
 *  图版内容）→「样式」（图型）→「生成」；右栏固定大小的预览，表单还空着时是这种图版的示例，填了就是你的图，点一下看大图。 */

type Column = { key: string; label: string; kind: "text" | "number" | "bool"; optional?: boolean };
type Lane = { key: string; label: string; type: "lines" | "number" | "text" | "textarea"; finding?: boolean; min?: number; max?: number; hint?: string };
type Field = {
  key: string;
  type: "text" | "textarea" | "lines" | "select" | "axis" | "table" | "stages" | "phases" | "groups";
  label: string;
  hint?: string;
  placeholder?: string | Record<string, string>;
  finding?: boolean;
  max?: number;
  min?: number;
  max_items?: number;
  max_rows?: number;
  columns?: Column[];
  lanes?: Lane[];
  phases?: { key: string; label: string }[];
  options?: { value: string; label: string }[];
};
type Spec = Record<string, unknown>;
type KindItem = { id: string; name: string; summary: string; guidance: string; fields: Field[]; example: Spec };
type Catalog = { items: KindItem[]; formats: string[] };
type KanoRow = {
  no: number; name: string; counts: Record<string, number> | null; n: number; category: string; category_name: string;
  better: number | null; worse: number | null;
};
type RenderReply = {
  ok: boolean; kind: string; name: string; title: string; image_base64: string; width: number; height: number;
  pending: boolean; pending_reasons: string[]; spec: Spec; formats: string[];
  kano?: { rows: KanoRow[]; lines: { better: number; worse: number; by: string }; respondents: number };
};

type Row = Record<string, string | boolean>;
type FormValue = Record<string, unknown>;

const TABLE_KINDS = new Set(["kano", "positioning", "affinity"]);
const UPLOAD_LABEL: Record<string, string> = { kano: "上传问卷数据", positioning: "上传得分表", affinity: "上传调研记录" };
const UPLOAD_TIP: Record<string, string> = {
  kano: "问卷软件导出的 Excel / CSV：每个功能一列正向题（“如果有这个功能……”）、一列反向题（“如果没有……”），回答写喜欢 / 理所当然 / 无所谓 / 能忍受 / 不喜欢，或 1–5。系统按 KANO 评价表算出各功能的六类人数；已经算好六类人数或 Better、Worse 的表也能直接传。",
  positioning: "Excel / CSV：一列名称、两列得分（横轴、纵轴），可以再加一列“本产品”打勾。表头会当成两个轴的名字。",
  affinity: "Excel / CSV（一列记录，可以再有“主题”“受访者”列），或 TXT / Word：一行一条访谈 / 观察记录，写“主题：××”分组。",
};
const UPLOAD_ACCEPT: Record<string, string> = {
  kano: ".xlsx,.xls,.csv,.tsv",
  positioning: ".xlsx,.xls,.csv,.tsv",
  affinity: ".xlsx,.xls,.csv,.tsv,.txt,.md,.docx",
};
const FINDING_TIP = "这一栏是调研发现：只填你真实调研（访谈、问卷、观察）得到的。没做调研就空着，图上会留空位、角上标「待调研」；先写设想的，在那一条前面加「假设：」，图上会标出来。";
const LINES_PLACEHOLDER = "一行一条";
const UPLOAD_LIMIT = 8 * 1024 * 1024;

/* ── 表单值 ⇄ 规格 ─────────────────────────────────────────────────────────── */

const linesOf = (text: unknown) => String(text ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
const textOf = (value: unknown) => (Array.isArray(value) ? value.map((item) => String(item ?? "")).join("\n") : value == null ? "" : String(value));

function emptyRow(columns: Column[]): Row {
  return Object.fromEntries(columns.map((column) => [column.key, column.kind === "bool" ? false : ""]));
}

function emptyLaneRecord(lanes: Lane[]): Record<string, string> {
  return Object.fromEntries(lanes.map((lane) => [lane.key, ""]));
}

function emptyValue(field: Field): unknown {
  switch (field.type) {
    case "axis":
      return { name: "", low: "", high: "", min: "", max: "" };
    case "table":
      return [emptyRow(field.columns ?? [])];
    case "stages":
      // 和图上空表时的占位一样多（阶段 1–4），表单和预览对得上
      return [1, 2, 3, 4].map(() => ({ name: "", ...emptyLaneRecord(field.lanes ?? []) }));
    case "phases":
      return Object.fromEntries((field.phases ?? []).map((phase) => [phase.key, emptyLaneRecord(field.lanes ?? [])]));
    case "groups":
      return [1, 2, 3].map(() => emptyLaneRecord(field.lanes ?? []));
    case "select":
      return field.options?.[0]?.value ?? "";
    default:
      return "";
  }
}

function emptyForm(fields: Field[]): FormValue {
  return Object.fromEntries(fields.map((field) => [field.key, emptyValue(field)]));
}

/** 服务端给的规格（示例、整理出来的、上传读出来的）→ 表单值 */
function toForm(field: Field, raw: unknown): unknown {
  if (raw === undefined || raw === null) return emptyValue(field);
  switch (field.type) {
    case "axis": {
      const axis = (raw ?? {}) as Record<string, unknown>;
      return { name: textOf(axis.name), low: textOf(axis.low), high: textOf(axis.high), min: textOf(axis.min), max: textOf(axis.max) };
    }
    case "table": {
      const rows = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
      const out = rows.map((row) => {
        const flat: Record<string, unknown> = { ...row, ...((row?.counts as Record<string, unknown> | undefined) ?? {}) };
        return Object.fromEntries((field.columns ?? []).map((column) => [column.key, column.kind === "bool" ? Boolean(flat[column.key]) : textOf(flat[column.key])]));
      }) as Row[];
      return out.length ? out : [emptyRow(field.columns ?? [])];
    }
    case "stages": {
      const stages = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
      return stages.map((stage) => ({ name: textOf(stage.name), ...Object.fromEntries((field.lanes ?? []).map((lane) => [lane.key, textOf(stage[lane.key])])) }));
    }
    case "phases": {
      const phases = (raw ?? {}) as Record<string, Record<string, unknown>>;
      return Object.fromEntries((field.phases ?? []).map((phase) => [phase.key, Object.fromEntries((field.lanes ?? []).map((lane) => [lane.key, textOf(phases[phase.key]?.[lane.key])]))]));
    }
    case "groups": {
      const groups = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
      return groups.map((group) => Object.fromEntries((field.lanes ?? []).map((lane) => [lane.key, textOf(group[lane.key])])));
    }
    case "select":
      return String(raw) || emptyValue(field);
    default:
      return textOf(raw);
  }
}

function fromSpec(fields: Field[], spec: Spec): FormValue {
  return Object.fromEntries(fields.map((field) => [field.key, toForm(field, spec[field.key])]));
}

const blankNumber = (text: unknown) => (String(text ?? "").trim() === "" ? null : String(text).trim());

function laneValue(lane: Lane, text: unknown): unknown {
  if (lane.type === "lines") return linesOf(text);
  if (lane.type === "number") return blankNumber(text);
  return String(text ?? "").trim();
}

/** 表单值 → 交给服务端的规格（数字照原样的字交过去，服务端校正，填错了回一句人话） */
function toSpec(fields: Field[], form: FormValue): Spec {
  const spec: Spec = {};
  for (const field of fields) {
    const value = form[field.key];
    switch (field.type) {
      case "lines":
        spec[field.key] = linesOf(value);
        break;
      case "axis": {
        const axis = (value ?? {}) as Record<string, string>;
        spec[field.key] = { name: (axis.name ?? "").trim(), low: (axis.low ?? "").trim(), high: (axis.high ?? "").trim(), min: blankNumber(axis.min), max: blankNumber(axis.max) };
        break;
      }
      case "table": {
        const rows = ((value as Row[]) ?? []).filter((row) => Object.values(row).some((cell) => (typeof cell === "string" ? cell.trim() : false)));
        spec[field.key] = rows.map((row) => Object.fromEntries((field.columns ?? []).map((column) => [
          column.key, column.kind === "bool" ? Boolean(row[column.key]) : column.kind === "number" ? blankNumber(row[column.key]) : String(row[column.key] ?? "").trim(),
        ])));
        break;
      }
      case "stages":
        spec[field.key] = ((value as Record<string, string>[]) ?? [])
          .filter((stage) => Object.values(stage).some((cell) => String(cell ?? "").trim()))
          .map((stage) => ({ name: (stage.name ?? "").trim(), ...Object.fromEntries((field.lanes ?? []).map((lane) => [lane.key, laneValue(lane, stage[lane.key])])) }));
        break;
      case "phases": {
        const phases = (value ?? {}) as Record<string, Record<string, string>>;
        spec[field.key] = Object.fromEntries((field.phases ?? []).map((phase) => [phase.key, Object.fromEntries((field.lanes ?? []).map((lane) => [lane.key, laneValue(lane, phases[phase.key]?.[lane.key])]))]));
        break;
      }
      case "groups":
        spec[field.key] = ((value as Record<string, string>[]) ?? [])
          .filter((group) => Object.values(group).some((cell) => String(cell ?? "").trim()))
          .map((group) => Object.fromEntries((field.lanes ?? []).map((lane) => [lane.key, laneValue(lane, group[lane.key])])));
        break;
      default:
        spec[field.key] = String(value ?? "").trim();
    }
  }
  return spec;
}

function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const coefficient = (value: number | null | undefined) => (value === null || value === undefined ? "—" : Math.abs(value).toFixed(2));

/* ── 小部件 ─────────────────────────────────────────────────────────────── */

function FindingMark() {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="rounded-full bg-muted px-1.5 text-2xs leading-[18px] text-muted-foreground">调研</span>
      <InfoTip text={FINDING_TIP} />
    </span>
  );
}

function FieldTitle({ label, hint, finding, htmlFor }: { label: string; hint?: string; finding?: boolean; htmlFor?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <label htmlFor={htmlFor} className="text-body-sm font-medium">{label}</label>
      {hint && <InfoTip text={hint} />}
      {finding && <FindingMark />}
    </div>
  );
}

function SmallLabel({ text, finding, hint }: { text: string; finding?: boolean; hint?: string }) {
  return (
    <span className="flex items-center gap-1 text-caption text-muted-foreground">
      {text}
      {hint && <InfoTip text={hint} />}
      {finding && <span className="rounded-full bg-muted px-1.5 text-micro leading-4">调研</span>}
    </span>
  );
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-3.5"
    >
      {children}
    </button>
  );
}

function AddButton({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border px-3 py-2.5 text-body-sm text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-3.5"
    >
      <Plus />
      {children}
    </button>
  );
}

function LaneInput({ lane, value, onChange, idPrefix }: { lane: Lane; value: string; onChange: (next: string) => void; idPrefix: string }) {
  const id = `${idPrefix}-${lane.key}`;
  return (
    <label htmlFor={id} className="block space-y-1">
      <SmallLabel text={lane.label} finding={lane.finding} hint={lane.hint} />
      {lane.type === "number" ? (
        <Input id={id} inputMode="decimal" value={value} placeholder={lane.min !== undefined ? `${lane.min} 到 ${lane.max}，没调研就空着` : ""} className="h-8 rounded-lg" onChange={(event) => onChange(event.target.value)} />
      ) : lane.type === "text" ? (
        <Input id={id} value={value} className="h-8 rounded-lg" onChange={(event) => onChange(event.target.value)} />
      ) : (
        <Textarea id={id} rows={lane.type === "textarea" ? 2 : 2} value={value} placeholder={lane.type === "lines" ? LINES_PLACEHOLDER : ""} className="min-h-[52px] rounded-lg text-body-sm md:text-body-sm" onChange={(event) => onChange(event.target.value)} />
      )}
    </label>
  );
}

/** 一段里填了几项（收起时那一行写“已填 2/6 项”） */
function filledCount(lanes: Lane[], record: Record<string, string> | undefined): number {
  return lanes.filter((lane) => String(record?.[lane.key] ?? "").trim()).length;
}

/** 一段的“展开 / 收起”。2026-10-14：以前四五段 × 六个输入框全摊开，设计图版一页三四千像素高；现在默认只展开第一段，
 *  其余收成一行（已填几项），点开再填——和 iOS 设置里的分组一样，一次只看一段 */
function FoldToggle({ open, filled, total, onToggle }: { open: boolean; filled: number; total: number; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="flex w-full items-center gap-1.5 rounded-md text-left text-caption text-muted-foreground transition-colors hover:text-foreground"
    >
      <ChevronDown className={cn("size-3.5 shrink-0 transition-transform duration-200", !open && "-rotate-90")} />
      {open ? "收起" : `展开填写 · 已填 ${filled}/${total} 项`}
    </button>
  );
}

/** 每一段的底子：浅底圆角、不描边（外面已经是一张卡，2026-10-14 以前是卡里一格一个描边框） */
const FOLD_BOX = "min-w-0 space-y-2.5 rounded-xl bg-muted/40 p-3";

function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length) return items;
  const next = items.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/* ── 各种字段的编辑器 ───────────────────────────────────────────────────── */

function StagesEditor({ field, value, onChange }: { field: Field; value: Record<string, string>[]; onChange: (next: Record<string, string>[]) => void }) {
  const lanes = field.lanes ?? [];
  const max = field.max ?? 8;
  const set = (index: number, key: string, text: string) => onChange(value.map((stage, i) => (i === index ? { ...stage, [key]: text } : stage)));
  // 展开着的是哪一段（-1 = 都收起）；挪动、删除后照名次走，不追着那一段跑
  const [open, setOpen] = useState(0);
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        {value.map((stage, index) => (
          <div key={index} className={FOLD_BOX}>
            <div className="flex items-center gap-1.5">
              <span className="w-5 shrink-0 text-center text-caption tabular-nums text-muted-foreground">{index + 1}</span>
              <Input value={stage.name ?? ""} placeholder="阶段名" aria-label={`第 ${index + 1} 个阶段的名字`} className="h-8 min-w-0 rounded-lg bg-background" onChange={(event) => set(index, "name", event.target.value)} />
              <IconButton label="往前挪" disabled={index === 0} onClick={() => onChange(moveItem(value, index, index - 1))}><ArrowUp /></IconButton>
              <IconButton label="往后挪" disabled={index === value.length - 1} onClick={() => onChange(moveItem(value, index, index + 1))}><ArrowDown /></IconButton>
              <IconButton label="删掉这个阶段" disabled={value.length <= 1} onClick={() => onChange(value.filter((_, i) => i !== index))}><Trash2 /></IconButton>
            </div>
            <FoldToggle open={open === index} filled={filledCount(lanes, stage)} total={lanes.length} onToggle={() => setOpen(open === index ? -1 : index)} />
            {open === index && lanes.map((lane) => (
              <LaneInput key={lane.key} lane={lane} idPrefix={`${field.key}-${index}`} value={stage[lane.key] ?? ""} onChange={(text) => set(index, lane.key, text)} />
            ))}
          </div>
        ))}
      </div>
      <AddButton disabled={value.length >= max} onClick={() => { onChange([...value, { name: "", ...emptyLaneRecord(lanes) }]); setOpen(value.length); }}>
        {value.length >= max ? `最多 ${max} 个阶段` : "加一个阶段"}
      </AddButton>
    </div>
  );
}

function PhasesEditor({ field, value, onChange }: { field: Field; value: Record<string, Record<string, string>>; onChange: (next: Record<string, Record<string, string>>) => void }) {
  const phases = field.phases ?? [];
  const [open, setOpen] = useState(phases[0]?.key ?? "");
  return (
    <div className="space-y-2">
      {phases.map((phase) => (
        <div key={phase.key} className={FOLD_BOX}>
          <p className="text-body-sm font-medium">{phase.label}</p>
          <FoldToggle open={open === phase.key} filled={filledCount(field.lanes ?? [], value?.[phase.key])} total={(field.lanes ?? []).length}
            onToggle={() => setOpen(open === phase.key ? "" : phase.key)} />
          {open === phase.key && (field.lanes ?? []).map((lane) => (
            <LaneInput key={lane.key} lane={lane} idPrefix={`${field.key}-${phase.key}`} value={value?.[phase.key]?.[lane.key] ?? ""}
              onChange={(text) => onChange({ ...value, [phase.key]: { ...(value?.[phase.key] ?? {}), [lane.key]: text } })} />
          ))}
        </div>
      ))}
    </div>
  );
}

function GroupsEditor({ field, value, onChange }: { field: Field; value: Record<string, string>[]; onChange: (next: Record<string, string>[]) => void }) {
  const lanes = field.lanes ?? [];
  const max = field.max ?? 12;
  const [open, setOpen] = useState(0);
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        {value.map((group, index) => (
          <div key={index} className={FOLD_BOX}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-caption text-muted-foreground">{`第 ${index + 1} 组`}</span>
              <IconButton label="删掉这一组" disabled={value.length <= 1} onClick={() => onChange(value.filter((_, i) => i !== index))}><Trash2 /></IconButton>
            </div>
            <FoldToggle open={open === index} filled={filledCount(lanes, group)} total={lanes.length} onToggle={() => setOpen(open === index ? -1 : index)} />
            {open === index && lanes.map((lane) => (
              <LaneInput key={lane.key} lane={lane} idPrefix={`${field.key}-${index}`} value={group[lane.key] ?? ""}
                onChange={(text) => onChange(value.map((item, i) => (i === index ? { ...item, [lane.key]: text } : item)))} />
            ))}
          </div>
        ))}
      </div>
      <AddButton disabled={value.length >= max} onClick={() => { onChange([...value, emptyLaneRecord(lanes)]); setOpen(value.length); }}>
        {value.length >= max ? `最多 ${max} 组` : "加一组"}
      </AddButton>
    </div>
  );
}

/** 表格：一行一张小卡片（手机上不横向滚动），名字那一格占满一行，数字排成小格子 */
function TableEditor({ field, value, onChange }: { field: Field; value: Row[]; onChange: (next: Row[]) => void }) {
  const columns = field.columns ?? [];
  const [first, ...rest] = columns;
  const max = field.max_rows ?? 20;
  const set = (index: number, key: string, cell: string | boolean) => onChange(value.map((row, i) => (i === index ? { ...row, [key]: cell } : row)));
  return (
    <div className="space-y-2.5">
      {value.map((row, index) => (
        <div key={index} className="min-w-0 space-y-2 rounded-xl border border-border/70 bg-card p-3">
          <div className="flex items-center gap-1.5">
            <Input value={String(row[first.key] ?? "")} placeholder={first.label} aria-label={first.label} className="h-8 min-w-0 rounded-lg" onChange={(event) => set(index, first.key, event.target.value)} />
            <IconButton label="删掉这一行" disabled={value.length <= 1} onClick={() => onChange(value.filter((_, i) => i !== index))}><Trash2 /></IconButton>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {rest.map((column) =>
              column.kind === "bool" ? (
                <label key={column.key} className="flex h-8 items-center gap-2 self-end text-body-sm">
                  <input type="checkbox" checked={Boolean(row[column.key])} className="size-4 accent-[var(--foreground)]" onChange={(event) => set(index, column.key, event.target.checked)} />
                  {column.label}
                </label>
              ) : (
                <label key={column.key} className="min-w-0 space-y-1">
                  <span className="block truncate text-caption text-muted-foreground">{column.label}</span>
                  <Input value={String(row[column.key] ?? "")} inputMode={column.kind === "number" ? "decimal" : undefined} className="h-8 rounded-lg" onChange={(event) => set(index, column.key, event.target.value)} />
                </label>
              ),
            )}
          </div>
        </div>
      ))}
      <AddButton disabled={value.length >= max} onClick={() => onChange([...value, emptyRow(columns)])}>
        {value.length >= max ? `最多 ${max} 行` : "加一行"}
      </AddButton>
    </div>
  );
}

function AxisEditor({ field, value, onChange }: { field: Field; value: Record<string, string>; onChange: (next: Record<string, string>) => void }) {
  const placeholder = (field.placeholder ?? {}) as Record<string, string>;
  const cell = (key: string, label: string, hint?: string, numeric?: boolean) => (
    <label key={key} className="min-w-0 space-y-1">
      <span className="block truncate text-caption text-muted-foreground">{label}</span>
      <Input value={value?.[key] ?? ""} placeholder={hint} inputMode={numeric ? "decimal" : undefined} className="h-8 rounded-lg" onChange={(event) => onChange({ ...value, [key]: event.target.value })} />
    </label>
  );
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <div className="col-span-2">{cell("name", "维度", placeholder.name)}</div>
      {cell("low", "低端说法", placeholder.low)}
      {cell("high", "高端说法", placeholder.high)}
      {cell("min", "最小值", "可选，如 0", true)}
      {cell("max", "最大值", "可选，如 10", true)}
    </div>
  );
}

function FieldEditor({ field, value, onChange }: { field: Field; value: unknown; onChange: (next: unknown) => void }) {
  const id = `board-${field.key}`;
  const placeholder = typeof field.placeholder === "string" ? field.placeholder : undefined;
  let control: React.ReactNode;
  switch (field.type) {
    case "text":
      control = <Input id={id} value={String(value ?? "")} placeholder={placeholder} maxLength={field.max} className="rounded-lg" onChange={(event) => onChange(event.target.value)} />;
      break;
    case "textarea":
      control = <Textarea id={id} rows={2} value={String(value ?? "")} placeholder={placeholder} className="rounded-lg" onChange={(event) => onChange(event.target.value)} />;
      break;
    case "lines":
      control = <Textarea id={id} rows={3} value={String(value ?? "")} placeholder={placeholder ?? LINES_PLACEHOLDER} className="rounded-lg" onChange={(event) => onChange(event.target.value)} />;
      break;
    case "select":
      control = <Segmented ariaLabel={field.label} value={String(value ?? "")} options={(field.options ?? []).map((option) => ({ value: option.value, label: option.label }))} onChange={(next) => onChange(next)} />;
      break;
    case "axis":
      control = <AxisEditor field={field} value={(value ?? {}) as Record<string, string>} onChange={onChange} />;
      break;
    case "table":
      control = <TableEditor field={field} value={(value ?? []) as Row[]} onChange={onChange} />;
      break;
    case "stages":
      control = <StagesEditor field={field} value={(value ?? []) as Record<string, string>[]} onChange={onChange} />;
      break;
    case "phases":
      control = <PhasesEditor field={field} value={(value ?? {}) as Record<string, Record<string, string>>} onChange={onChange} />;
      break;
    case "groups":
      control = <GroupsEditor field={field} value={(value ?? []) as Record<string, string>[]} onChange={onChange} />;
      break;
  }
  return (
    <div className="min-w-0 space-y-2">
      <FieldTitle label={field.label} hint={field.hint} finding={field.finding} htmlFor={["text", "textarea", "lines"].includes(field.type) ? id : undefined} />
      {control}
    </div>
  );
}

/** 看大图：全屏白底，图按原尺寸摆（手机上能拖着看）；点空白处、右上角或按 Esc 关 */
/* ── 页面 ─────────────────────────────────────────────────────────────── */

export function DesignBoardTool() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const catalog = useQuery({
    queryKey: ["design-board-catalog"],
    queryFn: () => api.get<Catalog>("/tools/design-boards/catalog"),
    staleTime: 10 * 60 * 1000,
  });
  const items = useMemo(() => catalog.data?.items ?? [], [catalog.data]);
  const wanted = searchParams.get("kind") || "";
  const [kindId, setKindId] = useState(wanted || "journey");
  const kind = items.find((item) => item.id === kindId) ?? items[0];
  const fields = useMemo(() => kind?.fields ?? [], [kind]);
  // 每种图版各存一份表单：换着看不丢已经填的
  const [forms, setForms] = useState<Record<string, FormValue>>({});
  const form = useMemo(() => (kind ? forms[kind.id] ?? emptyForm(kind.fields) : {}), [forms, kind]);
  const setForm = (next: FormValue) => kind && setForms((prev) => ({ ...prev, [kind.id]: next }));
  const setField = (key: string, value: unknown) => setForm({ ...form, [key]: value });

  const [description, setDescription] = useState("");
  const [material, setMaterial] = useState<File | null>(null);
  const [draftNotes, setDraftNotes] = useState<string[]>([]);
  // 「图版内容」那张按字段搭的表单：先收着（左栏才不会一进来就几屏长），用了示例、整理出一版、读了数据就摊开
  const [contentOpen, setContentOpen] = useState(false);
  const [busy, setBusy] = useState<"" | "draft" | "parse" | "canvas" | "png" | "svg" | "pdf" | "drawio">("");
  // 传材料整理、传数据读表：先报上传百分比（2026-12 收拢）
  const upload = useUploadProgress();
  const [result, setResult] = useState<RenderReply | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState("");
  const materialInput = useRef<HTMLInputElement>(null);
  const dataInput = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  // 地址里带着 ?kind= 的（「一键画图」里点名了某种图版）：选上它
  useEffect(() => {
    if (wanted && wanted !== kindId) setKindId(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只认地址里的
  }, [wanted]);

  // 从「一键画图」带过来的：选好图版、那段话填进描述框（不自动整理——整理要计次，等客户自己点）；
  // 那边已经整理出一版的，等这种图版的表单字段到了，把那一版连同整理说明直接带出来（不用再整理一次）
  const [carried, setCarried] = useState<{ kind: string; spec: Spec; notes: string[] } | null>(null);
  useEffect(() => {
    const handoff = takeHandoff("design-boards");
    if (!handoff) return;
    if (handoff.kind) pick(handoff.kind);
    if (handoff.text) setDescription(handoff.text);
    if (handoff.kind && handoff.spec && typeof handoff.spec === "object") {
      setCarried({ kind: handoff.kind, spec: handoff.spec, notes: Array.isArray(handoff.notes) ? handoff.notes : [] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 进页面取一次
  }, []);
  useEffect(() => {
    if (!carried || !kind || kind.id !== carried.kind) return;
    setForms((prev) => ({ ...prev, [kind.id]: fromSpec(kind.fields, carried.spec) }));
    setDraftNotes(carried.notes);
    setContentOpen(true);
    setCarried(null);
  }, [carried, kind]);

  const pick = (id: string) => {
    setKindId(id);
    setDraftNotes([]);
    const next = new URLSearchParams(searchParams);
    next.set("kind", id);
    setSearchParams(next, { replace: true });
  };

  const spec = useMemo(() => (kind ? toSpec(fields, form) : null), [kind, fields, form]);
  const specKey = kind && spec ? JSON.stringify({ kind: kind.id, spec }) : "";
  const firstRender = useRef(true);

  // 改一个字就重画（本机排版，不计次）：停手 0.7 秒后发；正在画的那次回来晚了就扔掉
  useEffect(() => {
    if (!kind || !spec) return;
    const id = ++seq.current;
    const timer = window.setTimeout(async () => {
      setRendering(true);
      try {
        const reply = await api.post<RenderReply>("/tools/design-boards/render", { kind: kind.id, spec });
        if (id !== seq.current) return;
        setResult(reply);
        setRenderError("");
      } catch (caught) {
        if (id === seq.current) setRenderError((caught as Error).message || "这一版画不出来");
      } finally {
        if (id === seq.current) setRendering(false);
      }
    }, firstRender.current ? 0 : 700);
    firstRender.current = false;
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只盯规格快照
  }, [specKey]);

  const shown = result && kind && result.kind === kind.id ? result : null;
  const dataUrl = shown ? `data:image/png;base64,${shown.image_base64}` : "";
  const title = String(spec?.title || "") || kind?.name.replace(/（.*）$/, "") || "图版";

  const draft = async () => {
    if (!kind) return;
    setBusy("draft");
    try {
      const body = new FormData();
      body.append("kind", kind.id);
      body.append("description", description);
      if (material) body.append("file", material);
      const send = (options?: Parameters<typeof api.upload>[2]) => api.upload<{ spec: Spec; notes: string[] }>("/tools/design-boards/draft", body, options);
      const reply = material ? await upload.track(material.name, send) : await send();
      setForm(fromSpec(fields, reply.spec));
      setContentOpen(true);
      setDraftNotes(reply.notes ?? []);
      toast.success("整理好了", "内容都填进了下面的表格：核对一遍，不准的直接改。");
    } catch (caught) {
      if (!userCancelled(caught)) toast.error("这次没整理出来", (caught as Error).message);
    } finally {
      setBusy("");
    }
  };

  const parse = async (file: File) => {
    if (!kind) return;
    if (file.size > UPLOAD_LIMIT) {
      toast.error("文件太大了", "8 MB 以内。");
      return;
    }
    setBusy("parse");
    try {
      const body = new FormData();
      body.append("kind", kind.id);
      body.append("file", file);
      const reply = await upload.track(file.name, (options) => api.upload<{ spec: Spec; summary: string }>("/tools/design-boards/parse", body, options));
      const next: FormValue = { ...form };
      for (const field of fields) {
        if (!(field.key in reply.spec)) continue;
        if (field.type === "axis") {
          const parsed = toForm(field, reply.spec[field.key]) as Record<string, string>;
          const current = (form[field.key] ?? {}) as Record<string, string>;
          next[field.key] = { ...current, name: parsed.name || current.name || "" };
        } else {
          next[field.key] = toForm(field, reply.spec[field.key]);
        }
      }
      setForm(next);
      setContentOpen(true);
      toast.success("读好了", reply.summary);
    } catch (caught) {
      if (!userCancelled(caught)) toast.error("没读出来", (caught as Error).message);
    } finally {
      setBusy("");
    }
  };

  const download = async (format: "png" | "svg" | "pdf" | "drawio") => {
    if (!kind || !spec) return;
    setBusy(format);
    try {
      if (format === "pdf") {
        const { blob } = await postForFile("/tools/design-boards/export", { kind: kind.id, spec, format: "png" });
        saveFile(safeFilename(title, "pdf"), await pngDataUrlToPdfBlob(await blobToDataUrl(blob)), "application/pdf");
      } else {
        const { blob, filename } = await postForFile("/tools/design-boards/export", { kind: kind.id, spec, format });
        saveFile(filename || safeFilename(title, format), blob, blob.type);
      }
    } catch (caught) {
      toast.error("没导出来", (caught as Error).message);
    } finally {
      setBusy("");
    }
  };

  const toCanvas = async () => {
    if (!kind || !spec) return;
    setBusy("canvas");
    try {
      const doc = await api.post<{ id: string }>("/tools/design-boards/to-canvas", { kind: kind.id, spec, title });
      navigate(`/diagrams/${encodeURIComponent(doc.id)}`);
    } catch (caught) {
      toast.error("没放进画布", (caught as Error).message);
      setBusy("");
    }
  };

  const formatItems: MoreMenuItem[] = [
    { key: "svg", label: "SVG 矢量图", hint: "放大不糊", onSelect: () => void download("svg") },
    { key: "pdf", label: "PDF", onSelect: () => void download("pdf") },
    { key: "drawio", label: "源文件", hint: ".drawio", onSelect: () => void download("drawio") },
  ];
  const kanoRows = (shown?.kano?.rows ?? []).filter((row) => row.better !== null);

  if (catalog.isLoading) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {Array.from({ length: 7 }, (_, index) => <Skeleton key={index} className="aspect-[4/3] rounded-xl" />)}
        </div>
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }
  if (!kind) {
    return (
      <Surface className="flex flex-col items-center gap-3 py-12 text-center">
        <CircleAlert className="size-5 text-muted-foreground" />
        <p className="text-body-lg">图版目录没读出来</p>
        <Button variant="outline" onClick={() => void catalog.refetch()}>再试一次</Button>
      </Surface>
    );
  }

  const tableKind = TABLE_KINDS.has(kind.id);
  const name = kind.name.replace(/（.*）$/, "");
  // 表单一个字都没填：右边摆这种图版的示例（一张待调研设计稿）；填了才是你的图
  const blank = JSON.stringify(form) === JSON.stringify(emptyForm(fields));
  return (
    <FigureWorkbench
      ask={(
        <WorkbenchAsk
          htmlFor="board-description"
          hint="粘调研记录，或直接在下面填图版内容。"
          tip="把你的调研记录、访谈要点或设计说明粘进来（也可以传 Word / TXT），点「生成」，系统只按你写的内容填进图版：你没写到的调研发现留空，找不到依据的条目标「假设」，不替你编访谈原话、评分和数据。示例是一张待调研设计稿：调研发现都标着「假设」、评分和数据一个不填。"
          onSample={() => { setForm(fromSpec(fields, kind.example)); setDraftNotes([]); setContentOpen(true); }}
          tools={(
            <>
              <input ref={materialInput} type="file" accept=".docx,.txt,.md" className="hidden" onChange={(event) => { setMaterial(event.target.files?.[0] ?? null); event.target.value = ""; }} />
              {material ? (
                <span className="inline-flex max-w-full items-center gap-2 rounded-lg bg-muted px-2.5 py-1 text-body-sm text-foreground">
                  <FileGlyph name={material.name} className="size-4" />
                  <span className="min-w-0 max-w-40 truncate">{material.name}</span>
                  <span className="shrink-0 text-muted-foreground">{fileSize(material.size)}</span>
                  <button type="button" aria-label="去掉这个文件" className="-mr-1 rounded-md p-0.5 text-muted-foreground hover:text-foreground" onClick={() => setMaterial(null)}>
                    <X className="size-3.5" />
                  </button>
                </span>
              ) : (
                <TextButton onClick={() => materialInput.current?.click()}><Upload aria-hidden />上传材料</TextButton>
              )}
              {tableKind && (
                <span className="inline-flex items-center gap-1.5">
                  <input ref={dataInput} type="file" accept={UPLOAD_ACCEPT[kind.id]} className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void parse(file); }} />
                  <TextButton loading={busy === "parse"} onClick={() => dataInput.current?.click()}>
                    <FileSpreadsheet aria-hidden />
                    {UPLOAD_LABEL[kind.id]}
                  </TextButton>
                  <InfoTip text={`${UPLOAD_TIP[kind.id]} 读数据不计次。`} />
                </span>
              )}
            </>
          )}
          meta={<TextButton tone="danger" onClick={() => { setForm(emptyForm(fields)); setDraftNotes([]); }}>清空</TextButton>}
          footer={(
            <>
              {/* 起草是一个请求等到底：说在做什么、已用几秒（一般要多久还没量过，不写） */}
              <UploadProgress upload={upload} processingLabel={busy === "parse" ? "已上传，正在读数据…" : "已上传，正在整理成图版…"} />
              <LongWait active={busy === "draft"} art="chart" title="正在整理成图版" detail="没有依据的地方留空、标「待调研」。" />
              {draftNotes.length > 0 && (
                <Disclosure label={`整理说明（${draftNotes.length}）`} defaultOpen>
                  <ul className="space-y-1.5 text-body-sm leading-5 text-muted-foreground">
                    {draftNotes.map((note) => (
                      <li key={note} className="flex gap-2">
                        <span aria-hidden className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground/60" />
                        <span className="min-w-0 break-words">{note}</span>
                      </li>
                    ))}
                  </ul>
                </Disclosure>
              )}
              <Disclosure label="图版内容" open={contentOpen} onOpenChange={setContentOpen}>
                <div className="space-y-5 pt-1">
                  <p className="flex items-center gap-1.5 text-caption leading-5 text-muted-foreground">
                    改一个字，右边跟着重画。
                    <InfoTip text="条目一行一条；标「调研」的几栏只填真实调研得到的，没调研就空着；设想的写成「假设：……」。重画不计次。" />
                  </p>
                  {fields.map((field) => (
                    <FieldEditor key={`${kind.id}-${field.key}`} field={field} value={form[field.key]} onChange={(next) => setField(field.key, next)} />
                  ))}
                </div>
              </Disclosure>
            </>
          )}
        >
          <Textarea
            id="board-description"
            rows={5}
            value={description}
            placeholder={kind.id === "affinity" ? "一行一条访谈 / 观察记录，可以写“主题：××”先分好组" : "例如：我访谈了 8 位独居老人，他们说注册时验证码看不清、挂号时科室名称看不懂……"}
            className="max-h-[40vh] text-body-lg leading-7"
            onChange={(event) => setDescription(event.target.value)}
          />
        </WorkbenchAsk>
      )}
      style={(
        <WorkbenchStyle>
          <StyleRow label="图型" tip={kind.guidance}>
            <KindField name={name} thumb={`/tools/design-boards/preview/${encodeURIComponent(kind.id)}`} note={kind.summary}>
              {(close) => (
                <KindGallery
                  items={items.map((item) => ({ id: item.id, name: item.name.replace(/（.*）$/, ""), summary: item.summary, thumb: `/tools/design-boards/preview/${encodeURIComponent(item.id)}` }))}
                  value={kind.id}
                  onPick={(id) => { pick(id); close(); }}
                />
              )}
            </KindField>
          </StyleRow>
        </WorkbenchStyle>
      )}
      action={(
        <WorkbenchAction
          product="design-boards"
          onClick={() => void draft()}
          loading={busy === "draft"}
          disabled={!description.trim() && !material}
          tip="按你的材料整理成图版要问系统，计一次；之后在「图版内容」里改、换图型都是重新排版，不计次。不写材料也行：直接填图版内容，右边自己会画。"
          error={renderError && !blank && (
            <WorkbenchError>
              <CircleAlert className="mr-1.5 inline size-4 align-[-3px]" />
              {`这一版还画不出来：${renderError}`}
            </WorkbenchError>
          )}
        />
      )}
      preview={(
        <PreviewStage
          key={kind.id}
          src={blank ? undefined : dataUrl || undefined}
          sample={`/tools/design-boards/preview/${encodeURIComponent(kind.id)}?size=lg`}
          alt={blank ? `${name}示例` : title}
          updating={rendering && !blank}
          badge={!blank && shown ? (
            shown.pending ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-caption text-muted-foreground">
                待调研设计稿
                <InfoTip text={`${shown.pending_reasons.join("；")}。图上标「假设」的条目和虚线空位，要换成真实调研的结果；调研内容齐了，「待调研」角标和图下的注会自动去掉。`} />
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2.5 py-0.5 text-caption text-success">
                <Check className="size-3.5" strokeWidth={2.5} />
                调研内容齐了
              </span>
            )
          ) : undefined}
          caption={blank ? "示例；填了内容这里换成你的图版。" : <GeneratedLabel />}
          actions={!blank && shown ? (
            <>
              <Button size="sm" variant="outline" className="press" loading={busy === "png"} onClick={() => void download("png")}>
                <Download />
                下载 PNG
              </Button>
              <MoreMenu items={formatItems} label="更多格式" align="start" className="h-8 w-auto gap-1 rounded-xl px-3 text-body-sm data-[popup-open]:bg-accent">
                更多格式
                <ChevronDown className="size-3.5" />
              </MoreMenu>
              <span className="inline-flex items-center gap-1.5">
                <TextButton tone="default" loading={busy === "canvas"} onClick={() => void toCanvas()}>
                  <PenTool />
                  在画布里接着改
                </TextButton>
                <InfoTip text="送进绘图工作台：每张卡片、每段字都是单独的形状，能逐个改字、挪框、改颜色；白纸底和泳道底色锁着，框选不会误碰（要改在「排列」里解锁）。改好的图存在「我的图」里。" />
              </span>
            </>
          ) : undefined}
        >
          {!blank && kind.id === "kano" && kanoRows.length > 0 && shown?.kano && (
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-body-sm font-medium">
                KANO 结果
                <InfoTip text={`按 KANO 评价表把每个人的一对回答归成一类，取人数最多的一类（人数一样按必备 > 期望 > 魅力 > 无差异）；Better = (A+O)/(A+O+M+I)，Worse = −(O+M)/(A+O+M+I)。象限分界线：${shown.kano.lines.by === "mean" ? `各功能系数的平均值（Better ${shown.kano.lines.better.toFixed(2)}，|Worse| ${shown.kano.lines.worse.toFixed(2)}）` : "0.5"}。`} />
              </p>
              <ul className="divide-y divide-border/60 rounded-xl border border-border/70 text-body-sm">
                {kanoRows.map((row) => (
                  <li key={row.no} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2">
                    <span className="w-5 shrink-0 tabular-nums text-muted-foreground">{row.no}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
                    <span className="shrink-0">{row.category_name || "—"}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{`Better ${coefficient(row.better)} · |Worse| ${coefficient(row.worse)}`}</span>
                    {row.counts && (
                      <span className="w-full pl-8 text-caption tabular-nums text-muted-foreground">
                        {(["A", "O", "M", "I", "R", "Q"] as const).map((code) => `${code} ${row.counts?.[code] ?? 0}`).join(" · ")}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </PreviewStage>
      )}
    />
  );
}
