/** 段落改写（/tools/paragraph-rewrite）前后端对得上的形状。接口在 backend/paragraph_rewrite_routes.py。
 *
 *  块（Block）是服务端在本地把 Word 拆出来的一段：正文、标题、表格里的一格。文字里图片、公式写成 ⟦n⟧（画成不可选的小标签），
 *  引用标号、交叉引用、超链接是“整体件”（atoms 标出位置：选区不能切开、改写也不许改）。偏移量一律按 text 的下标算。 */

export type Span = {
  t: string;
  b?: 1;
  i?: 1;
  u?: 1;
  sup?: 1;
  sub?: 1;
  /** 整体件：cite 引用标号 / field 域 / link 超链接 / mark 图片公式占位 */
  k?: "cite" | "field" | "link" | "mark";
  /** mark 的小标签：图片 / 公式 / 脚注 */
  label?: string;
};

export type Block = {
  id: string;
  kind: "heading" | "para" | "cell" | "image" | "formula" | "toc" | "inserted";
  level?: number;
  text: string;
  spans: Span[];
  atoms: [number, number, string][];
  editable: boolean;
  reason?: string;
  table?: { t: number; r: number; c: number };
  center?: 1;
  indent?: 1;
  changed?: boolean;
  /** 插到下方的新段：插在哪一块后面 */
  after?: string;
};

export type EditView = {
  id: string;
  kind: "replace" | "insert";
  label: string;
  created_at: string;
  status: "active" | "undone";
  blocks: string[];
  before: string;
  after: string;
};

export type DiffOp = ["=" | "-" | "+", string];

export type Candidate = { id: string; segments: { block: string; after: string; diff: DiffOp[] }[] };

export type Proposal = {
  id: string;
  op: "select" | "proofread" | "polish";
  action: string;
  style: string;
  label: string;
  status: string;
  created_at: string;
  segments: { block: string; start: number; end: number; before: string }[];
  candidates: Candidate[];
  issue_type?: string;
  reason?: string;
  insert_ok?: boolean;
};

export type DocSummary = {
  id: string;
  title: string;
  file_name: string;
  kind: "upload" | "paste";
  created_at: string;
  updated_at: string;
  chars: number;
  edits: number;
  expires_in_days: number;
};

export type DocView = Omit<DocSummary, "edits"> & {
  converted: boolean;
  blocks: Block[];
  inserted: Block[];
  edits: EditView[];
  suggestions: Proposal[];
  done: { proofread?: string[]; polish?: string[] };
  limits: {
    selection_max_chars: number;
    batch_max_chars: { proofread: number; polish: number };
    batch_max_blocks: number;
    instruction_max_chars: number;
  };
};

export type Patch = {
  blocks: Block[];
  inserted: Block[];
  edits: EditView[];
  done: DocView["done"];
  edit?: EditView;
  accepted?: string[];
  skipped?: { proposal: string; reason: string }[];
};

export type Segment = { block: string; start: number; end: number };

export type BatchReply = {
  op: "proofread" | "polish";
  processed: string[];
  skipped: string[];
  suggestions: Proposal[];
  kept: { block: string; message: string }[];
  done: DocView["done"];
};

export const API = "/tools/paragraph-rewrite";

/** 选中后能做的动作（照 WPS「帮我改」的顺序；论文场景不放党政风之类） */
export const ACTIONS: { id: string; label: string }[] = [
  { id: "proofread", label: "纠错" },
  { id: "shorten", label: "缩写" },
  { id: "expand", label: "扩写" },
  { id: "rewrite", label: "重写" },
  { id: "synonyms", label: "换同义词" },
  { id: "continue", label: "续写" },
];

export const POLISH_STYLES: { id: string; label: string }[] = [
  { id: "quick", label: "快速润色" },
  { id: "formal", label: "更正式" },
  { id: "academic", label: "更学术" },
  { id: "concise", label: "更简洁" },
  { id: "colloquial", label: "口语化" },
];

export function actionLabel(action: string, style?: string): string {
  if (action === "polish") return `润色 · ${POLISH_STYLES.find((s) => s.id === style)?.label ?? "快速润色"}`;
  if (action === "custom") return "按要求改";
  return ACTIONS.find((a) => a.id === action)?.label ?? "修改";
}

/** 块在页面上的先后：原文的块按顺序，插到下方的新段跟在它前面那块后面 */
export function displayOrder(blocks: Block[], inserted: Block[]): Block[] {
  const children = new Map<string, Block[]>();
  for (const item of inserted) {
    const list = children.get(item.after ?? "") ?? [];
    list.push(item);
    children.set(item.after ?? "", list);
  }
  const out: Block[] = [];
  const walk = (block: Block) => {
    out.push(block);
    for (const child of children.get(block.id) ?? []) walk(child);
  };
  for (const block of blocks) walk(block);
  return out;
}

/** 看得见的字（复制全文用）：图片、公式的占位拿掉 */
export function plainText(text: string): string {
  return text.replace(/⟦\s*\d{1,3}\s*⟧/g, "");
}
