import { Trash2 } from "lucide-react";
import { useId } from "react";

import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

import { AddRow, GroupTitle, PickField, RowCard, TextField, useRows } from "./fields";
import { rows, str, type Catalog, type Option, type RowValue, type Spec } from "./types";

/** PLC 梯形图与接线图：品牌 → I/O 分配表（地址、元件代号、名称、类型）→ 每一行梯级（逻辑、输出、注释）。
 *  逻辑和输出按原样交给服务端解析（写错了服务端说是哪一行、哪个字）；这里不替客户编控制逻辑。 */

export const PLC_EMPTY: Spec = { title: "", brand: "mitsubishi", io: [], rungs: [{ comment: "", logic: "", output: "" }] };

export function plcFromSpec(spec: Spec): Spec {
  return {
    title: str(spec.title),
    brand: str(spec.brand) || "mitsubishi",
    io: rows(spec.io).map((row) => ({ addr: str(row.addr), code: str(row.code), name: str(row.name), type: str(row.type) })),
    rungs: rows(spec.rungs).map((row) => ({ comment: str(row.comment), logic: str(row.logic), output: str(row.output) })),
  };
}

const filled = (row: RowValue, keys: string[]) => keys.some((key) => str(row[key]).trim());

const OUTPUT_TYPES = ["coil", "lamp", "valve", "buzzer"];

export function plcToSpec(form: Spec): Spec {
  return {
    ...form,
    // 类型和地址对不上（输入配了输出的类型）就不传，服务端按输入 / 输出取默认的那一种
    io: rows(form.io)
      .filter((row) => filled(row, ["addr", "code", "name"]))
      .map((row) => {
        const type = str(row.type);
        const fits = isOutput(str(row.addr)) ? OUTPUT_TYPES.includes(type) : !OUTPUT_TYPES.includes(type);
        return fits ? row : { ...row, type: "" };
      }),
    rungs: rows(form.rungs).filter((row) => filled(row, ["logic", "output", "comment"])),
  };
}

const isInput = (addr: string) => /^\s*[xXiI]\s*\d/.test(addr);
const isOutput = (addr: string) => /^\s*[yYqQ]\s*\d/.test(addr);

/** 下一个空着的地址：三菱 X、Y 按八进制往后数（X7 之后是 X10），西门子按 字节.位 往后数 */
function nextAddress(list: RowValue[], brand: string, input: boolean): string {
  const prefix = brand === "siemens" ? (input ? "I" : "Q") : input ? "X" : "Y";
  let max = -1;
  for (const row of list) {
    const addr = str(row.addr).trim().toUpperCase();
    const s7 = /^[IQ](\d+)\.([0-7])$/.exec(addr);
    const fx = /^[XY]([0-7]+)$/.exec(addr);
    if (!addr.startsWith(prefix)) continue;
    if (brand === "siemens" && s7) max = Math.max(max, Number(s7[1]) * 8 + Number(s7[2]));
    if (brand !== "siemens" && fx) max = Math.max(max, parseInt(fx[1], 8));
  }
  const n = max + 1;
  return brand === "siemens" ? `${prefix}${Math.floor(n / 8)}.${n % 8}` : `${prefix}${n.toString(8)}`;
}

/** 换品牌时把 I/O 地址一起换过去（X3 ↔ I0.3、Y10 ↔ Q1.0），逻辑和输出里的地址也照着换；定时器编号两家规矩不同，留给客户改 */
function convertBrand(form: Spec, to: string): Spec {
  const toS7 = (letter: string, digits: string) => {
    const n = parseInt(digits, 8);
    return `${letter === "X" ? "I" : "Q"}${Math.floor(n / 8)}.${n % 8}`;
  };
  const toFx = (letter: string, byte: string, bit: string) => `${letter === "I" ? "X" : "Y"}${(Number(byte) * 8 + Number(bit)).toString(8)}`;
  const swap = (text: unknown) =>
    to === "siemens"
      ? str(text).replace(/\b([XYxy])([0-7]+)\b/g, (_m, letter: string, digits: string) => toS7(letter.toUpperCase(), digits))
      : str(text).replace(/\b([IQiq])(\d+)\.([0-7])\b/g, (_m, letter: string, byte: string, bit: string) => toFx(letter.toUpperCase(), byte, bit));
  return {
    ...form,
    brand: to,
    io: rows(form.io).map((row) => ({ ...row, addr: swap(row.addr) })),
    rungs: rows(form.rungs).map((row) => ({ ...row, logic: swap(row.logic), output: swap(row.output) })),
  };
}

