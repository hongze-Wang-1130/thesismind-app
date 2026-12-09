import { cn } from "@/lib/utils";

/** 骨架块：加载时先按真实版面画出灰块（列表几行、卡片多大），数据来了原地换上，页面不跳。
 *
 *  底色只有一种（index.css 的 --skeleton，正文色 7% 透明度；2026-10-13 以前各处自己写 bg-accent / bg-muted / foreground/[0.07]
 *  / neutral-100，五六种灰）。很慢地明暗呼吸，关掉动效时静止。对读屏隐藏：一屏灰块念出来没有意义，外面的
 *  LoadingRegion（role=status）负责说一句“正在加载”。 */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="skeleton" aria-hidden="true" className={cn("skeleton rounded-md", className)} {...props} />;
}

/** 行内用的骨架（放在 <p>、<button> 里面不能用 div 的地方） */
function SkeletonText({ className, ...props }: React.ComponentProps<"span">) {
  return <span data-slot="skeleton" aria-hidden="true" className={cn("skeleton inline-block rounded-md align-middle", className)} {...props} />;
}

export { Skeleton, SkeletonText };
