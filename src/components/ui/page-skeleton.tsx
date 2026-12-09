import { useEffect, useState } from "react";

import { LoadingRegion } from "@/components/ui/data-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** 进页面时取脚本块的那一小会儿（2026-12 等待反馈补齐，审计 P0-3 / A1）：以前外壳外的整页是 fallback={null}——白屏；外壳里只有
 *  正中一枚小转圈。海外站国内访问只有 20–40KB/s，论文步骤页的脚本块近 300KB，慢网下要白等好几秒。
 *
 *  现在是页面的样子：返回 + 标题一条、说明一行、两三块内容的灰块（骨架底色、呼吸动效都是 index.css 的 .skeleton）。
 *  过 200ms 才出：快网下脚本块几十毫秒就到，闪一下灰块比什么都不出更糟（规范 §2.4 “0–150ms 什么都不出”）。
 *  full：外壳之外的整页（重置密码、授权回调、整屏对话），连顶栏那一条也画上，占满一屏。 */
export function PageSkeleton({ full = false, delay = 200, className }: { full?: boolean; delay?: number; className?: string }) {
  const [shown, setShown] = useState(delay <= 0);
  useEffect(() => {
    if (delay <= 0) return;
    const timer = window.setTimeout(() => setShown(true), delay);
    return () => window.clearTimeout(timer);
  }, [delay]);
  if (!shown) return <div aria-hidden className={cn(full ? "min-h-dvh" : "min-h-[40vh]", className)} />;
  return (
    <LoadingRegion label="正在打开页面…" className={cn(full ? "min-h-dvh" : "min-h-[40vh]", "animate-in fade-in duration-300 motion-reduce:animate-none", className)}>
      {full && (
        <div className="flex h-14 items-center gap-3 border-b border-border/60 px-4 sm:px-6">
          <Skeleton className="size-7 rounded-lg" />
          <Skeleton className="h-4 w-24" />
          <span className="flex-1" />
          <Skeleton className="h-7 w-16 rounded-full" />
        </div>
      )}
      <div className="mx-auto max-w-6xl px-4 py-8" data-slot="page-skeleton">
        <Skeleton className="h-4 w-14" />
        <Skeleton className="mt-5 h-7 w-56 max-w-[70%]" />
        <Skeleton className="mt-3 h-4 w-96 max-w-[85%]" />
        <div className="mt-8 grid gap-4 md:grid-cols-[2fr_1fr]">
          <div className="space-y-3 rounded-2xl border border-border/70 p-5">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-11/12" />
            <Skeleton className="h-3.5 w-4/5" />
            <Skeleton className="mt-4 h-9 w-28 rounded-full" />
          </div>
          <div className="hidden space-y-3 rounded-2xl border border-border/70 p-5 md:block">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-2/3" />
          </div>
        </div>
      </div>
    </LoadingRegion>
  );
}
