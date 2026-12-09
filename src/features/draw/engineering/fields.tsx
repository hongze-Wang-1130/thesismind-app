import { Plus, Trash2 } from "lucide-react";
import { useId } from "react";

import { cn } from "@/lib/utils";
import { InfoTip } from "@/components/ui/infotip";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

import { str, type Catalog, type RowValue, type Spec } from "./types";

/** 一格数字：标签在上、单位贴在框里右边（“单位写在框边”），手机上也不挤。 */
export function NumField({
  label,
  unit,
  value,
  onChange,
  placeholder,
  hint,
  className,
}: {
  label: string;
  unit?: string;
  value: unknown;
  onChange: (next: string) => void;
  placeholder?: string;
  hint?: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <label htmlFor={id} className="flex items-center gap-1 text-caption leading-4 text-muted-foreground">
        <span className="truncate">{label}</span>
        {hint && <InfoTip text={hint} />}
      </label>
      <div className="relative">
        <Input
          id={id}
          inputMode="decimal"
          value={str(value)}
          placeholder={placeholder}
          className={cn("h-8 rounded-lg tabular-nums", unit && "pr-12")}
          onChange={(event) => onChange(event.target.value)}
        />
        {unit && (
          <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-caption text-muted-foreground">{unit}</span>
        )}
      </div>
    </div>
  );
}

