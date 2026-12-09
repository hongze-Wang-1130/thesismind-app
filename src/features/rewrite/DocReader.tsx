import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Image as ImageIcon, Sigma, Wand2 } from "lucide-react";

import { cn } from "@/lib/utils";
import type { Block, Segment, Span } from "@/features/rewrite/types";

/** 阅读区：服务端拆好的块排成一页“像文档”的样子（标题、正文、表格；图片和公式是占位的小标签）。
 *
 *  - 选字就是浏览器原生的选区（selection.ts 按 data-block / data-o 换成块编号和下标），能跨段；
 *  - 能改的块左边悬停出一个「改这一段」；改过的块左边一个小圆点；不能改的（目录、参考文献）字是灰的；
 *  - 长文分段挂载：先挂前 160 块，滚到底部再挂 200 块；每块 content-visibility:auto，屏幕外的不排版，滚动不卡；
 *  - 正在改的那几段（工具条 / 结果卡片打开时原生选区会没）用一层淡底标出来；结果卡片插在最后一段下面。 */

const FIRST_CHUNK = 160;
const NEXT_CHUNK = 200;

type Item = { kind: "block"; block: Block } | { kind: "table"; key: string; rows: Block[][][] };

function tableOf(block: Block, byId: Map<string, Block>): Block["table"] {
  let current: Block | undefined = block;
  let guard = 0;
  while (current && !current.table && current.after && guard < 50) {
    current = byId.get(current.after);
    guard += 1;
  }
  return current?.table;
}

/** 连续的表格单元格并成一张表（插在格子里的新段跟着那一格） */
function group(order: Block[]): Item[] {
  const byId = new Map(order.map((b) => [b.id, b]));
  const items: Item[] = [];
  let current: { t: number; cells: Map<string, Block[]>; rows: number; cols: number; key: string } | null = null;
  const flush = () => {
    if (!current) return;
    const rows: Block[][][] = [];
    for (let r = 0; r < current.rows; r += 1) {
      const row: Block[][] = [];
      for (let c = 0; c < current.cols; c += 1) row.push(current.cells.get(`${r}:${c}`) ?? []);
      rows.push(row);
    }
    items.push({ kind: "table", key: current.key, rows });
    current = null;
  };
  for (const block of order) {
    const table = tableOf(block, byId);
    if (!table) {
      flush();
      items.push({ kind: "block", block });
      continue;
    }
    if (!current || current.t !== table.t) {
      flush();
      current = { t: table.t, cells: new Map(), rows: 0, cols: 0, key: `t${table.t}-${block.id}` };
    }
    const key = `${table.r}:${table.c}`;
    current.cells.set(key, [...(current.cells.get(key) ?? []), block]);
    current.rows = Math.max(current.rows, table.r + 1);
    current.cols = Math.max(current.cols, table.c + 1);
  }
  flush();
  return items;
}

function spanClass(span: Span): string {
  return cn(
    span.b && "font-semibold",
    span.i && "italic",
    span.u && "underline underline-offset-2",
    span.sup && "align-super text-[0.68em] leading-none",
    span.sub && "align-sub text-[0.68em] leading-none",
    span.k === "link" && "underline decoration-foreground/30 underline-offset-2",
  );
}

/** 一块的字：每一截带 data-o（起点），正在改的范围垫一层淡底 */
function Pieces({ block, mark }: { block: Block; mark: [number, number] | null }) {
  const out: React.ReactNode[] = [];
  let offset = 0;
  block.spans.forEach((span, index) => {
    const start = offset;
    const end = offset + span.t.length;
    offset = end;
    if (span.k === "mark") {
      const Icon = span.label === "公式" ? Sigma : ImageIcon;
      out.push(
        <span
          key={index}
          data-o={start}
          data-len={span.t.length}
          contentEditable={false}
          className={cn(
            "mx-0.5 inline-flex select-none items-center gap-1 rounded-md border border-dashed border-border px-1.5 align-[0.08em] text-caption leading-5 text-muted-foreground",
            mark && start >= mark[0] && end <= mark[1] && "bg-foreground/[0.08]",
          )}
        >
          <Icon className="size-3" strokeWidth={1.75} />
          {span.label || "图片"}
        </span>,
      );
      return;
    }
    const cls = spanClass(span);
    if (!mark || mark[1] <= start || mark[0] >= end) {
      out.push(
        <span key={index} data-o={start} className={cls || undefined}>
          {span.t}
        </span>,
      );
      return;
    }
    const a = Math.max(mark[0], start) - start;
    const b = Math.min(mark[1], end) - start;
    if (a > 0) out.push(<span key={`${index}a`} data-o={start} className={cls || undefined}>{span.t.slice(0, a)}</span>);
    out.push(
      <span key={`${index}b`} data-o={start + a} className={cn(cls, "rounded-xs bg-foreground/[0.09] dark:bg-foreground/[0.14]")}>
        {span.t.slice(a, b)}
      </span>,
    );
    if (b < span.t.length) out.push(<span key={`${index}c`} data-o={start + b} className={cls || undefined}>{span.t.slice(b)}</span>);
  });
  return <>{out}</>;
}

