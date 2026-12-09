import type { Block, Segment } from "@/features/rewrite/types";

/** 浏览器里的选区 → 服务端认的几段（块编号 + 文字下标）。
 *
 *  阅读区里每一块是 ``[data-block=编号]``，块里每一截字是 ``[data-o=起点]``（文字和服务端的 text 一个字对一个字），
 *  图片、公式的小标签是 ``[data-o][data-len]``、不可编辑——选区的端点落在小标签里就贴到它的两头。
 *  跨了几块的：头一块从起点到末尾、中间整块、最后一块从头到终点；不能改的块（目录、参考文献、图片）跳过。 */

function spanOf(node: Node | null): HTMLElement | null {
  let el: Node | null = node;
  while (el && !(el instanceof HTMLElement && el.dataset.o !== undefined)) {
    if (el instanceof HTMLElement && el.dataset.block !== undefined) return null;
    el = el.parentNode;
  }
  return el as HTMLElement | null;
}

function blockOf(node: Node | null): HTMLElement | null {
  let el: Node | null = node;
  while (el && !(el instanceof HTMLElement && el.dataset.block !== undefined)) el = el.parentNode;
  return el as HTMLElement | null;
}

/** 一个端点（容器 + 偏移）在块文字里是第几个字；``atEnd``：端点在块外或块的末尾时取块长 */
function pointOffset(container: Node, offset: number, blockEl: HTMLElement, length: number): number {
  const span = spanOf(container);
  if (span) {
    const base = Number(span.dataset.o || 0);
    if (span.dataset.len !== undefined) {
      // 小标签（图片 / 公式）：贴到两头
      return offset > 0 ? base + Number(span.dataset.len) : base;
    }
    if (container.nodeType === Node.TEXT_NODE) return Math.min(length, base + offset);
    return Math.min(length, base + (offset > 0 ? (span.textContent ?? "").length : 0));
  }
  // 端点落在块元素本身（或它的段落容器）上：offset 是第几个子节点
  const child = container.childNodes[offset] as Node | undefined;
  const after = child ? spanOf(child.firstChild ?? child) ?? (child instanceof HTMLElement ? child.querySelector<HTMLElement>("[data-o]") : null) : null;
  if (after) return Number(after.dataset.o || 0);
  return container === blockEl || blockEl.contains(container) ? (offset === 0 ? 0 : length) : length;
}

export type PickedSelection = { segments: Segment[]; rect: DOMRect | null; chars: number };

export function readSelection(root: HTMLElement, order: Block[]): PickedSelection | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  const startBlock = blockOf(range.startContainer);
  const endBlock = blockOf(range.endContainer);
  if (!startBlock || !endBlock) return null;
  const index = new Map(order.map((block, n) => [block.id, n]));
  const first = index.get(startBlock.dataset.block ?? "");
  const last = index.get(endBlock.dataset.block ?? "");
  if (first === undefined || last === undefined || last < first) return null;
  const segments: Segment[] = [];
  for (let n = first; n <= last; n += 1) {
    const block = order[n];
    if (!block.editable) continue;
    const length = block.text.length;
    let start = 0;
    let end = length;
    if (n === first) start = pointOffset(range.startContainer, range.startOffset, startBlock, length);
    if (n === last) end = pointOffset(range.endContainer, range.endOffset, endBlock, length);
    // 切到整体件（引用标号、域）中间的往外扩
    for (const [a0, a1] of block.atoms) {
      if (a0 < start && start < a1) start = a0;
      if (a0 < end && end < a1) end = a1;
    }
    if (end <= start) continue;
    if (!block.text.slice(start, end).replace(/⟦\s*\d{1,3}\s*⟧/g, "").trim()) continue;
    segments.push({ block: block.id, start, end });
  }
  if (!segments.length) return null;
  let rect: DOMRect | null = null;
  try {
    rect = range.getBoundingClientRect();
  } catch {
    rect = null;
  }
  return { segments, rect, chars: segments.reduce((sum, s) => sum + (s.end - s.start), 0) };
}

/** 整块（“改这一段”） */
export function wholeBlock(block: Block): Segment[] {
  return [{ block: block.id, start: 0, end: block.text.length }];
}
