import { BookOpen, ClipboardList, FileText, ListChecks, Mic, Presentation, ScrollText } from "lucide-react";

import type { TopicCandidate } from "@/features/tools/topicAdjust";
import { type CatalogItem, QUICK_KINDS, SELECTABLE_KINDS } from "@/features/project/quickApi";
import { STAGE_NAMES, STAGE_TAGS } from "@/features/project/stageMeta";
import type { PlanState } from "@/types";

/** 写论文页（features/start）普通版共用的常量与选择计算：篇幅五档、步骤名、这一套包括的几格。 */

// 篇幅：胶囊上显示短的，展开后五档
const unit = (short: string, long: string) => (
  <span className="whitespace-nowrap">
    <span className="sm:hidden">{short}</span>
    <span className="hidden sm:inline">{long}</span>
  </span>
);
export const RANGES: { value: string; label: React.ReactNode; title: string; short: string }[] = [
  { value: "5-8", label: <>5–8 {unit("千", "千字")}</>, title: "5000–8000 字", short: "5–8 千字" },
  { value: "8-10", label: <>8–10 {unit("千", "千字")}</>, title: "8000–10000 字", short: "8–10 千字" },
  { value: "10-15", label: <>1–1.5 {unit("万", "万字")}</>, title: "10000–15000 字", short: "1–1.5 万字" },
  { value: "15-20", label: <>1.5–2 {unit("万", "万字")}</>, title: "15000–20000 字", short: "1.5–2 万字" },
  { value: "20-30", label: <>2–3 {unit("万", "万字")}</>, title: "20000–30000 字", short: "2–3 万字" },
];
export const rangeShort = (value: string) => RANGES.find((item) => item.value === value)?.short ?? "";

export const STEPS = ["题目与要求", "确认并付款"];

/** 这一套里每一样是什么（图标 + 一句）；按报价里实际有的几环排，选了问卷的多一格 */
export const INCLUDES: Record<string, { icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; sub: string }> = {
  task_book: { icon: ScrollText, sub: STAGE_TAGS.task_book },
  proposal: { icon: ClipboardList, sub: STAGE_TAGS.proposal },
  lit_review: { icon: BookOpen, sub: STAGE_TAGS.lit_review },
  questionnaire: { icon: ListChecks, sub: "出问卷、接数据" },
  draft: { icon: FileText, sub: "" },
  defense_speech: { icon: Mic, sub: "陈述与问答" },
  ppt: { icon: Presentation, sub: "演示文稿" },
};
export const INCLUDE_NAMES = STAGE_NAMES;

export type Selection = Record<string, PlanState>;

/** 没报价时的默认这一套（和服务端 quick_chain.QUICK_KINDS 一样；文献综述等报价回来按学校定） */
export function defaultSelection(): Selection {
  return Object.fromEntries(SELECTABLE_KINDS.map((kind) => [kind, (QUICK_KINDS as readonly string[]).includes(kind) ? "need" : "skip"]));
}

/** 和服务端 projects.plan_problems 同一套规矩，只看一键全出的六格 */
export function selectionProblem(selection: Selection): string {
  if (!SELECTABLE_KINDS.some((kind) => selection[kind] === "need")) return "至少选一样要系统帮你做的";
  const wanted = ["defense_speech", "ppt"].filter((kind) => selection[kind] === "need");
  if (wanted.length && !["have", "need"].includes(selection.draft)) {
    return `${wanted.map((kind) => INCLUDE_NAMES[kind]).join("、")}要读论文正文：初稿选“需要”，或者选“已有”、建好后传你的全文`;
  }
  return "";
}

/** 合计：按报价里六格各自的价当场算（服务端确认前再报一次价，一分不差才扣） */
export function selectionTotal(catalog: CatalogItem[] | undefined, selection: Selection): { total: number; charge: boolean } {
  let total = 0;
  let charge = false;
  for (const item of catalog ?? []) {
    if (selection[item.kind] === "need" && item.charge) {
      total += Number(item.price_yuan || 0);
      charge = true;
    }
  }
  return { total: Math.round(total * 100) / 100, charge };
}

export type Topic = TopicCandidate;