function IoRow({ row, index, brand, inputs, outputs, onSet, onRemove }: {
  row: RowValue;
  index: number;
  brand: string;
  inputs: Option[];
  outputs: Option[];
  onSet: (values: Record<string, string>) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const addr = str(row.addr);
  const side = isInput(addr) ? "in" : isOutput(addr) ? "out" : "";
  const options = (side === "in" ? inputs : side === "out" ? outputs : [...inputs, ...outputs]).map((item) => ({ value: item.id, label: item.name }));
  const fallback = side === "out" ? "coil" : "button_no";
  const type = options.some((item) => item.value === str(row.type)) ? str(row.type) : fallback;
  const label = "block text-caption leading-4 text-muted-foreground sm:sr-only";
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 rounded-xl border border-border/70 p-2.5 sm:grid-cols-[4.75rem_minmax(0,0.8fr)_minmax(0,1.2fr)_minmax(0,1.5fr)_1.75rem] sm:items-center sm:gap-y-0 sm:rounded-none sm:border-0 sm:p-0">
      <div className="min-w-0 space-y-0.5">
        <label htmlFor={`${id}-a`} className={label}>{`第 ${index + 1} 行 地址`}</label>
        <Input
          id={`${id}-a`}
          value={addr}
          placeholder={brand === "siemens" ? "I0.0" : "X0"}
          className="h-8 rounded-lg font-mono text-body-sm"
          onChange={(event) => {
            const next = event.target.value;
            // 输入改成输出（或反过来）时，类型跟着回到默认的那一种（一次改两栏，免得后一栏盖掉前一栏）
            const nextSide = isInput(next) ? "in" : isOutput(next) ? "out" : "";
            onSet(nextSide && nextSide !== side ? { addr: next, type: nextSide === "out" ? "coil" : "button_no" } : { addr: next });
          }}
        />
      </div>
      <div className="min-w-0 space-y-0.5">
        <label htmlFor={`${id}-c`} className={label}>元件代号</label>
        <Input id={`${id}-c`} value={str(row.code)} placeholder={side === "out" ? "KM1" : "SB1"} className="h-8 rounded-lg" onChange={(event) => onSet({ code: event.target.value })} />
      </div>
      <div className="min-w-0 space-y-0.5">
        <label htmlFor={`${id}-n`} className={label}>名称</label>
        <Input id={`${id}-n`} value={str(row.name)} placeholder={side === "out" ? "电动机接触器" : "启动按钮"} className="h-8 rounded-lg" onChange={(event) => onSet({ name: event.target.value })} />
      </div>
      <div className="min-w-0 space-y-0.5">
        <label htmlFor={`${id}-t`} className={label}>元件类型</label>
        <Select id={`${id}-t`} size="sm" value={type} options={options} onValueChange={(next) => onSet({ type: next })} className="rounded-lg" />
      </div>
      <button
        type="button"
        aria-label={`删掉第 ${index + 1} 行`}
        title="删掉这一行"
        onClick={onRemove}
        className="col-span-2 grid size-7 place-items-center justify-self-end rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:col-span-1 [&_svg]:size-3.5"
      >
        <Trash2 />
      </button>
    </div>
  );
}

