import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** 分段导航里那颗会滑的白色药丸：位置测量 + 按住拖动。
 *
 * 位置用 getBoundingClientRect 相对容器算，而不是 offsetLeft——下拉菜单那种每个按钮
 * 外面套了一层 relative 容器时，offsetLeft 是相对那层小容器的，永远是 0，药丸就一直
 * 停在最左边（2026-09-17 线上就是这个样子）。
 *
 * 拖动：在任意一枚药丸上按住不放、左右滑，白色高亮跟着手指走，松手时落在哪一项就
 * 触发哪一项（相当于点它）。没滑动直接松开，走正常的点击，不重复触发。
 */
export type PillRect = { left: number; width: number };

const PILL_SELECTOR = 'a, button';
const DRAG_THRESHOLD_PX = 6;

export function usePillDrag(
  holder: RefObject<HTMLElement | null>,
  /** 谁是当前项：返回容器里应当亮着的元素 */
  findActive: (holder: HTMLElement) => HTMLElement | null,
  deps: unknown[],
) {
  const [pill, setPill] = useState<PillRect | null>(null);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ startX: number; moved: boolean; over: HTMLElement | null; captured: boolean } | null>(null);
  // 拖动过之后浏览器还会在按下的那枚药丸上派发一次 click，要拦；但我们自己补发的那次
  // click 不能拦。用 ref 而不是 state：state 在同一轮事件里还没更新，会把自己的 click 也拦掉。
  const suppressClick = useRef(false);

  const rectOf = useCallback(
    (element: HTMLElement): PillRect => {
      const node = holder.current!;
      const box = element.getBoundingClientRect();
      const base = node.getBoundingClientRect();
      return { left: box.left - base.left, width: box.width };
    },
    [holder],
  );

  // findActive 调用方都是现场写的箭头函数，每次渲染都是新的；若把它放进 measure 的依赖，
  // measure → effect → setPill（新对象）→ 重渲染 → 新 findActive → … 就是 React 报的
  // Maximum update depth。用 ref 拿最新的函数，并且位置没变时不换对象。
  const findActiveRef = useRef(findActive);
  findActiveRef.current = findActive;
  const settle = useCallback((next: PillRect | null) => {
    setPill((prev) => {
      if (prev === next) return prev;
      if (prev && next && prev.left === next.left && prev.width === next.width) return prev;
      return next;
    });
  }, []);

  const measure = useCallback(() => {
    const node = holder.current;
    if (!node) return;
    if (drag.current?.over) {
      settle(rectOf(drag.current.over));
      return;
    }
    const active = findActiveRef.current(node);
    settle(active ? rectOf(active) : null);
  }, [holder, rectOf, settle]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure, ...deps]);

  // 当前项有时是异步才定下来的（目录接口回来以后「全部功能」才知道当前页在不在目录里）：哪一项的 data-active / aria-current 变了就再量一次
  useEffect(() => {
    const node = holder.current;
    if (!node || typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => measure());
    observer.observe(node, { subtree: true, attributes: true, attributeFilter: ["data-active", "aria-current"] });
    return () => observer.disconnect();
  }, [holder, measure]);

  const pillAt = (clientX: number): HTMLElement | null => {
    const node = holder.current;
    if (!node) return null;
    for (const element of Array.from(node.querySelectorAll<HTMLElement>(PILL_SELECTOR))) {
      if (element.closest("[role=menu], [data-menu-panel]")) continue; // 下拉菜单里的项不参与
      const box = element.getBoundingClientRect();
      if (clientX >= box.left && clientX <= box.right) return element;
    }
    return null;
  };

  const onPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    const target = (event.target as HTMLElement).closest<HTMLElement>(PILL_SELECTOR);
    if (!target || target.closest("[role=menu], [data-menu-panel]")) return;
    // 这里**不能**抓指针：一旦容器捕获了指针，浏览器就把随后的 click 改派到容器上，
    // 容器里的 <a> 再也收不到自己的 click，"首页"点了没反应就是这么来的。
    // 真正开始拖动（越过阈值）时再抓，拖动才需要跟到容器外面去。
    drag.current = { startX: event.clientX, moved: false, over: target, captured: false };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const state = drag.current;
    if (!state) return;
    if (!state.moved && Math.abs(event.clientX - state.startX) < DRAG_THRESHOLD_PX) return;
    if (!state.moved) {
      state.moved = true;
      setDragging(true);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
        state.captured = true;
      } catch {
        /* 指针已经没了 */
      }
    }
    const over = pillAt(event.clientX);
    if (over && over !== state.over) {
      state.over = over;
      settle(rectOf(over));
    }
  };

  const finish = (event: React.PointerEvent<HTMLElement>) => {
    const state = drag.current;
    drag.current = null;
    if (state?.captured) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        /* 已经释放 */
      }
    }
    if (!state) return;
    if (state.moved) {
      setDragging(false);
      // 松手落在哪一项就触发哪一项。先放开拦截再补发 click，之后再拦一次浏览器自己的
      suppressClick.current = false;
      state.over?.click();
      suppressClick.current = true;
      window.setTimeout(() => {
        suppressClick.current = false;
        measure(); // 路由没变（落回原项）时手动归位
      }, 0);
    }
  };

  const onPointerCancel = () => {
    drag.current = null;
    setDragging(false);
    measure();
  };

  const onClickCapture = (event: React.MouseEvent<HTMLElement>) => {
    if (suppressClick.current) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  return {
    pill,
    dragging,
    measure,
    handlers: { onPointerDown, onPointerMove, onPointerUp: finish, onPointerCancel, onClickCapture },
  };
}
