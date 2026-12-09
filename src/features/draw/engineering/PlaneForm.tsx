import { Segmented } from "@/components/ui/segmented";

import { AddRow, CheckField, GroupTitle, MaterialEditor, NumField, PickField, RowCard, TextField, useRows } from "./fields";
import { rows, str, type Catalog, type RowValue, type Spec } from "./types";

/** 平面应力（mode=plane）/ 温度场（mode=thermal）共用的表单：区域（矩形或多边形、圆孔）→ 材料 → 每条边、每个孔的边界条件 →
 *  网格疏密与要不要叠网格线（云图配色在表单下面的「出图样式」里选：经典彩虹 / 冷暖 / 灰度）。尺寸一律 mm；右上角一张随填随画的
 *  区域草图，标着每条边叫什么。 */

type Mode = "plane" | "thermal";
const RECT_EDGES = ["下边", "右边", "上边", "左边"];

export const PLANE_EMPTY: Spec = {
  title: "",
  shape: "rect",
  width: "",
  height: "",
  points: [],
  holes: [],
  mesh: "medium",
  material: { grade: "Q235" },
  t: "",
  plane: "stress",
  edges: RECT_EDGES.map(() => ({ type: "free" })),
  hole_bc: [],
};

export const THERMAL_EMPTY: Spec = {
  title: "",
  shape: "rect",
  width: "",
  height: "",
  points: [],
  holes: [],
  mesh: "medium",
  k: "",
  Q: "",
  edges: RECT_EDGES.map(() => ({ type: "insulated" })),
  hole_bc: [],
};

export function planeFromSpec(spec: Spec, mode: Mode): Spec {
  const base = mode === "plane" ? PLANE_EMPTY : THERMAL_EMPTY;
  const out: Spec = { ...base, ...spec };
  for (const key of ["width", "height", "t", "k", "Q"]) out[key] = str(spec[key] ?? base[key] ?? "");
  out.points = rows(spec.points);
  out.holes = rows(spec.holes);
  out.edges = rows(spec.edges);
  out.hole_bc = rows(spec.hole_bc);
  return syncBoundaries(out, mode);
}

export function planeToSpec(form: Spec): Spec {
  const spec: Spec = { ...form };
  if (form.shape === "rect") delete spec.points;
  else {
    delete spec.width;
    delete spec.height;
  }
  return spec;
}

/** 边数、孔数变了：边界条件跟着补齐 / 截掉（新的边默认自由或绝热） */
export function syncBoundaries(form: Spec, mode: Mode): Spec {
  const count = form.shape === "rect" ? 4 : rows(form.points).length;
  const holes = rows(form.holes).length;
  const fallback = mode === "plane" ? "free" : "insulated";
  const edges = rows(form.edges);
  const holeBc = rows(form.hole_bc);
  return {
    ...form,
    edges: Array.from({ length: count }, (_v, k) => edges[k] ?? { type: fallback }),
    hole_bc: Array.from({ length: holes }, (_v, k) => holeBc[k] ?? { type: fallback }),
  };
}

export function edgeName(form: Spec, index: number): string {
  if (form.shape === "rect") return RECT_EDGES[index] ?? `边 ${index + 1}`;
  const count = rows(form.points).length;
  return `边 ${index + 1}（P${index + 1}→P${((index + 1) % Math.max(count, 1)) + 1}）`;
}

function BoundaryFields({ row, mode, onSet }: { row: RowValue; mode: Mode; onSet: (key: string, value: string) => void }) {
  const kind = str(row.type);
  if (mode === "plane") {
    if (kind === "traction") {
      return (
        <>
          <NumField label="法向 σn（拉为正）" unit="MPa" value={row.sn} onChange={(next) => onSet("sn", next)} />
          <NumField label="切向 τ" unit="MPa" value={row.st} onChange={(next) => onSet("st", next)} placeholder="可不填" hint="沿这条边从起点到终点的方向为正（矩形：下边向右、右边向上、上边向左、左边向下）" />
        </>
      );
    }
    if (kind === "pressure") return <NumField label="内压 p" unit="MPa" value={row.p} onChange={(next) => onSet("p", next)} />;
    return null;
  }
  if (kind === "temperature") return <NumField label="温度 T" unit="℃" value={row.T} onChange={(next) => onSet("T", next)} />;
  if (kind === "flux") return <NumField label="热流密度 q（流入为正）" unit="W/m²" value={row.q} onChange={(next) => onSet("q", next)} />;
  if (kind === "convection") {
    return (
      <>
        <NumField label="对流换热系数 h" unit="W/(m²·K)" value={row.h} onChange={(next) => onSet("h", next)} />
        <NumField label="环境温度 T∞" unit="℃" value={row.Tinf} onChange={(next) => onSet("Tinf", next)} />
      </>
    );
  }
  return null;
}

