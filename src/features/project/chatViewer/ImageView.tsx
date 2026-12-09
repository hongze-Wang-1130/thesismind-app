import { useRef, useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";

import { Loading, Notice, ZoomButton, useBlobUrl } from "@/features/project/chatViewer/shared";

/** 图片：大图，滚轮 / 按钮缩放、拖动、双击放大。 */
export function ImageView({ path, alt }: { path: string; alt: string }) {
  const { url, failed } = useBlobUrl(path);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const zoom = (factor: number) => setScale((value) => Math.min(8, Math.max(0.2, value * factor)));
  const reset = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };
  if (failed) return <Notice title="图没取回来" detail={failed} />;
  if (!url) return <Loading label="正在取图" />;
  return (
    <div className="relative h-full w-full select-none overflow-hidden bg-muted/40">
      <div
        className="flex h-full w-full cursor-grab items-center justify-center active:cursor-grabbing"
        style={{ touchAction: "none" }}
        onWheel={(event) => zoom(event.deltaY < 0 ? 1.12 : 1 / 1.12)}
        onDoubleClick={() => (scale === 1 ? setScale(2) : reset())}
        onPointerDown={(event) => {
          (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (start) setOffset({ x: start.ox + event.clientX - start.x, y: start.oy + event.clientY - start.y });
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        <img
          src={url}
          alt={alt}
          draggable={false}
          className="max-h-full max-w-full bg-white object-contain shadow-sm [animation:fade-in_240ms_ease-out_both]"
          style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`, transition: drag.current ? "none" : "transform 160ms ease-out" }}
        />
      </div>
      <div className="glass-menu absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full p-1 shadow-sm">
        <ZoomButton label="缩小" onClick={() => zoom(1 / 1.25)}><Minus className="size-4" /></ZoomButton>
        <span className="w-12 text-center text-caption tabular-nums text-muted-foreground">{Math.round(scale * 100)}%</span>
        <ZoomButton label="放大" onClick={() => zoom(1.25)}><Plus className="size-4" /></ZoomButton>
        <ZoomButton label="还原" onClick={reset}><RotateCcw className="size-4" /></ZoomButton>
      </div>
    </div>
  );
}
