import type { CSSProperties } from "react";

import type { FeedbackEntry, Round, UnderstandingItem } from "./types";
import { STAGE_NAMES } from "@/features/project/stageMeta";

/** 逐条出现的节奏：第 n 条晚 n×step 毫秒（最多到 cap 条，后面的不再往后拖） */
export function stagger(index: number, step = 60, cap = 12): CSSProperties {
  return { "--d": `${Math.min(index, cap) * step}ms` } as CSSProperties;
}

/** 哪些环节能按意见修改：初稿线（初稿 + 修改稿）和四种短文档，走同一个修改面板。 */
export const REVISABLE_KINDS = ["draft", "revision", "task_book", "proposal", "lit_review", "defense_speech", "ppt"] as const;
/** 短文档（任务书 / 开题 / 答辩稿 / PPT）：一环一条交付记录，多版挂在它下面，修改轮次记在交付记录上 */
export const DOCUMENT_KINDS = ["task_book", "proposal", "lit_review", "defense_speech", "ppt"] as const;

export function isThesisLine(kind: string): boolean {
  return kind === "draft" || kind === "revision";
}

/** 修改接口的前缀（相对 /api/v1）：初稿线走 /revisions（每一轮一条交付记录，带轮次号），
 *  四种短文档走 /stages/{kind}/revisions（这一步当前的一轮，不带轮次号）。 */
export function revisionPath(projectId: string, stageKind: string): string {
  if (isThesisLine(stageKind)) return `/projects/${projectId}/revisions`;
  return `/projects/${projectId}/stages/${stageKind}/revisions`;
}

/** 这一轮的各个接口。短文档的清单、开始、放弃不带轮次号；截图抄录两条线共用论文那一个。 */
export function revisionApi(projectId: string, stageKind: string) {
  const base = revisionPath(projectId, stageKind);
  const thesis = isThesisLine(stageKind);
  return {
    thesis,
    base,
    feedback: `${base}/feedback`,
    transcribe: `/projects/${projectId}/revisions/feedback/transcribe`,
    understanding: (roundId: string) => (thesis ? `${base}/${roundId}/understanding` : `${base}/understanding`),
    start: (roundId: string) => (thesis ? `${base}/${roundId}/start` : `${base}/start`),
    discard: (roundId: string) => (thesis ? `${base}/${roundId}` : base),
    /** 把上一轮没改成的带进新的一轮（不带 item_ids）/ 重试这一条（只带那一条）：短文档才有 */
    carryOver: thesis ? null : `${base}/carry-over`,
  };
}

/** 这一步叫什么（"改出全文第 2 版""任务书第 3 版"） */
export function stageWord(stageKind: string): string {
  // 初稿和修改是同一份全文；别的用全名（“开题报告第 3 版”），名字在 features/project/stageMeta.ts
  return stageKind === "draft" || stageKind === "revision" ? "全文" : STAGE_NAMES[stageKind] ?? "文档";
}

/** 环节名后面接"第 N 版"：以英文结尾的（答辩 PPT）空一格 */
function joinWord(word: string, rest: string): string {
  return /[A-Za-z]$/.test(word) ? `${word} ${rest}` : `${word}${rest}`;
}

/** 版本叫法：初稿线第 0 版叫"初稿"、之后"第 N 版修改稿"；短文档"任务书第 N 版""答辩 PPT 第 N 版"。
 *  short 为真时只要"第 N 版"（放在已经写了环节名的地方）。 */
export function versionName(stageKind: string, version: number | null | undefined, short = false): string {
  if (isThesisLine(stageKind)) {
    if (!version) return "初稿";
    return short ? `第 ${version} 版` : `第 ${version} 版修改稿`;
  }
  const n = `第 ${version ?? 1} 版`;
  return short ? n : joinWord(stageWord(stageKind), n);
}

/** 确认清单“改哪里”的占位提示：任务书 / 开题按栏目说，PPT 按页说，全文、答辩稿按章节说 */
export function locationPlaceholder(stageKind: string): string {
  if (stageKind === "task_book" || stageKind === "proposal") return "例如：研究方法；不写就是全文";
  if (stageKind === "ppt") return "例如：第 3 页；不写就是全部";
  return "例如：2.1 节；不写就是全文";
}

