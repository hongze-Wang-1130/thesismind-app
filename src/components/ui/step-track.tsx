import { ArrowUp, Check } from "lucide-react";

import { Spinner } from "@/components/ui/spinner";
import type { Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";

/** have：客户说“已有”的那一步（论文单元的计划，2026-10-16）——虚线圈、字淡一档：待上传的，或客户自己留着、不用传的 */
export type StepState = "todo" | "current" | "running" | "done" | "uploaded" | "error" | "locked" | "have";

export type StepItem = {
  key: string;
  label: string;
  state: StepState;
  /** 悬停 / 读屏时的一句状态（"已完成""即将开放 · 可上传"） */
  status?: string;
  /** 圆点右上角的小记号（例如"上游已更新"的黄点） */
  marker?: React.ReactNode;
  /** 这一格现在点不了（初稿向导里还没走到的步骤：只能回到做过的步骤） */
  disabled?: boolean;
  /** 论文环节的点缀色（lib/tones.ts 的 stageTone）：做完的那一格是浅底 + 这一色的 ✓、进行中的圈是这一色；不给就是黑白。12-06 当晚用户看了说“改丑了”（浅底圆 + 细勾发虚、连线从半透明的圆里穿过去）：步骤条改回黑底白勾，这个字段现在不用于上色 */
  tone?: Tone;
};

const STATE_WORD: Record<StepState, string> = {
  todo: "未开始",
  current: "进行到这一步",
  running: "进行中",
  done: "已完成",
  uploaded: "已上传",
  error: "失败",
  locked: "即将上线",
  have: "已有",
};

/** 一条干净的进度条：圆点 + 名称，状态靠圆点里的记号和深浅说（完成 ✓、上传 ↑、失败 !、进行中一枚指示器）。
 *
 *  2026-10-14 改成黑白：做完的是实心深色圆点 + ✓、连线是深一档的灰；以前做完一格就是一颗实心绿点、连线变绿，六步做完
 *  一排六颗绿点，和黑白主题不协调。红色只留给“失败”。2026-12-06 用户嫌“死气沉沉全是黑白灰”：论文环节带 tone 时，做完的一格是
 *  这一环节的浅底色 + 同色 ✓、进行中的圈是这一色（环节按含义分组上色，同组同色，不是一格一个彩虹色）；没带 tone 的（初稿向导）照旧黑白。
 *
 *  论文单元的六个环节、初稿向导的五步共用。active 是正在看的那一格（名称加粗、圆点外一圈）；
 *  onPick 给了就能点。等分成一行：手机 390 宽放六格也不换行，名称放不下就截断，悬停看全名和状态。 */
export function StepTrack({
  items,
  active,
  onPick,
  ariaLabel,
  size = "md",
  className,
}: {
  items: StepItem[];
  active?: string;
  onPick?: (key: string) => void;
  ariaLabel: string;
  /** md：页面级（论文单元六个环节）；sm：卡片里的一套小步骤（初稿向导五步），和上面那条分得开 */
  size?: "md" | "sm";
  className?: string;
}) {
  const small = size === "sm";
  return (
    <ol
      aria-label={ariaLabel}
      className={cn("grid", className)}
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item, index) => {
        const selected = item.key === active;
        const next = items[index + 1];
        // 两格之间的连线：这一格做完了，线就深一档
        const joined = item.state === "done" || item.state === "uploaded";
        const status = item.status || STATE_WORD[item.state];
        return (
          <li key={item.key} className="relative flex min-w-0 justify-center">
            {next && (
              <span
                aria-hidden
                className={cn(
                  "absolute h-px overflow-hidden bg-border",
                  small ? "left-[calc(50%+15px)] right-[calc(-50%+15px)] top-[12px]" : "left-[calc(50%+18px)] right-[calc(-50%+18px)] top-[15px]",
                )}
              >
                {/* 这一格做完了：深一档的线从左往右长过去 */}
                <span className={cn("line-fill absolute inset-0 bg-foreground/35", joined ? "scale-x-100" : "scale-x-0")} />
              </span>
            )}
            <button
              type="button"
              disabled={!onPick || item.disabled}
              onClick={() => onPick?.(item.key)}
              aria-current={selected ? "step" : undefined}
              title={`${item.label} · ${status}`}
              className="press group flex min-h-11 w-full min-w-0 flex-col items-center gap-1.5 rounded-xl px-1 pb-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default disabled:active:transform-none"
            >
              <span
                className={cn(
                  "relative flex shrink-0 items-center justify-center rounded-full font-medium tabular-nums transition-all duration-200",
                  small ? "size-6 text-2xs" : "size-[30px] text-xs",
                  item.state === "done" && "bg-foreground text-background",
                  item.state === "uploaded" && "border border-foreground/40 bg-foreground/[0.06] text-foreground",
                  item.state === "running" && "border-2 border-foreground text-foreground",
                  item.state === "current" && "border-2 border-foreground text-foreground",
                  item.state === "error" && "bg-destructive text-destructive-foreground",
                  item.state === "todo" && "border border-border bg-background text-muted-foreground",
                  item.state === "locked" && "border border-dashed border-border bg-background text-muted-foreground/70",
                  item.state === "have" && "border border-dashed border-foreground/30 bg-background text-muted-foreground",
                  selected ? "ring-4 ring-foreground/10" : onPick && !item.disabled && "group-hover:ring-4 group-hover:ring-foreground/5",
                )}
              >
                {item.state === "done" ? (
                  <Check key="done" className={cn("check-pop", small ? "size-3.5" : "size-4")} strokeWidth={2.5} />
                ) : item.state === "uploaded" || item.state === "have" ? (
                  <ArrowUp className={cn(small ? "size-3" : "size-3.5", item.state === "have" && "opacity-60")} strokeWidth={2.5} />
                ) : item.state === "error" ? (
                  "!"
                ) : item.state === "running" ? (
                  <Spinner size="xs" className={small ? "size-2.5" : undefined} />
                ) : (
                  index + 1
                )}
                {item.marker && <span className="absolute -right-0.5 -top-0.5">{item.marker}</span>}
              </span>
              <span
                className={cn(
                  "w-full truncate text-center leading-5 transition-colors",
                  small ? "text-caption" : "text-caption sm:text-body-sm",
                  selected
                    ? "font-medium text-foreground"
                    : item.disabled || item.state === "have"
                      ? "text-muted-foreground/70"
                      : "text-muted-foreground group-hover:text-foreground",
                )}
              >
                {item.label}
              </span>
              <span className="sr-only">{status}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
