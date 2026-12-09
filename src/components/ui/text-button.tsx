import * as React from "react";

import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

/** 文字链接式的次要动作（"修改""版本 3 ›""上传自己的"）。
 *
 *  一屏只有一个实心主按钮，其余动作都长这样：不抢眼，悬停才出下划线。
 *  字小但热区不小：伪元素把可点范围往外扩到约 44px 高，手机上一样点得准。
 *  字不折行（和 Button 一样）：两三个字的动作折成两行最难看，放不下就整个换到下一行。
 *  loading 和 Button 的一样：图标换成指示器、宽度不跳、aria-busy（components/ui/button.tsx）。 */
export function TextButton({
  className,
  tone = "muted",
  type = "button",
  loading,
  disabled,
  children,
  ...props
}: React.ComponentProps<"button"> & {
  /** muted 中灰（默认）/ default 正文色 / danger 悬停变红（删除、撤销这类） */
  tone?: "muted" | "default" | "danger";
  loading?: boolean;
}) {
  return (
    <button
      type={type}
      data-slot="text-button"
      data-loading={loading || undefined}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={cn(
        "relative inline-flex items-center gap-1 whitespace-nowrap rounded-md text-body-sm leading-5 underline-offset-4 transition-colors outline-none",
        "after:absolute after:-inset-x-1.5 after:-inset-y-3 after:content-['']",
        "hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-[loading]:disabled:opacity-100",
        "[&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0",
        tone === "muted" && "text-muted-foreground hover:text-foreground",
        tone === "default" && "text-foreground",
        tone === "danger" && "text-muted-foreground hover:text-destructive",
        className,
      )}
      {...props}
    >
      {loading && <Spinner size="sm" />}
      {children}
    </button>
  );
}

/** 一排文字动作之间的分隔点 */
export function Dot({ className }: { className?: string }) {
  return <span aria-hidden className={cn("select-none text-muted-foreground/50", className)}>·</span>;
}
