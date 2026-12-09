import { Minus, Plus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

/** 看大图（绘图工具各页共用的那一个，2026-12-06）：整屏暗底，图先按窗口摆满；滚轮 / 双指 / 按钮缩放，按住拖动，
 *  双击在「适应窗口」和「原始大小」之间切，Esc 或点暗处关掉。
 *
 *  以前设计类图版、工程图各抄一份「点一下铺满」的大图，只能滚动、不能缩放；统计图、框架图、流程图的示例连放大都没有
 *  （用户：“右边示例图太小了，能不能放一个放大效果什么的”）。
 *  挂到 body 上：页面容器有过渡动画（transform），fixed 会跟着容器走、盖不满屏。 */

const MIN = 0.2;
const MAX = 8;

type View = { scale: number; x: number; y: number };

export function Lightbox({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const natural = useRef({ width: 0, height: 0 });
  const fit = useRef(1);
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 });
  const [ready, setReady] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const pinch = useRef(new Map<number, { x: number; y: number }>());
  const pinchStart = useRef<{ distance: number; scale: number } | null>(null);

  const fitScale = useCallback(() => {
    const box = stage.current;
    const { width, height } = natural.current;
    if (!box || !width || !height) return 1;
    const pad = box.clientWidth < 640 ? 16 : 56;
    return Math.min((box.clientWidth - pad * 2) / width, (box.clientHeight - pad * 2) / height, MAX);
  }, []);

  const reset = useCallback(() => {
    fit.current = fitScale();
    setView({ scale: fit.current, x: 0, y: 0 });
  }, [fitScale]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      } else if (event.key === "+" || event.key === "=") zoomBy(1.25);
      else if (event.key === "-") zoomBy(0.8);
      else if (event.key === "0") reset();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", reset);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", reset);
      document.body.style.overflow = overflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- zoomBy 只读 ref 与 setState
  }, [onClose, reset]);

  /** 以某一点（相对舞台中心的偏移）为中心缩放：那一点底下的图不动 */
  const zoomAt = (factor: number, px = 0, py = 0) => {
    setView((prev) => {
      const scale = Math.min(MAX, Math.max(MIN, prev.scale * factor));
      const ratio = scale / prev.scale;
      return { scale, x: px - (px - prev.x) * ratio, y: py - (py - prev.y) * ratio };
    });
  };
  const zoomBy = (factor: number) => zoomAt(factor);

  const pointOf = (event: { clientX: number; clientY: number }) => {
    const rect = stage.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
  };

  // 滚轮要 preventDefault（不然连着页面一起滚），React 的 onWheel 是被动监听，只能自己挂
  useEffect(() => {
    const box = stage.current;
    if (!box) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const point = pointOf(event);
      zoomAt(Math.exp(-event.deltaY * 0.0015), point.x, point.y);
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, []);

  const percent = Math.round(view.scale * 100);
  const tool = "grid size-9 place-items-center rounded-full text-white/85 outline-none transition-colors hover:bg-white/15 hover:text-white focus-visible:ring-[3px] focus-visible:ring-white/40 disabled:opacity-40";

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={alt || "大图"} data-figure-lightbox className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        ref={stage}
        className={cn("absolute inset-0 touch-none select-none overflow-hidden", drag.current ? "cursor-grabbing" : "cursor-grab")}
        onPointerDown={(event) => {
          (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
          pinch.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (pinch.current.size === 2) {
            const [a, b] = [...pinch.current.values()];
            pinchStart.current = { distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, scale: view.scale };
            drag.current = null;
          } else {
            drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
          }
        }}
        onPointerMove={(event) => {
          if (!pinch.current.has(event.pointerId)) return;
          pinch.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (pinch.current.size === 2 && pinchStart.current) {
            const [a, b] = [...pinch.current.values()];
            const start = pinchStart.current;
            const next = Math.min(MAX, Math.max(MIN, (start.scale * Math.hypot(a.x - b.x, a.y - b.y)) / start.distance));
            setView((prev) => ({ ...prev, scale: next }));
            return;
          }
          const held = drag.current;
          if (!held || held.id !== event.pointerId) return;
          const dx = event.clientX - held.x;
          const dy = event.clientY - held.y;
          if (Math.abs(dx) + Math.abs(dy) > 3) held.moved = true;
          held.x = event.clientX;
          held.y = event.clientY;
          setView((prev) => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
        }}
        onPointerUp={(event) => {
          pinch.current.delete(event.pointerId);
          if (pinch.current.size < 2) pinchStart.current = null;
          const held = drag.current;
          drag.current = null;
          // 没拖动、点的是图外面的暗处：关掉
          if (held && !held.moved && event.target === event.currentTarget) onClose();
        }}
        onPointerCancel={(event) => {
          pinch.current.delete(event.pointerId);
          pinchStart.current = null;
          drag.current = null;
        }}
        onDoubleClick={(event) => {
          const point = pointOf(event);
          if (Math.abs(view.scale - fit.current) < 0.01) zoomAt(1 / view.scale, point.x, point.y);
          else reset();
        }}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          onLoad={(event) => {
            natural.current = { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight };
            reset();
            setReady(true);
          }}
          className={cn("pointer-events-none absolute left-1/2 top-1/2 max-w-none rounded-lg bg-white shadow-float transition-opacity duration-150", ready ? "opacity-100" : "opacity-0")}
          style={{ transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px) scale(${view.scale})`, transformOrigin: "center" }}
        />
      </div>
      <button type="button" aria-label="关掉大图" className="absolute right-3 top-3 grid size-10 place-items-center rounded-full bg-white/90 text-neutral-700 shadow-sm transition-colors hover:bg-white" onClick={onClose}>
        <X className="size-5" />
      </button>
      <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-neutral-900/80 p-1 text-white ring-1 ring-white/15 backdrop-blur" role="toolbar" aria-label="缩放">
        <button type="button" aria-label="缩小" className={tool} disabled={view.scale <= MIN} onClick={() => zoomBy(0.8)}><Minus className="size-4" /></button>
        <button type="button" aria-label="适应窗口" title="适应窗口" className="min-w-14 rounded-full px-2 py-1.5 text-center text-body-sm tabular-nums text-white/90 outline-none transition-colors hover:bg-white/15 focus-visible:ring-[3px] focus-visible:ring-white/40" onClick={reset}>{`${percent}%`}</button>
        <button type="button" aria-label="放大" className={tool} disabled={view.scale >= MAX} onClick={() => zoomBy(1.25)}><Plus className="size-4" /></button>
      </div>
    </div>,
    document.body,
  );
}
