import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

/** 按钮一律胶囊形（2026-10-14 视觉统一）：以前默认是 8px 圆角，个人中心、论文列表、模板库六十几处又各自写 rounded-full，
 *  小工具、表单里没写的还是方角——同一屏里两种按钮。整行宽的大按钮（论文生成页）照旧自己写 rounded-xl。 */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-all disabled:pointer-events-none disabled:opacity-50 data-[loading]:disabled:opacity-100 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        // 主按钮还不能点（没填完）时：浅灰底 + 淡字，像苹果的禁用按钮（2026-10-14）。以前是黑按钮整个半透明，变成一整块中灰，
        // 和黑白的主按钮不像一套；正在做（loading）的不算禁用的样子，照旧是黑底
        default:
          "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 [&:disabled:not([data-loading])]:bg-foreground/[0.08] [&:disabled:not([data-loading])]:text-foreground/35 [&:disabled:not([data-loading])]:opacity-100 [&:disabled:not([data-loading])]:shadow-none",
        destructive:
          "bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive/90 focus-visible:ring-destructive/20",
        // 深色下描边深一档：默认的 --border（白 12%）在深灰底上几乎看不见按钮的边
        outline:
          "border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:border-foreground/20",
        secondary:
          "bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3.5",
        sm: "h-8 gap-1.5 px-3.5 has-[>svg]:px-3",
        lg: "h-10 px-6 has-[>svg]:px-4",
        icon: "size-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

/** loading：这个按钮发出去的事还在做（2026-10-13 统一的忙碌态）。
 *  - 按不了（disabled），对读屏是 aria-busy；颜色不变淡（变淡像是“不能点”，这里是“正在做”）。
 *  - 有图标的按钮：图标换成同样大小的活动指示器；只有文字的：字留着占位但看不见，指示器叠在正中——宽度都不跳
 *    （样式在 index.css 的「加载与等待」）。
 *  - 字不用跟着改成“正在保存…”：要说清楚在做什么、做了多久的长等待，旁边摆 LongWait；按钮上的忙碌字样统一见 lib/busyCopy.ts。 */
function Button({
  className,
  variant,
  size,
  loading,
  disabled,
  children,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { loading?: boolean }) {
  return (
    <button
      data-slot="button"
      data-loading={loading || undefined}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    >
      {loading && <Spinner size="sm" />}
      {children}
    </button>
  );
}

export { Button, buttonVariants };
