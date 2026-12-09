import { Segmented } from "@/components/ui/segmented";

import { AddRow, CheckField, GroupTitle, MaterialEditor, NumField, PickField, RowCard, SectionEditor, TextField, useRows } from "./fields";
import { rows, splitList, str, type Catalog, type Spec } from "./types";

/** 梁：类型 → 尺寸与支座 → 荷载 → 截面材料 → 分析选项。值按字符串存（服务端校正、填错回一句说清是哪一栏）。 */

export const BEAM_EMPTY: Spec = {
  title: "",
  beam_type: "simple",
  length: "",
  fixed_end: "left",
  overhang_left: "",
  span: "",
  overhang_right: "",
  spans_text: "",
  left_end: "pin",
  right_end: "roller",
  supports: [],
  hinges_text: "",
  loads: [],
  section: null,
  material: null,
  self_weight: false,
  analysis: "static",
  modes: "4",
  moment_side: "tension",
};

export function beamFromSpec(spec: Spec): Spec {
  const out: Spec = { ...BEAM_EMPTY, ...spec };
  for (const key of ["length", "overhang_left", "span", "overhang_right", "modes"]) out[key] = str(spec[key] ?? BEAM_EMPTY[key]);
  out.spans_text = Array.isArray(spec.spans) ? (spec.spans as unknown[]).map(str).join(", ") : "";
  out.hinges_text = Array.isArray(spec.hinges) ? (spec.hinges as unknown[]).map(str).join(", ") : "";
  out.supports = rows(spec.supports);
  out.loads = rows(spec.loads);
  delete out.spans;
  delete out.hinges;
  return out;
}

export function beamToSpec(form: Spec): Spec {
  const spec: Spec = { ...form };
  spec.spans = splitList(form.spans_text);
  spec.hinges = splitList(form.hinges_text);
  delete spec.spans_text;
  delete spec.hinges_text;
  // 算频率不看荷载：表单里留着（切回来还在），交上去的是空的，免得没用上的荷载填错了也报错
  if (form.analysis === "modal") spec.loads = [];
  return spec;
}

const TYPES = [
  { value: "simple", label: "简支梁" },
  { value: "cantilever", label: "悬臂梁" },
  { value: "overhang", label: "外伸梁" },
  { value: "continuous", label: "连续梁" },
  { value: "custom", label: "自定义" },
];
const LOAD_TYPES = [
  { value: "point", label: "集中力" },
  { value: "dist", label: "分布荷载" },
  { value: "moment", label: "集中力偶" },
];
const BEAM_SUPPORTS = ["fixed", "pin", "roller", "guided"];