/** 意见来源的小标签（清单卡片左上角那一排） */
export const SOURCE_LABEL: Record<string, string> = {
  typed: "打字",
  screenshot: "截图",
  comment: "批注",
  revision: "修订",
  inline_note: "正文意见",
  emphasis: "标黄标粗",
  // 按确认的问卷数据开的一轮（questionnaire_revision，2026-10-29）
  questionnaire: "问卷数据",
};

export const SOURCE_TONE: Record<string, string> = {
  typed: "border-foreground/20 text-foreground",
  screenshot: "border-link/40 text-link",
  comment: "border-warning/60 text-warning",
  revision: "border-success/50 text-success",
  inline_note: "border-destructive/40 text-destructive",
  emphasis: "border-warning/60 bg-warning/15 text-foreground",
};

export const CATEGORY_LABEL: Record<string, string> = { content: "改内容", format: "改格式", uncertain: "" };

/** 这一条清单连着的意见条目（清单靠 feedback_ids 连回去取原话、位置、附件） */
export function linkedEntries(item: UnderstandingItem, round: Round | null | undefined): FeedbackEntry[] {
  const ids = item.feedback_ids ?? [];
  if (!ids.length || !round?.feedback?.items) return [];
  const byId = new Map(round.feedback.items.map((entry) => [entry.id, entry]));
  return ids.map((id) => byId.get(id)).filter((entry): entry is FeedbackEntry => Boolean(entry));
}

/** 来源标签：标记类显示具体标了什么（"黄色高亮""加粗"），其余按来源名 */
export function sourceTags(item: UnderstandingItem, linked: FeedbackEntry[]): { key: string; label: string; tone: string }[] {
  const kinds = item.kinds?.length ? item.kinds : [...new Set(linked.map((entry) => entry.source))];
  // 学生自己加的一条：没有连着任何意见
  if (!kinds.length) return [{ key: "mine", label: "自己加的", tone: SOURCE_TONE.typed }];
  const tags: { key: string; label: string; tone: string }[] = [];
  for (const kind of kinds) {
    let label = SOURCE_LABEL[kind] ?? "意见";
    if (kind === "emphasis") {
      const marks = linked.flatMap((entry) => (entry.detail?.mark_labels as string[] | undefined) ?? []);
      if (marks.length) label = [...new Set(marks)].slice(0, 2).join("、");
    }
    // 开着修订改的叫"修订"，没开修订直接改在正文里的叫"直接改的"，两种都有就各一枚
    const revisions = kind === "revision" ? linked.filter((entry) => entry.source === "revision") : [];
    const untracked = revisions.filter((entry) => entry.detail?.tracked === false).length;
    if (untracked && untracked === revisions.length) label = "直接改的";
    tags.push({ key: kind, label, tone: SOURCE_TONE[kind] ?? SOURCE_TONE.typed });
    if (untracked && untracked < revisions.length) tags.push({ key: "revision-direct", label: "直接改的", tone: SOURCE_TONE.revision });
  }
  return tags;
}

/** 给人看的位置：章节 › 段落、表单栏目、PDF 页码。连着的意见条目里有就用它的，没有就用清单自己的"改哪里" */
export function placeOf(item: UnderstandingItem, linked: FeedbackEntry[]): string {
  const located = linked.find((entry) => entry.location?.label);
  if (located) return located.location.label;
  return item.location || "全文";
}

/** 表单栏目名（任务书、开题报告的某一格） */
export function cellLabelOf(linked: FeedbackEntry[]): string {
  return linked.find((entry) => entry.location?.cell_label)?.location.cell_label ?? "";
}

/** 老师原话：批注文字、截图 / 打字 / 正文意见原话；修订给描述；标记给被标的文字 */
export type TeacherWords = { key: string; label: string; text: string; author?: string; replies?: { author: string; text: string }[] };

export function teacherWords(item: UnderstandingItem, linked: FeedbackEntry[]): TeacherWords[] {
  const out: TeacherWords[] = [];
  for (const entry of linked) {
    const author = typeof entry.detail?.author === "string" ? (entry.detail.author as string) : "";
    if (entry.source === "comment") {
      const replies = ((entry.detail?.replies as { author?: string; text?: string }[] | undefined) ?? [])
        .map((reply) => ({ author: reply.author || "未署名", text: reply.text || "" }))
        .filter((reply) => reply.text);
      out.push({ key: entry.id, label: "批注", text: entry.quote || "（批注里只有图片）", author, replies });
    } else if (entry.source === "revision") {
      out.push({ key: entry.id, label: "修订", text: entry.summary.replace(/^[^：]*：/, "") || entry.text, author });
    } else if (entry.source === "emphasis") {
      out.push({ key: entry.id, label: "被标的字", text: entry.anchor || "" });
    } else if (entry.quote) {
      out.push({ key: entry.id, label: SOURCE_LABEL[entry.source] ?? "原话", text: entry.quote, author });
    }
  }
  if (!out.length && item.quote) out.push({ key: "quote", label: "原话", text: item.quote });
  return out;
}

