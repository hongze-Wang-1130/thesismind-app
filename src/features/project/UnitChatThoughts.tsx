import { useEffect, useId, useState } from "react";
import { Check, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";
import { ThinkingDots } from "@/components/ui/thinking";
import { countSteps, durationLabel, thoughtSummary, type ThoughtLine } from "@/features/project/unitChatSteps";

/** 一轮的思考过程（features/project/unitChatSteps.ts 的说明）。
 *
 *  - 进行中（live）：“正在思考 · 已处理 5 步 · 12 秒”，下面实时追加步骤，只露最近 3 条，更早的收在“前面还有 N 条”里；
 *    运行时给了模型的思考内容（已过滤）就在最下面淡淡地露最后几行。三个点轮流轻跳、字上一道淡高光（关掉系统动效时静止）。
 *  - 做完：合成一行“思考并处理了 12 步 · 用时 46 秒”，默认收起，点开看全部步骤。 */

const RECENT = 3;

function Line({ line }: { line: ThoughtLine }) {
  if (line.kind === "said") {
    return <p className="whitespace-pre-wrap break-words pl-[18px] text-[12.5px] leading-5 text-foreground/65">{line.text}</p>;
  }
  return (
    <p className="flex items-start gap-1.5 text-[12px] leading-5 text-muted-foreground">
      <Check className="mt-1 size-3 shrink-0 text-success" strokeWidth={2.5} />
      <span className="min-w-0 break-words">{line.text}</span>
    </p>
  );
}

/** 展开 / 收起：高度跟着内容走（grid 行从 0fr 到 1fr），动效克制。 */
function Reveal({ open, id, children }: { open: boolean; id: string; children: React.ReactNode }) {
  return (
    <div
      id={id}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
      aria-hidden={!open}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

export function ThoughtsBlock({
  lines,
  seconds,
  live = false,
  startedAt,
  thinking = "",
  label = "正在思考",
  animate = false,
}: {
  lines: ThoughtLine[];
  /** 做完的用时（秒）；进行中的从 startedAt 现算 */
  seconds?: number | null;
  live?: boolean;
  startedAt?: number;
  /** 模型的思考内容（已过滤，只在进行中显示） */
  thinking?: string;
  label?: string;
  animate?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [showEarlier, setShowEarlier] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const panelId = useId();
  useEffect(() => {
    if (!live) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [live]);

  if (live) {
    const steps = countSteps(lines);
    const spent = startedAt ? durationLabel((now - startedAt) / 1000) : "";
    const earlier = lines.length > RECENT ? lines.slice(0, lines.length - RECENT) : [];
    const recent = lines.slice(-RECENT);
    const tail = thinking.trim().slice(-280);
    return (
      <div className="bubble-in flex justify-start" style={{ transformOrigin: "bottom left" }} data-testid="thoughts-live">
        <div className="w-full max-w-[85%] rounded-2xl bg-muted/60 px-3.5 py-2.5">
          <p role="status" className="flex items-center gap-2 text-[13px]">
            <ThinkingDots size="md" />
            <span className="text-shimmer">{label}</span>
            {(steps > 0 || spent) && (
              <span className="text-[12px] text-muted-foreground">
                {[steps > 0 ? `已处理 ${steps} 步` : "", spent].filter(Boolean).join(" · ")}
              </span>
            )}
          </p>
          {(lines.length > 0 || tail) && (
            <div className="mt-1.5 space-y-1">
              {earlier.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowEarlier((value) => !value)}
                    aria-expanded={showEarlier}
                    aria-controls={`${panelId}-earlier`}
                    className="flex items-center gap-1 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <ChevronRight className={cn("size-3 transition-transform duration-200 motion-reduce:transition-none", showEarlier && "rotate-90")} />
                    {showEarlier ? "收起前面的" : `前面还有 ${earlier.length} 条`}
                  </button>
                  <Reveal open={showEarlier} id={`${panelId}-earlier`}>
                    <div className="space-y-1 pb-0.5">
                      {earlier.map((line) => <Line key={line.key} line={line} />)}
                    </div>
                  </Reveal>
                </>
              )}
              {recent.map((line) => (
                <div key={line.key} className="[animation:fade-in_220ms_ease-out_both] motion-reduce:[animation:none]">
                  <Line line={line} />
                </div>
              ))}
              {tail && (
                <p className="line-clamp-3 whitespace-pre-wrap break-words border-l-2 border-border pl-2 text-[12px] italic leading-5 text-muted-foreground/90">
                  {tail}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!lines.length) return null;
  return (
    <div className={cn("flex justify-start", animate && "bubble-in")} style={{ transformOrigin: "bottom left" }} data-testid="thoughts">
      <div className="min-w-0 max-w-[85%]">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={panelId}
          className="press -ml-1 flex items-center gap-1 rounded-lg px-1 py-0.5 text-left text-[12px] leading-5 text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
        >
          <ChevronRight className={cn("size-3.5 shrink-0 transition-transform duration-200 motion-reduce:transition-none", open && "rotate-90")} />
          <span>{thoughtSummary(lines, seconds)}</span>
        </button>
        <Reveal open={open} id={panelId}>
          <div className="ml-[7px] mt-1 space-y-1 border-l border-border/80 pb-1 pl-3">
            {lines.map((line) => <Line key={line.key} line={line} />)}
          </div>
        </Reveal>
      </div>
    </div>
  );
}
