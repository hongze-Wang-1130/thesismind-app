import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

/** 滚到视野里才浮现。
 *
 * 两件事必须做对，否则动画就是负担而不是加分：
 *
 * 1. 用户在系统里关掉动效（晕动症、低端机）时一律不动——直接显示。
 * 2. 不支持 IntersectionObserver 或脚本出岔子时也要**默认可见**：内容看不见
 *    比没有动画严重得多。
 *
 * 出现以后会给外层加上 `anim-on`，里面用 `.a-rise` `.a-pop` `.a-grow` 这些类
 * （见 index.css）的元素这时才开始各自的动画——"一行一行出来"的节奏就是这么做的。
 */
export function Reveal({
  children,
  delay = 0,
  variant = "up",
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  /** up：从下方浮起；scale：从略小放大到原尺寸；fade：只变透明度；none：自己不动，只负责触发里面的动画 */
  variant?: "up" | "scale" | "fade" | "none";
  className?: string;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = holder.current;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!node || reduced || typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      // 元素露出约 1/8 就开始，等到完全进入再动会显得迟钝
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const hidden = {
    up: "translate-y-6 opacity-0 blur-[2px]",
    scale: "scale-[0.96] opacity-0",
    fade: "opacity-0",
    none: "",
  }[variant];
  const visible = {
    up: "translate-y-0 opacity-100 blur-none",
    scale: "scale-100 opacity-100",
    fade: "opacity-100",
    none: "",
  }[variant];

  return (
    <div
      ref={holder}
      style={{ transitionDelay: shown ? `${delay}ms` : "0ms" }}
      className={cn(
        variant !== "none" && "transition-all duration-700 ease-out motion-reduce:transition-none",
        shown ? visible : hidden,
        shown && "anim-on",
        className,
      )}
    >
      {children}
    </div>
  );
}
