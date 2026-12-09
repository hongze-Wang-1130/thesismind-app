import { STAGE_NAMES } from "@/features/project/stageMeta";
import type { DocVersion, Project, Stage } from "@/types";

/** 整屏工作台右栏「论文」页签里能看的几份（双入口第 3 期）。数据全从论文详情（GET /projects/{id}）来：
 *  - draft：初稿线（初稿 + 各版修改稿）的当前版——“论文正文”；
 *  - outline：初稿还没写出来、向导里已经有大纲时看大纲；
 *  - 任务书 / 开题报告 / 文献综述 / 答辩稿 / 答辩 PPT：各自的当前版。
 *  每份带全部版本（新的在前），在线打开走 chat/open/stage/<哪一步>?v=<版号>（短文档是版本号，初稿线是从 1 数的第几份）。 */

export const SHORT_DOCS = ["task_book", "proposal", "lit_review", "defense_speech", "ppt"] as const;

export type PaperDoc = {
  key: string;
  label: string;
  stage: Stage | null;
  versions: DocVersion[];
  current: DocVersion | null;
  /** 大纲：向导编号 */
  workflowId?: string;
};

function stageOf(project: Project, kind: string): Stage | null {
  return project.stages.find((stage) => stage.kind === kind) ?? null;
}

export function paperDocs(project: Project): PaperDoc[] {
  const out: PaperDoc[] = [];
  const draft = stageOf(project, "draft");
  const line = draft?.versions;
  if (line && line.count > 0) {
    out.push({ key: "draft", label: "论文正文", stage: draft, versions: line.items, current: line.current ?? line.items[0] ?? null });
  } else {
    const workflowId = draft?.deliverables.find((item) => item.workflow_id)?.workflow_id;
    if (workflowId) out.push({ key: "outline", label: "大纲", stage: draft, versions: [], current: null, workflowId });
  }
  for (const kind of SHORT_DOCS) {
    const stage = stageOf(project, kind);
    const versions = stage?.versions;
    if (!stage || !versions || versions.count <= 0) continue;
    out.push({ key: kind, label: stage.name || STAGE_NAMES[kind] || kind, stage, versions: versions.items,
               current: versions.current ?? versions.items[0] ?? null });
  }
  return out;
}

/** 默认看哪一份：有正文看正文，没有看大纲，再没有看最近动过的那一份。 */
export function defaultDoc(docs: PaperDoc[]): PaperDoc | null {
  if (!docs.length) return null;
  const main = docs.find((doc) => doc.key === "draft" || doc.key === "outline");
  if (main) return main;
  return [...docs].sort((a, b) => String(b.current?.created_at ?? "").localeCompare(String(a.current?.created_at ?? "")))[0];
}

/** 在线打开时这一版的版号（chat/open/stage 的 v）。 */
export function openVersion(doc: PaperDoc, version: DocVersion): number {
  if (doc.key !== "draft") return version.version;
  const index = doc.versions.findIndex((item) => item.id === version.id);
  return doc.versions.length - index;
}

/** 这一版文件的地址（预览、下载）：短文档 versions/<id>/file，初稿线 revisions/<id>/file。 */
export function versionFile(projectId: string, doc: PaperDoc, version: DocVersion): string {
  return doc.key === "draft" ? `/projects/${projectId}/revisions/${version.id}/file` : `/projects/${projectId}/versions/${version.id}/file`;
}

export function versionExt(version: DocVersion): string {
  const ext = (version.file_ext || (version.filename.split(".").pop() ?? "")).toLowerCase();
  return ext || "docx";
}

export function versionLabel(doc: PaperDoc, version: DocVersion): string {
  if (doc.key === "draft") return version.title || (version.version === 0 ? "初稿" : `第 ${version.version} 版修改稿`);
  return `第 ${version.version} 版`;
}

/** 有没有哪一步正在生成：工作台顶上的后台任务条（方案 3.3）。初稿写到哪一章沿用步骤页的进度文案（交付记录的 message）。 */
export function runningStages(project: Project): { kind: string; name: string; message: string }[] {
  return project.stages
    .filter((stage) => stage.status === "in_progress" || stage.deliverables.some((item) => item.status === "in_progress"))
    .map((stage) => {
      const live = stage.deliverables.find((item) => item.status === "in_progress");
      const message = stage.kind === "draft" || stage.kind === "revision" ? String(live?.message ?? "").trim() : "";
      return { kind: stage.kind, name: stage.name || STAGE_NAMES[stage.kind] || stage.kind, message };
    });
}
