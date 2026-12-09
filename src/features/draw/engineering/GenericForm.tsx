import { Trash2 } from "lucide-react";
import { useId } from "react";

import { cn } from "@/lib/utils";
import { InfoTip } from "@/components/ui/infotip";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

import { AddRow, GroupTitle } from "./fields";
import { str, type FieldDecl, type Spec } from "./types";

/** 插件工程图的通用表单：照服务端给的字段声明（backend/eng_plugins.py）搭——数、文字、单选、开关、可增删行的表、分组。
 *  各专业的新图型只写后端，页面全靠这一套，不再逐种写表单。
 *
 *  表单里的值和规格同一个形状（按 key 组织，表是行对象数组，分组是嵌套对象），只是数先按字符串存（打到一半的 "1." 不被吃掉），
 *  提交时 genericToSpec 换成数、去掉空的和当前不显示的（show_if 不成立）。填得对不对由服务端说（422 的中文原因摆在表单上方）。 */

type Form = Spec;

function isShown(field: FieldDecl, scope: Form, siblings: FieldDecl[]): boolean {
  const rule = field.show_if;
  if (!rule || !rule.key) return true;
  let value = scope[rule.key];
  const controller = siblings.find((item) => item.key === rule.key);
  if (value === undefined || value === "") value = controller?.default;
  return (rule.in ?? []).some((want) => want === value || String(want) === String(value));
}

function blankOf(field: FieldDecl): unknown {
  if (field.type === "bool") return Boolean(field.default);
  if (field.type === "group") return genericEmpty(field.fields ?? []);
  if (field.type === "rows") {
    if (Array.isArray(field.default)) return (field.default as Spec[]).map((row) => rowFromSpec(field.columns ?? [], row));
    return Array.from({ length: Math.max(0, field.min_rows ?? 0) }, () => blankRow(field.columns ?? []));
  }
  return field.default === undefined || field.default === null ? "" : String(field.default);
}

function blankRow(columns: FieldDecl[]): Form {
  return Object.fromEntries(columns.map((column) => [column.key, blankOf(column)]));
}

function rowFromSpec(columns: FieldDecl[], row: Spec): Form {
  return Object.fromEntries(columns.map((column) => {
    const value = row?.[column.key];
    if (column.type === "bool") return [column.key, value === undefined ? Boolean(column.default) : Boolean(value)];
    return [column.key, value === undefined || value === null ? "" : String(value)];
  }));
}

/** 一张空表单：每个字段取声明里的缺省值（表按最少行数摆空行） */
export function genericEmpty(fields: FieldDecl[]): Form {
  return Object.fromEntries(fields.map((field) => [field.key, blankOf(field)]));
}

/** 规格（示例、从一键画图带过来的参数）→ 表单：给了的照填，没给的取缺省 */
export function genericFromSpec(fields: FieldDecl[], spec: Spec): Form {
  const out: Form = {};
  for (const field of fields) {
    const value = spec?.[field.key];
    if (value === undefined || value === null) out[field.key] = blankOf(field);
    else if (field.type === "group") out[field.key] = genericFromSpec(field.fields ?? [], (typeof value === "object" ? value : {}) as Spec);
    else if (field.type === "rows") out[field.key] = Array.isArray(value) ? (value as Spec[]).map((row) => rowFromSpec(field.columns ?? [], row)) : blankOf(field);
    else if (field.type === "bool") out[field.key] = Boolean(value);
    else out[field.key] = String(value);
  }
  return out;
}

function scalarToSpec(field: FieldDecl, value: unknown): unknown {
  if (field.type === "bool") return Boolean(value);
  const text = str(value).trim();
  if (!text) return undefined;
  if (field.type === "number") {
    const number = Number(text.replace(/，/g, ","));
    return Number.isFinite(number) ? number : text; // 不是数的原样交上去，服务端会说是哪一栏
  }
  return text;
}

/** 表单 → 提交的规格：数换成数，空的、当前不显示的不带，整行都空的表行去掉 */
export function genericToSpec(fields: FieldDecl[], form: Form): Spec {
  const out: Spec = {};
  for (const field of fields) {
    if (!isShown(field, form, fields)) continue;
    const value = form[field.key];
    if (field.type === "group") {
      out[field.key] = genericToSpec(field.fields ?? [], (value ?? {}) as Form);
    } else if (field.type === "rows") {
      const columns = field.columns ?? [];
      // 要打字的列（数、文字）全空的行当作没填；只有单选 / 开关的表每一行都算
      const typed = columns.filter((column) => column.type === "number" || column.type === "text");
      out[field.key] = (Array.isArray(value) ? (value as Form[]) : [])
        .filter((row) => !typed.length || typed.some((column) => str(row[column.key]).trim() !== ""))
        .map((row) => Object.fromEntries(columns.map((column) => [column.key, scalarToSpec(column, row[column.key])]).filter(([, cell]) => cell !== undefined)));
    } else {
      const cell = scalarToSpec(field, value);
      if (cell !== undefined) out[field.key] = cell;
    }
  }
  return out;
}

