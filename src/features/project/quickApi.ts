import { api } from "@/lib/api";
import { STAGE_HINTS, STAGE_NAMES } from "@/features/project/stageMeta";
import type { PlanProblem, PlanState, Project } from "@/types";

/** 一键全出（第九十八批 H）的接口：报价、新建、切模式、停下后继续、按新版重做答辩稿 / PPT（backend/quick_chain_routes.py）。 */

export const QUICK_KINDS = ["task_book", "proposal", "draft", "defense_speech", "ppt"] as const;
/** 第九十九批：选了问卷的论文在开题和初稿之间多一步“问卷与数据”（backend/quick_chain.CHAIN_KINDS），结果页按这个顺序列 */
export const CHAIN_ORDER = ["task_book", "proposal", "lit_review", "questionnaire", "draft", "defense_speech", "ppt"] as const;
/** 「论文生成」第 2 步“这一套包括”能选的六格（backend/quick_chain.SELECTABLE_KINDS） */
export const SELECTABLE_KINDS = ["task_book", "proposal", "lit_review", "draft", "defense_speech", "ppt"] as const;

/** 名字、一句话说明都在 features/project/stageMeta.ts（全门户一份）；这里的导出名照旧 */
export const STEP_NAMES = STAGE_NAMES;

export const STEP_HINTS = STAGE_HINTS;

export type QuoteLine = { kind: string; name: string; price_yuan: string; charge: boolean; note: string; running?: boolean };

export type QuickQuote = {
  lines: QuoteLine[];
  total_yuan: string;
  charge: boolean;
  balance_yuan: string;
  enough_balance: boolean;
  shortfall_yuan: string;
  topup: { via: string; href: string; label: string } | null;
  kinds: string[];
  estimate: string;
  word_count_range?: string;
  word_count_min?: number;
  word_count_max?: number;
  template?: { id: string; name: string; school: string } | null;
  forms?: Record<string, { id: string; name: string } | null>;
  /** source = template：篇数照学校模板（上一届成品量出来的 / 规范写明的，第九十八批 F）；default：系统默认 */
  references?: { zh: number; en: number; years: number; source?: "template" | "default" };
  /** 学校模板定的字数档：客户没动过字数时页面先选上它 */
  template_targets?: { word_count_range?: string; word_count_min?: number; word_count_max?: number } | null;
  /** 这一套六格各是需要 / 已有 / 不需要（2026-10-16，老后端没有） */
  stages?: Record<string, PlanState>;
  /** 六格各自的价：切换格子时合计当场能算 */
  catalog?: CatalogItem[];
  /** 选法不成立的逐条说明（有就不能开始） */
  problems?: PlanProblem[];
  /** 学校要不要单独交文献综述 */
  lit_review?: { required: boolean; reason: string };
  /** 初稿按的研究方法（问卷 / 实证开关的当前值、选了不用的方法；2026-11-06，老后端没有） */
  methods?: MethodSelection | null;
  /** 付款那一步的会员提示（2026-12-06）：现在的会员折扣（已打在价里）、不是会员时开卖的会员卡最大全站折扣、哪几格吃折扣 */
  member_offer?: { active_pct: number; offer_pct: number; kinds: string[] };
};

/** 客户在一键全出页上对研究方法的选择：没选过的开关不写（按系统判定）；off 是选了不用的方法 id；
 *  addons 是自己勾的别的加项（如「生成后降 AI 率」，2026-12-05），没勾过不写 */
export type MethodSelection = { questionnaire?: boolean; empirical?: boolean; off: string[]; addons?: string[] };

export type CatalogItem = QuoteLine & { state: PlanState; default: PlanState };

export type QuoteInput = {
  title: string; major: string; school: string; word_count_range: string; stages?: Record<string, PlanState>;
  methods?: MethodSelection;
  /** 写论文卡片参数表（backend/api_models.QuickOrderPrefs）：学历、中外文篇数、自定义大纲；没定的不传 */
  degree_level?: string; chinese_reference_count?: number; english_reference_count?: number; custom_chapters?: string;
};

export function fetchNewQuote(input: QuoteInput): Promise<QuickQuote> {
  return api.post<QuickQuote>("/projects/quick/quote", input);
}

/** 一键全出付费前免费看的大纲（POST /projects/quick/outline）：存在一份向导工作流里，下单时带上 workflow_id，
 *  初稿照这份写（不另规划）。形状和向导的大纲预览一样。 */
