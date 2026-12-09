import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { cn } from "@/lib/utils";

/** 收起来的一段：默认只露一行，点开才出内容（"更多设置""详情""读了 2 份文件"）。
 *
 *  可选项都在，只是不摊开。两种样子：
 *  - link：一行小字链接 + ⌄，放在状态行、进度条下面；
 *  - row：一整行浅底的摘要（"约 12500 字 · 系统设计与实现型"），右边"更改"，点开后下面出表单，改完收回成摘要。
 *
 *  收起时内容**仍然挂着**（keepMounted，只是 hidden）：里面有的组件一挂载就按服务端给默认值、
 *  或者记着没保存的输入，卸掉就丢了。展开 / 收起 200ms 高度 + 渐显，系统关了动效就直接切。 */
export function Disclosure({
  label,
  openLabel,
  summary,
  variant = "link",
  open: controlled,
  defaultOpen = false,
  onOpenChange,
  keepMounted = true,
  className,
  triggerClassName,
  panelClassName,
  children,
}: {
  /** 触发文字：link 版是"详情"，row 版是右边的"更改" */
  label: React.ReactNode;
  /** 展开后触发文字换成什么（默认 row 版"收起"，link 版不变） */
  openLabel?: React.ReactNode;
  /** row 版左边的一行摘要 */
  summary?: React.ReactNode;
  variant?: "link" | "row";
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  keepMounted?: boolean;
  className?: string;
  triggerClassName?: string;
  panelClassName?: string;
  children: React.ReactNode;
}) {
  const [own, setOwn] = useState(defaultOpen);
  const open = controlled ?? own;
  const setOpen = (next: boolean) => {
    if (controlled === undefined) setOwn(next);
    onOpenChange?.(next);
  };
  const shownLabel = open ? (openLabel ?? (variant === "row" ? "收起" : label)) : label;

  return (
    <Collapsible.Root open={open} onOpenChange={(next) => setOpen(next)} className={cn(variant === "row" && "rounded-xl bg-muted/50", className)}>
      <Collapsible.Trigger
        className={cn(
          "group outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
          variant === "link"
            ? "relative inline-flex items-center gap-1 rounded-md text-body-sm leading-5 text-muted-foreground transition-colors after:absolute after:-inset-x-1.5 after:-inset-y-3 after:content-[''] hover:text-foreground"
            : "flex w-full min-w-0 items-center justify-between gap-3 rounded-xl px-4 py-3 text-left",
          triggerClassName,
        )}
      >
        {variant === "row" ? (
          <>
            <span className="min-w-0 flex-1 truncate text-body-sm text-muted-foreground">{summary}</span>
            <span className="flex shrink-0 items-center gap-1 text-body-sm text-foreground/80 transition-colors group-hover:text-foreground">
              {shownLabel}
              <ChevronDown className={cn("size-3.5 transition-transform duration-200", open && "rotate-180")} />
            </span>
          </>
        ) : (
          <>
            {shownLabel}
            <ChevronDown className={cn("size-3.5 transition-transform duration-200", open && "rotate-180")} />
          </>
        )}
      </Collapsible.Trigger>
      <Collapsible.Panel
        keepMounted={keepMounted}
        className={cn(
          // 左右各多出 4px 再用内边距补回：输入框的聚焦光圈贴边时不被 overflow 裁掉
          "-mx-1 h-[var(--collapsible-panel-height)] overflow-hidden px-1 transition-[height,opacity] duration-200 ease-out",
          "data-[ending-style]:h-0 data-[ending-style]:opacity-0 data-[starting-style]:h-0 data-[starting-style]:opacity-0 motion-reduce:transition-none",
        )}
      >
        <div className={cn(variant === "row" ? "px-4 pb-4 pt-1" : "pt-3", panelClassName)}>{children}</div>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}
