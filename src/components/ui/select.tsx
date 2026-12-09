import { Select as Base } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { useMemo } from "react";

import { cn } from "@/lib/utils";

export type SelectOption = { value: string; label: React.ReactNode };

/** 下拉选择。替掉浏览器原生的 <select>：那个在 Windows 上是二十年前的样子，
 * 而且没法和整站的圆角、玻璃质感统一。基于 Base UI 的 Select，键盘和无障碍都齐。 */
export function Select({
  id,
  value,
  onValueChange,
  options,
  placeholder = "请选择",
  disabled,
  className,
  size = "default",
}: {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  size?: "default" | "sm";
}) {
  // Base UI 会在 items 变化时同步内部状态；调用方常写 `options ?? []` 或现场 map，每次渲染都是新数组，
  // 空列表 + 受控值不在列表里时会来回 setState 直到 React 报 Maximum update depth。按内容记忆就稳了。
  const signature = options.map((item) => `${item.value}\u0000${typeof item.label === "string" ? item.label : ""}`).join("\u0001");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- signature 就是 options 的内容
  const items = useMemo(() => options.map((item) => ({ value: item.value, label: item.label })), [signature]);
  return (
    <Base.Root
      value={value}
      disabled={disabled}
      items={items}
      onValueChange={(next) => {
        if (next !== null && next !== undefined) onValueChange(String(next));
      }}
    >
      <Base.Trigger
        id={id}
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none transition-colors",
          "hover:bg-accent/60 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
          "data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
          size === "sm" ? "h-8" : "h-9",
          className,
        )}
      >
        <Base.Value placeholder={placeholder} className="truncate data-[placeholder]:text-muted-foreground" />
        <Base.Icon className="shrink-0 text-muted-foreground">
          <ChevronDown className="size-4" />
        </Base.Icon>
      </Base.Trigger>
      <Base.Portal>
        <Base.Positioner sideOffset={6} className="z-50 outline-none">
          <Base.Popup className="glass-panel min-w-[var(--anchor-width)] origin-[var(--transform-origin)] rounded-xl p-1 shadow-lg transition-[opacity,transform] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            {options.map((item) => (
              <Base.Item
                key={item.value}
                value={item.value}
                className="flex cursor-default items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-sm outline-none transition-colors data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground"
              >
                <Base.ItemText>{item.label}</Base.ItemText>
                <Base.ItemIndicator>
                  <Check className="size-4" />
                </Base.ItemIndicator>
              </Base.Item>
            ))}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
