/** 等待时那一句（components/ui/long-wait.tsx 的一行版 WaitLine 和长等待 LongWait 都用它）。
 *
 *  2026-10-15 用户看了等待时右边那句“一般 30–90 秒”：“这个提示词全系统也不要加”。现在等待只留指示器 + 在做什么 + 结果骨架，
 *  不报“一般要多久”，也不报“已用几秒”；真的等了很久（过了 2 分钟，或者这件事自己正常就要更久时过了那个时长）才淡淡出现一句
 *  “比平时久一些，还在进行”，不带秒数。英文在 lib/translations-en.ts；webapp/e2e/busy-copy.spec.ts 守着。 */

/** 默认等多久算“比平时久”（秒） */
export const SLOW_AFTER_SECONDS = 120;

export const OVERTIME_TEXT = "比平时久一些，还在进行";

/** 等了 seconds 秒，要不要说“比平时久一些”：过了 2 分钟；这件事正常就要更久的（slowAfter，比如列大纲 3 分钟）过了它才说 */
export function isOvertime(seconds: number, slowAfter?: number): boolean {
  return seconds > Math.max(SLOW_AFTER_SECONDS, slowAfter ?? 0);
}
