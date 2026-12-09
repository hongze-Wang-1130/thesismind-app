import { cn } from "@/lib/utils";

/** 进度条：全站只有这一种（2026-10-13 收拢）。
 *
 *  以前有五六份：shadcn 的 Progress（bg-muted + bg-primary）、ProgressStatus 里一份（foreground/10 + /80）、一键全出两份
 *  （/10 + /70）、改写侧栏一份（/[0.08] + /60）、后台文献一份（bg-border + bg-primary），高度 h-1 / h-1.5 / h-2 各不相同。
 *  现在轨道、填充是两个颜色变量（--progress-track / --progress-fill，index.css），高度两档（md 6px、sm 4px）。
 *
 *  不编数字：value 是服务端回报的真实百分比；0、null、undefined 一律走不定态（一小段在轨道里来回流动）——
 *  “0%”不是进度，是“还没报上来”（以前答辩工具开头那几秒显示“0%”，像卡住了）。要显示 0 的用量条传 kind="meter"。
 *  读屏：role=progressbar（用量条是 meter）+ aria-label（这是什么的进度）+ aria-valuetext（念给人听的那句：“42%”“进行中”）。 */
export function ProgressBar({
  value,
  label,
  valueText,
  indeterminate,
  kind = "progress",
  size = "md",
  tone = "default",
  className,
}: {
  /** 0–100 的真实进度；没有就不传 */
  value?: number | null;
  /** 这是什么的进度：读屏念的名字 */
  label: string;
  /** 念给人听的当前值；不传就是“42%”或“进行中” */
  valueText?: string;
  /** 明确要不定态 / 明确不要（停下来的任务：value 是 0 也不该再流动）；不传按 value 判断 */
  indeterminate?: boolean;
  /** meter：用量、凑齐了几篇这种量表，0 就是 0，不走不定态 */
  kind?: "progress" | "meter";
  size?: "sm" | "md";
  tone?: "default" | "warning" | "success" | "danger";
  className?: string;
}) {
  const number = typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : null;
  const flowing = kind === "meter" ? false : indeterminate ?? !(number !== null && number > 0);
  const pct = Math.round(number ?? 0);
  // 太小的真实进度也露出一点头（3%），不然看着像没开始
  const shown = kind === "meter" ? pct : Math.max(3, pct);
  return (
    <div
      data-slot="progress"
      data-state={flowing ? "indeterminate" : "determinate"}
      data-size={size}
      data-tone={tone}
      role={kind === "meter" ? "meter" : "progressbar"}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={flowing ? undefined : pct}
      aria-valuetext={valueText ?? (flowing ? "进行中" : `${pct}%`)}
      className={cn("progress-track", className)}
    >
      {flowing ? (
        <span className="progress-fill progress-indeterminate" />
      ) : (
        <span className="progress-fill" style={{ "--progress": shown } as React.CSSProperties} />
      )}
    </div>
  );
}
