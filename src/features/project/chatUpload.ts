/** 对话里能传什么文件：口径只有一份，在后端的文件类型表（backend/assistant/chat_file_kinds.py），随对话视图一起下发
 *  （ChatView.upload）。这里不再另写一份扩展名单——拖进来、选文件、粘贴图片都先过 checkUpload，不能传的当场说为什么；
 *  能传但助手读不了内容的（CAJ、rar……）给一句提示，照样存着、能下载。 */

export type UploadRules = {
  max_mb: number;
  max_files: number;
  /** 扩展名（带点、小写）→ 大类、名字、提示（空串 = 助手能读内容） */
  types: Record<string, { family: string; label: string; hint: string }>;
  /** 明确不收的扩展名 → 原因（音频视频、程序） */
  refused: Record<string, string>;
  /** “能传：……”后面那一句 */
  summary: string;
};

/** 视图还没取回来时的保底（只管大小和个数；类型交给服务端说） */
export const FALLBACK_RULES: UploadRules = { max_mb: 50, max_files: 5, types: {}, refused: {}, summary: "" };

function extOf(name: string): string {
  const lower = (name || "").toLowerCase();
  const dot = lower.lastIndexOf(".");
  return dot > 0 ? lower.slice(dot) : "";
}

/** 这个文件为什么不能传；能传返回空串。和后端 chat_file_kinds.refusal 同一套话。 */
export function checkUpload(rules: UploadRules, file: { name: string; size: number }): string {
  const ext = extOf(file.name);
  const known = Object.keys(rules.types).length > 0;
  if (known) {
    if (!ext) return `没有扩展名的文件暂不支持（能传：${rules.summary}）`;
    if (rules.refused[ext]) return rules.refused[ext];
    if (!rules.types[ext]) return `${ext} 文件暂不支持（能传：${rules.summary}）`;
  }
  if (file.size <= 0) return "是空文件";
  if (file.size > rules.max_mb * 1024 * 1024) return `超过 ${rules.max_mb} MB`;
  return "";
}

/** 能传、但要提醒一句的（“读不了内容，换成 PDF 能读”）；没有返回空串。 */
export function uploadHint(rules: UploadRules, name: string): string {
  return rules.types[extOf(name)]?.hint ?? "";
}