export function BeamForm({ form, onChange, catalog }: { form: Spec; onChange: (next: Spec) => void; catalog: Catalog }) {
  const set = (key: string, value: unknown) => onChange({ ...form, [key]: value });
  const type = str(form.beam_type) || "simple";
  const loads = useRows(form, "loads", onChange);
  const supports = useRows(form, "supports", onChange);
  const modal = form.analysis === "modal";
  const supportOptions = catalog.supports.filter((item) => BEAM_SUPPORTS.includes(item.id)).map((item) => ({ value: item.id, label: item.name }));
  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <GroupTitle title="梁和支座" hint="长度一律以米计，x 从梁的左端量起。外伸梁、连续梁的支座按类型自动布置；支座位置特别的（如两端固定、中间有铰）选「自定义」。" />
        <Segmented ariaLabel="梁的类型" value={type} options={TYPES} onChange={(next) => set("beam_type", next)} className="w-full" />
        {/* 三列：四列时“跨度 L”这类带单位的输入框只剩一百来像素（2026-10-14） */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {(type === "simple" || type === "cantilever" || type === "custom") && (
            <NumField label={type === "simple" ? "跨度 L" : "梁长 L"} unit="m" value={form.length} onChange={(next) => set("length", next)} />
          )}
          {type === "cantilever" && (
            <PickField label="固定端在" value={str(form.fixed_end) || "left"} options={[{ value: "left", label: "左端" }, { value: "right", label: "右端" }]} onChange={(next) => set("fixed_end", next)} />
          )}
          {type === "overhang" && (
            <>
              <NumField label="左外伸 a" unit="m" value={form.overhang_left} onChange={(next) => set("overhang_left", next)} placeholder="没有填 0" />
              <NumField label="两支座间跨度 l" unit="m" value={form.span} onChange={(next) => set("span", next)} />
              <NumField label="右外伸 b" unit="m" value={form.overhang_right} onChange={(next) => set("overhang_right", next)} placeholder="没有填 0" />
            </>
          )}
          {type === "continuous" && (
            <>
              <TextField label="各跨跨度（m）" className="col-span-2" value={form.spans_text} onChange={(next) => set("spans_text", next)} placeholder="例如 6, 6, 6" hint="从左到右，用逗号或空格隔开；2 到 10 跨" />
              <PickField label="左端支座" value={str(form.left_end) || "pin"} options={[{ value: "pin", label: "固定铰支座" }, { value: "fixed", label: "固定端" }]} onChange={(next) => set("left_end", next)} />
              <PickField label="右端支座" value={str(form.right_end) || "roller"} options={[{ value: "roller", label: "可动铰支座" }, { value: "pin", label: "固定铰支座" }, { value: "fixed", label: "固定端" }]} onChange={(next) => set("right_end", next)} />
            </>
          )}
        </div>
        {type === "custom" && (
          <div className="space-y-2">
            {supports.list.map((row, index) => (
              <RowCard key={index} title={`支座 ${index + 1}`} onRemove={() => supports.remove(index)} removeLabel="删掉这个支座">
                <NumField label="位置 x" unit="m" value={row.x} onChange={(next) => supports.set(index, "x", next)} />
                <PickField label="类型" className="sm:col-span-2" value={str(row.type) || "pin"} options={supportOptions} onChange={(next) => supports.set(index, "type", next)} />
              </RowCard>
            ))}
            <AddRow onClick={() => supports.add({ x: "", type: supports.list.length ? "roller" : "pin" })} disabled={supports.list.length >= 12}>
              加一个支座
            </AddRow>
            <TextField label="中间铰位置（m，可不填）" value={form.hinges_text} onChange={(next) => set("hinges_text", next)} placeholder="例如 4" hint="多跨静定梁的中间铰：铰处弯矩为 0。用逗号隔开。" />
          </div>
        )}
      </section>

      {!modal && (
        <section className="space-y-3">
          <GroupTitle title="荷载" hint="力向下为正（填负数就是向上），水平力向右为正；分布荷载的终点集度不填就是均布，起止点不填就是满跨。力偶写明顺时针还是逆时针。" />
          {loads.list.map((row, index) => {
            const kind = str(row.type) || "point";
            return (
              <RowCard key={index} title={`荷载 ${index + 1}`} onRemove={() => loads.remove(index)} removeLabel="删掉这个荷载">
                <PickField label="类型" value={kind} options={LOAD_TYPES} onChange={(next) => loads.set(index, "type", next)} />
                {kind === "point" && (
                  <>
                    <NumField label="位置 x" unit="m" value={row.x} onChange={(next) => loads.set(index, "x", next)} />
                    <NumField label="竖向 P（↓为正）" unit="kN" value={row.P} onChange={(next) => loads.set(index, "P", next)} />
                    <NumField label="水平 H（→为正）" unit="kN" value={row.H} onChange={(next) => loads.set(index, "H", next)} placeholder="可不填" />
                  </>
                )}
                {kind === "dist" && (
                  <>
                    <NumField label="集度 q（↓为正）" unit="kN/m" value={row.q1} onChange={(next) => loads.set(index, "q1", next)} />
                    <NumField label="终点集度" unit="kN/m" value={row.q2} onChange={(next) => loads.set(index, "q2", next)} placeholder="均布不填" />
                    <NumField label="起点 x1" unit="m" value={row.x1} onChange={(next) => loads.set(index, "x1", next)} placeholder="满跨不填" />
                    <NumField label="终点 x2" unit="m" value={row.x2} onChange={(next) => loads.set(index, "x2", next)} placeholder="满跨不填" />
                  </>
                )}
                {kind === "moment" && (
                  <>
                    <NumField label="位置 x" unit="m" value={row.x} onChange={(next) => loads.set(index, "x", next)} />
                    <NumField label="力偶矩 M" unit="kN·m" value={row.M} onChange={(next) => loads.set(index, "M", next)} />
                    <PickField label="转向" value={str(row.dir) || "cw"} options={[{ value: "cw", label: "顺时针" }, { value: "ccw", label: "逆时针" }]} onChange={(next) => loads.set(index, "dir", next)} />
                  </>
                )}
              </RowCard>
            );
          })}
          <AddRow onClick={() => loads.add({ type: loads.list.length ? "point" : "dist", x: "", P: "", H: "", q1: "", q2: "", x1: "", x2: "", M: "", dir: "cw" })} disabled={loads.list.length >= (catalog.limits.beam_loads ?? 30)}>
            加一个荷载
          </AddRow>
        </section>
      )}

      <section className="space-y-3">
        <GroupTitle title="截面和材料" hint="不给截面也能算内力（与 EI 无关），挠度写成“数值/EI”。要挠度的实际值、截面最大正应力、固有频率，就选截面和材料。" />
        <SectionEditor value={(form.section as Spec | null) ?? null} onChange={(next) => set("section", next)} catalog={catalog} allowNone allowRelative={false} />
        {form.section !== null && form.section !== undefined && (
          <MaterialEditor value={(form.material as Spec | null) ?? null} onChange={(next) => set("material", next)} catalog={catalog} />
        )}
      </section>

      <section className="space-y-3">
        <GroupTitle title="算什么" hint="内力与挠度：剪力图、弯矩图、挠度曲线（有水平力时加轴力图）和支座反力；固有频率与振型：前几阶频率表和振型图（要截面和带密度的材料）。" />
        <Segmented
          ariaLabel="分析类型"
          value={modal ? "modal" : "static"}
          options={[{ value: "static", label: "内力与挠度" }, { value: "modal", label: "固有频率与振型" }]}
          onChange={(next) => set("analysis", next)}
          className="w-full"
        />
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          {modal ? (
            <NumField label="振型阶数" value={form.modes} onChange={(next) => set("modes", next)} className="w-28" hint="1 到 8 阶" />
          ) : (
            <>
              <PickField
                label="弯矩图画法"
                className="w-56"
                value={str(form.moment_side) || "tension"}
                options={[{ value: "tension", label: "画在受拉一侧（结构力学）" }, { value: "positive_up", label: "正值在上（材料力学）" }]}
                onChange={(next) => set("moment_side", next)}
              />
              <CheckField label="计入自重" checked={Boolean(form.self_weight)} onChange={(next) => set("self_weight", next)} hint="自重 = 材料重度 × 截面面积，沿梁长均布、竖直向下；要选截面和材料。" />
            </>
          )}
        </div>
        <TextField label="图名（可不填）" value={form.title} onChange={(next) => set("title", next)} placeholder="例如 次梁 L1" hint="用在图的标题和下载的文件名里" />
      </section>
    </div>
  );
}
