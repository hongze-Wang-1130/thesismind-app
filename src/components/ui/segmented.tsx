import { useLayoutEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

/** 分段选择：几个互斥的档位排成一条（"自动 / 自定"、"16:9 / 4:3"）。
 *  比一排按钮安静：底是一条浅灰轨道，选中的那一格是白底轻阴影——那块白底是一个滑块，换档时滑过去（苹果的分段控件那样），
 *  关掉动效时直接跳。键盘左右键在档位间走（role=radiogroup）。
 *
 *  ``variant="tint"``（第九十八批 H，用户 10-10 看了白底胶囊说“塑料质感”）：照 Apple Music / App Store 顶部的分段——
 *  轨道不描边、不加阴影、自己不垫底色（要磨砂的轨道调用方加 glass-menu glass-flat）；选中的那一格只是一层淡淡的半透明着色（浅色约 6% 黑、深色约 10% 白），没有白底、描边、投影，
 *  选中和没选中只靠字的颜色（正文色 / 灰）和那一抹着色区分，字重不变（用户 10-10：加粗“好丑”）；着色块约 250ms 滑过去。 */
/** 什么时候用哪一种（2026-10-20 定的规矩）：
 *  - 互斥的几档一律用这个组件，不手写一排按钮 / 小胶囊（多选、筛选标签才用 lib/segmented.ts 的 chipClass）；
 *  - 卡片里、表单里的选项（学历、字数、答辩比例、分析类别、E-R 图 / 表结构文档）：default（浅灰轨道 + 白底滑块），和输入框放在一起认得出是控件；
 *  - 页面级的页签和筛选（我的论文的状态、模板库的文档类型、模板的系统 / 共享 / 我的）：variant="tint"，轨道加 className="glass-menu glass-flat rounded-full"，
 *    和顶栏一级目录同一个样子。 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  disabled,
  className,
  optionClassName,
  variant = "default",
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: React.ReactNode; title?: string }[];
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
  optionClassName?: string;
  /** default 浅灰轨道 + 白底滑块（老样子）/ tint 只有一层半透明着色（见上） */
  variant?: "default" | "tint";
}) {
  const tint = variant === "tint";
  // 轨道是胶囊（rounded-full）时滑块和每一格也是胶囊：以前滑块固定 rounded-lg，胶囊轨道里套方角白块，看着粗糙（12-06 用户截图）
  const pill = /(^|\s)rounded-full(\s|$)/.test(className ?? "");
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  const track = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // 量选中那一格的位置（档位换行、字体加载完、窗口变宽都重量一次）
  useLayoutEffect(() => {
    const root = track.current;
    if (!root) return;
    const measure = () => {
      const button = root.querySelectorAll<HTMLButtonElement>("[role=radio]")[index];
      if (button) setThumb({ x: button.offsetLeft, y: button.offsetTop, w: button.offsetWidth, h: button.offsetHeight });
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(root);
    return () => observer?.disconnect();
  }, [index, options.length]);

  return (
    <div
      ref={track}
      role="radiogroup"
      aria-label={ariaLabel}
      // 一行排不下就在这一行里横着滑（no-scrollbar），不折成两行（2026-10-14：手机上五六个档位折成两行，轨道变成一大块、滑块跳行）
      className={cn("no-scrollbar relative inline-flex max-w-full flex-nowrap gap-0.5 overflow-x-auto rounded-xl p-0.5", !tint && "bg-muted", disabled && "opacity-50", className)}
      onKeyDown={(event) => {
        if (disabled) return;
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        const next = options[(index + (event.key === "ArrowRight" ? 1 : options.length - 1)) % options.length];
        onChange(next.value);
      }}
    >
      {thumb && (
        <span
          aria-hidden
          className={cn(
            "slide-thumb pointer-events-none absolute left-0 top-0", pill ? "rounded-full" : "rounded-lg",
            tint ? "bg-[oklch(0_0_0/0.06)] dark:bg-[oklch(1_0_0/0.10)]" : "bg-background shadow-xs dark:bg-accent",
          )}
          style={{ width: thumb.w, height: thumb.h, transform: `translate(${thumb.x}px, ${thumb.y}px)` }}
        />
      )}
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={option.title}
            title={option.title}
            tabIndex={on ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              // 触屏上每格高 36px（电脑上 32px）：轨道横向可滑（overflow-x-auto）会把往外扩的热区裁掉，只能把格子本身放高一点（11-08 走查）
              "press relative z-[1] min-h-8 shrink-0 whitespace-nowrap px-3 text-body-sm tabular-nums transition-colors duration-150 outline-none after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-[''] pointer-coarse:min-h-9",
              "focus-visible:ring-[3px] focus-visible:ring-ring/50", pill ? "rounded-full" : "rounded-lg",
              // 滑块还没量好（第一次渲染）时，选中那格自己先垫白底，不闪
              tint
                ? on ? cn("text-foreground", !thumb && "bg-[oklch(0_0_0/0.06)] dark:bg-[oklch(1_0_0/0.10)]") : "text-muted-foreground hover:text-foreground"
                : on ? cn("font-medium text-foreground", !thumb && "bg-background shadow-xs dark:bg-accent") : "text-muted-foreground hover:text-foreground",
              optionClassName,
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
