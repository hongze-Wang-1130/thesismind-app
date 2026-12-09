import { ProgressBar } from "@/components/ui/progress-bar";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

/** 进行中：一行状态（指示器 + 在做什么 + 右边的真实计数）+ 有真实进度时一条进度条，下面直接摆说明。
 *
 *  "正在检索参考文献 · 中文 8/15"——看一眼知道在干什么、到哪了；每一步的说明、等候小贴士这些放 details，直接显示在
 *  进度条下面（2026-10-07 用户：“这个详情就不需要折叠起来了，本来就是一些提示的话，展示出来就行”——等的时候本来就在看，
 *  收起来反而没人点开）。value 给数字（> 0）就按比例走；不给（或 0）就不画进度条，只留那一行状态（2026-10-14，不编百分比，
 *  也不拿来回流动的一小截假装在走）。
 *
 *  读屏（2026-10-13）：只有状态那一行是 live region（role=status）——换到下一步、篇数变了会念一次；进度条、每 10 秒换一条的
 *  小贴士、每秒跳的已用秒数都在它外面，不会一直打断。外面别再包 aria-live（以前改稿、答辩卡外面又包了一层，念两遍）。 */
export function ProgressStatus({
  label,
  meta,
  value,
  details,
  tone = "default",
  barLabel,
  valueText,
  className,
}: {
  label: React.ReactNode;
  /** 右边的小字：百分比、篇数、已用时 */
  meta?: React.ReactNode;
  /** 0–100；null / undefined / 0 = 不定进度 */
  value?: number | null;
  /** 进度条下面直接显示的说明、小贴士（不折叠） */
  details?: React.ReactNode;
  tone?: "default" | "warning";
  /** 进度条念给读屏的名字；label 是纯文字时默认就用它 */
  barLabel?: string;
  /** 进度条念给读屏的当前值（不传就是“42%”或“进行中”） */
  valueText?: string;
  className?: string;
}) {
  const name = barLabel ?? (typeof label === "string" ? label : "进度");
  // 有真实进度才画进度条（2026-10-14，和 LongWait 一个规矩）：服务端还没报百分比时，不定态的那一小截流到最右端像“快好了”
  const real = typeof value === "number" && Number.isFinite(value) && value > 0;
  return (
    <div className={cn("space-y-2.5", className)} data-slot="progress-status">
      {/* 右边的计数放不下就折到下一行（手机上“正在检索文献并查出处 · 中文 8/15 · 英文 2/5”不把标题挤成一字一行） */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
        {/* 行首是活动指示器（和 LongWait、按钮的忙碌态同一枚）：以前是一颗绿色呼吸点，绿色只留给“做成了” */}
        <p role="status" className={cn("flex min-w-0 items-center gap-2.5 text-body-lg leading-6", tone === "warning" && "text-warning-foreground dark:text-warning")}>
          <Spinner size="sm" className="text-muted-foreground" />
          {/* 窄屏折成两行也不截断：进度里的篇数、第几条就在句尾 */}
          <span className="min-w-0 break-words">{label}</span>
        </p>
        {meta !== undefined && meta !== null && meta !== "" && (
          <span className="shrink-0 text-body-sm tabular-nums text-muted-foreground" data-no-convert>{meta}</span>
        )}
      </div>
      {real && <ProgressBar value={value} label={name} valueText={valueText} tone={tone === "warning" ? "warning" : "default"} />}
      {details && <div className="pt-1">{details}</div>}
    </div>
  );
}
