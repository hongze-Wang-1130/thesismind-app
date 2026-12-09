import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";

import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/infotip";
import { toast } from "@/components/ui/toast";
import { questionnaireApi } from "@/features/questionnaire/questionnaireApi";
import { userCancelled } from "@/lib/api";
import type { QuestionnaireThesisUpdate } from "@/types";

/** 问卷数据是初稿写好以后才确认的（选了“先不等数据”，问卷那一章写成了调查方案；或者换过数据）：给“按新数据修改”。
 *
 *  走的是和按老师意见修改同一条修改线（2026-10-29 体检 A4）：系统把问卷那一章逐节列成修改清单，停在待确认，你看过点开始才动稿子；
 *  改稿只用你确认的数据，不另收费。只改文字——统计表和图不会自动插进稿子，“问卷与数据”这一步里能看到全部统计表。 */
export function QuestionnaireThesisNotice({
  projectId,
  update,
  onRound,
}: {
  projectId: string;
  update: QuestionnaireThesisUpdate | null | undefined;
  /** 清单列好以后去修改那一步（论文页传；不传就只提示一句） */
  onRound?: () => void;
}) {
  const client = useQueryClient();
  const revise = useMutation({
    mutationFn: () => questionnaireApi.revise(projectId),
    onSuccess: (data) => {
      if (data?.project) client.setQueryData(["project", projectId], data.project);
      client.invalidateQueries({ queryKey: ["project", projectId] });
      client.invalidateQueries({ queryKey: ["questionnaire", projectId] });
      client.invalidateQueries({ queryKey: ["revisions", projectId] });
      client.invalidateQueries({ queryKey: ["timeline", projectId] });
      toast.success("已按问卷数据列好修改清单", onRound ? "逐条看一遍，确认后才开始改。" : "到“修改稿”这一步逐条看一遍，确认后才开始改。");
      onRound?.();
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没能发起修改", (error as Error).message); },
    meta: { quiet: true },
  });
  if (!update?.stale) return null;
  const pending = Boolean(update.pending_round_id);
  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-warning/10 px-4 py-3 text-sm ring-1 ring-warning/40 animate-in fade-in slide-in-from-top-2 duration-300 motion-reduce:animate-none"
      data-testid="questionnaire-data-update"
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <ClipboardList className="size-4 shrink-0 text-warning" />
        <span className="shrink-0 font-medium">{update.kind === "changed" ? "问卷数据换过了" : "问卷数据已确认"}</span>
        <span className="min-w-0 truncate text-body-sm text-muted-foreground" title={update.note}>{update.note}</span>
        <InfoTip
          text={
            <span className="block space-y-1">
              <span className="block">{update.note}</span>
              <span className="block">
                按新数据修改：在这一版上把问卷那一章逐节改成调查结果（发放与回收、样本、各题或各维度结果、信效度与检验），数字只用你确认的数据。
                和按老师意见修改一样，先列清单给你确认，确认后才开始改，不另收费。
              </span>
              <span className="block text-muted-foreground">只改文字：统计表和图不会自动插进稿子，“问卷与数据”这一步里能看到全部统计表。</span>
            </span>
          }
        />
      </span>
      <span className="flex shrink-0 items-center gap-3">
        {update.running ? (
          <Button size="sm" variant="secondary" disabled>上一轮修改还在进行</Button>
        ) : pending ? (
          onRound ? (
            <Button size="sm" variant="secondary" onClick={() => onRound()}>去确认修改清单</Button>
          ) : (
            <span className="text-body-sm text-muted-foreground">修改清单已列好，在“修改稿”这一步</span>
          )
        ) : (
          <Button size="sm" variant="secondary" loading={revise.isPending} onClick={() => revise.mutate()}>
            {update.action_label || "按新数据修改"}
          </Button>
        )}
      </span>
    </div>
  );
}
