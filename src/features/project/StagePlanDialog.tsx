import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Check, ClipboardList, FileText, LayoutList, Mic, PenLine, Presentation, ScrollText } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Collapse } from "@/components/ui/collapse";
import { Dialog } from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { UploadStageButton } from "@/features/project/StageUpload";
import { ApiError, api, userCancelled } from "@/lib/api";
import { TONE_CHIP, stageTone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { STAGE_HINTS, STAGE_NAMES } from "@/features/project/stageMeta";
import type { PlanProblem, PlanState, PlanView, Project } from "@/types";

/** “这篇论文你手上已经有什么、还需要什么？”（2026-10-16，代替以前的“你现在做到哪一步了？”）。
 *
 *  用户：“问客户你已经有什么，你还需要什么是不是更好一点，因为并不是每一个客户都是任务书开题报告初稿修改答辩稿答辩PPT这样的
 *  流程……另外有的学校还有文献综述环节呢”。每一步一行：图标、名字、一句说明，右边一个三段的分段控件（已有 / 需要 / 不需要）。
 *  选“已有”时这一行下面展开上传位（现在传、或稍后在这一步里传）；选法不成立（修改没有初稿可改、答辩没有正文可读）就在那一行
 *  下面说一句，底部「开始」点不了。动效：行依次浮现、上传位是高度过渡、分段控件的着色块滑过去；系统关掉动效时都不动。
 *  第一次进论文时弹（first），之后从进度条旁“调整要做的步骤”打开（edit）。规矩和服务端 projects.plan_problems 一致，提交时服务端
 *  再核一遍。 */

const ICONS: Record<string, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  task_book: ScrollText,
  proposal: ClipboardList,
  lit_review: BookOpen,
  draft: FileText,
  revision: PenLine,
  defense_speech: Mic,
  ppt: Presentation,
};

/** 每一步一句话（不写要多久）：features/project/stageMeta.ts */
export const PLAN_HINTS = STAGE_HINTS;

export const PLAN_LABELS: Record<PlanState, string> = { have: "已有", need: "需要", skip: "不需要" };
const OPTIONS = (["have", "need", "skip"] as const).map((value) => ({ value, label: PLAN_LABELS[value] }));
const NAMES = STAGE_NAMES;
const BODY = ["draft", "revision"];
/** 问卷调查不是交付的一步：学生说要做才开出「问卷与数据」（2026-12-08 用户：“莫名就有问卷了……询问用户或者用户主动说了再出现”），
 *  所以在这里问一句，保存时和问卷页的开关写同一处 */
type Survey = "on" | "off";
const SURVEY_OPTIONS: { value: Survey; label: string }[] = [{ value: "on", label: "要做" }, { value: "off", label: "不做" }];

/** 和服务端 projects.plan_problems 同一套规矩：哪一行下面要说一句 */
export function planProblems(states: Record<string, PlanState>): PlanProblem[] {
  const out: PlanProblem[] = [];
  if (states.revision === "need" && !["have", "need"].includes(states.draft)) {
    out.push({ kind: "revision", code: "revision_needs_draft", message: "修改是在初稿上改：初稿选“已有”（传你的稿子）或“需要”" });
  }
  const wanted = ["defense_speech", "ppt"].filter((kind) => states[kind] === "need");
  if (wanted.length && !BODY.some((kind) => ["have", "need"].includes(states[kind]))) {
    out.push({ kind: wanted[0], code: "defense_needs_body", message: `${wanted.map((kind) => NAMES[kind]).join("、")}要读论文正文：初稿或修改至少选一样“已有”或“需要”` });
  }
  if (!Object.values(states).some((state) => state === "have" || state === "need")) {
    out.push({ kind: "", code: "plan_empty", message: "至少选一样“已有”或“需要”" });
  }
  return out;
}