/** 必填没填的字段名（提交前先说，省一次来回；别的校验交给服务端） */
export function genericMissing(fields: FieldDecl[], form: Form, prefix = ""): string[] {
  const out: string[] = [];
  for (const field of fields) {
    if (!isShown(field, form, fields)) continue;
    const value = form[field.key];
    if (field.type === "group") out.push(...genericMissing(field.fields ?? [], (value ?? {}) as Form, `${prefix}${field.label} · `));
    else if (field.type === "rows") {
      const rows = Array.isArray(value) ? (value as Form[]) : [];
      const least = field.min_rows ?? (field.required ? 1 : 0);
      if (rows.length < least) out.push(`${prefix}${field.label}（至少 ${least} 行）`);
    } else if (field.required && field.type !== "bool" && str(value).trim() === "") out.push(prefix + field.label);
  }
  return out;
}

// ── 一格 ──────────────────────────────────────────────────────────────────────

function rangeHint(field: FieldDecl): string {
  if (field.placeholder) return field.placeholder;
  if (field.type !== "number") return "";
  if (field.min !== undefined && field.max !== undefined) return `${field.min}–${field.max}`;
  if (field.min !== undefined) return `不小于 ${field.min}`;
  if (field.max !== undefined) return `不大于 ${field.max}`;
  return "";
}

function Control({ field, value, onChange, id, bare }: { field: FieldDecl; value: unknown; onChange: (next: unknown) => void; id?: string; bare?: boolean }) {
  if (field.type === "select") {
    const options = (field.options ?? []).map((option) => ({ value: option.id, label: option.name }));
    return <Select id={id} size="sm" value={str(value)} options={options} placeholder="请选择" onValueChange={onChange} className="rounded-lg" />;
  }
  if (field.type === "bool") {
    return <Switch id={id} checked={Boolean(value)} onCheckedChange={onChange} aria-label={bare ? field.label : undefined} />;
  }
  const numeric = field.type === "number";
  return (
    <div className="relative">
      <Input
        id={id}
        aria-label={bare ? field.label : undefined}
        inputMode={numeric ? "decimal" : undefined}
        value={str(value)}
        placeholder={rangeHint(field)}
        className={cn("h-8 rounded-lg", numeric && "tabular-nums", field.unit && !bare && "pr-12")}
        onChange={(event) => onChange(event.target.value)}
      />
      {field.unit && !bare && (
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-caption text-muted-foreground">{field.unit}</span>
      )}
    </div>
  );
}

function FieldLabel({ field, htmlFor, withUnit }: { field: FieldDecl; htmlFor?: string; withUnit?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="flex min-w-0 items-center gap-1 text-caption leading-4 text-muted-foreground">
      <span className="truncate">{field.label}{withUnit && field.unit ? `（${field.unit}）` : ""}</span>
      {field.required && <span aria-label="必填" title="必填" className="text-destructive/80">*</span>}
      {field.help && <InfoTip text={field.help} />}
    </label>
  );
}

function ScalarField({ field, value, onChange }: { field: FieldDecl; value: unknown; onChange: (next: unknown) => void }) {
  const id = useId();
  if (field.type === "bool") {
    return (
      <div className="flex min-w-0 items-center justify-between gap-3 self-end rounded-lg bg-muted/40 px-3 py-1.5">
        <FieldLabel field={field} htmlFor={id} />
        <Control field={field} id={id} value={value} onChange={onChange} />
      </div>
    );
  }
  return (
    <div className={cn("min-w-0 space-y-1", field.type === "text" && "col-span-2 sm:col-span-1")}>
      <FieldLabel field={field} htmlFor={id} />
      <Control field={field} id={id} value={value} onChange={onChange} />
    </div>
  );
}

// ── 可增删行的表 ──────────────────────────────────────────────────────────────

