import { cn } from "@/lib/utils";

/** “在想”：三个点轮流轻轻跳一下，旁边的字上有一道很淡的高光扫过（index.css 的 think-dot / text-shimmer）。
 *
 *  2026-10-13 把三份收成这一个：单元对话的“在想”、一键画图在做的那一步后面的三个点、找文献“还在补充检索”。
 *  关掉动效时点不跳、字不闪，就是一行灰字。
 *  live：这一行自己是不是 live region（role=status）；外面已经有一层状态行（ProgressStatus）时传 false，免得念两遍。 */
export function ThinkingDots({ size = "sm", className }: { size?: "sm" | "md"; className?: string }) {
  return (
    <span aria-hidden="true" data-slot="thinking-dots" className={cn("inline-flex items-center", size === "sm" ? "gap-0.75" : "gap-1", className)}>
      {[0, 1, 2].map((dot) => (
        <span key={dot} className={cn("think-dot rounded-full bg-muted-foreground", size === "sm" ? "size-1" : "size-1.5")} />
      ))}
    </span>
  );
}

export function Thinking({
  label,
  size = "md",
  live = true,
  className,
}: {
  label: React.ReactNode;
  size?: "sm" | "md";
  live?: boolean;
  className?: string;
}) {
  return (
    <span role={live ? "status" : undefined} data-slot="thinking" className={cn("inline-flex items-center gap-2", size === "sm" ? "text-body-sm" : "text-sm", className)}>
      <ThinkingDots size="md" />
      <span className="text-shimmer">{label}</span>
    </span>
  );
}
