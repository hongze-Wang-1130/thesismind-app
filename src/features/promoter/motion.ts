import { useLayoutEffect, type CSSProperties, type RefObject } from "react";

/** 邀请落地页 / 邀请有礼页的"滚到哪、出现到哪"（样式见 index.css 的 inv- 一节）。
 *
 *  和首页的 Reveal 不同：这里**默认就是看得见的终态**。只有确认能动——有 IntersectionObserver、系统没关动效——
 *  才在根节点上标 data-motion="on"，这时还没进视野的 [data-reveal] 才藏起来，进了视野标 data-in 浮上来。
 *  脚本出岔子、浏览器太老、关了动效，内容一律照常显示，不会卡在透明里。
 *
 *  标记用 data 属性而不是 className：React 重渲染改 className 时会把我们加的类冲掉，data-in 它不管。
 *  后来才渲染出来的区块（接口读回来的列表、展开的折叠面板）由 MutationObserver 接着盯。
 *  页面开着时去系统里关了动效：全部直接标成已出现。打印前也全部标上。 */
export function useRevealMotion(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const node = root.current;
    if (!node || typeof window === "undefined") return;
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (query?.matches || typeof IntersectionObserver === "undefined" || typeof MutationObserver === "undefined") return;

    const revealAll = () => node.querySelectorAll("[data-reveal]").forEach((element) => element.setAttribute("data-in", ""));
    let io: IntersectionObserver;
    try {
      io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.setAttribute("data-in", "");
            io.unobserve(entry.target);
          }
        },
        // 露出一小截就开始：等完全进来再动显得迟钝
        { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
      );
    } catch {
      return;
    }
    const watch = () => node.querySelectorAll("[data-reveal]:not([data-in])").forEach((element) => io.observe(element));
    const mo = new MutationObserver(watch);
    node.setAttribute("data-motion", "on");
    watch();
    mo.observe(node, { childList: true, subtree: true });

    const onReduce = (event: MediaQueryListEvent) => {
      if (event.matches) revealAll();
    };
    query?.addEventListener?.("change", onReduce);
    window.addEventListener("beforeprint", revealAll);
    return () => {
      io.disconnect();
      mo.disconnect();
      query?.removeEventListener?.("change", onReduce);
      window.removeEventListener("beforeprint", revealAll);
    };
  }, [root]);
}

/** 第 index 个元素的延迟（一行一行出来的节奏），写进 style 的 --d。 */
export function delay(ms: number): CSSProperties {
  return { "--d": `${Math.round(ms)}ms` } as CSSProperties;
}
