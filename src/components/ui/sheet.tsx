import { Dialog as Base } from "@base-ui/react/dialog";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

/** 抽屉：次要的东西（历史版本、栏目清单、已定下来的信息、换模板）点开才出来，不占主流程的地方。
 *
 *  平板和电脑上是居中的弹窗：内容多高就多高（最高 86% 屏，超出在里面滚），淡入 + 轻微放大；手机上从底部升起（最高 88% 屏）。
 *  2026-11-29 以前电脑上从右边滑进来、占满整屏高——内容只有三四行时右边立着一长条空白，视线还得从列表甩到屏幕最右；
 *  照 Apple / Linear / Stripe 的做法：看一条记录的详情、做一步小操作用居中弹窗，手机用底部面板。和 Dialog 一样受控：
 *  `<Sheet open={open} onOpenChange={setOpen} title="…">…</Sheet>`；footer 放底部固定的一排按钮。
 *  面板、遮罩用站点的玻璃质感，深浅色跟随站点令牌。 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
  bodyClassName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <Base.Root open={open} onOpenChange={onOpenChange}>
      <Base.Portal>
        <Base.Backdrop className="glass-scrim fixed inset-0 z-40 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Base.Popup
          className={cn(
            "glass-panel fixed z-50 flex flex-col outline-none",
            // 抽屉里的按钮、输入框和页面上一样是 12px 圆角
            "[&_[data-slot=button]]:rounded-xl [&_[data-slot=input]]:rounded-xl [&_[data-slot=textarea]]:rounded-xl",
            "inset-x-0 bottom-0 max-h-[88vh] rounded-t-3xl",
            "sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-h-[min(86vh,860px)] sm:w-[min(520px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl",
            "transition-[translate,scale,opacity] duration-200 ease-out motion-reduce:transition-none",
            "data-[ending-style]:translate-y-full data-[starting-style]:translate-y-full",
            "sm:data-[ending-style]:-translate-y-1/2 sm:data-[ending-style]:scale-[0.97] sm:data-[ending-style]:opacity-0 sm:data-[starting-style]:-translate-y-1/2 sm:data-[starting-style]:scale-[0.97] sm:data-[starting-style]:opacity-0",
            className,
          )}
        >
          {/* 手机上顶端一道小横条，一看就知道是能收回去的面板 */}
          <span aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-foreground/15 sm:hidden" />
          <div className="flex shrink-0 items-start gap-4 px-5 pb-3 pt-4 sm:px-6 sm:pt-6">
            <div className="min-w-0 flex-1">
              <Base.Title className="text-lg font-semibold tracking-tight">{title}</Base.Title>
              {description && <Base.Description className="mt-1 text-body-sm text-muted-foreground">{description}</Base.Description>}
            </div>
            <Base.Close
              aria-label="关闭"
              className="-mr-1.5 -mt-1 shrink-0 rounded-full p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X className="size-4" />
            </Base.Close>
          </div>
          <div className={cn("min-h-0 flex-1 overflow-y-auto px-5 pb-6 sm:px-6", bodyClassName)}>{children}</div>
          {footer && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border/60 px-5 py-4 sm:px-6">{footer}</div>}
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}
