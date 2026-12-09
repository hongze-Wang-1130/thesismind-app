import { GroupTitle, NumField, PickField, TextField } from "./fields";
import { splitList, str, type Spec } from "./types";

/** 结构平面布置图：轴网（开间、进深）→ 柱、框架梁、次梁的截面 → 板厚 → 出图比例。尺寸一律 mm。 */

export const PLAN_EMPTY: Spec = {
  title: "",
  x_text: "",
  y_text: "",
  column: { b: "", h: "" },
  beam_x: { b: "", h: "" },
  beam_y: { b: "", h: "" },
  secondary: { direction: "none", count: "1", b: "", h: "" },
  slab_t: "",
  scale: "100",
};

const size = (value: unknown) => {
  const raw = (value ?? {}) as Record<string, unknown>;
  return { b: str(raw.b), h: str(raw.h) };
};

export function planFromSpec(spec: Spec): Spec {
  const sec = (spec.secondary ?? {}) as Record<string, unknown>;
  return {
    ...PLAN_EMPTY,
    title: str(spec.title),
    x_text: Array.isArray(spec.x_spans) ? (spec.x_spans as unknown[]).map(str).join(", ") : str(spec.x_spans),
    y_text: Array.isArray(spec.y_spans) ? (spec.y_spans as unknown[]).map(str).join(", ") : str(spec.y_spans),
    column: size(spec.column),
    beam_x: size(spec.beam_x),
    beam_y: size(spec.beam_y),
    secondary: { direction: str(sec.direction) || "none", count: str(sec.count || "1"), b: str(sec.b), h: str(sec.h) },
    slab_t: str(spec.slab_t),
    scale: str(spec.scale || "100"),
  };
}

export function planToSpec(form: Spec): Spec {
  const sec = (form.secondary ?? {}) as Record<string, unknown>;
  const spec: Spec = { ...form, x_spans: splitList(form.x_text), y_spans: splitList(form.y_text) };
  delete spec.x_text;
  delete spec.y_text;
  if (str(sec.direction) === "none") spec.secondary = { direction: "none", count: 0 };
  return spec;
}

function SizePair({ label, value, onChange }: { label: string; value: unknown; onChange: (next: Record<string, string>) => void }) {
  const current = size(value);
  return (
    <>
      <NumField label={`${label}宽 b`} unit="mm" value={current.b} onChange={(next) => onChange({ ...current, b: next })} />
      <NumField label={`${label}高 h`} unit="mm" value={current.h} onChange={(next) => onChange({ ...current, h: next })} />
    </>
  );
}

export function PlanForm({ form, onChange }: { form: Spec; onChange: (next: Spec) => void }) {
  const set = (key: string, value: unknown) => onChange({ ...form, [key]: value });
  const sec = (form.secondary ?? {}) as Record<string, string>;
  const setSec = (key: string, value: string) => set("secondary", { ...sec, [key]: value });
  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <GroupTitle title="轴网" hint="开间是横向轴线（1、2、3……，从左到右）之间的距离，进深是纵向轴线（A、B、C……，从下到上）之间的距离，单位 mm，用逗号或空格隔开，各 1～20 跨。" />
        <div className="grid gap-2 sm:grid-cols-2">
          <TextField label="开间（x 向轴距，mm）" value={form.x_text} onChange={(next) => set("x_text", next)} placeholder="例如 6000, 6000, 6000" />
          <TextField label="进深（y 向轴距，mm）" value={form.y_text} onChange={(next) => set("y_text", next)} placeholder="例如 6000, 2400, 6000" />
        </div>
      </section>

      <section className="space-y-3">
        <GroupTitle title="柱和框架梁" hint="柱居中画在轴线交点上；x 向框架梁沿横向（A、B……轴）、y 向框架梁沿纵向（1、2……轴）布置，梁在板下面，图上画成虚线。" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <SizePair label="柱" value={form.column} onChange={(next) => set("column", next)} />
          <SizePair label="x 向梁" value={form.beam_x} onChange={(next) => set("beam_x", next)} />
          <SizePair label="y 向梁" value={form.beam_y} onChange={(next) => set("beam_y", next)} />
        </div>
      </section>

      <section className="space-y-3">
        <GroupTitle title="次梁和楼板" hint="次梁在每个柱网格里均分布置；板按梁围成的板格编号，长边 / 短边 ≤ 2 是双向板、≥ 3 是单向板（GB 50010—2010 第 9.1.1 条）。" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <PickField
            label="次梁"
            className="col-span-2"
            value={str(sec.direction) || "none"}
            options={[{ value: "none", label: "不设次梁" }, { value: "x", label: "平行于 x 轴（横向）" }, { value: "y", label: "平行于 y 轴（纵向）" }]}
            onChange={(next) => setSec("direction", next)}
          />
          {str(sec.direction) !== "none" && (
            <>
              <PickField label="每格根数" value={str(sec.count) || "1"} options={["1", "2", "3"].map((value) => ({ value, label: `${value} 根` }))} onChange={(next) => setSec("count", next)} />
              <span className="hidden sm:block" />
              <NumField label="次梁宽 b" unit="mm" value={sec.b} onChange={(next) => setSec("b", next)} />
              <NumField label="次梁高 h" unit="mm" value={sec.h} onChange={(next) => setSec("h", next)} />
            </>
          )}
          <NumField label="板厚" unit="mm" value={form.slab_t} onChange={(next) => set("slab_t", next)} />
          <PickField label="出图比例" value={str(form.scale) || "100"} options={["50", "100", "150", "200"].map((value) => ({ value, label: `1:${value}` }))} onChange={(next) => set("scale", next)} />
        </div>
        <TextField label="图名" value={form.title} onChange={(next) => set("title", next)} placeholder="例如 二层结构平面布置图" hint="写在图下方，和比例一起；也用在下载的文件名里" />
      </section>
    </div>
  );
}
