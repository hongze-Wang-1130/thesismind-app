import { Check } from "lucide-react";

import { InfoTip } from "@/components/ui/infotip";
import { cn } from "@/lib/utils";

/** 结构图 / 概念图的「出图风格」小色卡（2026-11-12 产品负责人："图片不用全是黑白的……要更像是专业的软件导出的图片的感觉"）。
 *
 *  风格清单、色卡颜色都来自服务端（backend/figure_theme.py：各图类两三种彩色风格 + 黑白线稿），这里只负责显示和选择。
 *  换风格只是按同一份结构重画（或只改画布里图元的颜色），不重新设计结构，也不占次数。
 *  名字只叫"××风格"：是一种外观，不是哪个软件画的。 */
export type CanvasStyleOption = { id: string; label: string; label_en?: string; colors: string[]; layout?: string };
export type CanvasStyleInfo = { current?: string; default?: string; family?: string; options: CanvasStyleOption[] };

const INFO = "只换图的颜色和外观，框、连线、文字都不动；随时能换回黑白线稿（黑白打印的论文用它），不占次数。";

function Swatch({ colors }: { colors: string[] }) {
  const list = colors.length ? colors.slice(0, 4) : ["#FFFFFF"];
  return (
    <span className="flex h-4 w-9 shrink-0 overflow-hidden rounded-xs border border-black/15" aria-hidden>
      {list.map((color, index) => (
        <span key={`${color}-${index}`} className="h-full flex-1" style={{ backgroundColor: color }} />
      ))}
    </span>
  );
}

export function CanvasStylePicker({ info, value, onChange, disabled, label = "出图风格", className }: {
  info: CanvasStyleInfo | null | undefined;
  /** 现在选中的风格 id；不传用 info.current / info.default */
  value?: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  label?: string;
  className?: string;
}) {
  if (!info || !info.options || info.options.length < 2) return null;
  const active = value || info.current || info.default || info.options[0].id;
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <span>{label}</span>
        <InfoTip text={INFO} />
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {info.options.map((option) => {
          const on = option.id === active;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => !on && onChange(option.id)}
              className={cn(
                "flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition-colors disabled:opacity-60",
                on ? "border-foreground/60 bg-foreground/[0.06] text-foreground" : "bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              <Swatch colors={option.colors} />
              <span className="whitespace-nowrap">{option.label}</span>
              {on && <Check className="size-3" strokeWidth={2.25} aria-hidden />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
