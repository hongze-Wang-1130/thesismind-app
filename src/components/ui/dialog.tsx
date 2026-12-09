import { Dialog as Base } from "@base-ui/react/dialog";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

/** 对话框：玻璃面板 + 全页模糊遮罩，和「全部功能」下拉、下拉选择是一套质感。
 *
 * 受控用法：`<Dialog open={open} onOpenChange={setOpen} title="…">…</Dialog>`。
 * 老后台的 openModal(title, html) 都换成这个。
 *
 * 大小：默认 512px；``wide`` 给表格、编辑器；``size="sm"``（360px，图形验证弹窗）/ ``"md"``（420px，账号安全里的
 * 绑手机、改密码这类一步步办的小窗）在手机上占 92% 宽、留出两边。弹窗里再开弹窗（绑手机时要过图形验证）就把里面那个
 * 渲染在外面这个的内容里：Base UI 认得出是嵌套的，点里面的不会把外面的当成"点了外面"关掉，Esc 只关最上面那个。
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
  wide,
  size,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** 表格、编辑器这类需要更宽的面板 */
  wide?: boolean;
  /** sm = 360px、md = 420px 的小窗（手机上 92vw）；不给就是默认 512px（wide 时更宽） */
  size?: "sm" | "md";
}) {
  const small = size === "sm" || size === "md";
  return (
    <Base.Root open={open} onOpenChange={onOpenChange}>
      <Base.Portal>
        <Base.Backdrop className="glass-scrim fixed inset-0 z-40 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Base.Popup
          className={cn(
            "glass-panel fixed left-1/2 top-1/2 z-50 max-h-[88vh] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl outline-none",
            "transition-[opacity,transform] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0",
            small ? "w-[92vw] p-4 sm:p-5" : "w-[calc(100vw-2rem)] p-6",
            size === "sm" ? "max-w-[360px]" : size === "md" ? "max-w-[420px]" : wide ? "max-w-4xl" : "max-w-lg",
            className,
          )}
        >
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <Base.Title className={cn("font-semibold tracking-tight", small ? "text-base leading-7" : "text-lg")}>{title}</Base.Title>
              {description && (
                <Base.Description className="mt-1 text-sm text-muted-foreground">{description}</Base.Description>
              )}
            </div>
            <Base.Close
              aria-label="关闭"
              className={cn(
                "shrink-0 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                small && "-mr-1.5 -mt-0.5",
              )}
            >
              <X className="size-4" />
            </Base.Close>
          </div>
          <div className={small ? "mt-3" : "mt-5"}>{children}</div>
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}