/** summary：这一节 / 这一章具体写什么（客户看的一两句）；subsections：第三级小节标题。没扩写出来时都可能为空，只显示标题 */
export type OutlineSection = { title: string; summary?: string; subsections?: string[]; words?: number };
export type OutlineChapter = { title: string; summary?: string; sections?: OutlineSection[] };
export type QuickOutline = {
  workflow_id: string;
  title: string;
  abstract_cn?: string;
  keywords?: string[];
  chapters: OutlineChapter[];
  research_object?: string;
  research_methods?: string[];
  visual_plan?: { figures?: number; tables?: number; suggested_figures?: number; suggested_tables?: number };
  /** 这是这份草稿第几次出的大纲：轮询补上的说明时只认同一次的（换过一版的不往新的上贴） */
  outline_generation?: number;
  /** 章节先回，每节写什么（summary、三级）还在后台补：页面每 3 秒问一次工作流，补上的逐步出现（backend/quick_outline） */
  enriching?: boolean;
};

/** 轮询免费大纲补到哪了（GET /thesis-workflows/{id}）：outline 是存下的那一份，outline_enriching 变 false 就补完了 */
export type OutlineProgress = {
  outline: (Partial<QuickOutline> & { chapters?: OutlineChapter[] }) | null;
  outline_enriching?: boolean;
};

export function fetchOutlineProgress(workflowId: string): Promise<OutlineProgress> {
  return api.get<OutlineProgress>(`/thesis-workflows/${workflowId}`);
}

/** 把后台补上的说明、三级标题贴到页面上这份大纲：按位置对、标题对得上才贴，页面上已经有的不动。没新东西原样返回（不触发重绘） */
export function mergeEnrichment(current: QuickOutline, stored: OutlineProgress["outline"]): QuickOutline {
  const source = stored?.chapters || [];
  let changed = false;
  const chapters = current.chapters.map((chapter, index) => {
    const from = source[index];
    if (!from || from.title !== chapter.title) return chapter;
    let here = false;
    const summary = !chapter.summary?.trim() && from.summary?.trim() ? from.summary : chapter.summary;
    if (summary !== chapter.summary) here = true;
    const sections = (chapter.sections || []).map((section, sectionIndex) => {
      const other = from.sections?.[sectionIndex];
      if (!other || other.title !== section.title) return section;
      let merged = section;
      if (!section.summary?.trim() && other.summary?.trim()) merged = { ...merged, summary: other.summary };
      if (!section.subsections?.length && other.subsections?.length) merged = { ...merged, subsections: other.subsections };
      if (merged !== section) here = true;
      return merged;
    });
    if (!here) return chapter;
    changed = true;
    return { ...chapter, summary, sections };
  });
  return changed ? { ...current, chapters } : current;
}

/** 大纲有多少章、节、小节，有没有“写什么”的说明（第 2 步的计数行与“只看标题”开关用） */
export function outlineCounts(outline: QuickOutline) {
  const sections = outline.chapters.flatMap((chapter) => chapter.sections || []);
  return {
    chapters: outline.chapters.length,
    sections: sections.length,
    subsections: sections.reduce((sum, section) => sum + (section.subsections?.filter(Boolean).length || 0), 0),
    detailed: outline.chapters.some((chapter) => chapter.summary?.trim()) || sections.some((section) => section.summary?.trim() || section.subsections?.length),
  };
}

export function fetchQuickOutline(input: QuoteInput & { workflow_id?: string; regenerate?: boolean }): Promise<QuickOutline> {
  return api.post<QuickOutline>("/projects/quick/outline", input);
}

export function createQuickProject(input: QuoteInput & { expected_total_yuan?: string; request_id: string; workflow_id?: string }): Promise<Project> {
  return api.post<Project>("/projects", { mode: "quick", ...input });
}

export function fetchRemainingQuote(projectId: string): Promise<QuickQuote> {
  return api.get<QuickQuote>(`/projects/${projectId}/quick/quote`);
}

export function switchMode(projectId: string, mode: "pro" | "quick", expectedTotal?: string): Promise<Project> {
  return api.post<Project>(`/projects/${projectId}/mode`, expectedTotal !== undefined ? { mode, expected_total_yuan: expectedTotal } : { mode });
}

export function resumeQuick(projectId: string, body: { expected_price_yuan?: string; action?: string } = {}): Promise<Project> {
  return api.post<Project>(`/projects/${projectId}/quick/resume`, body);
}

export function fetchRedoQuote(projectId: string): Promise<QuickQuote> {
  return api.get<QuickQuote>(`/projects/${projectId}/quick/redo`);
}

export function redoDownstream(projectId: string, kinds: string[], expectedTotal?: string): Promise<Project> {
  return api.post<Project>(`/projects/${projectId}/quick/redo`, expectedTotal !== undefined ? { kinds, expected_total_yuan: expectedTotal } : { kinds });
}

/** 这一次点击的请求号：同一个号重试回同一篇，不重复建 */
export function newRequestId(): string {
  try {
    return `q-${crypto.randomUUID()}`;
  } catch {
    return `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

/** 金额：去掉多余的零（¥236.00 → ¥236） */
export function yuanLabel(value: string | number | null | undefined): string {
  const number = Number(value || 0);
  return `¥${Number.isInteger(number) ? number.toFixed(0) : number.toFixed(2)}`;
}
