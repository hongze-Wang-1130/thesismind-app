import type { Project } from "@/types";

/** 这篇论文是哪一版、在哪一页做（2026-12-06 去掉「工作台 | 步骤」切换）。
 *
 *  - 高级版：只有三栏工作台（/projects/<编号>/chat）。步骤页的地址（含 ?stage=、?view= 之类的老链接）一律转到工作台，
 *    步骤状态与进度、要做的步骤、一键补全、修改记录、学校专业、问卷、删除都在工作台里。
 *  - 普通版：只有步骤页（/projects/<编号>，一键全出的是结果页），上面有「升级到高级版」；开通后自动进工作台。
 *  哪一版和「我的论文」的版本筛选同一个口径（backend/projects._advanced_ids，论文详情的 edition）：开通过、或在工作台里一键补全过的
 *  是高级版（补全后 mode=quick 也是）；分步论文现在能用高级版的（还没定价）是高级版；直接一键全出的是普通版。还要这个站点有工作台
 *  （chat_route、chat_workbench，代理名下的客户要这家代理开了高级版）。一键全出的论文升级 = 改成逐步做（没开通的先开通）。后台把工作台关了（chat_workbench=false）是回退：整屏只有对话一栏，步骤页照旧，两边用文字链接互通。 */

/** 这篇论文有没有整屏页（/projects/<编号>/chat）：只听服务端（后台「论文生成 → 对话整屏页」的开关；代理名下的客户要这家代理开了
 *  分站开始框的“高级版”，projects.chat_entry_open_for）。 */
export function chatRouteOpen(project: Pick<Project, "chat_route"> | null | undefined): boolean {
  return Boolean(project?.chat_route);
}

/** 这个站点给不给这篇论文三栏工作台（开没开通另说）。 */
export function workbenchOffered(project: Pick<Project, "chat_route" | "chat_workbench"> | null | undefined): boolean {
  return Boolean(project?.chat_route && project?.chat_workbench);
}

/** 高级版论文：有工作台、这篇是高级版。哪一版听服务端的 ``edition``（不看生成方式：高级版论文点了「一键补全剩下的」，mode 变成
 *  quick，仍是高级版、留在工作台，2026-12-07）。分步做、能用高级版的也算（和服务端同口径；刚开通完、详情还没重拉时
 *  edition 还是旧值，靠这一条直接进工作台；老后端没有 edition 字段时也只看这一条）。 */
export function isAdvancedProject(
  project: Pick<Project, "chat_route" | "chat_workbench" | "advanced" | "mode" | "edition"> | null | undefined,
): boolean {
  if (!workbenchOffered(project)) return false;
  if (project?.edition === "advanced") return true;
  return project?.mode !== "quick" && project?.advanced?.open !== false;
}

export function chatPath(projectId: string): string {
  return `/projects/${projectId}/chat`;
}
