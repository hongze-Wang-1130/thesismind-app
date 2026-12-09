import { AddRow, CheckField, GroupTitle, NumField, PickField, RowCard, TextField, useRows } from "./fields";
import { rows, str, type Catalog, type Spec } from "./types";

/** 第一百二十八批的五种工程图（backend/eng_control、eng_sfc、eng_fluid、eng_drive、eng_circuit）：
 *  控制系统（传递函数真算阶跃响应、伯德图、根轨迹、奈奎斯特图、PID 校正前后对比；没有传递函数只画方框图）、
 *  顺序功能图、液压 / 气动回路、机械传动示意图、电动机主电路。表单只收客户写的，数和逻辑都不替客户补。 */

const opts = (items?: { id: string; name: string }[]) => (items ?? []).map((item) => ({ value: item.id, label: item.name }));

// ── 控制系统 ──────────────────────────────────────────────────────────────────

export const CONTROL_EMPTY: Spec = {
  mode: "tf", title: "", plant: "", params: "", sensor: "", controller: "none", tuning: "manual", kp: "", ki: "", kd: "",
  analyses: ["step", "bode", "rootlocus", "nyquist"], loop: "closed", band: "2", t_end: "",
  blocks: "", feedback: "", input: "", output: "", disturbance: "",
};

function plantText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") return str((value as Record<string, unknown>).expr);
  return "";
}

function paramsText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") return Object.entries(value as Record<string, unknown>).map(([k, v]) => `${k}=${str(v)}`).join(", ");
  return "";
}

export function controlFromSpec(spec: Spec): Spec {
  const blocks = Array.isArray(spec.blocks) ? (spec.blocks as unknown[]).map((item) => str(typeof item === "object" && item ? (item as Record<string, unknown>).name : item)) : [];
  const analyses = Array.isArray(spec.analyses) ? (spec.analyses as unknown[]).map(str) : (CONTROL_EMPTY.analyses as string[]);
  return {
    ...CONTROL_EMPTY,
    mode: blocks.length && !plantText(spec.plant) ? "blocks" : "tf",
    title: str(spec.title),
    plant: plantText(spec.plant),
    params: paramsText(spec.params),
    sensor: plantText(spec.sensor),
    controller: str(spec.controller) || "none",
    tuning: str(spec.tuning) || "manual",
    kp: str(spec.kp), ki: str(spec.ki), kd: str(spec.kd),
    analyses: str(spec.controller) && str(spec.controller) !== "none" && !Array.isArray(spec.analyses) ? [...analyses, "pid"] : analyses,
    loop: str(spec.loop) || "closed",
    band: str(spec.band) || "2",
    t_end: str(spec.t_end),
    blocks: blocks.join(" → "),
    feedback: str(typeof spec.feedback === "object" && spec.feedback ? (spec.feedback as Record<string, unknown>).name : spec.feedback),
    input: str(spec.input), output: str(spec.output), disturbance: str(spec.disturbance),
  };
}

export function controlToSpec(form: Spec): Spec {
  if (form.mode === "blocks") {
    const blocks = str(form.blocks).split(/\s*(?:→|->|，|,|、|\n)\s*/).map((item) => item.trim()).filter(Boolean);
    const spec: Spec = { title: str(form.title), blocks };
    for (const key of ["feedback", "input", "output", "disturbance"]) if (str(form[key]).trim()) spec[key] = str(form[key]).trim();
    return spec;
  }
  const controller = str(form.controller) || "none";
  const spec: Spec = {
    title: str(form.title), plant: str(form.plant).trim(), controller, loop: str(form.loop) || "closed", band: str(form.band) || "2",
    analyses: (Array.isArray(form.analyses) ? (form.analyses as string[]) : []).filter((item) => item !== "pid" || controller !== "none"),
  };
  if (str(form.params).trim()) spec.params = str(form.params).trim();
  if (str(form.sensor).trim()) spec.sensor = str(form.sensor).trim();
  if (str(form.t_end).trim()) spec.t_end = str(form.t_end).trim();
  if (controller !== "none") {
    spec.tuning = str(form.tuning) || "manual";
    if (spec.tuning === "manual") {
      spec.kp = str(form.kp);
      if (controller === "pi" || controller === "pid") spec.ki = str(form.ki);
      if (controller === "pd" || controller === "pid") spec.kd = str(form.kd);
    }
  }
  return spec;
}

