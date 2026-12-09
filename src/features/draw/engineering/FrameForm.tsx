import { Segmented } from "@/components/ui/segmented";

import { AddRow, CheckField, GroupTitle, MaterialEditor, NumField, PickField, RowCard, SectionEditor, TextField, useRows } from "./fields";
import { rows, str, type Catalog, type RowValue, type Spec } from "./types";

/** 平面刚架：结点（坐标、铰）→ 杆件（两端结点、截面）→ 截面 → 支座 → 荷载 →（算频率时）附加质量。右上角有一张随填随画的草图。 */

export const FRAME_EMPTY: Spec = {
  title: "",
  nodes: [
    { x: "0", y: "0", hinge: false },
    { x: "0", y: "", hinge: false },
  ],
  members: [{ i: "1", j: "2", section: "1" }],
  sections: [{ type: "relative", k: "1", label: "" }],
  material: null,
  supports: [{ node: "1", type: "fixed" }],
  loads: [],
  masses: [],
  self_weight: false,
  analysis: "static",
  modes: "4",
};

export function frameFromSpec(spec: Spec): Spec {
  return {
    ...FRAME_EMPTY,
    ...spec,
    nodes: rows(spec.nodes).map((row) => ({ x: str(row.x), y: str(row.y), hinge: Boolean(row.hinge) })),
    members: rows(spec.members).map((row) => ({ i: str(row.i), j: str(row.j), section: str(row.section || "1") })),
    sections: rows(spec.sections),
    supports: rows(spec.supports),
    loads: rows(spec.loads),
    masses: rows(spec.masses),
    modes: str(spec.modes ?? "4"),
  };
}

export function frameToSpec(form: Spec): Spec {
  const spec: Spec = { ...form };
  if (form.analysis === "modal") spec.loads = [];
  if (form.analysis !== "modal") spec.masses = [];
  return spec;
}

export const letter = (index: number) => (index < 26 ? String.fromCharCode(65 + index) : `${String.fromCharCode(65 + (index % 26))}${Math.floor(index / 26)}`);
/** 结点编号（从 1 起的字符串）→ 字母；没填好是“?” */
const nodeLetter = (value: unknown) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? letter(n - 1) : "?";
};
const toNum = (value: unknown) => (str(value).trim() === "" ? Number.NaN : Number(value));

// 杆上的三种后面有「杆件」一格，名字不用再带“杆上”（手机上选择框放得下）
const LOAD_TYPES = [
  { value: "node", label: "结点荷载" },
  { value: "point", label: "集中力" },
  { value: "dist", label: "分布荷载" },
  { value: "moment", label: "力偶" },
];

