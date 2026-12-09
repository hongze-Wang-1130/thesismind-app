/** 修改一轮的数据形状：和后端 projects.revision_round_public、feedback_extract.FeedbackItem.to_dict、
 *  revision_apply 的报告（version 2）一一对应。附件只有下载地址（url），没有服务器路径。 */

import type { StageVersions } from "@/types";

export type Attachment = {
  kind: string; // comment_image / screenshot
  filename: string;
  media_type: string;
  size: number;
  sha1: string;
  /** 本轮的 feedback-files 地址；没存成文件时为空串 */
  url: string;
};

export type FeedbackLocation = {
  paragraph: number | null;
  body_paragraph: number | null;
  base_paragraph: number | null;
  base_body_paragraph: number | null;
  section: string;
  section_path: string[];
  ordinal: number | null;
  table: { index: number; row: number; col: number } | null;
  cell_label: string;
  page: number | null;
  offset: number | null;
  length: number | null;
  scope: string;
  label: string;
};

/** 一条意见（批注 / 修订 / 标记 / 截图 / 打字 / 正文里写的意见） */
export type FeedbackEntry = {
  id: string;
  /** typed / screenshot / comment / revision / inline_note / emphasis */
  source: string;
  kind: string;
  location: FeedbackLocation;
  anchor: string | null;
  quote: string | null;
  text: string;
  summary: string;
  category: string;
  needs_confirmation: boolean;
  question: string | null;
  suggestions: string[];
  attachments: Attachment[];
  detail: Record<string, unknown>;
  origin: string;
};

export type TranscriptLine = { id: number; text: string };
export type Transcript = {
  filename: string;
  /** ok / empty / unsupported / failed / too_large / confirmed */
  status: string;
  message: string;
  lines: TranscriptLine[];
  attachment: Attachment | null;
};

export type FeedbackFile = {
  filename: string;
  kind: string;
  items: number;
  unreadable?: boolean;
  original?: { deliverable_id?: string; version?: number; title?: string; similarity?: number } | null;
  notice?: string;
  status?: string;
};

/** 修改清单里的一条（学生确认、可改） */
export type UnderstandingItem = {
  id: number;
  location: string;
  issue: string;
  action: string;
  quote: string;
  category?: string;
  feedback_ids?: string[];
  kinds?: string[];
  needs_confirmation?: boolean;
  question?: string | null;
  suggestions?: string[];
  anchor?: string | null;
  paragraphs?: number[];
  section?: string;
  location_hint?: string;
  attachments?: Attachment[];
  confirmed?: boolean;
  /** 上一轮没改成、带进这一轮的：当时的结果和原因（只给人看） */
  carried_reason?: string;
  carried_status?: string;
  /** 学生在清单里改过“改哪里”：按他选的栏 / 写的章节改，连着的意见原来落在哪不再算 */
  location_edited?: boolean;
};

/** 报告里的一处改动 */
export type ReportChange = {
  kind: string; // text / format / accept / delete_paragraph / insert_paragraph / page
  label?: string;
  paragraph?: number | null;
  table?: { index: number; row: number; col: number } | null;
  before?: string;
  after?: string;
  summary?: string;
  count?: number;
  note?: string;
};

export type ReportItem = {
  id: number | string;
  location: string;
  issue: string;
  action: string;
  category: string;
  /** accept / direct / rewrite / format，可带 +（"direct+rewrite"） */
  channel: string;
  /** done / partial / unchanged / failed / skipped */
  status: string;
  reason: string;
  changes: ReportChange[];
  notes: string[];
};

/** 改动段落的整段前后文字（新旧对照用） */
export type ReportParagraph = {
  kind: string; // text / format / delete_paragraph / insert_paragraph
  paragraph: number | null;
  bodyParagraph?: number | null;
  table?: { index: number; row: number; col: number } | null;
  label: string;
  before: string;
  after: string;
  format?: string;
  items: (number | string)[];
};

export type RevisionReport = {
  version?: number;
  items?: ReportItem[];
  paragraphs?: ReportParagraph[];
  summary?: { items: number; done: number; partial: number; unchanged: number; failed: number; skipped: number };
  accepted?: { files?: { filename: string; applied?: number; error?: string; rejectedNotes?: unknown[] }[] } | null;
  warnings?: string[];
  // 旧字段
  changedParagraphs?: number;
  targetedParagraphs?: number;
  formattedParagraphs?: number;
  unplaced?: unknown[];
};

export type Round = {
  id: string;
  version: number;
  title: string;
  status: "not_started" | "in_progress" | "done" | "error" | "skipped" | string;
  message: string;
  progress: number;
  source: string;
  /** 底稿：初稿线是那一版的交付记录号；短文档是那一版的版本号（version_id） */
  base: { kind?: string; deliverable_id?: string; version_id?: string; title?: string; version?: number };
  /** 短文档这一轮改出来的那一版（完成后才有） */
  result_version_id?: string;
  result_version?: number;
  kind?: string;
  feedback: {
    text?: string;
    attachments?: FeedbackFile[];
    items?: FeedbackEntry[];
    transcripts?: Transcript[];
    notices?: string[];
  };
  understanding: UnderstandingItem[];
  report: RevisionReport;
  /** 有没有存下带修订的老师返回稿（能不能"直接接受老师的修订"） */
  can_accept_revisions?: boolean;
  /** 任务书 / 开题的表格：确认清单“改哪里”下拉里的栏目名（学生要填的栏）；没有就照旧填章节 */
  fields?: string[];
  accept_revisions?: boolean;
  accept_note_ids?: string[];
  final: boolean;
  has_file: boolean;
  /** 这一版文件的格式（docx / pdf）：只有 Word 能按意见改（P0-3） */
  file_ext?: string;
  created_at: string | null;
  finished_at: string | null;
};

export type Overview = { versions: Round[]; pending: Round | null; can_start: boolean };

/** 短文档 GET /stages/{kind}/revisions：这一步当前的一轮（待确认 / 进行中 / 刚完成，含报告）+ 各版 */
export type StageRevisionView = { kind: string; round: Round | null; versions: StageVersions };
