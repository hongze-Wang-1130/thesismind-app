/** 贴着输入框浮出的下拉层（学校、专业这类“输入几个字出候选”的选择框）。
 *
 * 渲染到 body（portal）、fixed 定位跟着锚点走——大厂的下拉 / 组合框都这么做（Radix Popover、MUI Popper）：
 * 写成表单里的 absolute 层时，它被困在祖先的层叠上下文里（入场动画、磨砂、transform 都会新开一层），后面带层的控件
 * 会盖在它上面。2026-10-11 用户截图：一键全出新建页的学校下拉被下面的“字数”分段控件盖住，“看不清楚加点不了”。
 *
 * 下方放不下（离视口底不到 200px 且上方更宽）就翻到上方；页面或任何滚动容器滚动、窗口改大小时重新定位。
 * 材质用 .glass-panel（更实，列表字多）；放在 body 下，磨砂才模糊得到页面（Backdrop Root 见 index.css 的说明）。 */
import { forwardRef, useLayoutEffect, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

type Place = { left: number; width: number; top?: number; bottom?: number; maxHeight: number };

const GAP = 8;
const MIN_BELOW = 200;

function measure(anchor: HTMLElement, maxHeight: number): Place {
  const rect = anchor.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom - GAP * 2;
  const above = rect.top - GAP * 2;
  const left = Math.max(GAP, Math.min(rect.left, window.innerWidth - rect.width - GAP));
  if (below >= Math.min(maxHeight, MIN_BELOW) || below >= above) {
    return { left, width: rect.width, top: rect.bottom + GAP, maxHeight: Math.max(120, Math.min(maxHeight, below)) };
  }
  return { left, width: rect.width, bottom: window.innerHeight - rect.top + GAP, maxHeight: Math.max(120, Math.min(maxHeight, above)) };
}

export const AnchoredPanel = forwardRef<HTMLDivElement, {
  anchor: RefObject<HTMLElement | null>;
  /** 列表最高多少像素（视口里放不下时再缩） */
  maxHeight?: number;
  className?: string;
  children: ReactNode;
}>(function AnchoredPanel({ anchor, maxHeight = 288, className, children }, ref) {
  const [place, setPlace] = useState<Place | null>(null);

  useLayoutEffect(() => {
    const element = anchor.current;
    if (!element) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setPlace(measure(element, maxHeight)));
    };
    setPlace(measure(element, maxHeight));
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);   // 捕获阶段：任何滚动容器滚动都跟着走
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    observer?.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      observer?.disconnect();
    };
  }, [anchor, maxHeight]);

  if (!place || typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={ref}
      role="listbox"
      className={cn("glass-panel announce-in fixed z-[80] overflow-y-auto rounded-xl p-1", className)}
      style={{ left: place.left, width: place.width, top: place.top, bottom: place.bottom, maxHeight: place.maxHeight }}
    >
      {children}
    </div>,
    document.body,
  );
});