export function PlcForm({ form, onChange, catalog }: { form: Spec; onChange: (next: Spec) => void; catalog: Catalog }) {
  const brand = str(form.brand) || "mitsubishi";
  const io = useRows(form, "io", onChange);
  const rungs = useRows(form, "rungs", onChange);
  const limits = catalog.limits;
  const inputs = catalog.plc_inputs ?? [];
  const outputs = catalog.plc_outputs ?? [];
  const s7 = brand === "siemens";
  const relay = s7 ? "M0.0" : "M0";
  const patchIo = (index: number, values: Record<string, string>) =>
    onChange({ ...form, io: io.list.map((row, i) => (i === index ? { ...row, ...values } : row)) });
  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <GroupTitle title="PLC" hint="三菱 FX 的输入是 X、输出是 Y，按八进制编号（X0～X7，下一个是 X10）；西门子 S7-200 SMART 的输入是 I、输出是 Q，写成 字节.位（I0.0～I0.7，下一个是 I1.0）。换品牌时表里的地址会跟着换过去。" />
        <div className="grid grid-cols-2 gap-2">
          <PickField
            label="品牌和系列"
            value={brand}
            options={(catalog.plc_brands ?? []).map((item) => ({ value: item.id, label: item.name }))}
            onChange={(next) => next !== brand && onChange(convertBrand(form, next))}
          />
          <TextField label="控制对象（图名）" value={form.title} onChange={(next) => onChange({ ...form, title: next })} placeholder="例如 电动机正反转控制" />
        </div>
      </section>

      <section className="space-y-2.5">
        <GroupTitle
          title="I/O 分配表"
          hint="每个接到 PLC 上的按钮、开关、传感器（输入）和接触器线圈、指示灯、电磁阀（输出）各占一行。元件代号（SB1、KM1……）会写在梯形图触点下面，逻辑里也可以直接写代号。接线图按这张表画。"
        />
        {io.list.length > 0 && (
          <div aria-hidden className="hidden px-0.5 text-caption text-muted-foreground sm:grid sm:grid-cols-[4.75rem_minmax(0,0.8fr)_minmax(0,1.2fr)_minmax(0,1.5fr)_1.75rem] sm:gap-x-2">
            <span>地址</span>
            <span>元件代号</span>
            <span>名称</span>
            <span>元件类型</span>
          </div>
        )}
        <div className="space-y-2 sm:space-y-1.5">
          {io.list.map((row, index) => (
            <IoRow
              key={index}
              row={row}
              index={index}
              brand={brand}
              inputs={inputs}
              outputs={outputs}
              onSet={(values) => patchIo(index, values)}
              onRemove={() => io.remove(index)}
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <AddRow disabled={io.list.length >= (limits.plc_io ?? 48)} onClick={() => io.add({ addr: nextAddress(io.list, brand, true), code: "", name: "", type: "button_no" })}>
            加一个输入
          </AddRow>
          <AddRow disabled={io.list.length >= (limits.plc_io ?? 48)} onClick={() => io.add({ addr: nextAddress(io.list, brand, false), code: "", name: "", type: "coil" })}>
            加一个输出
          </AddRow>
        </div>
      </section>

      <section className="space-y-2.5">
        <GroupTitle
          title={s7 ? "程序（每个网络一行）" : "程序（每个梯级一行）"}
          hint={`逻辑里写触点：地址或元件代号，常闭触点前面加 /；串联用 *（或空格），并联用 +，可以加括号。例如 (SB1 + KM1) * /SB2 是启动按钮和自锁触点并联、再串停止按钮的常闭触点。输出写线圈地址（多个用逗号隔开），也可以写 SET Y0 / RST Y0、${s7 ? "定时器 TON T37, 50（T37 时基 100 ms，50 就是 5 s）" : "定时器 T0 K50（T0 时基 100 ms，K50 就是 5 s）、计数器 C0 K10"}。一行串的触点太多就用辅助继电器（如 ${relay}）拆开。`}
        />
        <p className="flex flex-wrap gap-x-3.5 gap-y-1 text-caption leading-5 text-muted-foreground">
          {[["/", "常闭"], ["*", "串联"], ["+", "并联"], ["( )", "先算括号里的"]].map(([symbol, meaning]) => (
            <span key={symbol} className="whitespace-nowrap">
              <span className="font-mono text-foreground/80">{symbol}</span> {meaning}
            </span>
          ))}
        </p>
        {rungs.list.map((row, index) => (
          <RowCard key={index} title={s7 ? `网络 ${index + 1}` : `第 ${index + 1} 行`} onRemove={rungs.list.length > 1 ? () => rungs.remove(index) : undefined} cols={2}>
            <TextField
              className="col-span-2"
              label="逻辑（触点怎么串并联）"
              value={row.logic}
              onChange={(next) => rungs.set(index, "logic", next)}
              placeholder={s7 ? "例如 (I0.0 + Q0.0) * /I0.1" : "例如 (X0 + Y0) * /X1"}
            />
            <TextField
              className="col-span-2 sm:col-span-1"
              label="输出"
              value={row.output}
              onChange={(next) => rungs.set(index, "output", next)}
              placeholder={s7 ? "例如 Q0.0" : "例如 Y0"}
            />
            <TextField className="col-span-2 sm:col-span-1" label="注释（可不填）" value={row.comment} onChange={(next) => rungs.set(index, "comment", next)} placeholder="例如 启动与自锁" />
          </RowCard>
        ))}
        <AddRow disabled={rungs.list.length >= (limits.plc_rungs ?? 24)} onClick={() => rungs.add({ comment: "", logic: "", output: "" })}>
          {s7 ? "加一个网络" : "加一行梯级"}
        </AddRow>
      </section>
    </div>
  );
}
