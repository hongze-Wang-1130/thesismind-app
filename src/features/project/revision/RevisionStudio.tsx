import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { InfoTip } from "@/components/ui/infotip";
import { TextButton } from "@/components/ui/text-button";
import type { Project, Stage } from "@/types";
import { FeedbackComposer } from "./FeedbackComposer";
import { RevisionResult, type ResultDownload } from "./RevisionResult";
import { RevisionRunning } from "./RevisionRunning";
import { UnderstandingReview } from "./UnderstandingReview";
import { isThesisLine } from "./shared";
import type { Round } from "./types";

/** 修改面板：一轮修改的四步，按后端这一轮的状态切换——
 *
 *    交意见（FeedbackComposer）→ 确认清单（UnderstandingReview）→ 修改中（RevisionRunning）→ 看结果（RevisionResult）
 *
 *  按环节通用：接口前缀、版本叫法从 stage 取（shared.ts），这一轮的数据由外面按环节取好传进来——
 *  初稿线（RevisionPanel，/revisions）和四种短文档（StageRevisionPanel，/stages/{kind}/revisions）共用这一个面板。
 *  状态以后端为准，刷新页面、换设备回来都接得上。
 *
 *  确认清单这一步有「上一步」（步骤上的「交意见」也点得回去，2026-10-06）：回到交意见，上一次交的那段文字带回来改；
 *  这一轮先留着不放弃——改好重新识别会换掉这份清单（服务端把待确认的那一轮覆盖成新的），点「回到确认清单」原样回去。
 *  上次放进来的文件在服务端，回不到浏览器里：要用的话重新放进来。 */

type Phase = "compose" | "review" | "running" | "result";

const STEPS: { key: Phase; label: string }[] = [
  { key: "compose", label: "交意见" },
  { key: "review", label: "确认清单" },
  { key: "running", label: "修改中" },
  { key: "result", label: "看结果" },
];

export type ResultView = {
  round: Round;
  /** 新版、旧版的叫法（"第 2 版修改稿""任务书第 3 版"） */
  newLabel: string;
  oldLabel: string;
  downloads: ResultDownload[];
  /** 标定稿：初稿线 /revisions/{id}/finalize，短文档 /stages/{kind}/versions/{id}/final；没有新版就是 null */
  finalizePath: string | null;
  isFinal: boolean;
};

