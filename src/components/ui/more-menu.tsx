import { Menu } from "@base-ui/react/menu";
import { MoreHorizontal } from "lucide-react";

import { cn } from "@/lib/utils";

export type MoreMenuItem =
  | {
      key: string;
      label: React.ReactNode;
      onSelect: () => void;
      /** 行首小图标（lucide 组件） */
      icon?: React.ComponentType<{ className?: string }>;
      /** 行尾一行灰字：当前值、快捷说明 */
      hint?: React.ReactNode;
      destructive?: boolean;
      disabled?: boolean;
    }
  | { key: string; separator: true };

/** 卡片右上角的「⋯」：不常用的动作都收在这里（换一份、撤销上传、学校表单、删除……）。
 *
 *  items 里写 false / null 的项直接跳过，方便按条件拼；一项都没有就整个不显示。
 *  触发按钮是 36px 的圆，手机上热区外扩到 44px。 */
export function MoreMenu({
  items,
  label = "更多操作",
  className,
  align = "end",
  children,
}: {
  items: (MoreMenuItem | false | null | undefined)[];
  label?: string;
  className?: string;
  align?: "start" | "center" | "end";
  /** 自定义触发内容（默认是 ⋯ 图标） */
  children?: React.ReactNode;
}) {
  const shown = items.filter(Boolean) as MoreMenuItem[];
  // 去掉首尾和连续的分隔线
  const tidy = shown.filter((item, index) => {
    if (!("separator" in item)) return true;
    const prev = shown[index - 1];
    return index > 0 && index < shown.length - 1 && prev && !("separator" in prev);
  });
  if (!tidy.some((item) => !("separator" in item))) return null;
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={label}
        className={cn(
          "relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors",
          "after:absolute after:-inset-1 after:content-[''] hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[popup-open]:bg-accent data-[popup-open]:text-foreground",
          className,
        )}
      >
        {children ?? <MoreHorizontal className="size-[18px]" />}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align={align} sideOffset={6} className="z-50 outline-none">
          <Menu.Popup className="glass-panel min-w-48 max-w-[min(20rem,calc(100vw-2rem))] origin-[var(--transform-origin)] rounded-xl p-1 shadow-lg outline-none transition-[opacity,transform] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            {tidy.map((item) =>
              "separator" in item ? (
                <Menu.Separator key={item.key} className="mx-2 my-1 h-px bg-border" />
              ) : (
                <Menu.Item
                  key={item.key}
                  disabled={item.disabled}
                  onClick={() => item.onSelect()}
                  className={cn(
                    "flex cursor-default items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none transition-colors select-none",
                    "data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:opacity-50",
                    item.destructive && "text-destructive data-[highlighted]:text-destructive",
                  )}
                >
                  {item.icon && <item.icon className="size-4 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.hint && <span className="max-w-32 shrink-0 truncate text-xs text-muted-foreground">{item.hint}</span>}
                </Menu.Item>
              ),
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
