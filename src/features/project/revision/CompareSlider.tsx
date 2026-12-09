import { useEffect, useMemo, useRef, useState } from "react";
import { GripVertical } from "lucide-react";

import { cn } from "@/lib/utils";
import { diffText, type DiffPart } from "./diff";
import type { ReportParagraph } from "./types";

/** 新旧对照：左旧右新，中间一道可拖的滑块调两边宽度，改动处高亮（旧版里删掉的标红划线，新版里加上的标绿）。
 *
 *  数据是改稿报告的 paragraphs（每个改动段落的整段前后文字）。滑块拖动、方向键都能调；
 *  focus 指定某一条修改点时滚到它改的第一段并闪一下。 */

const KIND_LABEL: Record<string, string> = {
  text: "改了字",
  format: "改了格式",
  delete_paragraph: "删了这一段",
  insert_paragraph: "新加的一段",
  slide: "改了这一页",
};

function Marked({ parts, side }: { parts: DiffPart[]; side: "old" | "new" }) {
  return (
    <>
      {parts.map((part, index) => {
        if (part.type === "same") return <span key={index}>{part.text}</span>;
        if (side === "old" && part.type === "del") {
          return (
            <del key={index} className="rounded-sm bg-destructive/15 text-destructive decoration-destructive/60">
              {part.text}
            </del>
          );
        }
        if (side === "new" && part.type === "ins") {
          return (
            <ins key={index} className="rounded-sm bg-success/20 text-foreground no-underline">
              {part.text}
            </ins>
          );
        }
        return null;
      })}
    </>
  );
}

export function CompareSlider({
  paragraphs,
  oldLabel,
  newLabel,
  focus,
}: {
  paragraphs: ReportParagraph[];
  oldLabel: string;
  newLabel: string;
  /** 要滚到的修改点编号（报告 items 的 id）；nonce 变了就再滚一次 */
  focus?: { id: number | string; nonce: number } | null;
}) {
  const [split, setSplit] = useState(50);
  const [flash, setFlash] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const rows = useMemo(
    () => paragraphs.map((p) => ({ ...p, parts: p.kind === "format" ? [{ type: "same" as const, text: p.before }] : diffText(p.before, p.after) })),
    [paragraphs],
  );

  useEffect(() => {
    if (!focus) return;
    const index = rows.findIndex((row) => row.items.some((id) => String(id) === String(focus.id)));
    if (index < 0) return;
    box.current?.querySelector(`[data-row="${index}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlash(index);
    const timer = window.setTimeout(() => setFlash(null), 1600);
    return () => window.clearTimeout(timer);
  }, [focus, rows]);

  // 行内左右两栏在 12px 内边距里按 split : (100 - split) 分，中间 14px 是滑块那一道
  const moveTo = (clientX: number) => {
    const rect = frame.current?.getBoundingClientRect();
    const usable = (rect?.width ?? 0) - GUTTER * 2 - HANDLE;
    if (!rect || usable <= 0) return;
    setSplit(Math.min(85, Math.max(15, ((clientX - rect.left - GUTTER - HANDLE / 2) / usable) * 100)));
  };

  const columns = { gridTemplateColumns: `minmax(0, ${split}fr) ${HANDLE}px minmax(0, ${100 - split}fr)` };

  return (
    <div ref={frame} className="relative rounded-xl border bg-card text-sm" data-testid="compare-slider">
      <div ref={box} className="max-h-[60vh] overflow-y-auto [scrollbar-width:thin]">
        {/* 表头：左旧右新 */}
        <div className="sticky top-0 z-10 grid border-b bg-card/95 px-3 py-2 text-xs font-medium backdrop-blur" style={columns}>
          <span className="truncate text-muted-foreground">{`旧版 · ${oldLabel}`}</span>
          <span />
          <span className="truncate">{`新版 · ${newLabel}`}</span>
        </div>
        <ol className="divide-y">
          {rows.map((row, index) => (
            <li
              key={index}
              data-row={index}
              className={cn("px-3 py-2.5 transition-colors duration-500", flash === index && "bg-warning/15")}
            >
              <p className="mb-1 flex flex-wrap items-center gap-1.5 text-2xs text-muted-foreground">
                <span>{row.label || (row.table ? `表格${row.table.index + 1}` : "这一段")}</span>
                <span className="rounded-full border px-1.5">{KIND_LABEL[row.kind] ?? "改动"}</span>
                {row.format && <span className="rounded-full border border-link/40 px-1.5 text-link">{row.format}</span>}
                {row.items.length > 0 && <span>{`对应第 ${row.items.join("、")} 条`}</span>}
              </p>
              <div className="grid items-start" style={columns}>
                <p className={cn("min-w-0 whitespace-pre-wrap break-words leading-relaxed text-muted-foreground", !row.before && "italic")}>
                  {row.before ? <Marked parts={row.parts} side="old" /> : "（原来没有这一段）"}
                </p>
                <span aria-hidden />
                <p className={cn("min-w-0 whitespace-pre-wrap break-words leading-relaxed", !row.after && "italic text-muted-foreground")}>
                  {row.after ? <Marked parts={row.parts} side="new" /> : "（这一段删掉了）"}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
      {/* 滑块：按住左右拖，或者聚焦后用方向键（放在滚动区外面，滚到哪都在） */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="拖动调整旧版和新版的宽度"
        aria-valuemin={15}
        aria-valuemax={85}
        aria-valuenow={Math.round(split)}
        className="group absolute inset-y-0 z-20 w-[14px] cursor-col-resize touch-none outline-none"
        style={{ left: `calc(${GUTTER}px + (100% - ${GUTTER * 2 + HANDLE}px) * ${split / 100})` }}
        onPointerDown={(event) => {
          dragging.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (dragging.current) moveTo(event.clientX);
        }}
        onPointerUp={(event) => {
          dragging.current = false;
          event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") setSplit((value) => Math.max(15, value - 5));
          if (event.key === "ArrowRight") setSplit((value) => Math.min(85, value + 5));
        }}
      >
        <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-foreground/15 transition-colors group-hover:bg-foreground/40 group-focus-visible:bg-ring" />
        <span className="absolute left-1/2 top-1/2 flex h-8 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border bg-background shadow-sm transition-transform group-active:scale-110 motion-reduce:transition-none">
          <GripVertical className="size-3 text-muted-foreground" />
        </span>
      </div>
    </div>
  );
}

const GUTTER = 12; // 行的左右内边距（px-3）
const HANDLE = 14; // 中间滑块那一道的宽度