/** 批注锚定的原文（"批注在：……"） */
export function anchorOf(item: UnderstandingItem, linked: FeedbackEntry[]): string {
  const comment = linked.find((entry) => entry.source === "comment" && entry.anchor);
  if (comment?.anchor) return comment.anchor;
  return item.kinds?.includes("comment") ? item.anchor || "" : "";
}

/** 读起来像意见的修订（"老师：此处要补数据来源。"开着修订写的）：接受修订时学生可以点名保留 */
export function noteLikeRevisions(round: Round | null | undefined): FeedbackEntry[] {
  return (round?.feedback?.items ?? []).filter(
    (entry) => entry.source === "revision" && Boolean(entry.detail?.looks_like_note) && entry.detail?.tracked !== false,
  );
}

/** 后端进度消息里的"第 n/total 段"（PPT 是"第 p 页，n/total 页"：p 是正在改的页码，n/total 是要改的几页里的第几页）：
 *  有就能按真实进度画稿子缩略图，没有就只做节奏动画 */
export function paragraphProgress(message: string): { current: number; total: number; unit: "段" | "页"; page?: number } | null {
  const text = message || "";
  const match = /(\d+)\s*\/\s*(\d+)\s*(段|页)/.exec(text);
  if (!match) return null;
  const current = Number(match[1]);
  const total = Number(match[2]);
  if (!Number.isFinite(current) || !Number.isFinite(total) || total <= 0) return null;
  // 页码取括号里那一段（"（第 2 页，1/3 页）"），别被标签里的"第几页"带偏
  const page = match[3] === "页" ? Number(/（第\s*(\d+)\s*页[，,]/.exec(text)?.[1] ?? NaN) : NaN;
  return { current: Math.min(current, total), total, unit: match[3] as "段" | "页", ...(Number.isFinite(page) ? { page } : {}) };
}

/** 后端进度消息里的"正在改第 N/总 条：<标签>"（revision_apply._item_progress）：逐条进度 */
export function itemProgress(message: string): { current: number; total: number; label: string } | null {
  const match = /正在改第\s*(\d+)\s*\/\s*(\d+)\s*条[：:]\s*([^（(]*)/.exec(message || "");
  if (!match) return null;
  const current = Number(match[1]);
  const total = Number(match[2]);
  if (!Number.isFinite(current) || !Number.isFinite(total) || total <= 0) return null;
  return { current: Math.min(current, total), total, label: match[3].trim() };
}

export const STATUS_LABEL: Record<string, string> = {
  done: "已改好",
  partial: "部分改成",
  unchanged: "没有改动",
  failed: "没改成",
  skipped: "跳过了",
  pending: "未处理",
};

export const STATUS_TONE: Record<string, string> = {
  done: "border-success/50 bg-success/10 text-success",
  partial: "border-warning/60 bg-warning/15 text-foreground",
  unchanged: "border-warning/60 bg-warning/10 text-foreground",
  failed: "border-destructive/50 bg-destructive/10 text-destructive",
  skipped: "border-border bg-muted text-muted-foreground",
  pending: "border-border text-muted-foreground",
};

const CHANNEL_NAMES: Record<string, string> = {
  accept: "接受老师修订",
  direct: "照修订改",
  rewrite: "改写",
  format: "改格式",
};

export function channelLabel(channel: string): string {
  return (channel || "")
    .split("+")
    .filter(Boolean)
    .map((part) => CHANNEL_NAMES[part] ?? part)
    .join(" + ");
}

/** 单元里第一次打开修改面板时的一句话说明 */
export const STUDIO_INTRO =
  "把老师的意见交给这里：可以打字，可以拖进（或粘贴）聊天截图，也可以拖进老师批注过的 Word / PDF。系统先列出“我理解的修改点”，你逐条确认、写清“怎么改”，点“开始修改”后在上一版上改出新的一版，旧版一直保留。";