export function FrameForm({ form, onChange, catalog }: { form: Spec; onChange: (next: Spec) => void; catalog: Catalog }) {
  const set = (key: string, value: unknown) => onChange({ ...form, [key]: value });
  const nodes = useRows(form, "nodes", onChange);
  const members = useRows(form, "members", onChange);
  const supports = useRows(form, "supports", onChange);
  const loads = useRows(form, "loads", onChange);
  const masses = useRows(form, "masses", onChange);
  const sections = (Array.isArray(form.sections) ? (form.sections as Spec[]) : []) as Spec[];
  const modal = form.analysis === "modal";
  const nodeOptions = nodes.list.map((_row, index) => ({ value: String(index + 1), label: letter(index) }));
  const memberName = (row: RowValue) => `${nodeLetter(row.i)}${nodeLetter(row.j)}`;
  const memberOptions = members.list.map((row, index) => ({ value: String(index + 1), label: `${memberName(row)} 杆` }));
  const sectionOptions = sections.map((section, index) => ({ value: String(index + 1), label: `截面 ${index + 1}${str(section.label) ? `（${str(section.label)}）` : ""}` }));
  const directionOptions = catalog.directions.map((item) => ({ value: item.id, label: item.name }));
  const supportOptions = catalog.supports.map((item) => ({ value: item.id, label: item.name }));
  const relative = sections.length > 0 && sections.every((section) => str(section.type) === "relative");
  const limits = catalog.limits;

  const setSection = (index: number, next: Spec | null) => set("sections", sections.map((section, i) => (i === index ? { ...(next ?? { type: "relative", k: "1" }), label: str(section.label) } : section)));
  const setSectionLabel = (index: number, label: string) => set("sections", sections.map((section, i) => (i === index ? { ...section, label } : section)));
  const removeNode = (index: number) => {
    // 删结点：连着它的杆、支座、荷载一起删，后面的编号往前挪
    const shift = (value: unknown) => {
      const n = Number(value);
      return n > index + 1 ? String(n - 1) : str(value);
    };
    const keepMember = (row: RowValue) => Number(row.i) !== index + 1 && Number(row.j) !== index + 1;
    const oldMembers = members.list;
    const memberMap = new Map<number, number>();
    let kept = 0;
    oldMembers.forEach((row, i) => {
      if (keepMember(row)) memberMap.set(i + 1, ++kept);
    });
    onChange({
      ...form,
      nodes: nodes.list.filter((_row, i) => i !== index),
      members: oldMembers.filter(keepMember).map((row) => ({ ...row, i: shift(row.i), j: shift(row.j) })),
      supports: supports.list.filter((row) => Number(row.node) !== index + 1).map((row) => ({ ...row, node: shift(row.node) })),
      masses: masses.list.filter((row) => Number(row.node) !== index + 1).map((row) => ({ ...row, node: shift(row.node) })),
      loads: loads.list
        .filter((row) => (str(row.type) === "node" ? Number(row.node) !== index + 1 : memberMap.has(Number(row.member))))
        .map((row) => (str(row.type) === "node" ? { ...row, node: shift(row.node) } : { ...row, member: String(memberMap.get(Number(row.member)) ?? row.member) })),
    });
  };

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <GroupTitle title="结点" hint="坐标以米计，x 向右、y 向上。结点按 A、B、C……编号。勾「铰」就是铰结点（连在这里的杆端都能自由转动，例如三铰刚架的顶铰）。" />
        <div className="grid gap-2 sm:grid-cols-2">
          {nodes.list.map((row, index) => (
            <RowCard key={index} cols={2} title={`结点 ${letter(index)}`} onRemove={nodes.list.length > 2 ? () => removeNode(index) : undefined} removeLabel="删掉这个结点">
              <NumField label="x" unit="m" value={row.x} onChange={(next) => nodes.set(index, "x", next)} />
              <NumField label="y" unit="m" value={row.y} onChange={(next) => nodes.set(index, "y", next)} />
              <div className="col-span-2 flex items-end">
                <CheckField label="铰结点" checked={Boolean(row.hinge)} onChange={(next) => nodes.set(index, "hinge", next)} />
              </div>
            </RowCard>
          ))}
        </div>
        <AddRow onClick={() => nodes.add({ x: "", y: "", hinge: false })} disabled={nodes.list.length >= (limits.nodes ?? 40)}>
          加一个结点
        </AddRow>
      </section>

      <section className="space-y-3">
        <GroupTitle title="杆件" hint="每根杆连两个结点；截面从下面的截面表里选。" />
        <div className="grid gap-2 sm:grid-cols-2">
          {members.list.map((row, index) => (
            <RowCard key={index} cols={2} title={`杆 ${index + 1}：${memberName(row)}`} onRemove={() => members.remove(index)} removeLabel="删掉这根杆">
              <PickField label="起点" value={str(row.i)} options={nodeOptions} onChange={(next) => members.set(index, "i", next)} />
              <PickField label="终点" value={str(row.j)} options={nodeOptions} onChange={(next) => members.set(index, "j", next)} />
              <PickField label="截面" className="col-span-2" value={str(row.section) || "1"} options={sectionOptions} onChange={(next) => members.set(index, "section", next)} />
            </RowCard>
          ))}
        </div>
        <AddRow onClick={() => members.add({ i: "1", j: String(Math.min(2, nodes.list.length)), section: "1" })} disabled={members.list.length >= (limits.members ?? 60)}>
          加一根杆
        </AddRow>
      </section>

      <section className="space-y-3">
        <GroupTitle title="截面和材料" hint="可以填实际截面（型钢、矩形……，再选材料），也可以全用相对刚度（教材题的“EI”“2EI”）。两种不能混用。名称会标在计算简图的杆旁。" />
        {sections.map((section, index) => (
          <div key={index} className="space-y-2 rounded-xl border border-border/70 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-caption font-medium text-foreground/80">{`截面 ${index + 1}`}</span>
              {sections.length > 1 && (
                <button type="button" className="text-caption text-muted-foreground hover:text-foreground" onClick={() => {
                  // 删掉的截面：用它的杆改用截面 1
                  onChange({
                    ...form,
                    sections: sections.filter((_s, i) => i !== index),
                    members: members.list.map((row) => {
                      const n = Number(row.section) || 1;
                      return { ...row, section: String(n === index + 1 ? 1 : n > index + 1 ? n - 1 : n) };
                    }),
                  });
                }}>
                  删掉
                </button>
              )}
            </div>
            <SectionEditor value={section} onChange={(next) => setSection(index, next)} catalog={catalog} />
            <TextField label="名称（标在图上，可不填）" value={section.label} onChange={(next) => setSectionLabel(index, next)} placeholder={str(section.type) === "relative" ? "例如 2EI" : "例如 柱"} />
          </div>
        ))}
        <AddRow onClick={() => set("sections", [...sections, { type: relative ? "relative" : "rect", k: "1", label: "" }])} disabled={sections.length >= (limits.sections ?? 6)}>
          加一种截面
        </AddRow>
        {!relative && <MaterialEditor value={(form.material as Spec | null) ?? null} onChange={(next) => set("material", next)} catalog={catalog} />}
      </section>

      <section className="space-y-3">
        <GroupTitle title="支座" hint="固定端：不能移动、不能转动；固定铰支座：不能移动、能转动；可动铰支座：只有竖向反力；定向支座：能沿水平方向滑动、不能转动。" />
        <div className="grid gap-2 sm:grid-cols-2">
          {supports.list.map((row, index) => (
            <RowCard key={index} cols={2} title={`支座 ${index + 1}`} onRemove={() => supports.remove(index)} removeLabel="删掉这个支座">
              <PickField label="结点" value={str(row.node)} options={nodeOptions} onChange={(next) => supports.set(index, "node", next)} />
              <PickField label="类型" value={str(row.type) || "fixed"} options={supportOptions} onChange={(next) => supports.set(index, "type", next)} />
            </RowCard>
          ))}
        </div>
        <AddRow onClick={() => supports.add({ node: String(nodes.list.length), type: "fixed" })} disabled={supports.list.length >= nodes.list.length}>
          加一个支座
        </AddRow>
      </section>

      {!modal ? (
        <section className="space-y-3">
          <GroupTitle title="荷载" hint="结点荷载：水平力向右为正、竖向力向下为正。杆上荷载的位置 a、b 从杆的起点量起（米）；分布荷载的终点集度不填就是均布，范围不填就是满跨。方向“垂直于杆件”指从起点看过去的右侧。" />
          {loads.list.map((row, index) => {
            const kind = str(row.type) || "node";
            return (
              <RowCard key={index} title={`荷载 ${index + 1}`} onRemove={() => loads.remove(index)} removeLabel="删掉这个荷载">
                <PickField label="类型" value={kind} options={LOAD_TYPES} onChange={(next) => loads.set(index, "type", next)} />
                {kind === "node" ? (
                  <>
                    <PickField label="结点" value={str(row.node) || "1"} options={nodeOptions} onChange={(next) => loads.set(index, "node", next)} />
                    <NumField label="水平 Fx（→为正）" unit="kN" value={row.Fx} onChange={(next) => loads.set(index, "Fx", next)} />
                    <NumField label="竖向 Fy（↓为正）" unit="kN" value={row.Fy} onChange={(next) => loads.set(index, "Fy", next)} />
                    <NumField label="力偶 M" unit="kN·m" value={row.M} onChange={(next) => loads.set(index, "M", next)} placeholder="可不填" />
                    <PickField label="力偶转向" value={str(row.dir) || "cw"} options={[{ value: "cw", label: "顺时针" }, { value: "ccw", label: "逆时针" }]} onChange={(next) => loads.set(index, "dir", next)} />
                  </>
                ) : (
                  <PickField label="杆件" value={str(row.member) || "1"} options={memberOptions} onChange={(next) => loads.set(index, "member", next)} />
                )}
                {kind === "point" && (
                  <>
                    <NumField label="距起点 a" unit="m" value={row.a} onChange={(next) => loads.set(index, "a", next)} />
                    <NumField label="大小 P" unit="kN" value={row.P} onChange={(next) => loads.set(index, "P", next)} />
                    <PickField label="方向" value={str(row.dir) || "down"} options={directionOptions} onChange={(next) => loads.set(index, "dir", next)} />
                  </>
                )}
                {kind === "dist" && (
                  <>
                    <NumField label="集度 q" unit="kN/m" value={row.q1} onChange={(next) => loads.set(index, "q1", next)} />
                    <NumField label="终点集度" unit="kN/m" value={row.q2} onChange={(next) => loads.set(index, "q2", next)} placeholder="均布不填" />
                    <PickField label="方向" value={str(row.dir) || "down"} options={directionOptions} onChange={(next) => loads.set(index, "dir", next)} />
                    <NumField label="从 a" unit="m" value={row.a} onChange={(next) => loads.set(index, "a", next)} placeholder="满跨不填" />
                    <NumField label="到 b" unit="m" value={row.b} onChange={(next) => loads.set(index, "b", next)} placeholder="满跨不填" />
                  </>
                )}
                {kind === "moment" && (
                  <>
                    <NumField label="距起点 a" unit="m" value={row.a} onChange={(next) => loads.set(index, "a", next)} />
                    <NumField label="力偶矩 M" unit="kN·m" value={row.M} onChange={(next) => loads.set(index, "M", next)} />
                    <PickField label="转向" value={str(row.dir) || "cw"} options={[{ value: "cw", label: "顺时针" }, { value: "ccw", label: "逆时针" }]} onChange={(next) => loads.set(index, "dir", next)} />
                  </>
                )}
              </RowCard>
            );
          })}
          <AddRow onClick={() => loads.add({ type: "node", node: String(Math.min(2, nodes.list.length)), member: "1", Fx: "", Fy: "", M: "", dir: "cw", a: "", b: "", P: "", q1: "", q2: "" })} disabled={loads.list.length >= (limits.loads ?? 60)}>
            加一个荷载
          </AddRow>
        </section>
      ) : (
        <section className="space-y-3">
          <GroupTitle title="附加质量" hint="楼面、设备这类集中在结点上的质量（吨），算频率时计入两个平动方向；杆件自身的质量按截面面积 × 材料密度自动算。" />
          <div className="grid gap-2 sm:grid-cols-2">
            {masses.list.map((row, index) => (
              <RowCard key={index} cols={2} title={`质量 ${index + 1}`} onRemove={() => masses.remove(index)} removeLabel="删掉这个质量">
                <PickField label="结点" value={str(row.node)} options={nodeOptions} onChange={(next) => masses.set(index, "node", next)} />
                <NumField label="质量 m" unit="t" value={row.m} onChange={(next) => masses.set(index, "m", next)} />
              </RowCard>
            ))}
          </div>
          <AddRow onClick={() => masses.add({ node: String(nodes.list.length), m: "" })} disabled={masses.list.length >= nodes.list.length}>
            加一个附加质量
          </AddRow>
        </section>
      )}

      <section className="space-y-3">
        <GroupTitle title="算什么" hint="内力与变形：轴力图、剪力图、弯矩图、变形图、支座反力和结点位移；固有频率与振型：前几阶频率、振型图和水平有效质量占比（要实际截面和带密度的材料）。" />
        <Segmented
          ariaLabel="分析类型"
          value={modal ? "modal" : "static"}
          options={[{ value: "static", label: "内力与变形" }, { value: "modal", label: "固有频率与振型" }]}
          onChange={(next) => set("analysis", next)}
          className="w-full"
        />
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          {modal ? (
            <NumField label="振型阶数" value={form.modes} onChange={(next) => set("modes", next)} className="w-28" hint="1 到 8 阶" />
          ) : (
            <CheckField label="计入自重" checked={Boolean(form.self_weight)} onChange={(next) => set("self_weight", next)} hint="自重 = 材料重度 × 截面面积，沿杆长均布、竖直向下；要实际截面和材料。" />
          )}
        </div>
        <TextField label="图名（可不填）" value={form.title} onChange={(next) => set("title", next)} placeholder="例如 ②轴横向框架" hint="用在图的标题和下载的文件名里" />
      </section>
    </div>
  );
}

