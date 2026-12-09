import { choiceClass } from "@/components/ui/choice";
import { cn } from "@/lib/utils";

export type PaletteStyle = { id: string; name: string; hint: string; colors?: string[] };

/** 配色选择：一套皮肤一枚色卡（四个色点），选中的那枚带名字。
 *  之前是 14 个文字胶囊挤成两行，看着乱；色卡一眼能看出深浅冷暖，占一行就够。悬停看名字和说明。 */
export function PaletteSwatches({
  styles,
  value,
  onChange,
  className,
}: {
  styles: PaletteStyle[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  const current = styles.find((item) => item.id === value);
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", className)}>
      <span className="shrink-0 text-xs text-muted-foreground">
        配色{current ? <span className="ml-1.5 text-foreground">{current.name}</span> : null}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        {styles.map((item) => {
          const active = item.id === value;
          const colors = (item.colors && item.colors.length ? item.colors : ["#999", "#bbb", "#ccc", "#ddd"]).slice(0, 4);
          return (
            <button
              key={item.id}
              type="button"
              title={`${item.name}：${item.hint}`}
              aria-label={item.name}
              aria-pressed={active}
              // 选中和全站可选格子一样：浅灰着色（components/ui/choice.tsx），不描正文色的框（2026-10-14 以前是绿色描边加光晕）
              className={choiceClass({ active, className: "flex h-7 items-center gap-0.5 rounded-md px-1.5" })}
              onClick={() => onChange(item.id)}
            >
              {colors.map((color, index) => (
                <span key={index} className="size-3 rounded-xs" style={{ backgroundColor: color }} />
              ))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