export function StagePlanDialog({
  project,
  open,
  onDone,
  mode = "first",
}: {
  project: Project;
  open: boolean;
  onDone: () => void;
  /** first：第一次进论文；edit：之后调整 */
  mode?: "first" | "edit";
}) {
  const client = useQueryClient();
  const view = useQuery({
    queryKey: ["plan", project.id],
    queryFn: () => api.get<PlanView>(`/projects/${project.id}/plan`),
    enabled: open,
  });
  // 客户在弹窗里改的；没动过的照服务端给的（默认值或现在的计划）
  const [edits, setEdits] = useState<Record<string, PlanState>>({});
  const [serverProblems, setServerProblems] = useState<PlanProblem[]>([]);
  const surveyNow: Survey = project.questionnaire?.enabled ? "on" : "off";
  const [survey, setSurvey] = useState<Survey | null>(null);
  const rows = view.data?.stages ?? [];
  const states: Record<string, PlanState> = { ...(view.data?.states ?? {}), ...edits };
  const problems = view.data ? planProblems(states) : [];
  const shown = problems.length ? problems : serverProblems;
  const save = useMutation({
    // 只发客户在弹窗里改过的那几格（服务端合到现在的计划上）：另一个标签页、一键全出“没有，直接做”刚改过的别的格不被这一页的
    // 旧值盖掉（2026-10-29 体检 A9）。一格没动点「开始」也照样定下来（服务端按现在的算）
    mutationFn: async () => {
      const updated = await api.post<Project>(`/projects/${project.id}/plan`, { stages: edits });
      if (survey && survey !== surveyNow) {
        await api.put(`/projects/${project.id}/questionnaire/settings`, { enabled: survey === "on" });
      }
      return updated;
    },
    onSuccess: (updated) => {
      client.setQueryData(["project", project.id], updated);
      client.invalidateQueries({ queryKey: ["plan", project.id] });
      client.invalidateQueries({ queryKey: ["projects"] });
      if (survey && survey !== surveyNow) {
        // 问卷做不做只有论文上这一个设置：论文、问卷页、还没下单的初稿向导（确认页报价）都重取
        client.invalidateQueries({ queryKey: ["project", project.id] });
        client.invalidateQueries({ queryKey: ["questionnaire", project.id] });
        client.invalidateQueries({ queryKey: ["workflow"] });
      }
      setEdits({});
      setSurvey(null);
      setServerProblems([]);
      if (mode === "edit") toast.success("要做的步骤改好了", "不需要的收起来了，已经做好的都还在。");
      onDone();
    },
    onError: (error) => {
      if (userCancelled(error)) return;
      const detail = (error instanceof ApiError ? error.detail : null) as { problems?: PlanProblem[] } | null;
      if (detail?.problems?.length) setServerProblems(detail.problems);
      else toast.error("没有保存", (error as Error).message);
    },
    meta: { quiet: true },
  });
  const pick = (kind: string, state: PlanState) => {
    setServerProblems([]);
    setEdits((current) => ({ ...current, [kind]: state }));
  };
  const counts = (["need", "have"] as const).map((state) => [state, rows.filter((row) => states[row.kind] === state).length] as const);
  const close = () => {
    setEdits({});
    setSurvey(null);
    setServerProblems([]);
    onDone();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => { if (!value) close(); }}
      title={mode === "edit" ? "调整要做的步骤" : "这篇论文你手上已经有什么、还需要什么？"}
      description="已有的上传，需要的系统做，不需要的收起。"
      className="max-w-xl"
    >
      <div className="space-y-5" data-testid="stage-plan">
        {view.isLoading || !view.data ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-14 rounded-xl" />)}
          </div>
        ) : (
          <ul className="divide-y divide-border/60">
            {rows.map((row, index) => {
              const Icon = ICONS[row.kind] ?? FileText;
              const state = states[row.kind] ?? row.state;
              const problem = shown.find((item) => item.kind === row.kind);
              const lit = row.kind === "lit_review" && view.data?.lit_review.required ? view.data.lit_review.reason : "";
              return (
                <li key={row.kind} className="announce-in py-3 first:pt-0 last:pb-0" style={{ animationDelay: `${index * 55}ms` }}
                  data-plan-row={row.kind} data-state={state}>
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-4">
                    <div className={cn("flex min-w-0 flex-1 items-start gap-3 transition-opacity duration-200", state === "skip" && "opacity-55")}>
                      <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", TONE_CHIP[stageTone(row.kind)])}>
                        <Icon className="size-4" strokeWidth={1.7} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-body-lg font-medium leading-6">{row.name}</span>
                        {/* 学校要求交文献综述：说清为什么默认选了需要，代替那句通用说明 */}
                        <span className="block text-body-sm leading-5 text-muted-foreground">{lit ? `${lit}` : PLAN_HINTS[row.kind] ?? row.summary}</span>
                      </span>
                    </div>
                    <Segmented<PlanState>
                      variant="tint"
                      ariaLabel={`${row.name}：已有、需要还是不需要`}
                      value={state}
                      onChange={(next) => pick(row.kind, next)}
                      options={OPTIONS}
                      className="glass-menu glass-flat w-full shrink-0 self-start rounded-full sm:w-auto sm:self-center"
                      optionClassName="h-8 flex-1 rounded-full px-3 sm:flex-none"
                    />
                  </div>
                  <Collapse open={state === "have"}>
                    <div className="ml-11 pt-2.5 text-body-sm leading-6 text-muted-foreground" data-testid={`plan-have-${row.kind}`}>
                      {!row.uploadable ? (
                        <span>已有的不用传，进度里标成“已有”。</span>
                      ) : row.uploaded ? (
                        <span className="inline-flex items-center gap-1.5 text-foreground">
                          <Check className="check-pop size-3.5" strokeWidth={2.5} />
                          已上传，后面的步骤照着它写
                        </span>
                      ) : (
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <UploadStageButton projectId={project.id} kind={row.kind} stageName={row.name}
                            onDone={() => client.invalidateQueries({ queryKey: ["plan", project.id] })}>
                            {`上传${row.name}`}
                          </UploadStageButton>
                          <span>也可以稍后在这一步里传</span>
                        </span>
                      )}
                    </div>
                  </Collapse>
                  <Collapse open={Boolean(problem)}>
                    <p className="ml-11 pt-2 text-body-sm leading-5 text-warning-foreground dark:text-warning" role="alert">{problem?.message}</p>
                  </Collapse>
                </li>
              );
            })}
          </ul>
        )}
        {view.data && (
          <div className="flex flex-col gap-2.5 border-t border-border/60 pt-3 sm:flex-row sm:items-center sm:gap-4" data-plan-row="questionnaire"
               data-state={survey ?? surveyNow}>
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", TONE_CHIP[stageTone("questionnaire")])}>
                <LayoutList className="size-4" strokeWidth={1.7} />
              </span>
              <span className="min-w-0">
                <span className="block text-body-lg font-medium leading-6">问卷调查</span>
                <span className="block text-body-sm leading-5 text-muted-foreground">要发问卷、收真实数据的选“要做”</span>
              </span>
            </div>
            <Segmented<Survey>
              variant="tint"
              ariaLabel="这篇论文做不做问卷调查"
              value={survey ?? surveyNow}
              onChange={(next) => setSurvey(next)}
              options={SURVEY_OPTIONS}
              className="glass-menu glass-flat w-full shrink-0 self-start rounded-full sm:w-auto sm:self-center"
              optionClassName="h-8 flex-1 rounded-full px-3 sm:flex-none"
            />
          </div>
        )}
        {shown.some((item) => !item.kind) && (
          <p className="view-enter text-body-sm text-warning-foreground dark:text-warning" role="alert">{shown.find((item) => !item.kind)?.message}</p>
        )}
        {view.isError && <p className="text-sm text-destructive">{(view.error as Error).message}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
          <p className="text-body-sm text-muted-foreground tabular-nums" data-no-convert>
            {counts.filter(([, count]) => count > 0).map(([state, count]) => `${PLAN_LABELS[state]} ${count} 步`).join(" · ")}
          </p>
          <div className="ml-auto flex gap-2">
            {mode === "edit" && <Button variant="outline" onClick={close}>先不改</Button>}
            <Button className="min-w-24" loading={save.isPending} disabled={!view.data || problems.length > 0} onClick={() => save.mutate()}>
              {mode === "edit" ? "保存" : "开始"}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
