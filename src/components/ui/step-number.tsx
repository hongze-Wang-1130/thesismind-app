import { cn } from "@/lib/utils";

/** 分步表单里每一步标题前的序号：深色小圆、白字（答辩稿、统计分析、问卷分析共用）。
 *  2026-10-14 收拢：以前答辩稿用这个小圆，统计分析、问卷分析在标题里写全角的“①②③”，同一类页面两种编号。 */
export function StepNumber({ n, className }: { n: number | string; className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-full bg-foreground text-2xs font-semibold tabular-nums text-background", className)}>
      {n}
    </span>
  );
}
