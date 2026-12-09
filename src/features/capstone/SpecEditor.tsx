import { Check, ChevronDown, Info, Plus, Table2, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";

import { Collapse } from "@/components/ui/collapse";
import { Input } from "@/components/ui/input";
import type { Feedback, Spec, SpecPage, SpecTable } from "@/features/capstone/capstoneApi";
import { LIFT } from "@/features/capstone/ui";
import { chipClass } from "@/lib/segmented";
import { cn } from "@/lib/utils";

/** 需求确认书：系统反馈卡片、角色与功能、页面清单、数据表（含 E-R 图预览）、业务规则。``readOnly`` 是下单后冻结的快照。
 *  每一处改动都交回整份文档（父组件防抖保存、重新报价）。 */

type Props = { spec: Spec; onChange?: (next: Spec) => void; readOnly?: boolean; pageKinds: Record<string, string> };

function SectionTitle({ title, count, hint }: { title: string; count?: number; hint?: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-2">
      <h3 className="text-body-lg font-semibold">{title}</h3>
      {count !== undefined && <span className="text-caption tabular-nums text-muted-foreground">{count}</span>}
      {hint && <span className="text-caption text-muted-foreground">{hint}</span>}
    </div>
  );
}

function AddInline({ placeholder, onAdd, className }: { placeholder: string; onAdd: (value: string) => void; className?: string }) {
  const [value, setValue] = useState("");
  const commit = () => {
    const text = value.trim();
    if (!text) return;
    onAdd(text);
    setValue("");
  };
  return (
    <span className={cn("inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-border px-1 pl-3", className)}>
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); commit(); } }}
        placeholder={placeholder}
        className="w-28 bg-transparent text-body-sm outline-none placeholder:text-muted-foreground sm:w-32"
        aria-label={placeholder}
      />
      <button type="button" onClick={commit} className="press flex size-6 items-center justify-center rounded-full hover:bg-foreground/[0.06]" aria-label="添加">
        <Plus className="size-3.5" />
      </button>
    </span>
  );
}

