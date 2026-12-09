import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** 列表、详情读不出来：“加载失败” + 服务端那句话 + 重试。
 *
 *  2026-10-03 后台审计 P1-2：以前接口失败时「论文生成」列表显示“还没有论文单元”、工单列表显示“还没有提交过问题”，
 *  客户以为论文没了，可能重新建单元、重新付钱。“加载失败，重试”和“空”严格分开（淘宝、京东、Stripe 都这么分），
 *  写法照个人中心「我的论文」（features/account/ThesesPage.tsx）。children 放第二个出路（比如“回我的论文”）。 */
export function LoadError({
  title = "加载失败",
  error,
  onRetry,
  retrying = false,
  compact = false,
  className,
  children,
}: {
  title?: string;
  error?: unknown;
  onRetry: () => void;
  retrying?: boolean;
  /** 卡片里、侧栏里的小块：边距小一点 */
  compact?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const message = error instanceof Error ? error.message : "";
  return (
    // 卡片里的小块（compact）不再描边：卡里套一个带框的框（2026-10-14 视觉统一），用很浅的底色分组；整页的照旧一圈细边
    <div role="alert" className={cn("rounded-2xl text-center", compact ? "bg-muted/50 px-4 py-6" : "border px-6 py-10", className)}>
      <p className="text-body-lg font-medium">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{message || "网络不太好，或者系统正在更新，请稍后再试。"}</p>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {/* 重试中：图标换成活动指示器、字不变（宽度不跳；按钮带 aria-busy） */}
        <Button variant="outline" className="rounded-full" loading={retrying} onClick={onRetry}>
          <RefreshCw />
          重试
        </Button>
        {children}
      </div>
    </div>
  );
}