export function ControlForm({ form, onChange, catalog }: { form: Spec; onChange: (next: Spec) => void; catalog: Catalog }) {
  const set = (key: string, value: unknown) => onChange({ ...form, [key]: value });
  const controller = str(form.controller) || "none";
  const analyses = Array.isArray(form.analyses) ? (form.analyses as string[]) : [];
  const toggle = (id: string, on: boolean) => set("analyses", on ? [...analyses.filter((item) => item !== id), id] : analyses.filter((item) => item !== id));
  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <GroupTitle
          title="画什么"
          hint="有被控对象的传递函数就按它真算阶跃响应、伯德图、根轨迹、奈奎斯特图（数都是算出来的）；还没有传递函数，就只画控制系统方框图，方框里写名称、不写任何数。"
        />
        <div className="grid grid-cols-2 gap-2">
          <PickField
            label="方式"
            value={str(form.mode) || "tf"}
            options={[{ value: "tf", label: "按传递函数计算" }, { value: "blocks", label: "只画方框图（不写数）" }]}
            onChange={(next) => set("mode", next)}
          />
          <TextField label="系统名称（图名）" value={form.title} onChange={(next) => set("title", next)} placeholder="例如 恒温控制系统" />
        </div>
      </section>

      {form.mode === "blocks" ? (
        <section className="space-y-3">
          <GroupTitle title="方框" hint="前向通道从左到右依次写各方框的名称（用 → 或逗号隔开），反馈通道写检测元件；不写反馈就是单位反馈。" />
          <TextField label="前向通道" value={form.blocks} onChange={(next) => set("blocks", next)} placeholder="例如 PID控制器 → 变频器 → 水泵电机 → 供水管网" />
          <div className="grid grid-cols-2 gap-2">
            <TextField label="反馈通道" value={form.feedback} onChange={(next) => set("feedback", next)} placeholder="例如 压力变送器" />
            <TextField label="扰动（可不填）" value={form.disturbance} onChange={(next) => set("disturbance", next)} placeholder="例如 用水量变化" />
            <TextField label="输入信号名" value={form.input} onChange={(next) => set("input", next)} placeholder="例如 设定压力" />
            <TextField label="输出信号名" value={form.output} onChange={(next) => set("output", next)} placeholder="例如 管网压力" />
          </div>
        </section>
      ) : (
        <>
          <section className="space-y-3">
            <GroupTitle
              title="被控对象"
              hint="照教材写法写一行，如 10/(s(0.5s+1))、4/(s^2+2s+4)、2e^(-3s)/(10s+1)（e^(-τs) 是纯滞后）。式子里有字母就在下面写取值（K=10, T=0.5）；没给数值的字母不会替你取典型值。"
            />
            <TextField label="传递函数 G(s)" value={form.plant} onChange={(next) => set("plant", next)} placeholder="例如 10/(s(0.5s+1)(0.1s+1))" />
            <div className="grid grid-cols-2 gap-2">
              <TextField label="字母取值（可不填）" value={form.params} onChange={(next) => set("params", next)} placeholder="例如 K=10, T=0.5" />
              <TextField label="反馈通道 H(s)（可不填）" value={form.sensor} onChange={(next) => set("sensor", next)} placeholder="不填是单位反馈" />
            </div>
          </section>
          <section className="space-y-3">
            <GroupTitle
              title="控制器"
              hint="可以按填写的 Kp、Ki、Kd 算，也可以按 Ziegler–Nichols 临界比例度法由这个对象算出的临界增益和临界周期整定（对象相位到不了 −180° 时用不了，会告诉你）。"
            />
            <div className="grid grid-cols-2 gap-2">
              <PickField label="控制器" value={controller} options={opts(catalog.control_controllers)} onChange={(next) => set("controller", next)} />
              {controller !== "none" && (
                <PickField label="参数" value={str(form.tuning) || "manual"} options={opts(catalog.control_tunings)} onChange={(next) => set("tuning", next)} />
              )}
            </div>
            {controller !== "none" && (str(form.tuning) || "manual") === "manual" && (
              <div className="grid grid-cols-3 gap-2">
                <NumField label="Kp" value={form.kp} onChange={(next) => set("kp", next)} />
                {(controller === "pi" || controller === "pid") && <NumField label="Ki" value={form.ki} onChange={(next) => set("ki", next)} />}
                {(controller === "pd" || controller === "pid") && <NumField label="Kd" value={form.kd} onChange={(next) => set("kd", next)} />}
              </div>
            )}
          </section>
          <section className="space-y-2.5">
            <GroupTitle title="要哪几张" hint="另外总会附一张系统方框图。阶跃响应可以看开环或闭环；调节时间按 ±2% 或 ±5% 误差带算。" />
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {(catalog.control_analyses ?? []).filter((item) => item.id !== "pid" || controller !== "none").map((item) => (
                <CheckField key={item.id} label={item.name} checked={analyses.includes(item.id)} onChange={(on) => toggle(item.id, on)} />
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <PickField label="阶跃响应" value={str(form.loop) || "closed"} options={opts(catalog.control_loops)} onChange={(next) => set("loop", next)} />
              <PickField label="误差带" value={str(form.band) || "2"} options={opts(catalog.control_bands)} onChange={(next) => set("band", next)} />
              <NumField label="仿真时长（可不填）" unit="s" value={form.t_end} onChange={(next) => set("t_end", next)} hint="不填按调节过程自动定" />
            </div>
          </section>
        </>
      )}
    </div>
  );
}

// ── 顺序功能图 ────────────────────────────────────────────────────────────────

export const SFC_EMPTY: Spec = {
  title: "", numbering: "mitsubishi", loop: true, loop_to: "0",
  steps: [{ name: "初始状态", actions: "", cond: "" }, { name: "", actions: "", cond: "" }],
};

export function sfcFromSpec(spec: Spec): Spec {
  const steps = Array.isArray(spec.steps) ? (spec.steps as unknown[]) : [];
  const transitions = Array.isArray(spec.transitions) ? (spec.transitions as unknown[]).map(str) : [];
  return {
    title: str(spec.title),
    numbering: str(spec.numbering) || "mitsubishi",
    loop: spec.loop === undefined ? transitions.length >= steps.length : Boolean(spec.loop),
    loop_to: str(spec.loop_to ?? "0") || "0",
    steps: steps.map((item, index) => {
      const row = (typeof item === "object" && item ? item : { name: item }) as Record<string, unknown>;
      const actions = Array.isArray(row.actions) ? (row.actions as unknown[]).map(str).join("；") : str(row.actions);
      return { name: str(row.name), actions, cond: transitions[index] ?? "" };
    }),
  };
}

export function sfcToSpec(form: Spec): Spec {
  const list = rows(form.steps);
  const loop = Boolean(form.loop);
  return {
    title: str(form.title),
    numbering: str(form.numbering) || "mitsubishi",
    loop,
    ...(loop ? { loop_to: Number(str(form.loop_to) || "0") } : {}),
    steps: list.map((row) => ({ name: str(row.name), actions: str(row.actions).split(/[；;、]+/).map((item) => item.trim()).filter(Boolean) })),
    transitions: (loop ? list : list.slice(0, -1)).map((row) => str(row.cond)),
  };
}

export function SfcForm({ form, onChange, catalog }: { form: Spec; onChange: (next: Spec) => void; catalog: Catalog }) {
  const steps = useRows(form, "steps", onChange);
  const limit = catalog.limits.sfc_steps ?? 14;
  const loop = Boolean(form.loop);
  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <GroupTitle title="编号与循环" hint="步号按所用 PLC 写：三菱 S0、S20、S21……；西门子 M0.0、M0.1……；也可以只写数字。循环的话，最后一步满足条件后返回指定的步。" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <TextField label="图名" value={form.title} onChange={(next) => onChange({ ...form, title: next })} placeholder="例如 液体混合控制" />
          <PickField label="步号写法" value={str(form.numbering) || "mitsubishi"} options={opts(catalog.sfc_numberings)} onChange={(next) => onChange({ ...form, numbering: next })} />
          {loop && (
            <PickField
              label="返回到"
              value={str(form.loop_to) || "0"}
              options={steps.list.slice(0, -1).map((row, index) => ({ value: String(index), label: `第 ${index + 1} 步${str(row.name) ? `（${str(row.name)}）` : ""}` }))}
              onChange={(next) => onChange({ ...form, loop_to: next })}
            />
          )}
        </div>
        <CheckField label="循环执行" checked={loop} onChange={(next) => onChange({ ...form, loop: next })} hint="不勾就是单周期：执行到最后一步停止，最后一步不用填转换条件。" />
      </section>
      <section className="space-y-2.5">
        <GroupTitle title="步" hint="每一步写名称和动作（几个动作用顿号或分号隔开，最多 3 个），“转到下一步的条件”写这一步结束、进入下一步的条件（如 X1 高液位、T0 定时到）。第 1 步是初始步。" />
        {steps.list.map((row, index) => {
          const last = index === steps.list.length - 1;
          return (
            <RowCard key={index} title={index === 0 ? "第 1 步（初始步）" : `第 ${index + 1} 步`} onRemove={steps.list.length > 2 ? () => steps.remove(index) : undefined}>
              <TextField label="名称" value={row.name} onChange={(next) => steps.set(index, "name", next)} placeholder={index === 0 ? "初始状态" : "例如 进料"} />
              <TextField label="动作" value={row.actions} onChange={(next) => steps.set(index, "actions", next)} placeholder="例如 Y0 进料阀" />
              {(!last || loop) && (
                <TextField label={last ? "返回的条件" : "转到下一步的条件"} value={row.cond} onChange={(next) => steps.set(index, "cond", next)} placeholder="例如 X1 高液位" />
              )}
            </RowCard>
          );
        })}
        <AddRow disabled={steps.list.length >= limit} onClick={() => steps.add({ name: "", actions: "", cond: "" })}>加一步</AddRow>
      </section>
    </div>
  );
}

// ── 液压 / 气动回路 ───────────────────────────────────────────────────────────

export const FLUID_EMPTY: Spec = { title: "", medium: "hydraulic", gauge: true, actuators: [{ name: "", kind: "double", valve: "43O", speed: "none" }] };

const HYDRAULIC_VALVES = ["43O", "43M", "43Y", "43H", "42", "32"];
const PNEUMATIC_VALVES = ["52", "53", "32"];

export function fluidFromSpec(spec: Spec): Spec {
  return {
    title: str(spec.title),
    medium: str(spec.medium) || "hydraulic",
    gauge: spec.gauge === undefined ? true : Boolean(spec.gauge),
    actuators: rows(spec.actuators).map((row) => ({ name: str(row.name), kind: str(row.kind) || "double", valve: str(row.valve), speed: str(row.speed) || "none" })),
  };
}

export function fluidToSpec(form: Spec): Spec {
  const hydraulic = (str(form.medium) || "hydraulic") === "hydraulic";
  return {
    title: str(form.title),
    medium: hydraulic ? "hydraulic" : "pneumatic",
    ...(hydraulic ? { gauge: Boolean(form.gauge) } : {}),
    actuators: rows(form.actuators).map((row) => ({ name: str(row.name), kind: str(row.kind) || "double", valve: str(row.valve), speed: str(row.speed) || "none" })),
  };
}

export function FluidForm({ form, onChange, catalog }: { form: Spec; onChange: (next: Spec) => void; catalog: Catalog }) {
  const acts = useRows(form, "actuators", onChange);
  const hydraulic = (str(form.medium) || "hydraulic") === "hydraulic";
  const allowed = hydraulic ? HYDRAULIC_VALVES : PNEUMATIC_VALVES;
  const valves = (catalog.fluid_valves ?? []).filter((item) => allowed.includes(item.id)).map((item) => ({ value: item.id, label: item.name }));
  const kinds = opts(catalog.fluid_actuators).filter((item) => hydraulic || item.value !== "motor");
  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <GroupTitle title="回路" hint="液压回路画电动机、液压泵、过滤器、油箱、溢流阀和压力表；气动回路画气源和气源处理组件（过滤、减压、油雾）。图形符号按 GB/T 786.1。" />
        <div className="grid grid-cols-2 gap-2">
          <PickField
            label="类型"
            value={hydraulic ? "hydraulic" : "pneumatic"}
            options={opts(catalog.fluid_media)}
            onChange={(next) => onChange({ ...form, medium: next, actuators: rows(form.actuators).map((row) => ({ ...row, valve: "" })) })}
          />
          <TextField label="图名" value={form.title} onChange={(next) => onChange({ ...form, title: next })} placeholder="例如 液压升降台液压系统原理图" />
        </div>
        {hydraulic && <CheckField label="画压力表" checked={Boolean(form.gauge)} onChange={(next) => onChange({ ...form, gauge: next })} />}
      </section>
      <section className="space-y-2.5">
        <GroupTitle title="执行元件" hint="每个执行元件一路：选类型、换向阀和调速方式。单作用缸用二位三通阀；调速用单向节流阀，进口节流装在进油路、出口节流装在回油路。电磁铁按回路顺序编号 1YA、2YA……" />
        {acts.list.map((row, index) => (
          <RowCard key={index} title={`第 ${index + 1} 路`} onRemove={acts.list.length > 1 ? () => acts.remove(index) : undefined}>
            <TextField label="名称" value={row.name} onChange={(next) => acts.set(index, "name", next)} placeholder="例如 夹紧缸" />
            <PickField label="类型" value={str(row.kind) || "double"} options={kinds} onChange={(next) => acts.set(index, "kind", next)} />
            <PickField label="换向阀" value={str(row.valve) || (str(row.kind) === "single" ? "32" : allowed[0])} options={valves} onChange={(next) => acts.set(index, "valve", next)} />
            <PickField label="调速" value={str(row.speed) || "none"} options={opts(catalog.fluid_speeds)} onChange={(next) => acts.set(index, "speed", next)} />
          </RowCard>
        ))}
        <AddRow disabled={acts.list.length >= (catalog.limits.fluid_actuators ?? 3)} onClick={() => acts.add({ name: "", kind: "double", valve: "", speed: "none" })}>加一路</AddRow>
      </section>
    </div>
  );
}

