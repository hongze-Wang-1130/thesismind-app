import { createContext, useContext } from "react";
import { createPortal } from "react-dom";

/** 小工具页的标题行右边那一格（「历史记录 ›」这类）。
 *
 *  2026-10-14 视觉统一（用户：“布局和排版很奇怪”）：以前每个工具页是“页面大标题「题目生成」+ 卡片里再写一遍「题目生成」+
 *  卡片右上角的历史记录”，同一个名字上下摆两遍、框里套着标题。现在卡片里不再写标题，历史记录挪到页面标题那一行的右边
 *  （ToolsPage 在 PageIntro 里留一个空位、用这里的 Provider 交给工具）。工具组件不知道自己被摆在哪：拿不到空位（比如
 *  以后被别的页面直接嵌进去）就在原地靠右摆。 */
const SlotContext = createContext<HTMLElement | null>(null);

export function ToolHeaderSlotProvider({ slot, children }: { slot: HTMLElement | null; children: React.ReactNode }) {
  return <SlotContext.Provider value={slot}>{children}</SlotContext.Provider>;
}

export function ToolHeaderActions({ children }: { children: React.ReactNode }) {
  const slot = useContext(SlotContext);
  if (slot) return createPortal(children, slot);
  return <div className="-mt-2 flex justify-end px-6">{children}</div>;
}
