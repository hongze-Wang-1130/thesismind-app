import { runningStages } from "@/features/project/workbenchDocs";
import type { Project } from "@/types";

/** 后台任务条（工作台助手一栏顶上）：正在生成：开题报告 · 可以先关掉页面，做好了会提醒你　查看 */
export function TaskStrip({ project, onView }: { project: Project; onView: () => void }) {
  const running = runningStages(project);
  if (!running.length) return null;
  const first = running[0];
  const names = running.map((item) => item.name).join("、");
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-border/60 bg-muted/40 px-4 py-2 text-caption [animation:fade-in_200ms_ease-out_both] motion-reduce:[animation:none]"
         data-testid="task-strip" role="status">
      <span className="breathe-dot size-2 shrink-0 rounded-full bg-tint-blue" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">正在生成：{names}</span>
        {first.message && <span className="text-muted-foreground"> · {first.message}</span>}
        <span className="text-muted-foreground"> · 可以先关掉页面，做好了会提醒你</span>
      </span>
      <button type="button" onClick={onView} className="shrink-0 font-medium text-foreground underline-offset-4 hover:underline">查看</button>
    </div>
  );
}
