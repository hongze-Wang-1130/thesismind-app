import { cn } from "@/lib/utils";

/** 打码称呼的第一个字（"张**" → 张，"138****0002" → 1，"ab***@qq.com" → A）。 */
export function initialOf(name: string | null | undefined): string {
  for (const ch of String(name || "")) {
    if (ch.trim() && ch !== "*") return /[a-z]/.test(ch) ? ch.toUpperCase() : ch;
  }
  return "同";
}

/** 邀请人的“头像”：一个圆，里面是打码称呼的第一个字；ring 时外面一圈很轻的呼吸光（关了动效就不动）。 */
export function InitialAvatar({ name, className, ring }: { name: string; className?: string; ring?: boolean }) {
  return (
    <span className={cn("relative inline-flex shrink-0 items-center justify-center rounded-full bg-foreground font-semibold text-background", className)}>
      {ring && <span aria-hidden className="inv-ring pointer-events-none absolute -inset-1 rounded-full border-2 border-foreground/40" />}
      <span aria-hidden>{initialOf(name)}</span>
    </span>
  );
}