const BlockView = memo(function BlockView({
  block,
  mark,
  flash,
  inCell,
  onWhole,
}: {
  block: Block;
  mark: [number, number] | null;
  flash: boolean;
  inCell?: boolean;
  onWhole: (block: Block) => void;
}) {
  if (block.kind === "image" || block.kind === "formula") {
    const Icon = block.kind === "formula" ? Sigma : ImageIcon;
    return (
      <div data-block={block.id} className="rw-block my-4 flex justify-center" title={block.reason}>
        <span className="inline-flex select-none items-center gap-1.5 rounded-xl border border-dashed border-border px-4 py-3 text-body-sm text-muted-foreground">
          <Icon className="size-4" strokeWidth={1.75} />
          {block.kind === "formula" ? "公式（原样保留）" : "图片（原样保留）"}
        </span>
      </div>
    );
  }
  const heading = block.kind === "heading";
  const level = block.level ?? 1;
  return (
    <div
      data-block={block.id}
      className={cn(
        "rw-block group/block relative scroll-mt-28",
        flash && "rw-flash",
        heading ? (level <= 1 ? "mb-3 mt-8 first:mt-0" : level === 2 ? "mb-2 mt-6" : "mb-1.5 mt-4") : inCell ? "" : "mb-3",
      )}
    >
      {block.editable && !inCell && (
        <button
          type="button"
          contentEditable={false}
          aria-label="改这一段"
          title="改这一段"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onWhole(block)}
          className="absolute -left-10 top-0.5 hidden size-7 select-none items-center justify-center rounded-full text-muted-foreground opacity-0 transition-opacity duration-150 hover:bg-accent hover:text-foreground focus-visible:opacity-100 group-hover/block:opacity-100 sm:inline-flex"
        >
          <Wand2 className="size-3.5" strokeWidth={1.75} />
        </button>
      )}
      {block.changed && (
        <span
          aria-label="已改"
          title="这一段改过"
          contentEditable={false}
          className={cn("absolute top-[0.78em] size-1.5 select-none rounded-full bg-foreground/55", inCell ? "-left-1.5" : "-left-3.5")}
        />
      )}
      <p
        className={cn(
          "rw-text",
          heading
            ? cn("font-semibold tracking-tight", level <= 1 ? "text-xl" : level === 2 ? "text-lg" : "text-base")
            : cn(inCell ? "text-body leading-7" : "text-body-lg leading-[1.95]", block.indent && !inCell && "indent-[2em]"),
          block.center && "text-center",
          !block.editable && "text-muted-foreground",
          block.kind === "inserted" && "rounded-md bg-foreground/[0.035] px-1 dark:bg-foreground/[0.06]",
        )}
        title={block.editable ? undefined : block.reason}
      >
        <Pieces block={block} mark={mark} />
      </p>
    </div>
  );
});

export function DocReader({
  order,
  pending,
  flashId,
  card,
  cardAfter,
  onWhole,
  revealId,
  rootRef,
}: {
  order: Block[];
  /** 正在改的几段：垫淡底 */
  pending: Segment[] | null;
  flashId: string | null;
  /** 结果卡片插在哪一块后面 */
  card: React.ReactNode;
  cardAfter: string | null;
  onWhole: (block: Block) => void;
  /** 要滚到的块：还没挂上的先把它挂上 */
  revealId: string | null;
  rootRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [visible, setVisible] = useState(FIRST_CHUNK);
  const sentinel = useRef<HTMLDivElement>(null);
  const items = useMemo(() => group(order), [order]);
  const marks = useMemo(() => {
    const map = new Map<string, [number, number]>();
    for (const seg of pending ?? []) map.set(seg.block, [seg.start, seg.end]);
    return map;
  }, [pending]);

  // 要去的那块在后面还没挂：一次挂到它那里
  useEffect(() => {
    if (!revealId) return;
    const at = order.findIndex((b) => b.id === revealId);
    if (at >= visible) setVisible(at + NEXT_CHUNK);
  }, [revealId, order, visible]);

  // 挂上一批以后底部标记还在屏幕附近（这一批字少、不够高）：接着挂，IntersectionObserver 状态没变时不会再叫
  useEffect(() => {
    const el = sentinel.current;
    if (el && el.getBoundingClientRect().top < window.innerHeight + 1200) {
      const timer = window.setTimeout(() => setVisible((n) => n + NEXT_CHUNK), 60);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [visible]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(Number.MAX_SAFE_INTEGER);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setVisible((n) => n + NEXT_CHUNK);
    }, { rootMargin: "1200px 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [items.length]);

  let count = 0;
  const shown: Item[] = [];
  for (const item of items) {
    if (count >= visible) break;
    shown.push(item);
    count += item.kind === "block" ? 1 : item.rows.flat(2).length || 1;
  }
  const cardHere = (id: string) => (cardAfter === id ? card : null);

  return (
    <div ref={rootRef} className="rw-reader min-w-0 select-text">
      {shown.map((item) => {
        if (item.kind === "block") {
          return (
            <div key={item.block.id}>
              <BlockView block={item.block} mark={marks.get(item.block.id) ?? null} flash={flashId === item.block.id} onWhole={onWhole} />
              {cardHere(item.block.id)}
            </div>
          );
        }
        const cellBlocks = item.rows.flat(2);
        const tableCard = cellBlocks.find((b) => b.id === cardAfter) ? card : null;
        return (
          <div key={item.key} className="my-4">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <tbody>
                  {item.rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, c) => (
                        <td key={c} className="min-w-16 border border-border/80 px-2.5 py-1.5 align-top">
                          {cell.map((block) => (
                            <BlockView key={block.id} block={block} inCell mark={marks.get(block.id) ?? null} flash={flashId === block.id} onWhole={onWhole} />
                          ))}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {tableCard}
          </div>
        );
      })}
      {count < order.length && <div ref={sentinel} className="h-24" aria-hidden />}
    </div>
  );
}