function FeedbackCards({ items, onPick, readOnly }: { items: Feedback[]; onPick: (id: string, choice: string) => void; readOnly?: boolean }) {
  if (!items.length) return null;
  return (
    <section className="space-y-2.5" aria-label="系统反馈">
      <SectionTitle title="系统反馈" hint="这几处毕设环境里做法不一样，选一下" />
      <div className="grid gap-2.5 sm:grid-cols-2">
        {items.map((item, index) => (
          <div key={item.id} className="bubble-in rounded-2xl border border-border/70 bg-muted/30 p-4" style={{ animationDelay: `${index * 60}ms` }}>
            <p className="flex items-start gap-2 text-body font-medium leading-6">
              <Info className="mt-1 size-3.5 shrink-0 text-muted-foreground" />
              {item.title}
            </p>
            <p className="mt-1 text-caption leading-5 text-muted-foreground">{item.detail}</p>
            <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label={item.title}>
              {item.options.map((option) => {
                const on = item.choice === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={readOnly}
                    onClick={() => onPick(item.id, option.id)}
                    className={chipClass({ active: on, outlined: true, className: cn("h-8 text-caption text-foreground", readOnly && !on && "hidden") })}
                  >
                    {on && <Check className="check-pop size-3.5" strokeWidth={2.5} />}
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** E-R 图预览：实体是圆角框（前几个字段），有联系的两框之间一条线、线中间写联系名和基数 */
export function ErPreview({ tables, relationships }: { tables: SpecTable[]; relationships: Spec["relationships"] }) {
  const entities = tables.slice(0, 12);
  const columns = entities.length <= 4 ? 2 : 3;
  const boxW = 150;
  const boxH = 74;
  const gapX = 70;
  const gapY = 46;
  const pos = new Map<string, { x: number; y: number }>();
  entities.forEach((table, index) => {
    pos.set(table.entity, { x: 20 + (index % columns) * (boxW + gapX), y: 20 + Math.floor(index / columns) * (boxH + gapY) });
  });
  const width = 40 + columns * boxW + (columns - 1) * gapX;
  const height = 40 + Math.ceil(entities.length / columns) * (boxH + gapY) - gapY;
  if (!entities.length) return null;
  return (
    <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card">
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="mx-auto block h-auto max-w-none text-foreground sm:max-w-full"
        role="img" aria-label="E-R 图预览">
        {relationships.map((rel, index) => {
          const a = pos.get(rel.a);
          const b = pos.get(rel.b);
          if (!a || !b) return null;
          const x1 = a.x + boxW / 2;
          const y1 = a.y + boxH / 2;
          const x2 = b.x + boxW / 2;
          const y2 = b.y + boxH / 2;
          return (
            <g key={`${rel.a}-${rel.b}-${index}`} className="bubble-in" style={{ animationDelay: `${200 + index * 60}ms` }}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeOpacity={0.35} strokeWidth={1.2} />
              <rect x={(x1 + x2) / 2 - 34} y={(y1 + y2) / 2 - 11} width={68} height={22} rx={11} fill="var(--card)" stroke="currentColor" strokeOpacity={0.25} />
              <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 + 4} textAnchor="middle" fontSize={11} fill="currentColor">
                {`${rel.name || "关联"} ${rel.type}`}
              </text>
            </g>
          );
        })}
        {entities.map((table, index) => {
          const p = pos.get(table.entity)!;
          return (
            <g key={table.name} className="bubble-in" style={{ animationDelay: `${index * 50}ms` }}>
              <rect x={p.x} y={p.y} width={boxW} height={boxH} rx={12} fill="var(--card)" stroke="currentColor" strokeOpacity={0.55} />
              <text x={p.x + 12} y={p.y + 22} fontSize={13} fontWeight={600} fill="currentColor">{table.entity}</text>
              {table.columns.slice(1, 4).map((column, row) => (
                <text key={column.name} x={p.x + 12} y={p.y + 40 + row * 13} fontSize={10.5} fill="currentColor" fillOpacity={0.6}>
                  {column.name}
                </text>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function TableRow({ table, open, onToggle, onRemove, readOnly }: { table: SpecTable; open: boolean; onToggle: () => void; onRemove: () => void; readOnly?: boolean }) {
  return (
    <li className="overflow-hidden rounded-xl border border-border/70 bg-card">
      <div className="flex items-center gap-2 px-3.5 py-2.5">
        <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={open}>
          <Table2 className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.7} />
          <span className="truncate text-body font-medium">{table.name}</span>
          {table.en && <span className="truncate font-mono text-caption text-muted-foreground">{table.en}</span>}
          <span className="ml-auto shrink-0 text-caption tabular-nums text-muted-foreground">{table.columns.length} 个字段</span>
          <ChevronDown className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform duration-300", open && "rotate-180")} />
        </button>
        {!readOnly && (
          <button type="button" onClick={onRemove} className="press flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground" aria-label={`删掉${table.name}`}>
            <Trash2 className="size-3.5" />
          </button>
        )}
      </div>
      <Collapse open={open}>
        <div className="overflow-x-auto border-t border-border/60">
          <table className="w-full min-w-[420px] text-caption">
            <thead className="text-muted-foreground">
              <tr className="text-left">
                <th className="px-3.5 py-2 font-normal">字段</th>
                <th className="px-2 py-2 font-normal">列名</th>
                <th className="px-2 py-2 font-normal">类型</th>
                <th className="px-3.5 py-2 font-normal">说明</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {table.columns.map((column) => (
                <tr key={column.name}>
                  <td className="px-3.5 py-1.5">{column.name}</td>
                  <td className="px-2 py-1.5 font-mono text-muted-foreground">{column.column || "—"}</td>
                  <td className="px-2 py-1.5 font-mono text-muted-foreground">{column.type}</td>
                  <td className="px-3.5 py-1.5 text-muted-foreground">{column.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Collapse>
    </li>
  );
}

export function SpecEditor({ spec, onChange, readOnly, pageKinds }: Props) {
  const [openTable, setOpenTable] = useState("");
  const [newPageRole, setNewPageRole] = useState("");
  const update = (patch: Partial<Spec>) => onChange?.({ ...spec, ...patch });
  const roles = spec.roles;
  const pagesByRole = useMemo(() => {
    const map = new Map<string, SpecPage[]>();
    for (const page of spec.pages) {
      const key = page.role || "";
      map.set(key, [...(map.get(key) ?? []), page]);
    }
    return map;
  }, [spec.pages]);

  const setRoles = (next: Spec["roles"]) => {
    const names = new Set(next.map((role) => role.name));
    update({ roles: next, pages: spec.pages.filter((page) => !page.role || names.has(page.role)) });
  };
  // 改角色名：这个角色的页面跟着改名，不当成删掉
  const renameRole = (roleIndex: number, name: string) => {
    const old = roles[roleIndex]?.name;
    update({
      roles: roles.map((item, index) => (index === roleIndex ? { ...item, name } : item)),
      pages: spec.pages.map((page) => (page.role === old ? { ...page, role: name } : page)),
    });
  };

  return (
    <div className="space-y-8">
      <div className="space-y-1.5">
        <label htmlFor="spec-name" className="text-caption text-muted-foreground">系统名称</label>
        {readOnly ? (
          <p className="text-xl font-semibold tracking-tight">{spec.system_name}</p>
        ) : (
          <Input id="spec-name" value={spec.system_name} onChange={(event) => update({ system_name: event.target.value })}
            className="h-11 rounded-xl text-title font-medium" />
        )}
      </div>

      <FeedbackCards
        items={spec.feedback}
        readOnly={readOnly}
        onPick={(id, choice) => update({ feedback: spec.feedback.map((item) => (item.id === id ? { ...item, choice } : item)) })}
      />

      <section className="space-y-3" aria-label="角色与功能">
        <SectionTitle title="角色与功能" count={roles.reduce((sum, role) => sum + role.functions.length, 0)} hint="每个角色能做的事，删掉不要的、补上缺的" />
        <div className="grid gap-3 sm:grid-cols-2">
          {roles.map((role, roleIndex) => (
            <div key={roleIndex} className={cn("bubble-in space-y-3 rounded-2xl border border-border/70 bg-card p-4", LIFT)} style={{ animationDelay: `${roleIndex * 60}ms` }}>
              <div className="flex items-center gap-2">
                {readOnly ? (
                  <span className="text-body-lg font-semibold">{role.name}</span>
                ) : (
                  <input
                    value={role.name}
                    onChange={(event) => renameRole(roleIndex, event.target.value)}
                    className="min-w-0 flex-1 bg-transparent text-body-lg font-semibold outline-none"
                    aria-label="角色名"
                  />
                )}
                <span className="text-caption tabular-nums text-muted-foreground">{role.functions.length} 个功能</span>
                {!readOnly && roles.length > 1 && (
                  <button type="button" onClick={() => setRoles(roles.filter((_, index) => index !== roleIndex))}
                    className="press flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/[0.06]" aria-label={`删掉角色${role.name}`}>
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {role.functions.map((item, index) => (
                  <span key={`${item.name}-${index}`} className="bubble-in inline-flex h-8 items-center gap-1 rounded-full bg-muted/70 pl-3 pr-1 text-body-sm" title={item.name}>
                    {item.module || item.name}
                    {!readOnly ? (
                      <button type="button" aria-label={`删掉${item.name}`}
                        onClick={() => setRoles(roles.map((r, i) => (i === roleIndex ? { ...r, functions: r.functions.filter((_, f) => f !== index) } : r)))}
                        className="press flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/[0.08] hover:text-foreground">
                        <X className="size-3" />
                      </button>
                    ) : <span className="w-2" />}
                  </span>
                ))}
                {!readOnly && (
                  <AddInline placeholder="加一个功能"
                    onAdd={(value) => setRoles(roles.map((r, i) => (i === roleIndex ? { ...r, functions: [...r.functions, { name: value, module: value.slice(0, 12) }] } : r)))} />
                )}
              </div>
            </div>
          ))}
          {!readOnly && roles.length < 6 && (
            <div className="flex items-center justify-center rounded-2xl border border-dashed border-border p-4">
              <AddInline placeholder="加一个角色" onAdd={(value) => setRoles([...roles, { name: value, functions: [] }])} />
            </div>
          )}
        </div>
      </section>

      <section className="space-y-3" aria-label="页面清单">
        <SectionTitle title="页面清单" count={spec.pages.length} />
        <div className="space-y-3">
          {[...pagesByRole.entries()].map(([role, pages]) => (
            <div key={role || "shared"} className="space-y-1.5">
              <p className="text-caption font-medium text-muted-foreground">{role || "公共"}</p>
              <ul className="flex flex-wrap gap-1.5">
                {pages.map((page, index) => (
                  <li key={`${page.title}-${index}`} className="bubble-in inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/70 bg-card pl-2.5 pr-1 text-body-sm" style={{ animationDelay: `${Math.min(index, 12) * 25}ms` }}>
                    <span>{page.title}</span>
                    {pageKinds[page.kind] && pageKinds[page.kind] !== page.title && (
                      <span className="text-2xs text-muted-foreground">{pageKinds[page.kind]}</span>
                    )}
                    {!readOnly ? (
                      <button type="button" aria-label={`删掉${page.title}`} onClick={() => update({ pages: spec.pages.filter((item) => item !== page) })}
                        className="press flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-foreground/[0.06]">
                        <X className="size-3" />
                      </button>
                    ) : <span className="w-1.5" />}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {!readOnly && roles.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select value={newPageRole || roles[0]?.name} onChange={(event) => setNewPageRole(event.target.value)}
                className="h-8 rounded-full border border-border bg-card px-3 text-body-sm" aria-label="新页面属于哪个角色">
                {roles.map((role) => <option key={role.name} value={role.name}>{role.name}</option>)}
              </select>
              <AddInline placeholder="加一个页面"
                onAdd={(value) => update({ pages: [...spec.pages, { role: newPageRole || roles[0]?.name || "", title: value, function: "", kind: "manage" }] })} />
            </div>
          )}
        </div>
      </section>

      <section className="space-y-3" aria-label="数据表">
        <SectionTitle title="数据表" count={spec.tables.length} hint="点开看字段" />
        <ErPreview tables={spec.tables} relationships={spec.relationships} />
        <ul className="space-y-2">
          {spec.tables.map((table) => (
            <TableRow key={table.name} table={table} readOnly={readOnly} open={openTable === table.name}
              onToggle={() => setOpenTable((current) => (current === table.name ? "" : table.name))}
              onRemove={() => update({ tables: spec.tables.filter((item) => item !== table),
                relationships: spec.relationships.filter((rel) => rel.a !== table.entity && rel.b !== table.entity) })} />
          ))}
        </ul>
        {!readOnly && (
          <AddInline placeholder="加一张表（如 公告）"
            onAdd={(value) => {
              const entity = value.replace(/表$/, "");
              update({ tables: [...spec.tables, { name: `${entity}表`, entity, en: "", comment: "",
                columns: [{ name: `${entity}ID`, column: "", type: "INT", note: "主键，自增" }, { name: `${entity}名称`, column: "", type: "VARCHAR(64)", note: "" },
                  { name: "创建时间", column: "", type: "DATETIME", note: "" }] }] });
            }} />
        )}
      </section>

      {spec.rules.length > 0 && (
        <section className="space-y-2" aria-label="业务规则">
          <SectionTitle title="业务规则与状态流转" />
          <ul className="space-y-1.5 text-body-sm leading-6">
            {spec.rules.map((rule, index) => (
              <li key={`${rule}-${index}`} className="flex items-start gap-2">
                <span className="mt-2.5 size-1 shrink-0 rounded-full bg-foreground/50" />
                <span className="min-w-0 flex-1">{rule}</span>
                {!readOnly && (
                  <button type="button" aria-label="删掉这条规则" onClick={() => update({ rules: spec.rules.filter((_, i) => i !== index) })}
                    className="press flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/[0.06]">
                    <X className="size-3" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