export function PlaneForm({ form, onChange, catalog, mode }: { form: Spec; onChange: (next: Spec) => void; catalog: Catalog; mode: Mode }) {
  const set = (key: string, value: unknown) => onChange(syncBoundaries({ ...form, [key]: value }, mode));
  const points = useRows(form, "points", (next) => onChange(syncBoundaries(next, mode)));
  const holes = useRows(form, "holes", (next) => onChange(syncBoundaries(next, mode)));
  const edges = useRows(form, "edges", onChange);
  const holeBc = useRows(form, "hole_bc", onChange);
  const rect = form.shape !== "polygon";
  const edgeOptions = (mode === "plane" ? catalog.plane_edges : catalog.thermal_bcs).map((item) => ({ value: item.id, label: item.name }));
  const holeOptions = (mode === "plane" ? catalog.plane_holes : catalog.thermal_bcs).map((item) => ({ value: item.id, label: item.name }));
  const limits = catalog.limits;
  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <GroupTitle title="区域" hint="尺寸以毫米计。矩形的左下角在原点，四条边依次叫下边、右边、上边、左边；多边形的顶点按顺序绕一圈（顺时针、逆时针都行），边 1 是 P1→P2。" />
        <Segmented
          ariaLabel="区域形状"
          value={rect ? "rect" : "polygon"}
          options={[{ value: "rect", label: "矩形" }, { value: "polygon", label: "多边形" }]}
          onChange={(next) => {
            const nextForm: Spec = { ...form, shape: next };
            if (next === "polygon" && rows(form.points).length < 3) {
              const w = Number(form.width) || 100;
              const h = Number(form.height) || 50;
              nextForm.points = [{ x: "0", y: "0" }, { x: String(w), y: "0" }, { x: String(w), y: String(h) }, { x: "0", y: String(h) }];
            }
            onChange(syncBoundaries(nextForm, mode));
          }}
          className="w-full"
        />
        {rect ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <NumField label="宽（x 向）" unit="mm" value={form.width} onChange={(next) => set("width", next)} />
            <NumField label="高（y 向）" unit="mm" value={form.height} onChange={(next) => set("height", next)} />
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid gap-2 sm:grid-cols-2">
              {points.list.map((row, index) => (
                <RowCard key={index} cols={2} title={`顶点 P${index + 1}`} onRemove={points.list.length > 3 ? () => points.remove(index) : undefined} removeLabel="删掉这个顶点">
                  <NumField label="x" unit="mm" value={row.x} onChange={(next) => points.set(index, "x", next)} />
                  <NumField label="y" unit="mm" value={row.y} onChange={(next) => points.set(index, "y", next)} />
                </RowCard>
              ))}
            </div>
            <AddRow onClick={() => points.add({ x: "", y: "" })} disabled={points.list.length >= (limits.vertices ?? 40)}>
              加一个顶点
            </AddRow>
          </div>
        )}
        <div className="space-y-2">
          {holes.list.map((row, index) => (
            <RowCard key={index} title={`圆孔 ${index + 1}`} onRemove={() => holes.remove(index)} removeLabel="删掉这个孔">
              <NumField label="圆心 x" unit="mm" value={row.x} onChange={(next) => holes.set(index, "x", next)} />
              <NumField label="圆心 y" unit="mm" value={row.y} onChange={(next) => holes.set(index, "y", next)} />
              <NumField label="半径 r" unit="mm" value={row.r} onChange={(next) => holes.set(index, "r", next)} />
            </RowCard>
          ))}
          <AddRow onClick={() => holes.add({ x: "", y: "", r: "" })} disabled={holes.list.length >= (limits.holes ?? 6)}>
            加一个圆孔
          </AddRow>
        </div>
      </section>

      <section className="space-y-3">
        {mode === "plane" ? (
          <>
            <GroupTitle title="材料与厚度" hint="弹性模量和泊松比按规范取（钢 GB 50017—2017，混凝土 GB 50010—2010，铝合金 GB 50429—2007），别的材料选“自己填”。薄板受面内力用平面应力；很厚、沿厚度方向不能变形的（坝体、长管道截面）用平面应变。" />
            <MaterialEditor value={(form.material as Spec | null) ?? null} onChange={(next) => set("material", next)} catalog={catalog} />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <NumField label="厚度 t" unit="mm" value={form.t} onChange={(next) => set("t", next)} />
              <PickField label="平面问题" value={str(form.plane) || "stress"} options={[{ value: "stress", label: "平面应力" }, { value: "strain", label: "平面应变" }]} onChange={(next) => set("plane", next)} className="sm:col-span-2" />
            </div>
          </>
        ) : (
          <>
            <GroupTitle title="材料" hint="导热系数随材料牌号、温度差别很大，这里不给默认值：按你的材料手册或实验数据填。内热源是单位体积的发热功率，没有就不填。" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <NumField label="导热系数 k" unit="W/(m·K)" value={form.k} onChange={(next) => set("k", next)} />
              <NumField label="内热源 Q" unit="W/m³" value={form.Q} onChange={(next) => set("Q", next)} placeholder="没有不填" />
            </div>
          </>
        )}
      </section>

      <section className="space-y-3">
        <GroupTitle
          title="边界条件"
          hint={mode === "plane"
            ? "每条边一种：自由、固定、只约束 x 向、只约束 y 向（滚动 / 对称面），或者面力（法向拉为正、切向沿边的方向）。孔可以是自由、固定（螺栓孔、销轴孔）或受内压。约束只挡住了一部分整体移动（比如只约束左边的 x 向）时，外力在那个方向自相平衡，系统会补一个点约束并写明；不平衡就会告诉你缺约束。"
            : "每条边一种：绝热、定温、热流（流入为正）或对流换热（h 和环境温度）。至少一处给定温度或对流，温度才有基准。孔边同样选。"}
        />
        <div className="grid gap-2 sm:grid-cols-2">
          {edges.list.map((row, index) => (
            <RowCard key={index} cols={2} title={edgeName(form, index)}>
              <PickField label="条件" className="col-span-2" value={str(row.type) || (mode === "plane" ? "free" : "insulated")} options={edgeOptions} onChange={(next) => edges.set(index, "type", next)} />
              <BoundaryFields row={row} mode={mode} onSet={(key, value) => edges.set(index, key, value)} />
            </RowCard>
          ))}
          {holeBc.list.map((row, index) => (
            <RowCard key={`hole-${index}`} cols={2} title={`孔 ${index + 1} 边`}>
              <PickField label="条件" className="col-span-2" value={str(row.type) || (mode === "plane" ? "free" : "insulated")} options={holeOptions} onChange={(next) => holeBc.set(index, "type", next)} />
              <BoundaryFields row={row} mode={mode} onSet={(key, value) => holeBc.set(index, key, value)} />
            </RowCard>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <GroupTitle title="网格与出图" hint="网格越细越准、算得越久：孔边的应力集中、尖角附近的峰值要看准，用「中」或「细」；「粗」适合先看大致分布。云图配色在下面的「出图样式」里换（经典彩虹、冷暖色带、灰度），换配色、开关网格线都不重算。" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <PickField label="网格" value={str(form.mesh) || "medium"} options={catalog.meshes.map((item) => ({ value: item.id, label: item.name }))} onChange={(next) => set("mesh", next)} />
        </div>
        <CheckField label="云图上显示单元网格线" checked={Boolean(form.mesh_lines)} onChange={(next) => set("mesh_lines", next)} hint="像后处理软件里“显示单元边”那样，在云图上叠一层细网格线，看网格疏密和应力梯度" />
        <TextField label="图名（可不填）" value={form.title} onChange={(next) => set("title", next)} placeholder={mode === "plane" ? "例如 连接板" : "例如 散热肋片"} hint="用在图的标题和下载的文件名里" />
      </section>
    </div>
  );
}

/** 随填随画的区域草图：外轮廓、孔、每条边的名字（受力 / 定温的边标红、约束的边加粗），不是计算结果 */
export function RegionSketch({ form, mode }: { form: Spec; mode: Mode }) {
  const toNum = (value: unknown) => (str(value).trim() === "" ? Number.NaN : Number(value));
  const pts: [number, number][] = form.shape === "polygon"
    ? rows(form.points).map((row) => [toNum(row.x), toNum(row.y)] as [number, number])
    : [[0, 0], [toNum(form.width), 0], [toNum(form.width), toNum(form.height)], [0, toNum(form.height)]];
  if (pts.length < 3 || pts.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return null;
  const xs = pts.map(([x]) => x);
  const ys = pts.map(([, y]) => y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY, 1e-6);
  const pad = span * 0.16;
  const width = maxX - minX + 2 * pad;
  const height = maxY - minY + 2 * pad;
  const px = (x: number) => x - minX + pad;
  const py = (y: number) => maxY - y + pad;
  const edges = rows(form.edges);
  const loaded = mode === "plane" ? ["traction"] : ["temperature", "flux", "convection"];
  const held = mode === "plane" ? ["fixed", "fix_x", "fix_y"] : [];
  const stroke = span / 160;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto max-h-52 w-full" role="img" aria-label="区域草图">
      {pts.map(([x, y], index) => {
        const [x2, y2] = pts[(index + 1) % pts.length];
        const kind = str(edges[index]?.type);
        const color = loaded.includes(kind) ? "#c00000" : "currentColor";
        const weight = held.includes(kind) || loaded.includes(kind) ? stroke * 3.2 : stroke * 1.4;
        const mx = (x + x2) / 2, my = (y + y2) / 2;
        return (
          <g key={index}>
            <line x1={px(x)} y1={py(y)} x2={px(x2)} y2={py(y2)} stroke={color} strokeWidth={weight} strokeLinecap="round" />
            <text x={px(mx)} y={py(my)} fontSize={span / 17} fill={color} textAnchor="middle" dominantBaseline="middle" stroke="var(--card)" strokeWidth={span / 90} paintOrder="stroke">
              {form.shape === "polygon" ? `边${index + 1}` : RECT_EDGES[index]}
            </text>
          </g>
        );
      })}
      {rows(form.holes).map((row, index) => {
        const cx = toNum(row.x), cy = toNum(row.y), r = toNum(row.r);
        if (!Number.isFinite(cx + cy + r) || r <= 0) return null;
        return <circle key={index} cx={px(cx)} cy={py(cy)} r={r} fill="none" stroke="currentColor" strokeWidth={stroke * 1.4} />;
      })}
    </svg>
  );
}