export function TextField({ label, value, onChange, placeholder, className, hint }: { label: string; value: unknown; onChange: (next: string) => void; placeholder?: string; className?: string; hint?: string }) {
  const id = useId();
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <label htmlFor={id} className="flex items-center gap-1 text-caption leading-4 text-muted-foreground">
        <span className="truncate">{label}</span>
        {hint && <InfoTip text={hint} />}
      </label>
      <Input id={id} value={str(value)} placeholder={placeholder} className="h-8 rounded-lg" onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

export function PickField({
  label,
  value,
  options,
  onChange,
  className,
  hint,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (next: string) => void;
  className?: string;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <label htmlFor={id} className="flex items-center gap-1 text-caption leading-4 text-muted-foreground">
        <span className="truncate">{label}</span>
        {hint && <InfoTip text={hint} />}
      </label>
      <Select id={id} size="sm" value={value} options={options} onValueChange={onChange} className="rounded-lg" />
    </div>
  );
}

export function CheckField({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (next: boolean) => void; hint?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <label className="inline-flex h-8 cursor-pointer items-center gap-2 text-body-sm">
        <input type="checkbox" checked={checked} className="size-4 accent-[var(--foreground)]" onChange={(event) => onChange(event.target.checked)} />
        {label}
      </label>
      {hint && <InfoTip text={hint} />}
    </span>
  );
}

/** 一组里的小标题：名字 + ⓘ + 右边的动作 */
export function GroupTitle({ title, hint, actions }: { title: string; hint?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-1.5 text-body font-medium">
        {title}
        {hint && <InfoTip text={hint} />}
      </h3>
      {actions}
    </div>
  );
}

/** 表格的一行做成一张小卡片：手机上不横向滚动，字段排成两列、宽屏三到四列；卡片本身两张一排时用 ``cols={2}``，框才不会挤成一指宽 */
export function RowCard({ title, onRemove, removeLabel, children, className, cols }: { title: React.ReactNode; onRemove?: () => void; removeLabel?: string; children: React.ReactNode; className?: string; cols?: 2 }) {
  return (
    <div className={cn("min-w-0 space-y-2 rounded-xl border border-border/70 bg-card p-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-caption font-medium text-foreground/80">{title}</span>
        {onRemove && (
          <button
            type="button"
            aria-label={removeLabel ?? "删掉这一行"}
            title={removeLabel ?? "删掉这一行"}
            onClick={onRemove}
            className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&_svg]:size-3.5"
          >
            <Trash2 />
          </button>
        )}
      </div>
      <div className={cn("grid grid-cols-2 gap-2", cols !== 2 && "sm:grid-cols-3 2xl:grid-cols-4")}>{children}</div>
    </div>
  );
}

export function AddRow({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border px-3 py-2.5 text-body-sm text-muted-foreground transition-colors hover:border-success/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-3.5"
    >
      <Plus />
      {children}
    </button>
  );
}

/** 列表字段的增删改（values 是行对象数组） */
export function useRows(spec: Spec, key: string, onSpec: (next: Spec) => void) {
  const list = (Array.isArray(spec[key]) ? (spec[key] as RowValue[]) : []) as RowValue[];
  return {
    list,
    set: (index: number, field: string, value: string | boolean) =>
      onSpec({ ...spec, [key]: list.map((row, i) => (i === index ? { ...row, [field]: value } : row)) }),
    add: (row: RowValue) => onSpec({ ...spec, [key]: [...list, row] }),
    remove: (index: number) => onSpec({ ...spec, [key]: list.filter((_row, i) => i !== index) }),
  };
}

// ── 截面与材料 ────────────────────────────────────────────────────────────────

export const SECTION_TYPES: { value: string; label: string }[] = [
  { value: "i_beam", label: "热轧工字钢" },
  { value: "channel", label: "热轧槽钢" },
  { value: "rect", label: "矩形" },
  { value: "welded_h", label: "焊接工字形" },
  { value: "circle", label: "实心圆" },
  { value: "pipe", label: "圆管" },
  { value: "custom", label: "自己填 A、I" },
  { value: "relative", label: "相对刚度（EI 的倍数）" },
];

/** 截面：选型钢（带 A、Ix）、按尺寸算，或者自己填 A、I；``allowNone`` 时可以不给（梁按 EI 为常数算） */
export function SectionEditor({
  value,
  onChange,
  catalog,
  allowNone,
  allowRelative = true,
}: {
  value: Spec | null;
  onChange: (next: Spec | null) => void;
  catalog: Catalog;
  allowNone?: boolean;
  allowRelative?: boolean;
}) {
  const type = value ? str(value.type) : "none";
  const options = [
    ...(allowNone ? [{ value: "none", label: "不给截面（EI 为常数）" }] : []),
    ...SECTION_TYPES.filter((item) => allowRelative || item.value !== "relative"),
  ];
  const set = (key: string, next: string) => onChange({ ...(value ?? {}), [key]: next });
  const steel = type === "i_beam" ? catalog.sections.i_beam : type === "channel" ? catalog.sections.channel : [];
  const picked = steel.find((row) => row.name === str(value?.name));
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <PickField
        label="截面形式"
        className="col-span-2"
        value={type}
        options={options}
        onChange={(next) => {
          if (next === "none") onChange(null);
          else if (next === "i_beam") onChange({ type: next, name: "I20a" });
          else if (next === "channel") onChange({ type: next, name: "[20a" });
          else if (next === "relative") onChange({ type: next, k: "1" });
          else onChange({ type: next });
        }}
      />
      {(type === "i_beam" || type === "channel") && (
        <PickField
          label="型号"
          className="col-span-2"
          value={str(value?.name)}
          options={steel.map((row) => ({ value: row.name, label: `${row.name}（A ${row.A} cm²，Ix ${row.Ix} cm⁴）` }))}
          onChange={(next) => set("name", next)}
        />
      )}
      {picked && (
        <p className="col-span-2 text-caption leading-5 text-muted-foreground sm:col-span-4">
          {`高 ${picked.h} mm，翼缘宽 ${picked.b} mm，A = ${picked.A} cm²，Ix = ${picked.Ix} cm⁴，Wx = ${picked.Wx} cm³，每米 ${picked.mass} kg`}
        </p>
      )}
      {type === "rect" && (
        <>
          <NumField label="宽 b" unit="mm" value={value?.b} onChange={(next) => set("b", next)} />
          <NumField label="高 h" unit="mm" value={value?.h} onChange={(next) => set("h", next)} />
        </>
      )}
      {type === "welded_h" && (
        <>
          <NumField label="截面高 h" unit="mm" value={value?.h} onChange={(next) => set("h", next)} />
          <NumField label="翼缘宽 b" unit="mm" value={value?.b} onChange={(next) => set("b", next)} />
          <NumField label="腹板厚 tw" unit="mm" value={value?.tw} onChange={(next) => set("tw", next)} />
          <NumField label="翼缘厚 tf" unit="mm" value={value?.tf} onChange={(next) => set("tf", next)} />
        </>
      )}
      {type === "circle" && <NumField label="直径 d" unit="mm" value={value?.d} onChange={(next) => set("d", next)} />}
      {type === "pipe" && (
        <>
          <NumField label="外径 D" unit="mm" value={value?.d} onChange={(next) => set("d", next)} />
          <NumField label="壁厚 t" unit="mm" value={value?.t} onChange={(next) => set("t", next)} />
        </>
      )}
      {type === "custom" && (
        <>
          <NumField label="面积 A" unit="cm²" value={value?.A} onChange={(next) => set("A", next)} />
          <NumField label="惯性矩 I" unit="cm⁴" value={value?.I} onChange={(next) => set("I", next)} />
          <NumField label="截面模量 W" unit="cm³" value={value?.W} onChange={(next) => set("W", next)} hint="可以不填；填了就按 σ = |N|/A + |M|/W 算最大正应力" />
        </>
      )}
      {type === "relative" && (
        <NumField label="倍数 k（kEI）" value={value?.k} onChange={(next) => set("k", next)} hint="教材题里“梁 2EI、柱 EI”这种：只给相对刚度，内力照算，位移写成“数值/EI”；不计轴向变形。" />
      )}
    </div>
  );
}

export function MaterialEditor({ value, onChange, catalog }: { value: Spec | null; onChange: (next: Spec | null) => void; catalog: Catalog }) {
  const grade = value ? str(value.grade) : "";
  const preset = catalog.sections.materials.find((item) => item.id === grade);
  const set = (key: string, next: string) => onChange({ ...(value ?? {}), [key]: next });
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <PickField
        label="材料"
        className="col-span-2"
        value={grade || "none"}
        options={[{ value: "none", label: "还没选" }, ...catalog.sections.materials.map((item) => ({ value: item.id, label: item.name })), { value: "custom", label: "自己填" }]}
        onChange={(next) => onChange(next === "none" ? null : next === "custom" ? { grade: "custom" } : { grade: next })}
        hint="钢、混凝土、铝合金的弹性模量按规范取（钢 GB 50017—2017，混凝土 GB 50010—2010，铝合金 GB 50429—2007）。别的材料选“自己填”。"
      />
      {preset && (
        <p className="col-span-2 self-end pb-1.5 text-caption leading-5 text-muted-foreground">
          {`E = ${preset.E.toLocaleString()} MPa，ν = ${preset.nu}，${preset.rho} kg/m³`}
        </p>
      )}
      {grade === "custom" && (
        <>
          <NumField label="弹性模量 E" unit="MPa" value={value?.E} onChange={(next) => set("E", next)} />
          <NumField label="泊松比 ν" value={value?.nu} onChange={(next) => set("nu", next)} placeholder="可不填" />
          <NumField label="质量密度" unit="kg/m³" value={value?.rho} onChange={(next) => set("rho", next)} hint="算自重、算固有频率才要" />
        </>
      )}
    </div>
  );
}