// ── 机械传动示意图 ────────────────────────────────────────────────────────────

export const DRIVE_EMPTY: Spec = { title: "", stages: [{ type: "motor", name: "", ratio: "" }] };

export function driveFromSpec(spec: Spec): Spec {
  const stages = Array.isArray(spec.stages) ? (spec.stages as unknown[]) : [];
  return {
    title: str(spec.title),
    stages: stages.map((item) => {
      const row = (typeof item === "object" && item ? item : { type: item }) as Record<string, unknown>;
      return { type: str(row.type) || "motor", name: str(row.name), ratio: str(row.ratio) };
    }),
  };
}

export function driveToSpec(form: Spec): Spec {
  return {
    title: str(form.title),
    stages: rows(form.stages).map((row) => ({ type: str(row.type), ...(str(row.name).trim() ? { name: str(row.name).trim() } : {}), ...(str(row.ratio).trim() ? { ratio: str(row.ratio).trim() } : {}) })),
  };
}

export function DriveForm({ form, onChange, catalog }: { form: Spec; onChange: (next: Spec) => void; catalog: Catalog }) {
  const stages = useRows(form, "stages", onChange);
  const limit = catalog.limits.drive_stages ?? 9;
  const types = opts(catalog.drive_stages);
  return (
    <div className="space-y-5">
      <TextField label="图名" value={form.title} onChange={(next) => onChange({ ...form, title: next })} placeholder="例如 工作台进给传动系统示意图" />
      <section className="space-y-2.5">
        <GroupTitle title="传动链" hint="从电动机开始，依次写到执行端（丝杠螺母、齿轮齿条、工作机构放最后）。带、链、齿轮传动后换到下一根轴，图上按 Ⅰ、Ⅱ、Ⅲ……编号；填了各级传动比会算出总传动比。图只表达组成与连接，不按尺寸比例。" />
        {stages.list.map((row, index) => (
          <RowCard key={index} title={`第 ${index + 1} 个`} onRemove={stages.list.length > 1 ? () => stages.remove(index) : undefined}>
            <PickField label="类型" value={str(row.type) || "motor"} options={types} onChange={(next) => stages.set(index, "type", next)} />
            <TextField label="名称（可不填）" value={row.name} onChange={(next) => stages.set(index, "name", next)} placeholder="例如 同步带传动" />
            <NumField label="传动比（可不填）" value={row.ratio} onChange={(next) => stages.set(index, "ratio", next)} />
          </RowCard>
        ))}
        <AddRow disabled={stages.list.length >= limit} onClick={() => stages.add({ type: "coupling", name: "", ratio: "" })}>加一个传动部件</AddRow>
        <div className="flex flex-wrap gap-1.5">
          {types.filter((item) => item.value !== "motor").map((item) => (
            <button
              key={item.value}
              type="button"
              disabled={stages.list.length >= limit}
              onClick={() => stages.add({ type: item.value, name: "", ratio: "" })}
              className="rounded-full border border-border/80 px-2.5 py-0.5 text-caption text-foreground/85 transition-colors hover:border-foreground/40 hover:text-foreground disabled:pointer-events-none disabled:opacity-45"
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

// ── 电动机主电路 ──────────────────────────────────────────────────────────────

export const CIRCUIT_EMPTY: Spec = { title: "", supply: "", motors: [{ name: "", start: "direct", power: "" }] };

export function circuitFromSpec(spec: Spec): Spec {
  return {
    title: str(spec.title),
    supply: str(spec.supply),
    motors: rows(spec.motors).map((row) => ({ name: str(row.name), start: str(row.start) || "direct", power: str(row.power) })),
  };
}

export function circuitToSpec(form: Spec): Spec {
  return {
    title: str(form.title),
    ...(str(form.supply).trim() ? { supply: str(form.supply).trim() } : {}),
    motors: rows(form.motors).map((row) => ({ name: str(row.name), start: str(row.start) || "direct", ...(str(row.power).trim() ? { power: str(row.power).trim() } : {}) })),
  };
}

export function CircuitForm({ form, onChange, catalog }: { form: Spec; onChange: (next: Spec) => void; catalog: Catalog }) {
  const motors = useRows(form, "motors", onChange);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2">
        <TextField label="图名" value={form.title} onChange={(next) => onChange({ ...form, title: next })} placeholder="例如 恒压供水主电路图" />
        <TextField label="电源（可不填）" value={form.supply} onChange={(next) => onChange({ ...form, supply: next })} placeholder="3~ 380 V 50 Hz" />
      </div>
      <section className="space-y-2.5">
        <GroupTitle title="电动机" hint="每台电动机一路：断路器 / 熔断器、接触器主触点、热继电器、电动机，器件代号按顺序编号。正反转画两个接触器并对调两相，星—三角画主、三角形、星形三个接触器，变频和软启动画断路器加变频器（软启动器）。" />
        {motors.list.map((row, index) => (
          <RowCard key={index} title={`M${index + 1}`} onRemove={motors.list.length > 1 ? () => motors.remove(index) : undefined}>
            <TextField label="名称" value={row.name} onChange={(next) => motors.set(index, "name", next)} placeholder="例如 进料泵" />
            <PickField label="启动方式" value={str(row.start) || "direct"} options={opts(catalog.circuit_starts)} onChange={(next) => motors.set(index, "start", next)} />
            <TextField label="功率（可不填）" value={row.power} onChange={(next) => motors.set(index, "power", next)} placeholder="例如 7.5 kW" />
          </RowCard>
        ))}
        <AddRow disabled={motors.list.length >= (catalog.limits.circuit_motors ?? 4)} onClick={() => motors.add({ name: "", start: "direct", power: "" })}>加一台电动机</AddRow>
      </section>
    </div>
  );
}