function RowsField({ field, value, onChange }: { field: FieldDecl; value: unknown; onChange: (next: Form[]) => void }) {
  const columns = field.columns ?? [];
  const rows = Array.isArray(value) ? (value as Form[]) : [];
  const least = field.min_rows ?? 0;
  const most = field.max_rows ?? 60;
  const set = (index: number, key: string, cell: unknown) => onChange(rows.map((row, i) => (i === index ? { ...row, [key]: cell } : row)));
  const remove = (index: number) => onChange(rows.filter((_row, i) => i !== index));
  const canRemove = rows.length > least;
  // 宽屏是一张表（列多了只在这张表里横着滑）；手机上一行一张小卡片，字段两列排
  const template = `1.25rem ${columns.map((column) => (column.type === "bool" ? "3.25rem" : `minmax(0,${column.type === "text" ? 1.4 : 1}fr)`)).join(" ")} 1.75rem`;
  // 这一块自己够宽才摆成表（按列数定：列越多要的宽度越大），不够宽就一行一张小卡片——表单在宽屏上只占半边，不能按屏幕宽度判
  const wide = columns.length <= 3 ? ["@sm:block", "@sm:hidden"] : columns.length === 4 ? ["@md:block", "@md:hidden"]
    : columns.length <= 6 ? ["@2xl:block", "@2xl:hidden"] : ["@4xl:block", "@4xl:hidden"];
  const removeButton = (index: number) => (
    <button
      type="button"
      aria-label={`删掉第 ${index + 1} 行`}
      title="删掉这一行"
      disabled={!canRemove}
      onClick={() => remove(index)}
      className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-30 [&_svg]:size-3.5"
    >
      <Trash2 />
    </button>
  );
  return (
    <div className="@container space-y-2.5">
      <GroupTitle
        title={field.label}
        hint={field.help}
        actions={<span className="text-caption tabular-nums text-muted-foreground">{`${rows.length} 行${field.max_rows ? ` · 最多 ${field.max_rows}` : ""}`}</span>}
      />
      {rows.length > 0 && (
        <div className={cn("hidden", wide[0])}>
          <div role="table" aria-label={field.label} className="space-y-1.5">
            <div role="row" className="grid items-end gap-2 px-0.5" style={{ gridTemplateColumns: template }}>
              <span />
              {columns.map((column) => (
                <span role="columnheader" key={column.key} className="min-w-0">
                  <FieldLabel field={column} withUnit />
                </span>
              ))}
              <span />
            </div>
            {rows.map((row, index) => (
              <div role="row" key={index} className="grid items-center gap-2 px-0.5" style={{ gridTemplateColumns: template }}>
                <span className="text-right text-caption tabular-nums text-muted-foreground">{index + 1}</span>
                {columns.map((column) => (
                  <span role="cell" key={column.key} className={cn("min-w-0", column.type === "bool" && "flex justify-start")}>
                    <Control field={column} bare value={row[column.key]} onChange={(cell) => set(index, column.key, cell)} />
                  </span>
                ))}
                {removeButton(index)}
              </div>
            ))}
          </div>
        </div>
      )}
      <ul className={cn("space-y-2", wide[1])}>
        {rows.map((row, index) => (
          <li key={index} className="space-y-2 rounded-xl bg-muted/40 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-caption font-medium text-foreground/80">{`第 ${index + 1} 行`}</span>
              {removeButton(index)}
            </div>
            <div className="grid grid-cols-2 gap-2 @md:grid-cols-3">
              {columns.map((column) => (
                <ScalarField key={column.key} field={column} value={row[column.key]} onChange={(cell) => set(index, column.key, cell)} />
              ))}
            </div>
          </li>
        ))}
      </ul>
      <AddRow disabled={rows.length >= most} onClick={() => onChange([...rows, blankRow(columns)])}>
        {rows.length >= most ? `最多 ${most} 行` : "加一行"}
      </AddRow>
    </div>
  );
}

// ── 整张表单 ──────────────────────────────────────────────────────────────────

function FieldList({ fields, form, onChange }: { fields: FieldDecl[]; form: Form; onChange: (next: Form) => void }) {
  const shown = fields.filter((field) => isShown(field, form, fields));
  // 连着的数 / 文字 / 单选 / 开关排成一个网格；表和分组各占一整块
  const blocks: { scalars?: FieldDecl[]; block?: FieldDecl }[] = [];
  for (const field of shown) {
    if (field.type === "rows" || field.type === "group") blocks.push({ block: field });
    else {
      const last = blocks[blocks.length - 1];
      if (last?.scalars) last.scalars.push(field);
      else blocks.push({ scalars: [field] });
    }
  }
  const set = (key: string, value: unknown) => onChange({ ...form, [key]: value });
  return (
    <div className="space-y-5">
      {blocks.map((item, index) => {
        if (item.scalars) {
          return (
            <div key={index} className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3">
              {item.scalars.map((field) => (
                <ScalarField key={field.key} field={field} value={form[field.key]} onChange={(value) => set(field.key, value)} />
              ))}
            </div>
          );
        }
        const field = item.block as FieldDecl;
        if (field.type === "rows") {
          return <RowsField key={field.key} field={field} value={form[field.key]} onChange={(rows) => set(field.key, rows)} />;
        }
        return (
          <section key={field.key} className="space-y-2.5">
            <GroupTitle title={field.label} hint={field.help} />
            <FieldList fields={field.fields ?? []} form={(form[field.key] ?? {}) as Form} onChange={(next) => set(field.key, next)} />
          </section>
        );
      })}
    </div>
  );
}

export function GenericForm({ fields, form, onChange }: { fields: FieldDecl[]; form: Form; onChange: (next: Form) => void }) {
  return <FieldList fields={fields} form={form} onChange={onChange} />;
}
