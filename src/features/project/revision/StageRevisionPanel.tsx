import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api";
import type { Project, Stage } from "@/types";
import { RevisionStudio, type ResultView } from "./RevisionStudio";
import { revisionPath, stageWord, versionName } from "./shared";
import type { Round, StageRevisionView } from "./types";

/** 任务书 / 开题报告 / 答辩稿 / 答辩 PPT 的"修改"入口：环节卡片上一个文字动作，点了在卡片里展开同一个修改面板。
 *
 *  数据走 /stages/{kind}/revisions：这一环当前的一轮（待确认 / 进行中 / 没改成 / 刚改完，含报告）+ 各版。
 *  这一轮改完就是这一环的新一版（设为当前版，旧版都留着，在版本抽屉里能下载、设回当前版）。
 *
 *  做成 hook：入口（"按老师意见修改"文字链接、"上一轮改了什么"）和面板本身放在卡片的不同位置，
 *  由卡片自己摆；active 为假时（环节在生成、不是短文档）不拉数据、面板收起，和以前"不渲染"一样。 */
export function useStageRevision({
  project,
  stage,
  focusVersionId,
  active,
}: {
  project: Project;
  stage: Stage;
  /** 时间线上点了这一环某一版：是这一轮改出来的那一版就直接打开它的结果 */
  focusVersionId?: { id: string; nonce: number } | null;
  active: boolean;
}) {
  const client = useQueryClient();
  const key = ["stage-revisions", project.id, stage.kind] as const;
  const view = useQuery({
    queryKey: key,
    queryFn: () => api.get<StageRevisionView>(revisionPath(project.id, stage.kind)),
    enabled: active && (stage.versions?.count ?? 0) > 0,
    refetchInterval: (query) => (query.state.data?.round?.status === "in_progress" ? 2500 : false),
  });
  const [open, setOpen] = useState(false);
  const [resultId, setResultId] = useState<string | null>(null);

  // 环节开始重新生成（或换成不能改的环节）：面板收起，回来时从头开始，和以前卸载重来一样
  useEffect(() => {
    if (active) return;
    setOpen(false);
    setResultId(null);
  }, [active]);

  const round = view.data?.round ?? null;
  const pending = round && round.status !== "done" ? round : null;
  const done = round && round.status === "done" ? round : null;
  const versions = view.data?.versions ?? stage.versions;
  const current = versions?.current ?? null;
  const studioOpen = active && (open || Boolean(pending) || Boolean(resultId));
  const word = stageWord(stage.kind);

  useEffect(() => {
    if (!active || !focusVersionId?.id || !done || done.result_version_id !== focusVersionId.id) return;
    setResultId(done.id);
    setOpen(true);
  }, [active, focusVersionId?.id, focusVersionId?.nonce, done]);

  const refresh = () => {
    client.invalidateQueries({ queryKey: key });
    client.invalidateQueries({ queryKey: ["project", project.id] });
    client.invalidateQueries({ queryKey: ["timeline", project.id] });
  };

  const resultFor = (roundId: string): ResultView | null => {
    if (!done || done.id !== roundId) return null;
    const newVersion = done.result_version ?? done.version;
    const newLabel = versionName(stage.kind, newVersion);
    const oldLabel = versionName(stage.kind, done.base?.version);
    const resultVersion = versions?.items.find((item) => item.id === done.result_version_id);
    const baseVersion = versions?.items.find((item) => item.id === done.base?.version_id);
    const ext = stage.kind === "ppt" ? ".pptx" : ".docx";
    return {
      round: { ...done, version: newVersion },
      newLabel,
      oldLabel,
      isFinal: Boolean(resultVersion?.final),
      finalizePath: done.result_version_id ? `/projects/${project.id}/stages/${stage.kind}/versions/${done.result_version_id}/final` : null,
      downloads: [
        ...(resultVersion?.download ? [{ key: "new", label: `下载新版（${versionName(stage.kind, newVersion, true)}）`, path: resultVersion.download, filename: `${newLabel}${ext}` }] : []),
        ...(baseVersion?.download ? [{ key: "old", label: `下载旧版（${versionName(stage.kind, done.base?.version, true)}）`, path: baseVersion.download, filename: `${oldLabel}${ext}` }] : []),
      ],
    };
  };

  const available = active && Boolean(versions && versions.count > 0);
  // 只能在原文件上改（任务书 / 开题 / 答辩稿要 Word，PPT 要 .pptx）：当前版是上传的 PDF 时入口灰着、说清楚换什么文件，
  // 不让客户交了意见才被拒（2026-10-04 对账审计 P0-3）。读不出格式的照旧放行，服务端还会再拦
  const wantedExt = stage.kind === "ppt" ? "pptx" : "docx";
  const currentExt = current?.has_file ? (current.file_ext || "") : "";
  const formatProblem = currentExt && currentExt !== wantedExt
    ? `这一版是 ${currentExt === "pdf" ? "PDF" : currentExt.toUpperCase()}，没法直接按意见改；请上传 ${stage.kind === "ppt" ? "PPT 版（.pptx）" : "Word 版（.docx）"}再开始`
    : "";
  const info = `把老师的意见（打字、聊天截图、批注过的 Word）交上来，系统列出修改清单给你确认，再在当前的${word}${current ? `（${versionName(stage.kind, current.version, true)}）` : ""}上改出新的一版；${stage.kind === "ppt" ? "只改点到的那几页，其余页原样不动" : "学校表单按栏改，老师栏不动"}，旧版一直保留。`;

  const studio = available && studioOpen ? (
    <div
      className="border-t border-border/60 pt-5 animate-in fade-in slide-in-from-top-1 duration-200 motion-reduce:animate-none"
      data-testid="stage-revision"
      data-kind={stage.kind}
    >
      <RevisionStudio
        project={project}
        stage={stage}
        pending={pending}
        resultFor={resultFor}
        baseLabel={versionName(stage.kind, current?.version)}
        setPending={(next: Round | null) =>
          client.setQueryData<StageRevisionView>(key, (old) => (old ? { ...old, round: next } : old))}
        refresh={refresh}
        resultId={resultId}
        onResultChange={setResultId}
        onClose={() => {
          setOpen(false);
          setResultId(null);
        }}
      />
    </div>
  ) : null;

  return {
    /** 这一环能按意见修改（有版本、不在生成） */
    available,
    studioOpen,
    /** 这一环正在生成时、当前版不是可改的原文件时入口灰着（为什么写在 info 里） */
    disabled: stage.status === "in_progress" || Boolean(formatProblem),
    word,
    info: formatProblem || info,
    /** 上一轮改完的那一版叫什么（"第 3 版"）；没有就是空串 */
    lastLabel: done ? versionName(stage.kind, done.result_version ?? done.version, true) : "",
    openStudio: () => setOpen(true),
    openLastResult: () => {
      if (!done) return;
      setResultId(done.id);
      setOpen(true);
    },
    studio,
  };
}
