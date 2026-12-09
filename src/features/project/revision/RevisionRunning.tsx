import { cn } from "@/lib/utils";
import { ProgressStatus } from "@/components/ui/progress-status";
import { LoadingTips } from "@/components/LoadingTips";
import { LeaveHint } from "@/components/ui/action-feedback";
import { itemProgress, paragraphProgress, stagger, versionName } from "./shared";
import type { Round } from "./types";

/** 修改面板第三步：正在改。
 *
 *  一行状态 + 进度条（"正在改出第 2 版修改稿 · 第 2/5 条"，进度用后端的 progress），其余直接摆在进度条下面（不折叠）：
 *  后端的进度消息形如"正在改第 2/5 条：2.1 现金流理论 · 补数据来源（第 3/12 段）"（PPT 是"（第 2 页，1/3 页）"），
 *  逐条和按段两样都用上——
 *  - 左边一页"稿子缩略图"：有按段 / 按页进度时按真实进度画——改过的行着色、正在改的那一行呼吸；
 *    还没到那一步（排队、读当前版）时，一道高亮带按条目数的节奏从上往下扫，只是动画，不当进度报。
 *  - 右边"正在改第 N 条：……"，清单里那一条点亮。都不编——
 *    格式意见、照修订改的条目不走逐段改写，不报进度，所以前面的条目也不打"已改完"的勾。 */
export function RevisionRunning({ round, stageKind }: { round: Round; stageKind: string }) {
  const items = (round.understanding ?? []).filter((item) => item.action?.trim());
  const real = paragraphProgress(round.message);
  const step = itemProgress(round.message);
  const rows = real ? Math.min(Math.max(real.total, 4), 14) : Math.min(Math.max(items.length, 5), 12);
  // 真实进度：第 current 段落在缩略图的第几行（按比例落，段多时几段一行）
  const doneRows = real ? Math.floor(((real.current - 1) / real.total) * rows) : 0;
  const currentRow = real ? Math.min(rows - 1, Math.floor(((real.current - 1) / real.total) * rows)) : -1;
  const sweep = `${Math.min(4.2, Math.max(1.8, items.length * 0.5))}s`;
  const headline = step
    ? `正在改第 ${step.current}/${step.total} 条：${step.label}`
    : round.message || "处理中";
  // 按段 / 按页的进度：PPT 报的是"改到第 p 页（要改的 total 页里的第 n 页）"，Word 报"第 n/total 段"
  const unitLine = !step || !real ? ""
    : real.unit === "页"
      ? `改到第 ${real.page ?? real.current} 页（要改的 ${real.total} 页里的第 ${real.current} 页）`
      : `这一段是要改的 ${real.total} 段里的第 ${real.current} 段`;

  return (
    // 外面不再包 aria-live：ProgressStatus 那一行状态就是 live region，再包一层读屏会念两遍
    <div data-testid="revision-running">
      <ProgressStatus
        label={`正在改出${versionName(stageKind, round.version)}${step ? ` · 第 ${step.current}/${step.total} 条` : ""}`}
        meta={typeof round.progress === "number" && round.progress > 0 ? `${Math.round(round.progress)}%` : undefined}
        value={round.progress}
        details={
          <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
            {/* 稿子缩略图 */}
            <div className="relative mx-auto h-40 w-28 shrink-0 overflow-hidden rounded-md border bg-background p-3 shadow-sm sm:mx-0">
              <div className="mb-2 h-1.5 w-1/2 rounded-full bg-foreground/25" />
              <div className="space-y-1.5">
                {Array.from({ length: rows }, (_, index) => (
                  <div
                    key={index}
                    data-row-state={real ? (index < doneRows ? "done" : index === currentRow ? "current" : "todo") : "idle"}
                    className={cn(
                      "h-1.5 rounded-full transition-colors duration-500",
                      index % 4 === 3 ? "w-2/3" : "w-full",
                      real && index < doneRows && "bg-success/50",
                      real && index === currentRow && "rv-row bg-warning",
                      (!real || (index > currentRow && index >= doneRows)) && "bg-foreground/10",
                    )}
                  />
                ))}
              </div>
              {!real && (
                <span
                  aria-hidden
                  className="rv-sweep pointer-events-none absolute inset-x-0 top-0 h-1/5 bg-gradient-to-b from-transparent via-warning/35 to-transparent"
                  style={{ animationDuration: sweep }}
                />
              )}
            </div>

            <div className="min-w-0 space-y-3">
              <div className="space-y-1">
                <p key={headline} className="rv-fly text-sm" data-testid="running-headline">{headline}</p>
                {unitLine && <p className="text-body-sm text-muted-foreground">{unitLine}</p>}
              </div>
              {items.length > 0 && (
                <div className="space-y-1">
                  <p className="text-body-sm text-muted-foreground">{`这一轮要改的 ${items.length} 条`}</p>
                  <ol className="space-y-1 text-body-sm">
                    {items.slice(0, 8).map((item, index) => {
                      const state = step && index + 1 === step.current ? "current" : "idle";
                      return (
                        <li
                          key={item.id ?? index}
                          className={cn("rv-fly flex gap-2 rounded px-1 transition-colors duration-300", state === "current" && "bg-warning/15")}
                          style={stagger(index, 50)}
                          data-item-state={state}
                        >
                          <span className={cn("w-4 shrink-0 text-right tabular-nums", state === "current" ? "font-medium text-foreground" : "text-muted-foreground")}>
                            {index + 1}
                          </span>
                          <span className="min-w-0 truncate">
                            <span className="text-muted-foreground">{item.location || "全文"}</span>
                            {" · "}
                            {item.action}
                          </span>
                        </li>
                      );
                    })}
                    {items.length > 8 && <li className="pl-6 text-muted-foreground">{`…还有 ${items.length - 8} 条`}</li>}
                  </ol>
                </div>
              )}
              <LoadingTips topics={["revision"]} className="border-t border-border/60 pt-2" />
              {/* 改稿在服务器上排队、跑：关掉页面也照样在改（审计 P1-8） */}
              <LeaveHint where="这篇论文的修改页" />
            </div>
          </div>
        }
      />
    </div>
  );
}