/** 随填随画的草图：结点、杆件、铰、支座位置，帮客户看清搭的是不是想要的那个结构（不是计算结果） */
export function FrameSketch({ form }: { form: Spec }) {
  const nodes = rows(form.nodes).map((row) => ({ x: toNum(row.x), y: toNum(row.y), hinge: Boolean(row.hinge) }));
  const valid = nodes.filter((node) => Number.isFinite(node.x) && Number.isFinite(node.y));
  if (valid.length < 2) return null;
  const xs = valid.map((node) => node.x);
  const ys = valid.map((node) => node.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY, 1e-6);
  const pad = span * 0.14;
  const width = maxX - minX + 2 * pad;
  const height = maxY - minY + 2 * pad;
  const px = (x: number) => x - minX + pad;
  const py = (y: number) => maxY - y + pad;
  const members = rows(form.members);
  const supports = new Set(rows(form.supports).map((row) => Number(row.node) - 1));
  const stroke = span / 90;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto max-h-56 w-full" role="img" aria-label="结构草图">
      {members.map((row, index) => {
        const a = nodes[Number(row.i) - 1];
        const b = nodes[Number(row.j) - 1];
        if (!a || !b || !Number.isFinite(a.x + a.y + b.x + b.y)) return null;
        return <line key={index} x1={px(a.x)} y1={py(a.y)} x2={px(b.x)} y2={py(b.y)} stroke="currentColor" strokeWidth={stroke * 2.2} strokeLinecap="round" />;
      })}
      {nodes.map((node, index) =>
        Number.isFinite(node.x + node.y) ? (
          <g key={index}>
            {supports.has(index) && (
              <path d={`M ${px(node.x)} ${py(node.y)} l ${-span / 30} ${span / 22} h ${span / 15} z`} fill="none" stroke="currentColor" strokeWidth={stroke} />
            )}
            <circle cx={px(node.x)} cy={py(node.y)} r={node.hinge ? span / 70 : span / 110} fill={node.hinge ? "var(--card)" : "currentColor"} stroke="currentColor" strokeWidth={stroke} />
            <text x={px(node.x) + span / 45} y={py(node.y) - span / 45} fontSize={span / 16} fill="currentColor">
              {letter(index)}
            </text>
          </g>
        ) : null,
      )}
    </svg>
  );
}