export function RevisionStudio({
  project,
  stage,
  pending,
  resultFor,
  baseLabel,
  setPending,
  refresh,
  resultId,
  onResultChange,
  onClose,
}: {
  project: Project;
  stage: Stage;
  /** 这一轮：待确认 / 进行中 / 没改成（error）；没有就是 null */
  pending: Round | null;
  /** 某一轮改完的结果（报告 + 下载 + 定稿）；这一轮还没改完或找不到就是 null */
  resultFor: (roundId: string) => ResultView | null;
  /** 这一轮在哪一版上改（当前版） */
  baseLabel: string;
  /** 先把界面切过去（接口返回之前），外面按自己的缓存形状写 */
  setPending: (round: Round | null) => void;
  refresh: () => void;
  /** 要看哪一轮的改稿报告（刚改完、版本线上点开、时间线跳过来） */
  resultId: string | null;
  onResultChange: (id: string | null) => void;
  onClose?: () => void;
}) {
  const client = useQueryClient();
  const [reviewNonce, setReviewNonce] = useState(0);
  // 整轮没改完（status=error）的那一轮：学生点了“照这份清单再试一次”就回到确认清单（短文档的后端认没改完的一轮改清单再开始；
  // 初稿线不认，照旧重新交意见）
  const [retryId, setRetryId] = useState<string | null>(null);
  const canRetryList = !isThesisLine(stage.kind);
  const watching = useRef<string | null>(null);

  // 正看着的这一轮在后台改完了：自动翻到结果页（新旧对照）
  const doneView = watching.current && (!pending || pending.id !== watching.current) ? resultFor(watching.current) : null;
  useEffect(() => {
    if (pending?.status === "in_progress") {
      watching.current = pending.id;
      return;
    }
    if (watching.current && doneView) {
      watching.current = null;
      onResultChange(doneView.round.id);
      client.invalidateQueries({ queryKey: ["project", project.id] });
      client.invalidateQueries({ queryKey: ["timeline", project.id] });
    }
  }, [pending, doneView, onResultChange, client, project.id]);

  const result = resultId ? resultFor(resultId) : null;
  const retrying = Boolean(canRetryList && pending?.status === "error" && retryId === pending.id);
  const phase: Phase =
    pending?.status === "in_progress" ? "running"
      : pending?.status === "not_started" || retrying ? "review"
        : result ? "result" : "compose";
  // 从确认清单「上一步」回到交意见：记着是哪一轮（换了一轮、开始改了就自然不算）
  const [revisit, setRevisit] = useState<string | null>(null);
  const revisiting = phase === "review" && Boolean(pending) && revisit === pending?.id;
  const shown: Phase = revisiting ? "compose" : phase;
  const stepIndex = STEPS.findIndex((step) => step.key === shown);
  const backToCompose = pending && phase === "review" && !revisiting ? () => setRevisit(pending.id) : undefined;
  const previousFiles = revisiting ? (pending?.feedback?.attachments ?? []).map((file) => file.filename).filter(Boolean) : [];
  // 新开的一轮（带进来的、重新交的意见）：先把界面切到确认清单
  const showRound = (round: Round) => {
    setRevisit(null);
    setPending(round);
    setRetryId(null);
    setReviewNonce((n) => n + 1);
    onResultChange(null);
    refresh();
  };

  return (
    <div className="space-y-5" data-testid="revision-studio" data-phase={shown} data-stage={stage.kind}>
      {/* 走到第几步：一行面包屑，当前这一步加深，别的淡着 */}
      <div className="flex items-center gap-2">
        <ol className="flex flex-1 flex-wrap items-center gap-x-1.5 gap-y-1 text-body-sm" aria-label="修改的步骤">
          {STEPS.map((step, index) => (
            <li key={step.key} className="flex items-center gap-1.5" aria-current={index === stepIndex ? "step" : undefined}>
              {index > 0 && <span aria-hidden className="text-muted-foreground/40">›</span>}
              {step.key === "compose" && backToCompose ? (
                // 做过的那一步点得回去：和「上一步」一样
                <button
                  type="button"
                  onClick={backToCompose}
                  className="rounded-sm text-muted-foreground underline-offset-4 outline-none transition-colors duration-300 hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {step.label}
                </button>
              ) : (
                <span
                  className={cn(
                    "transition-colors duration-300",
                    index === stepIndex ? "font-medium text-foreground" : index < stepIndex ? "text-muted-foreground" : "text-muted-foreground/60",
                  )}
                >
                  {step.label}
                </span>
              )}
            </li>
          ))}
        </ol>
        {onClose && shown !== "running" && shown !== "review" && !revisiting && (
          <button type="button" aria-label="收起修改面板" onClick={onClose} className="rounded-full p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">
            <X className="size-4" />
          </button>
        )}
      </div>

      {/* 每一步换场：淡入 + 轻轻上移 */}
      <div key={`${shown}-${revisiting ? `again-${pending?.id}` : phase === "review" ? `${pending?.id}-${reviewNonce}` : phase === "result" ? resultId : ""}`}
        className="animate-in fade-in slide-in-from-bottom-2 duration-300 motion-reduce:animate-none">
        {phase === "running" && pending && <RevisionRunning round={pending} stageKind={stage.kind} />}

        {shown === "review" && pending && (
          <UnderstandingReview
            projectId={project.id}
            stageKind={stage.kind}
            round={pending}
            onBack={backToCompose}
            onStarted={() => {
              // 服务端还没报进度：给 0（进度条走不定态），不在前端先垫一个 1%
              setPending({ ...pending, status: "in_progress", message: "已排队，正在读取当前版…", progress: 0 });
              setRetryId(null);
              watching.current = pending.id;
              refresh();
            }}
            onDiscarded={() => {
              setPending(null);
              setRetryId(null);
              refresh();
            }}
          />
        )}

        {phase === "result" && result && (
          <RevisionResult
            projectId={project.id}
            stageKind={stage.kind}
            view={result}
            onRevise={() => onResultChange(null)}
            onChanged={refresh}
            onCarried={canRetryList ? showRound : undefined}
          />
        )}

        {shown === "compose" && (
          <div className="space-y-3">
            {revisiting && (
              <p className="rounded-xl bg-muted/60 px-4 py-3 text-body-sm leading-6 text-muted-foreground">
                {previousFiles.length > 0
                  ? `改好意见再点「识别成修改清单」，会换掉现在这份清单。上次放进来的文件（${previousFiles.join("、")}）要用的话请重新放进来。`
                  : "改好意见再点「识别成修改清单」，会换掉现在这份清单。"}
              </p>
            )}
            {!revisiting && pending?.status === "error" && (
              <div className="space-y-2 rounded-xl bg-destructive/5 px-4 py-3 text-sm ring-1 ring-destructive/30">
                <p className="flex items-center gap-2">
                  <AlertTriangle className="size-4 shrink-0 text-destructive" />
                  <span className="min-w-0 flex-1 text-destructive">{pending.message || "上一轮没有改完"}</span>
                  <InfoTip text={canRetryList && (pending.understanding ?? []).length > 0
                    ? "可以照上一轮的清单改一改再开始，也可以在下面重新交一次意见；已经改好的版本不受影响。"
                    : "重新提交一次意见，就在这一轮上重来；已经改好的版本不受影响。"} />
                </p>
                {canRetryList && (pending.understanding ?? []).length > 0 && (
                  <TextButton tone="default" className="pl-6" onClick={() => setRetryId(pending.id)} data-testid="retry-round">
                    {`照这份清单再试一次（${(pending.understanding ?? []).length} 条）`}
                  </TextButton>
                )}
              </div>
            )}
            <FeedbackComposer
              key={revisiting ? `again-${pending?.id}` : "new"}
              projectId={project.id}
              stage={stage}
              baseLabel={baseLabel}
              initialText={revisiting ? pending?.feedback?.text ?? "" : undefined}
              allowUpload={!revisiting}
              extra={revisiting ? <TextButton onClick={() => setRevisit(null)}>回到确认清单</TextButton> : undefined}
              onSubmitted={showRound}
            />
          </div>
        )}
      </div>
    </div>
  );
}
