import type { MethodSelection, QuickOutline } from "@/features/project/quickApi";
import type { Selection } from "@/features/draft/quick/quickShared";
import type { WritePrefs } from "@/features/start/writeParams";

/** 一键全出没提交的输入存在本机（刷新不丢）。 */

/** 一键全出第 1、2 步填的东西存在这个标签页里（sessionStorage）：刷新、不小心点了别处再回来，题目、专业、选的几格、免费出的那份
 *  大纲都还在，不用再出一次（免费大纲每天有次数；2026-10-29 体检 A11：以前刷新回到空白的第 1 步）。建好论文就清掉 */
const QUICK_DRAFT_KEY = "quick-new-draft-v1";
type QuickDraft = {
  title: string; major: string; majorTouched: boolean; school: string; range: string; rangeTouched: boolean;
  selection: Selection; selectionTouched: boolean; outline: QuickOutline | null; outlineFor: string;
  /** 客户在第 2 步对研究方法的选择（2026-11-06）；没动过是 null，按系统判定 */
  methodChoice?: MethodSelection | null;
  /** 写论文卡片参数表上定的学历、文献篇数、自定义大纲（2026-12-05） */
  prefs?: WritePrefs;
  /** 写论文页高级版的“补充要求”（2026-12-06：两版共用一份草稿，切换不丢） */
  chatText?: string;
};

export function readQuickDraft(): Partial<QuickDraft> {
  try {
    const raw = window.sessionStorage.getItem(QUICK_DRAFT_KEY);
    const value = raw ? JSON.parse(raw) : null;
    return value && typeof value === "object" ? value as Partial<QuickDraft> : {};
  } catch {
    return {};
  }
}

export function writeQuickDraft(value: QuickDraft | null) {
  try {
    if (value) window.sessionStorage.setItem(QUICK_DRAFT_KEY, JSON.stringify(value));
    else window.sessionStorage.removeItem(QUICK_DRAFT_KEY);
  } catch {
    /* 存不了就不存：只是刷新后不能接着填 */
  }
}

/** 开始框（首页、新建论文第 0 步）选了“按步骤生成”：把题目、专业、学校、篇幅并进这份草稿，一键全出接着用（已出的大纲留着，
 *  题目改了再出时会按签名判成要重出） */
export function patchQuickDraft(value: Partial<QuickDraft>) {
  try {
    window.sessionStorage.setItem(QUICK_DRAFT_KEY, JSON.stringify({ ...readQuickDraft(), ...value }));
  } catch {
    /* 存不了：一键全出那边按空白开始 */
  }
}
