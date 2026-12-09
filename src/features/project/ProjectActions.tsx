import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { switchMode } from "@/features/project/quickApi";
import { useAdvancedLock } from "@/features/workbench/AdvancedLock";
import { api, userCancelled } from "@/lib/api";
import { PRO_TONE, TONE_CHIP } from "@/lib/tones";
import { cn } from "@/lib/utils";
import type { Project } from "@/types";

/** 论文「⋯」菜单里两页（步骤页、高级版工作台）共用的几件事：删除、这篇做不做问卷、升级到高级版。 */

/** 删除论文：客户这边叫删除，后端只是从他的列表里隐藏——订单、流水和交付记录都留着，方便售后与对账。 */
export function DeleteProjectDialog({ projectId, open, onOpenChange }: { projectId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const remove = useMutation({
    mutationFn: () => api.del(`/projects/${projectId}`),
    onSuccess: () => {
      onOpenChange(false);
      client.invalidateQueries({ queryKey: ["projects"] });
      toast.success("论文已删除", "已生成的文件还在服务器上保留一段时间，需要找回可以联系客服。");
      navigate("/projects", { replace: true });
    },
    onError: (err) => { if (!userCancelled(err)) toast.error("暂时不能删除", (err as Error).message); },
    meta: { quiet: true },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="删除这篇论文？" description="正在生成的要等完成才能删；文件会保留一段时间。">
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => onOpenChange(false)}>先留着</Button>
        <Button variant="destructive" loading={remove.isPending} onClick={() => remove.mutate()}>确认删除</Button>
      </div>
    </Dialog>
  );
}

/** 这篇做不做问卷（开了多一步“问卷与数据”）。onOn：打开以后去那一步。 */
export function useQuestionnaireToggle(projectId: string, onOn?: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => api.put(`/projects/${projectId}/questionnaire/settings`, { enabled: on }),
    onSuccess: (_data, on) => {
      client.invalidateQueries({ queryKey: ["project", projectId] });
      client.invalidateQueries({ queryKey: ["questionnaire", projectId] });
      // 问卷做不做只有论文上这一个设置（2026-10-29 体检 A3）：还没下单的初稿向导、确认页的价格跟着它
      client.invalidateQueries({ queryKey: ["workflow"] });
      toast.success(on ? "已打开“问卷与数据”这一步" : "这篇不做问卷了", "初稿还没下单的，确认页按这个设置报价。");
      if (on) onOn?.();
    },
    onError: (err) => { if (!userCancelled(err)) toast.error("没有改成", (err as Error).message); },
    meta: { quiet: true },
  });
}

/** 普通版步骤页上的「升级到高级版」：没开通的点了在按钮旁边浮出开通卡（AdvancedLockProvider 包着才有）；开通后页面自己换到工作台。
 *  一键全出的论文升级 = 改成逐步做（先问一句：正在做的照常做完，之后不再自动往下），没开通的先开通再问。 */
export function UpgradeButton({ project, className }: { project: Project; className?: string }) {
  const { locked, request } = useAdvancedLock();
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const quick = project.mode === "quick";
  const toPro = useMutation({
    mutationFn: () => switchMode(project.id, "pro"),
    onSuccess: (data) => {
      setConfirm(false);
      client.setQueryData(["project", project.id], data);
      client.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (err) => { if (!userCancelled(err)) toast.error("没能切换", (err as Error).message); },
    meta: { quiet: true },
  });
  if (!locked && !quick) return null;
  const price = locked ? project.advanced?.price_yuan : "";
  const runningNow = project.stages.some((stage) => stage.status === "in_progress");
  return (
    <>
      <button type="button" data-testid="upgrade-advanced" title="三栏工作台：和助手边聊边改、选中就改、模拟答辩"
              onClick={(event) => request("升级到高级版", () => { if (quick) setConfirm(true); }, event.currentTarget)}
              className={cn("press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-caption font-medium transition-opacity hover:opacity-85", TONE_CHIP[PRO_TONE], className)}>
        <Sparkles className="size-3.5" />
        升级到高级版
        {price && <span className="tabular-nums opacity-80">¥{price}</span>}
      </button>
      {quick && (
        <Dialog open={confirm} onOpenChange={setConfirm} title="用高级版接着做？">
          <div className="space-y-4 text-body-lg leading-7">
            <p>{runningNow ? "正在做的那一步照常做完，" : ""}之后不再自动往下做，剩下的在工作台里和助手一起做。</p>
            <p className="text-body-sm text-muted-foreground">已经做好的都在；想省事随时能把剩下的一键补全。</p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirm(false)}>先不了</Button>
              <Button loading={toPro.isPending} onClick={() => toPro.mutate()} data-testid="upgrade-confirm">进入高级版</Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
