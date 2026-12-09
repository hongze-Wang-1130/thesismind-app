import { useQuery } from "@tanstack/react-query";

import { ApiError, api } from "@/lib/api";

/** 高级版工作台（第 3 期）前后端对得上的形状。接口在 backend/assistant/workbench_routes.py。 */

export type WbBlock = {
  id: string;
  kind: "heading" | "para" | "cell" | "image" | "formula" | "toc";
  text: string;
  editable: boolean;
  level?: number;
  reason?: string;
  table?: { t: number; r: number; c: number };
  /** ⟦n⟧ 占位是什么：图片 / 公式 / 脚注 */
  marks?: Record<string, string>;
};

export type WbDoc = {
  doc: string;
  label: string;
  version_id: string;
  version_label: string;
  version_count: number;
  ext: string;
  text_view: boolean;
  blocks: WbBlock[];
  outline: { id: string; level: number; text: string }[];
};

export type WbMode = "rewrite" | "expand" | "shorten" | "teacher";
export const MODE_LABELS: Record<WbMode, string> = { rewrite: "改写", expand: "扩写", shorten: "精简", teacher: "按老师意见改" };

export type WbChange = { block: string; start: number; end: number; before: string; after: string; diff: [string, string][] };
export type WbProposal = {
  id: string;
  doc: string;
  version_id: string;
  mode: WbMode;
  label: string;
  changes: WbChange[];
  status: "pending" | "accepted" | "rejected" | "failed";
  created_at: string;
};

export type WbApplyResult = { applied: string[]; failed: string[]; version_id: string; version_label: string };

export type WbCheckItem = { id: string; group: string; severity: string; title: string; detail: string; advice: string; doc: string; block: string };

export type DefenseQuestion = { id: string; chapter: string; level: "基础" | "进阶" | "追问"; question: string; why: string; block: string };
export type DefenseAnswer = { answer: string; verdict: "好" | "还可以" | "要加强"; comment: string; reference: string; at: string };
export type DefenseSession = {
  id: string;
  version_id: string;
  version_label: string;
  created_at: string;
  questions: DefenseQuestion[];
  answers: Record<string, DefenseAnswer>;
};

export const wbPath = (projectId: string, path = "") => `/projects/${projectId}/workbench${path}`;

export function useWbDoc(projectId: string, doc: string, enabled = true) {
  return useQuery({
    queryKey: ["workbench-doc", projectId, doc],
    queryFn: () => api.get<WbDoc>(`${wbPath(projectId, "/doc")}?doc=${encodeURIComponent(doc)}`),
    enabled: enabled && Boolean(doc),
    retry: false,
    meta: { quiet: true },
  });
}

/** 402 advanced_required：这篇没开通高级版（前端就地弹开通卡，不报错） */
export function isAdvancedRequired(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 402) return false;
  const detail = error.detail as { code?: string } | undefined;
  return detail?.code === "advanced_required";
}

export function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    const detail = error.detail as { message?: string } | string | undefined;
    if (typeof detail === "string") return detail;
    if (detail?.message) return detail.message;
  }
  return (error as Error)?.message || "没成功，再试一次";
}

/** 选区：浏览器里划选 → 每块里的 [start, end)（块的 DOM 上带 data-block，文字在 data-text 里按字算偏移） */
export type Selection = { segments: { block: string; start: number; end: number }[]; text: string; rect: DOMRect };

function offsetIn(root: HTMLElement, node: Node, offset: number): number {
  // 只数文字节点（修订标记里的旧字算在内、新字不算：data-skip 的跳过）
  let total = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => ((n.parentElement?.closest("[data-skip]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)),
  });
  let current = walker.nextNode();
  while (current) {
    if (current === node) return total + offset;
    total += current.textContent?.length ?? 0;
    current = walker.nextNode();
  }
  // 选区端点落在元素上（不是文字节点）：按子节点位置算到那里为止的字数
  if (node.nodeType === Node.ELEMENT_NODE && root.contains(node)) {
    const range = document.createRange();
    range.setStart(root, 0);
    range.setEnd(node, offset);
    return range.toString().length;
  }
  return total;
}

export function readSelection(container: HTMLElement): Selection | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer)) return null;
  const blocks = Array.from(container.querySelectorAll<HTMLElement>("[data-block]"));
  const segments: Selection["segments"] = [];
  for (const el of blocks) {
    if (!range.intersectsNode(el)) continue;
    const textEl = el.querySelector<HTMLElement>("[data-text]") ?? el;
    const length = Number(el.dataset.length || 0);
    const start = textEl.contains(range.startContainer) ? offsetIn(textEl, range.startContainer, range.startOffset) : 0;
    const end = textEl.contains(range.endContainer) ? offsetIn(textEl, range.endContainer, range.endOffset) : length;
    if (end > start && el.dataset.editable === "1") segments.push({ block: el.dataset.block!, start, end: Math.min(end, length) });
  }
  if (!segments.length) return null;
  return { segments, text: sel.toString(), rect: range.getBoundingClientRect() };
}
