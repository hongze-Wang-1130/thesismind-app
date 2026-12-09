import { ApiError } from "@/lib/api";

/** 初稿向导（DraftWizard）几步共用的草稿字段读法与常量：字数五档、选填项合同、错误码。 */

// 区间编号必须和服务端 schemas.WORD_COUNT_RANGES 一模一样：服务端按编号校验上下限，
// 编号对不上就是 422「目标字数区间参数无效」——这个坑踩过一次，整条向导在大纲那一步卡死。
export const WORD_RANGES = [
  { id: "5-8", label: "5000–8000 字", min: 5000, max: 8000, words: 6500 },
  { id: "8-10", label: "8000–10000 字", min: 8000, max: 10000, words: 9000 },
  { id: "10-15", label: "10000–15000 字", min: 10000, max: 15000, words: 12500 },
  { id: "15-20", label: "15000–20000 字", min: 15000, max: 20000, words: 17500 },
  { id: "20-30", label: "20000–30000 字", min: 20000, max: 30000, words: 25000 },
];
export const DEFAULT_RANGE = WORD_RANGES[2];

/** 草稿里存的区间编号（老草稿可能是已经废弃的编号）→ 区间表里的一项 */
export function rangeOf(draft: Record<string, unknown>, fallbackId = "") {
  const id = field(draft, "word_count_range") || fallbackId;
  return WORD_RANGES.find((item) => item.id === id) ?? DEFAULT_RANGE;
}

/** 提交给服务端的字数四件套，永远一起给，免得只给一半被判不一致 */
export function wordFields(draft: Record<string, unknown>) {
  const range = rangeOf(draft);
  return {
    word_count_range: range.id,
    word_count_min: range.min,
    word_count_max: range.max,
    word_count: range.words,
  };
}

export function field(draft: Record<string, unknown>, key: string, fallback = "") {
  const value = draft?.[key];
  return value === undefined || value === null ? fallback : String(value);
}

// 提交生成时随请求交回的选填项：服务端拿它们和保存的草稿逐项比对，没存过的按默认值比，
// 所以只交草稿里确实有的，不替客户编值。和服务端 wizard_defaults.OPTIONAL_CONTRACT_KEYS 一一对应；
// chart_engine 是格式一步的「论文配图软件」，交给生成任务，这篇论文的统计图都按它画；addons 是第一步勾的加项。
const OPTIONAL_CONTRACT_KEYS = [
  "degree_level", "custom_chapters", "gen_references", "empirical", "financial_years", "questionnaire",
  "template_id", "match_format", "match_structure", "use_cover_template",
  "author", "student_id", "advisor", "school", "college", "paper_date", "chart_engine", "addons", "methods_off",
] as const;
export function contractFields(draft: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const key of OPTIONAL_CONTRACT_KEYS) {
    const value = draft?.[key];
    if (value !== undefined && value !== null && value !== "") out[key] = value;
  }
  return out;
}

/** 草稿里可有可无的整数：没填就是 undefined（不要用 0 代替，0 也是一个合法选择） */
export function optionalNum(draft: Record<string, unknown>, key: string): number | undefined {
  const raw = draft[key];
  if (raw === null || raw === undefined || raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.round(value) : undefined;
}

/** 全文生成认的学历层次：和服务端 student_profile.THESIS_DEGREE_LEVELS 一致（资料里的“博士”生成不支持，按本科缺省） */
export const DEGREE_LEVELS = ["本科", "硕士", "专科"] as const;
export function supportedLevel(value: unknown): string {
  const text = String(value ?? "").trim();
  return (DEGREE_LEVELS as readonly string[]).includes(text) ? text : "";
}

export function num(draft: Record<string, unknown>, key: string, fallback: number) {
  const value = Number(draft?.[key]);
  return Number.isFinite(value) ? value : fallback;
}

export function errorCode(error: unknown): string {
  const detail = error instanceof ApiError ? (error.detail as { code?: unknown } | null) : null;
  return detail && typeof detail === "object" ? String(detail.code || "") : "";
}
