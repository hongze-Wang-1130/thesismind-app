import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BadgeCheck, CircleSlash, FilePlus2, LayoutTemplate, ListChecks, MessageSquareQuote, PenLine, ReceiptText, Type, Undo2, Upload,
  Workflow,
} from "lucide-react";

import { api } from "@/lib/api";
import { downloadVersionFile } from "@/lib/download";
import { toast } from "@/components/ui/toast";
import { fmtBJ, fmtBJMonthDay, fmtBJTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { LoadError } from "@/components/ui/load-error";
import { Select } from "@/components/ui/select";
import { STAGE_NAMES } from "@/features/project/stageMeta";
import { Skeleton } from "@/components/ui/skeleton";
import { Dot, TextButton } from "@/components/ui/text-button";
import type { Project, TimelineEvent } from "@/types";

/** 单元时间线：一个单元就是一段对话。每一次生成、上传、老师意见、修改、定稿、换模板都是一条，
 *  像聊天记录一样按时间往下排——学生做的靠右，系统做的靠左（谁做的就不再另写一行）。时间一律按北京时间。
 *  按环节筛是右上角一个下拉，不再摆一排胶囊。 */

// 图标一律灰（2026-10-14 黑白主题：以前生成、上传、修改都是绿色、老师意见是黄色，一屏下来花；靠图标形状分是哪种事）；
// 只有“定为终版”是做成了一件事，留绿色
const TYPE_STYLE: Record<string, { icon: typeof FilePlus2; tone: string }> = {
  generate: { icon: FilePlus2, tone: "text-muted-foreground" },
  upload: { icon: Upload, tone: "text-muted-foreground" },
  feedback: { icon: MessageSquareQuote, tone: "text-muted-foreground" },
  revise: { icon: PenLine, tone: "text-muted-foreground" },
  finalize: { icon: BadgeCheck, tone: "text-success" },
  unfinalize: { icon: CircleSlash, tone: "text-muted-foreground" },
  withdraw: { icon: Undo2, tone: "text-muted-foreground" },
  template: { icon: LayoutTemplate, tone: "text-muted-foreground" },
  // 调整了要做的步骤（已有 / 需要 / 不需要，2026-10-16）
  plan: { icon: ListChecks, tone: "text-muted-foreground" },
  // 定下 / 改了论文题目（2026-10-29）
  title: { icon: Type, tone: "text-muted-foreground" },
  // 初稿那一单的下单与生成过程（走到哪一步、中断后费用退回、接着生成；2026-11-28）
  order: { icon: ReceiptText, tone: "text-muted-foreground" },
  progress: { icon: Workflow, tone: "text-muted-foreground" },
};

/** 按步骤筛：只列这篇论文里没设成“不需要”的几样（2026-10-20：以前写死全部七项，不需要的文献综述也在下拉里）。
 *  初稿和修改是同一条线，合成一项（接口认 thesis）。正在筛的那一项哪怕后来设成了不需要也留着，免得下拉里对不上 */
const FILTERS: { key: string; label: string }[] = [
  { key: "", label: "全部步骤" },
  ...["task_book", "proposal", "lit_review"].map((key) => ({ key, label: STAGE_NAMES[key] })),
  { key: "thesis", label: "初稿与修改" },
  ...["defense_speech", "ppt"].map((key) => ({ key, label: STAGE_NAMES[key] })),
];

type Timeline = { events: TimelineEvent[] };

/** 这条事件对应的那一版文件在哪下载：短文档按版本号，初稿线按那一版的交付记录。 */
function fileLink(event: TimelineEvent): string {
  if (!event.has_file) return "";
  if (event.version_id) return `versions/${event.version_id}/file`;
  if ((event.stage === "draft" || event.stage === "revision") && event.deliverable_id) return `revisions/${event.deliverable_id}/file`;
  return "";
}

/** 这条事件能不能"跳过去看"：落在某一环、带着那一版（或那一轮）的记号 */
function jumpable(event: TimelineEvent): boolean {
  return Boolean(event.stage && (event.deliverable_id || event.version_id));
}

function Bubble({ projectId, event, index, onOpen }: { projectId: string; event: TimelineEvent; index: number; onOpen?: (event: TimelineEvent) => void }) {
  const style = TYPE_STYLE[event.type] ?? TYPE_STYLE.generate;
  const Icon = style.icon;
  const mine = event.actor === "student";
  const link = fileLink(event);
  const [busy, setBusy] = useState(false);
  const canJump = Boolean(onOpen && jumpable(event));
  const version = typeof event.version === "number" ? (event.stage === "draft" && event.version === 0 ? "初稿" : `第 ${event.version} 版`) : "";
  return (
    <li
      className={cn("announce-in flex", mine ? "justify-end" : "justify-start")}
      style={{ animationDelay: `${Math.min(index, 14) * 45}ms` }}
      title={event.actor_label}
    >
      <div
        className={cn(
          "max-w-[min(34rem,92%)] rounded-2xl px-4 py-3",
          mine ? "rounded-br-md bg-secondary" : "rounded-bl-md bg-muted/50",
          event.type === "finalize" && "ring-1 ring-success/40",
        )}
      >
        <div className="flex items-center gap-1.5 text-body-sm text-muted-foreground">
          <Icon className={cn("size-3.5 shrink-0", style.tone)} />
          <span className="min-w-0 truncate">{[event.type_label, event.stage_name, version].filter(Boolean).join(" · ")}</span>
          <span className="ml-auto shrink-0 pl-3 tabular-nums" title={fmtBJ(event.at)}>{fmtBJTime(event.at)}</span>
        </div>
        <p className="mt-1 text-body-lg leading-relaxed">{event.summary}</p>
        {(canJump || link) && (
          <p className="mt-1.5 flex flex-wrap items-center gap-2">
            {canJump && (
              <TextButton onClick={() => onOpen?.(event)} data-testid="timeline-jump">
                {event.type === "feedback" ? "去看修改清单" : "跳到这一版"}
              </TextButton>
            )}
            {canJump && link && <Dot />}
            {link && (
              <TextButton
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await downloadVersionFile(projectId, link, `${event.stage_name}.docx`);
                  } catch (caught) {
                    toast.error("下载失败", (caught as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                下载这一版
              </TextButton>
            )}
          </p>
        )}
      </div>
    </li>
  );
}

/** 初稿那一单的步骤和记录（下单 → 生成过程 → 初稿生成完成），摆在初稿这一步里：修改那一步收起了（只买了全文的那一单默认如此）
 *  也看得到，不用另找「修改记录」（2026-11-29）。数据和修改记录是同一条时间线，只取初稿上下单与生成的那几条；没有就不摆。 */
export function DraftOrderRecord({ project }: { project: Project }) {
  const [open, setOpen] = useState(true);
  const query = useQuery({
    queryKey: ["timeline", project.id, "draft", project.updated_at],
    queryFn: () => api.get<Timeline>(`/projects/${project.id}/timeline?stage=draft`),
  });
  const steps = (query.data?.events ?? []).filter((event) => event.stage === "draft"
    && (event.type === "order" || event.type === "progress" || event.type === "generate"));
  if (!steps.length) return null;
  return (
    <section className="rounded-xl bg-muted/40 px-4 py-3" data-testid="draft-order-record">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-body-sm font-medium text-muted-foreground">{`步骤和记录 · ${steps.length} 条`}</h3>
        <TextButton onClick={() => setOpen((value) => !value)} className="text-caption" aria-expanded={open}>
          {open ? "收起" : "展开"}
        </TextButton>
      </div>
      {open && (
        <ol className="mt-2 space-y-1.5">
          {steps.map((event) => {
            const Icon = (TYPE_STYLE[event.type] ?? TYPE_STYLE.generate).icon;
            return (
              <li key={event.id} className="flex items-start gap-2 text-body-sm leading-5">
                <Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">{event.summary}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground" title={fmtBJ(event.at)}>
                  {`${fmtBJMonthDay(event.at)} ${fmtBJTime(event.at)}`}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** onOpen：点"跳到这一版"——页面切回按环节看，打开那一环、点亮那一版（修改轮次还会打开它改了什么）。 */
export function UnitTimeline({ project, onOpen }: { project: Project; onOpen?: (event: TimelineEvent) => void }) {
  const [filter, setFilter] = useState("");
  const query = useQuery({
    // 单元一有变动（updated_at 变了）就重新拉：生成完成、定稿都会出新的一条
    queryKey: ["timeline", project.id, filter, project.updated_at],
    queryFn: () => api.get<Timeline>(`/projects/${project.id}/timeline${filter ? `?stage=${filter}` : ""}`),
  });
  const events = query.data?.events ?? [];
  const live = new Set(project.stages.filter((stage) => stage.status !== "skipped").map((stage) => (stage.kind === "draft" || stage.kind === "revision" ? "thesis" : stage.kind)));
  const filters = FILTERS.filter((item) => !item.key || item.key === filter || live.has(item.key));
  let lastDay = "";
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-title font-semibold leading-6 tracking-tight">修改记录</h2>
        <div className="w-36">
          <Select
            size="sm"
            value={filter || "all"}
            onValueChange={(value) => setFilter(value === "all" ? "" : value)}
            options={filters.map((item) => ({ value: item.key || "all", label: item.label }))}
          />
        </div>
      </div>
      {query.isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-14 w-2/3" />
          <Skeleton className="ml-auto h-14 w-1/2" />
          <Skeleton className="h-14 w-3/5" />
        </div>
      ) : query.error ? (
        <LoadError title="修改记录没有加载出来" error={query.error} compact retrying={query.isFetching} onRetry={() => void query.refetch()} />
      ) : events.length === 0 ? (
        <p className="text-sm text-muted-foreground">这里还是空的。生成、上传、提交老师意见、定终版之后，每一步都会记在这里。</p>
      ) : (
        <ol className="space-y-3">
          {events.map((event, index) => {
            const day = fmtBJMonthDay(event.at);
            const divider = day && day !== lastDay;
            lastDay = day || lastDay;
            return (
              <Fragment key={event.id}>
                {divider && (
                  <li className="announce-in flex items-center gap-3 pt-1 text-caption text-muted-foreground" style={{ animationDelay: `${Math.min(index, 14) * 45}ms` }}>
                    <span className="h-px flex-1 bg-border/70" />
                    {day}
                    <span className="h-px flex-1 bg-border/70" />
                  </li>
                )}
                <Bubble projectId={project.id} event={event} index={index} onOpen={onOpen} />
              </Fragment>
            );
          })}
        </ol>
      )}
    </div>
  );
}
