import { Check } from "lucide-react";

import { TINT } from "@/lib/segmented";
import { cn } from "@/lib/utils";

/** 可以点选的卡片 / 格子（选图型、选模板、选分析项、选金额、选付款方式……）的选中态，全站一套（2026-10-20 门户整理）。
 *
 *  照系统原来的样子（候选题目、“这一套包括”、毕设交付物卡片）：没选是卡片底 + 发丝线，悬停淡淡着色；选中是一层浅灰着色
 *  （和顶栏当前项、chipClass 同一抹 TINT）+ 角上一枚小圆勾——不用黑底实心胶囊、粗黑边框、ring-2 黑描边（用户 10-10：
 *  “深色实底块”“塑料质感”）。以前各页各写一套：统计图 / 分析框架图 / 设计类图版 / 工程图是正文色描边、统计分析是白底黑框、
 *  充值金额是 ring-primary（近黑），并排看像几套系统。
 *
 *  一排小胶囊（可多选的标签、筛选）用 lib/segmented.ts 的 chipClass；互斥的几档用 components/ui/segmented.tsx。
 *  圆角、内边距由调用处给（格子 rounded-xl、大卡片 rounded-2xl）。图片缩略图条（看大图的那一排）不算“选项”，照旧描边。 */
export function choiceClass({ active, disabled = false, className }: { active: boolean; disabled?: boolean; className?: string }): string {
  return cn(
    "relative text-left outline-none transition-[background-color,box-shadow,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
    "focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none",
    active
      ? cn(TINT, "ring-1 ring-inset ring-transparent")
      : cn("bg-card ring-1 ring-inset ring-border/70", !disabled && "hover:bg-black/[0.025] dark:hover:bg-white/[0.04]"),
    disabled && "cursor-not-allowed opacity-55",
    className,
  );
}

/** 选中那一枚小圆勾：没选是一圈细线（corner 时不画），选了是实心圆 + 对勾轻弹。
 *  corner：叠在卡片右上角（缩略图上），只在选中时出现，带一圈底色描边，压在图上也看得清。 */
export function CheckDot({ on, corner = false, className }: { on: boolean; corner?: boolean; className?: string }) {
  if (corner) {
    if (!on) return null;
    return (
      <span
        aria-hidden
        className={cn(
          "check-pop pointer-events-none absolute right-2 top-2 z-10 flex size-5 items-center justify-center rounded-full bg-foreground text-background ring-2 ring-background",
          className,
        )}
      >
        <Check className="size-3" strokeWidth={3} />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-[18px] shrink-0 items-center justify-center rounded-full transition-colors duration-200",
        on ? "bg-foreground text-background" : "ring-1 ring-inset ring-border",
        className,
      )}
    >
      {on && <Check className="check-pop size-3" strokeWidth={3} />}
    </span>
  );
}
