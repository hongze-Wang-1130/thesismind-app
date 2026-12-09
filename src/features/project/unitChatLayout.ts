import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** 对话面板量高度的几样东西（从 UnitChat.tsx 抽出来，2026-11-30）。
 *  面板有两种放法：嵌在步骤页里（按面板在页面里的实际位置量到可视区底边），和整屏对话页（外壳已经把高度定好，面板填满就行、不用量）。 */

export const PANEL_MIN = 360;          // 面板再矮就不好用了：比这还矮的窗口（横屏手机）让页面自己滚
export const PANEL_GAP = 12;           // 面板上下各留一点空

export type PanelSize = { height: number; top: number };

/** 整屏对话页：高度交给外壳，这里只给一个“已经量好了”的记号（进页面时到最新、聚焦输入框要等它）。 */
const FILLED: PanelSize = { height: 0, top: 0 };

/** 顶上一直贴着的东西（站点顶栏，白标嵌入也一样认）有多高：按实际量，不写死。 */
export function stickyTop(): number {
  let bottom = 0;
  for (const element of Array.from(document.querySelectorAll<HTMLElement>("header, [data-sticky-top]"))) {
    const style = window.getComputedStyle(element);
    if (style.position !== "sticky" && style.position !== "fixed") continue;
    const rect = element.getBoundingClientRect();
    if (rect.top <= 1 && rect.height > 0 && rect.height < window.innerHeight / 2) bottom = Math.max(bottom, rect.bottom);
  }
  return bottom;
}

/** 底下一直贴着的东西（手机底栏）有多高。 */
export function stickyBottom(): number {
  const bar = document.querySelector<HTMLElement>(".tab-bar");
  if (!bar) return 0;
  const rect = bar.getBoundingClientRect();
  return rect.height > 0 && window.getComputedStyle(bar).display !== "none" ? rect.height : 0;
}

/** 对话面板的高度。首选“不用滚就整块看得见”：从面板在页面里的实际位置量到可视区底边（2026-11-28 用户截图：面板上面
 *  压着标题、步骤条、公告栏，按整屏高度算会把输入框推到屏幕外，还得往下翻）；这样量出来太矮（窄屏、上面东西太多）
 *  才退回整屏高度、靠进页面时滚过去。窗口变了、键盘起落、上面的内容撑开都重算。fill = 整屏对话页，不量。 */
export function usePanelHeight(sectionRef: React.RefObject<HTMLElement | null>, fill = false): PanelSize | null {
  const [size, setSize] = useState<PanelSize | null>(null);
  useLayoutEffect(() => {
    if (fill) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const viewport = window.visualViewport;
        const visible = viewport ? viewport.height : window.innerHeight;
        const top = stickyTop();
        const section = sectionRef.current;
        let offset = 0;
        for (let node: HTMLElement | null = section; node; node = node.offsetParent as HTMLElement | null) offset += node.offsetTop;
        const fitsFirstScreen = section ? Math.round(visible - offset - stickyBottom() - PANEL_GAP) : 0;
        const height = fitsFirstScreen >= PANEL_MIN + 120
          ? fitsFirstScreen
          : Math.max(PANEL_MIN, Math.round(visible - top - stickyBottom() - PANEL_GAP * 2));
        setSize((current) => (current && current.height === height && current.top === top ? current : { height, top }));
      });
    };
    measure();
    // 公告栏、步骤条、页头这些在面板上面的东西晚到或折叠时，面板位置会变：盯着页面主体的尺寸变化重算
    const watcher = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (watcher) watcher.observe(document.body);
    const settle = [300, 1000].map((delay) => window.setTimeout(measure, delay));
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      watcher?.disconnect();
      settle.forEach((timer) => window.clearTimeout(timer));
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [sectionRef, fill]);
  return fill ? FILLED : size;
}

/** 整屏对话页外壳的位置与高度：跟着“看得见的那一块”走。手机软键盘弹起时可视区变矮、还可能被系统往上推一截
 *  （visualViewport.offsetTop），外壳按它定高、定位，输入框就一直贴在键盘上沿；没有 visualViewport 的浏览器用 100dvh。 */
export function useVisibleBox(): { height: number; top: number } | null {
  const [box, setBox] = useState<{ height: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const measure = () => {
      const height = Math.round(viewport.height);
      const top = Math.max(0, Math.round(viewport.offsetTop));
      setBox((current) => (current && current.height === height && current.top === top ? current : { height, top }));
    };
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
    };
  }, []);
  return box;
}

/** 从开始框进来时自动发出的第一句（双入口第 2 期）：记录读到了、现在没在忙（ready）就发，只发一次；发出时 onSent 清掉本机记号 */
export function useSendOnce(message: string, ready: boolean, send: (message: string) => void, onSent?: () => void) {
  const sent = useRef(false);
  useEffect(() => {
    if (!message || sent.current || !ready) return;
    sent.current = true;
    onSent?.();
    send(message);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, ready]);
}
