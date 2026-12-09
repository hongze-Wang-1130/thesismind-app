import { AlertCircle, DoorOpen, RotateCcw } from "lucide-react";

import { TextButton } from "@/components/ui/text-button";
import { userCancelled } from "@/lib/api";
import { cn } from "@/lib/utils";

/** 后台任务的“可以先离开”（2026-12 等待反馈补齐，审计 P1-8 / 规范 §2.4 “后台任务”一档）：在服务器上排队、做的事（答辩稿 / 答辩 PPT、
 *  修改稿、模板识别、毕设需求解读），等待区下面固定这一句，说清“关掉页面也照样在做、回来在哪儿看”。
 *  以前只有一键全出、文档列表、首页承诺里有这句，答辩稿这些页面上客户只能干等着不敢关。不写预计时长（2026-10-15 的规矩）。 */
export function LeaveHint({ where, className }: { where: string; className?: string }) {
  return (
    <p data-slot="leave-hint" className={cn("flex items-start gap-1.5 text-caption leading-5 text-muted-foreground", className)}>
      <DoorOpen className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} />
      <span>可以先关掉页面，服务器上会接着做；回来在{where}看结果。</span>
    </p>
  );
}

/** 动作没成功：留在触发它的按钮或结果区旁边的一行（审计 P2-12）——以前动作失败只弹一条 toast，几秒后消失，结果区什么都没留下，
 *  客户回头看不出刚才为什么没出来。“没有成功：原因 · 重试”；客户自己取消的（userCancelled）不显示。toast 照弹，这一行是补充。 */
export function ActionError({
  error,
  onRetry,
  retrying = false,
  title = "没有成功",
  className,
}: {
  error: unknown;
  onRetry?: () => void;
  retrying?: boolean;
  title?: string;
  className?: string;
}) {
  if (!error || userCancelled(error)) return null;
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return (
    <p role="alert" data-slot="action-error" className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-body-sm leading-5 text-destructive", className)}>
      <AlertCircle className="size-4 shrink-0" strokeWidth={1.75} />
      <span className="min-w-0">
        {title}
        {message ? `：${message}` : ""}
      </span>
      {onRetry && (
        <TextButton tone="default" loading={retrying} onClick={onRetry}>
          <RotateCcw />
          重试
        </TextButton>
      )}
    </p>
  );
}
