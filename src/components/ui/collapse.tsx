import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

/** 展开 / 收起：高度过渡（grid 0fr ↔ 1fr）。收着的时候裁掉内容，展开稳定后放开（里面的下拉层本来就挂在 body 下）。
 *  系统关掉动效时直接跳（motion-reduce）。「论文生成」页的设置胶囊、“已有 / 需要 / 不需要”弹窗里的上传位共用。 */
export function Collapse({ open, children, className }: { open: boolean; children: React.ReactNode; className?: string }) {
  const [settled, setSettled] = useState(open);
  useEffect(() => {
    if (!open) setSettled(false);
  }, [open]);
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        className,
      )}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && open) setSettled(true);
      }}
      aria-hidden={!open}
      inert={!open}
    >
      <div className={cn("min-h-0", !(open && settled) && "overflow-hidden")}>{children}</div>
    </div>
  );
}
