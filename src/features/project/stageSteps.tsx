import type { QuestionnaireSummary, Stage, StageStatus } from "@/types";
import type { StepItem } from "@/components/ui/step-track";
import { stageTone } from "@/lib/tones";
import { STATUS_TEXT as QUESTIONNAIRE_STATUS } from "@/features/questionnaire/questionnaireApi";
import { isUploadable, uploadedDeliverable } from "@/features/project/StageUpload";

/** 论文单元页（pages/ProjectDetailPage.tsx）的进度条：六个环节 → 步骤格、问卷那一格、默认看哪一环。 */

const STATUS_LABEL: Record<StageStatus, string> = {
  not_started: "未开始",
  in_progress: "进行中",
  done: "已完成",
  error: "失败",
  skipped: "不需要",
};

export function stageSteps(stages: Stage[]): StepItem[] {
  // 客户说“我从初稿开始”，任务书、开题报告就不该再占着一格
  return stages
    .filter((stage) => stage.status !== "skipped")
    .map((stage) => {
      const uploaded = Boolean(uploadedDeliverable(stage.deliverables));
      // 客户说“已有”、还没做出 / 传上来：虚线圈（2026-10-16 已有 / 需要 / 不需要）
      const have = stage.plan === "have" && (stage.status === "not_started" || stage.status === "error");
      const state: StepItem["state"] =
        stage.status === "done" ? (uploaded ? "uploaded" : "done")
          : stage.status === "in_progress" ? "running"
            : have ? "have"
              : stage.status === "error" ? "error"
                : !stage.available && !isUploadable(stage.kind) ? "locked" : "todo";
      // 自动生成没开放但能上传的环节，对客户来说不是"即将开放"，是"可上传"
      const status = uploaded
        ? "已上传"
        : have
          ? (stage.awaiting_upload ? "已有 · 待上传" : "已有")
          : stage.available
            ? STATUS_LABEL[stage.status]
            : isUploadable(stage.kind)
              ? `${STATUS_LABEL[stage.status]} · 可上传`
              : "即将上线";
      return {
        key: stage.kind,
        label: stage.name,
        state,
        tone: stageTone(stage.kind),
        status: stage.upstream_update?.stale ? `${status} · 前面的文件改过了` : stage.title_change ? `${status} · 题目改过了`
          : stage.settings_change?.length ? `${status} · ${stage.settings_change.map((change) => change.label).join("、")}改过了` : status,
        marker: stage.upstream_update?.stale ? (
          <span className="relative flex size-2.5" title="前面的文件改过了">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-warning opacity-60 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2.5 rounded-full bg-warning ring-2 ring-background" />
          </span>
        ) : undefined,
      };
    });
}

/** 第九十九批：做问卷的论文，开题之后、初稿之前多一格“问卷与数据”（不是交付环节，状态来自 project.questionnaire） */
export const QUESTIONNAIRE_STEP = "questionnaire";

export function withQuestionnaireStep(steps: StepItem[], questionnaire: QuestionnaireSummary | null | undefined): StepItem[] {
  if (!questionnaire?.enabled) return steps;
  const state: StepItem["state"] = questionnaire.status === "ready" || questionnaire.status === "plan" ? "done"
    : questionnaire.design_status === "generating" ? "running" : "todo";
  const item: StepItem = { key: QUESTIONNAIRE_STEP, label: "问卷与数据", state, status: QUESTIONNAIRE_STATUS[questionnaire.status], tone: stageTone(QUESTIONNAIRE_STEP) };
  const at = steps.findIndex((step) => step.key === "draft");
  return at >= 0 ? [...steps.slice(0, at), item, ...steps.slice(at)] : [...steps, item];
}

/** 客户没点进度条时，下面的面板默认摆哪一环。
 *  以前是"第一个没完成的环节"：一环刚做完就跳到下一环，客户还没点下载页面就换了（2026-09-24 投诉）。 */
export function defaultStageKind(visible: Stage[]): string | undefined {
  // 有环节在跑，就看它的进度
  const running = visible.find((item) => item.status === "in_progress");
  if (running) return running.kind;
  // 按进度条从后往前找：系统做完的一环、后面那一环还没动过，就停在做完的这一环，下载按钮就在眼前。
  // 不按完成时间比先后：初稿的完成时间以前一直是空的，按时间比就把刚做完的初稿认成了更早的开题，带去了修改稿。
  // 客户自己上传顶上的环节不算——文件本来就在他手上，该往下走。
  for (let index = visible.length - 2; index >= 0; index -= 1) {
    const item = visible[index];
    if (item.status === "done" && !uploadedDeliverable(item.deliverables) && visible[index + 1].status === "not_started") {
      return item.kind;
    }
  }
  // 其余照旧：第一个还没完成的可见环节；全完成了就停在最后一个
  return (visible.find((item) => item.status !== "done") ?? visible[visible.length - 1])?.kind;
}
