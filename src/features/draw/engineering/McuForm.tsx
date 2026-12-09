import { AddRow, GroupTitle, PickField, RowCard, TextField, useRows } from "./fields";
import { rows, str, type Catalog, type Spec } from "./types";

/** 单片机最小系统与硬件连接图：选主控 → 填外接模块的型号（类别只决定连接图上画在左边还是右边）。
 *  引脚由服务端按接口类型从空闲引脚里分配；认不出的型号服务端会说。 */

export const MCU_EMPTY: Spec = { title: "", chip: "stm32f103c8t6", modules: [] };

export function mcuFromSpec(spec: Spec): Spec {
  return {
    title: str(spec.title),
    chip: str(spec.chip) || "stm32f103c8t6",
    modules: rows(spec.modules).map((row) => ({ name: str(row.name), part: str(row.part), role: str(row.role) || "sensor" })),
  };
}

export function mcuToSpec(form: Spec): Spec {
  return { ...form, modules: rows(form.modules).filter((row) => str(row.part).trim() || str(row.name).trim()) };
}

export function McuForm({ form, onChange, catalog }: { form: Spec; onChange: (next: Spec) => void; catalog: Catalog }) {
  const modules = useRows(form, "modules", onChange);
  const limit = catalog.limits.mcu_modules ?? 12;
  const roles = (catalog.mcu_roles ?? []).map((item) => ({ value: item.id, label: item.name }));
  const full = modules.list.length >= limit;
  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <GroupTitle
          title="主控"
          hint="最小系统只画认得的两个型号：STM32F103C8T6（LQFP48，3.3V 供电）和 STC89C52RC（DIP40，5V 供电）。引脚号按数据手册，晶振、复位、下载口这些元件取这两个型号最小系统的通行接法，元件表里都列出来，按实际电路核对。"
        />
        <div className="grid grid-cols-2 gap-2">
          <PickField
            label="主控型号"
            value={str(form.chip) || "stm32f103c8t6"}
            options={(catalog.mcu_chips ?? []).map((item) => ({ value: item.id, label: item.name }))}
            onChange={(next) => onChange({ ...form, chip: next })}
          />
          <TextField label="系统名称（图名）" value={form.title} onChange={(next) => onChange({ ...form, title: next })} placeholder="例如 智能温室监测系统" />
        </div>
      </section>

      <section className="space-y-2.5">
        <GroupTitle
          title="外接模块"
          hint="填传感器、显示屏、通信模块、执行器的型号（如 DHT11、0.96寸OLED、ESP8266、继电器）。系统按型号认接口（单总线、I2C、SPI、串口、ADC、PWM、GPIO），从主控的空闲引脚里依次分配，画硬件连接图、列引脚分配表；认不出的型号会告诉你。不填就只画最小系统。"
        />
        {modules.list.map((row, index) => (
          <RowCard key={index} title={`模块 ${index + 1}`} onRemove={() => modules.remove(index)} cols={2}>
            <TextField label="器件型号" value={row.part} onChange={(next) => modules.set(index, "part", next)} placeholder="例如 DHT11" />
            <TextField label="模块名称（可不填）" value={row.name} onChange={(next) => modules.set(index, "name", next)} placeholder="例如 温湿度检测" />
            <PickField
              label="类别"
              className="col-span-2 sm:col-span-1"
              value={str(row.role) || "sensor"}
              options={roles}
              onChange={(next) => modules.set(index, "role", next)}
              hint="只决定连接图上画在主控左边（传感器）还是右边"
            />
          </RowCard>
        ))}
        <AddRow disabled={full} onClick={() => modules.add({ name: "", part: "", role: "sensor" })}>
          加一个模块
        </AddRow>
        {(catalog.mcu_parts ?? []).length > 0 && (
          <div className="space-y-1.5">
            <p className="text-caption leading-5 text-muted-foreground">常见型号，点一下加一行</p>
            <div className="flex flex-wrap gap-1.5">
              {(catalog.mcu_parts ?? []).map((item) => (
                <button
                  key={item.part}
                  type="button"
                  disabled={full}
                  onClick={() => modules.add({ name: "", part: item.part, role: item.role })}
                  className="rounded-full border border-border/80 px-2.5 py-0.5 text-caption text-foreground/85 transition-colors hover:border-foreground/40 hover:text-foreground disabled:pointer-events-none disabled:opacity-45"
                >
                  {item.part}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
