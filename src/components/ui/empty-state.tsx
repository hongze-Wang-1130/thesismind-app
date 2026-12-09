import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/** 空状态（2026-10-20 门户整理）：一块虚线圆角框，里面一枚细线图标 + 一句“是哪一种没有” + 一两句怎么开始 + 去处按钮。
 *
 *  以前每页各写一份：圆角 16px / 28px、上下留白 32—64px、图标 28—36px、灰度 50%—70%、说明 13px / 14px 都有，
 *  并排看像几套系统。现在我的论文、个人中心、钱包、客服、模板库、毕设成品都用这一个；读失败不是“没有”，照旧用 LoadError。
 *  文案规矩：标题说清是哪一种没有（“还没有论文”“没有符合条件的论文”），说明写怎么开始，不写“暂无数据”。 */
export function EmptyState({
  icon: Icon,
  title,
  children,
  actions,
  size = "md",
  className,
}: {
  icon?: LucideIcon;
  title: React.ReactNode;
  /** 一两句：怎么开始、为什么是空的 */
  children?: React.ReactNode;
  /** 去处：主按钮在前（一屏只有一个实心主按钮，其余描边） */
  actions?: React.ReactNode;
  /** md 整页的主内容空了（我的论文、模板库）；sm 页面里一块列表空了（最近的论文、收支明细） */
  size?: "md" | "sm";
  className?: string;
}) {
  return (
    <div
      data-slot="empty-state"
      className={cn("view-enter rounded-2xl border border-dashed px-6 text-center", size === "sm" ? "py-8" : "py-12", className)}
    >
      {Icon && <Icon className="mx-auto size-8 text-muted-foreground/50" strokeWidth={1.5} aria-hidden />}
      <p className={cn("text-body-lg font-medium", Icon && "mt-3")}>{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-sm leading-6 text-muted-foreground">{children}</div>}
      {actions && <div className="mt-5 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}
