import { useRef } from "react";
import { NavLink, useLocation } from "react-router-dom";

import { SEGMENT_HOLDER, SEGMENT_TRACK, findSegment, segmentItemClass, segmentThumbClass } from "@/lib/segmented";
import { usePillDrag } from "@/lib/usePillDrag";
import { cn } from "@/lib/utils";

export type GlassNavItem = { to: string; label: string; end?: boolean };

/** 玻璃质感的分段导航：一条浅色圆角轨道，当前项是一块会滑动的浮起胶囊（照 iOS 分段控件，样子在 lib/segmented.ts）。
 *
 * 切换页面时胶囊从上一项滑到当前项，而不是这里熄灭那里亮起——那种"液态"的顺滑感
 * 就是从这一下来的。胶囊位置靠测量当前项的实际位置，字数不同宽度也对得上。
 * 窄屏顶栏用它（只有「全部功能」；10-16 起顶栏不摆「首页」，点标识回首页），宽屏的一级目录（CategoryNav）是同一个样子。
 * 当前页在「全部功能」里的某一项时，胶囊落在「全部功能」上（那个按钮带 data-active）。
 */
export function GlassNav({
  items,
  children,
  className,
}: {
  items: GlassNavItem[];
  /** 放在导航项后面的其他东西，例如「全部功能」下拉的触发按钮 */
  children?: React.ReactNode;
  className?: string;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const location = useLocation();
  // 位置测量与按住拖动都在 usePillDrag 里：拖动时胶囊跟手，松手落在哪项就切到哪项
  const { pill, dragging, handlers } = usePillDrag(
    holder,
    (node) => findSegment(node, ['a[aria-current="page"]', '[data-active="true"]']),
    [location.pathname, items.length],
  );

  return (
    <div
      ref={holder}
      {...handlers}
      className={cn(SEGMENT_HOLDER, className)}
    >
      <span aria-hidden className={SEGMENT_TRACK} />
      <span
        aria-hidden
        className={segmentThumbClass(dragging, Boolean(pill))}
        style={pill ? { left: pill.left, width: pill.width } : { left: 4, width: 0 }}
      />
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => segmentItemClass({ active: isActive, className: "px-3" })}>
          {item.label}
        </NavLink>
      ))}
      {children}
    </div>
  );
}
