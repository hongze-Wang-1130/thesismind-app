import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/** 状态小标签（2026-10-14 全站视觉统一）：一律浅底 + 同色系的字、胶囊形，和管理端的 StatusBadge（admin/shared.tsx）一个样子。
 *  以前成功 / 警告 / 出错是实心的绿、黄、红块（钱包里每一笔“已到账”、会员页每一条“生效中”都是一块实心绿），一屏下来花花绿绿，
 *  和黑白主题不协调。颜色只留给真正的状态：进行中蓝、成功绿、要留意黄、出错红；高级版靛紫（pro）；其余（类型、来源、方案）一律灰。 */
const badgeVariants = cva(
  "inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-xs font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none transition-[color,box-shadow] overflow-hidden",
  {
    variants: {
      variant: {
        default: "border-transparent bg-foreground/[0.08] text-foreground",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        destructive: "border-transparent bg-destructive/10 text-destructive",
        success: "border-transparent bg-success/12 text-[color-mix(in_oklch,var(--success)_72%,var(--foreground))]",
        warning: "border-transparent bg-warning/15 text-[color-mix(in_oklch,var(--warning)_55%,var(--foreground))]",
        // 进行中蓝（状态色：进行中蓝、完成绿、要留意黄、出错红，lib/tones.ts 的 STATUS_TONE）
        running: "border-transparent bg-tint-blue-soft text-tint-blue",
        // 高级版的专属色（Pro 小标）
        pro: "border-transparent bg-tint-indigo-soft text-tint-indigo",
        outline: "border-border/80 text-muted-foreground",
        muted: "border-transparent bg-muted text-muted-foreground",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
