import { useRef, useState } from "react";

import { cn } from "@/lib/utils";

/** 刻度滑杆（iOS 手感）：拖动时滑块带一点滞后跟着手指走（阻尼），松手后用 ease-out 缓缓停进
 * 最近刻度，不回弹；轨道细、滑块小、整体不超过 260px，不画刻度点。 */
export function DampedSlider({ count, index, onIndex, valueText, children }: {
  count: number; index: number; onIndex: (index: number) => void; valueText: string; children?: React.ReactNode;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [dragPos, setDragPos] = useState<number | null>(null);
  const target = index / (count - 1);
  const pos = dragging && dragPos !== null ? dragPos : target;

  const ratioAt = (clientX: number) => {
    const rect = track.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return null;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };
  const follow = (clientX: number) => {
    const ratio = ratioAt(clientX);
    if (ratio === null) return;
    setDragPos(ratio);
    const nearest = Math.round(ratio * (count - 1));
    if (nearest !== index) onIndex(nearest);
  };
  const release = () => { setDragging(false); setDragPos(null); };

  return (
    <div className="space-y-1.5">
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-valuemin={0}
        aria-valuemax={count - 1}
        aria-valuenow={index}
        aria-valuetext={valueText}
        className="relative h-7 max-w-[260px] cursor-pointer select-none touch-none outline-none"
        onPointerDown={(event) => {
          setDragging(true);
          event.currentTarget.setPointerCapture(event.pointerId);
          follow(event.clientX);
        }}
        onPointerMove={(event) => dragging && follow(event.clientX)}
        onPointerUp={release}
        onPointerCancel={release}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft" && index > 0) onIndex(index - 1);
          if (event.key === "ArrowRight" && index < count - 1) onIndex(index + 1);
        }}
      >
        <div className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-foreground/15" />
        <div
          className="absolute left-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-foreground/80"
          style={{
            width: `${pos * 100}%`,
            // 拖动：120ms 的滞后就是"阻尼"；松手：380ms ease-out 慢慢停进刻度
            transition: dragging ? "width 120ms cubic-bezier(0.25, 0.8, 0.25, 1)" : "width 380ms cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        />
        <span
          className={cn(
            "absolute top-1/2 size-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.28),0_0_0_0.5px_rgba(0,0,0,0.1)] dark:bg-neutral-100",
            dragging ? "scale-110" : "",
          )}
          style={{
            left: `${pos * 100}%`,
            transition: dragging
              ? "left 120ms cubic-bezier(0.25, 0.8, 0.25, 1), transform 150ms ease-out"
              : "left 380ms cubic-bezier(0.16, 1, 0.3, 1), transform 150ms ease-out",
          }}
        />
      </div>
      <div className="text-xs text-muted-foreground">
        <span className="block whitespace-nowrap font-medium text-foreground">{valueText}</span>
        {children}
      </div>
    </div>
  );
}
