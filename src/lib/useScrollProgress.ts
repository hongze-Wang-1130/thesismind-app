import { useEffect, useState, type RefObject } from "react";

/** 一个很高的区块被滚过了多少（0～1）。
 *
 * 配合 `position: sticky` 的内容用：区块顶端碰到视口顶端算 0，区块底端碰到视口
 * 底端算 1，中间按滚动距离线性变化——"滚到哪、亮到哪"就靠这个数。
 *
 * 关掉动效的系统直接给 1：内容全亮，不用滚也看得全。
 */
export function useScrollProgress(ref: RefObject<HTMLElement | null>) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setProgress(1);
      return;
    }
    let frame = 0;
    const measure = () => {
      frame = 0;
      const rect = node.getBoundingClientRect();
      const room = rect.height - window.innerHeight;
      const value = room > 0 ? -rect.top / room : 1;
      setProgress(Math.min(1, Math.max(0, value)));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ref]);

  return progress;
}
