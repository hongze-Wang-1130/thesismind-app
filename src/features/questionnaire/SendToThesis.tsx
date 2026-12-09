import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { CheckDot, choiceClass } from "@/components/ui/choice";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { questionnaireApi } from "@/features/questionnaire/questionnaireApi";
import { api, userCancelled } from "@/lib/api";
import type { Project } from "@/types";

/** 问卷数据分析工具里的这份数据“送进我的论文”（第九十九批）：选一篇论文，复制一份挂到它的“问卷与数据”这一步，
 *  工具里的这份不动；送过去以后在论文里核对、分析、确认用于论文。 */
export function SendToThesis({ setId }: { setId: string }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState("");
  const navigate = useNavigate();
  const projects = useQuery({
    queryKey: ["projects-for-questionnaire"],
    queryFn: () => api.get<{ projects: Project[] }>("/projects"),
    enabled: open,
  });
  const send = useMutation({
    mutationFn: () => questionnaireApi.attach(picked, setId),
    onSuccess: () => {
      setOpen(false);
      toast.success("已送进论文", "在论文的“问卷与数据”里核对、分析后点「确认用于论文」。");
      navigate(`/projects/${picked}?stage=questionnaire`);
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没有送进去", (error as Error).message); },
    meta: { quiet: true },
  });
  const items = projects.data?.projects ?? [];
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>送进我的论文</Button>
      <Dialog open={open} onOpenChange={setOpen} title="送进哪一篇论文？"
        description="复制一份到那篇论文的“问卷与数据”，这里的这份不动。论文里写问卷章时，表和图都按这份数据出。">
        <div className="space-y-4">
          {projects.isLoading && <Skeleton className="h-16 rounded-xl" />}
          {projects.isError && !projects.data && (
            <LoadError title="论文加载失败" error={projects.error} compact retrying={projects.isFetching} onRetry={() => void projects.refetch()} />
          )}
          {!projects.isLoading && !projects.isError && items.length === 0 && (
            <p className="text-sm text-muted-foreground">你还没有论文。先在「论文生成」里建一篇，再回来送进去。</p>
          )}
          <ul className="grid max-h-80 gap-1.5 overflow-y-auto">
            {items.map((project) => (
              <li key={project.id}>
                <button type="button" onClick={() => setPicked(project.id)} aria-pressed={picked === project.id}
                  className={choiceClass({ active: picked === project.id, className: "flex w-full items-center gap-3 rounded-xl px-4 py-3" })}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body-lg">{project.title || "未命名论文"}</span>
                    <span className="block truncate text-caption text-muted-foreground">{[project.school, project.major].filter(Boolean).join(" · ")}</span>
                  </span>
                  <CheckDot on={picked === project.id} />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>先不了</Button>
            <Button loading={send.isPending} disabled={!picked} onClick={() => send.mutate()}>送进去</Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
