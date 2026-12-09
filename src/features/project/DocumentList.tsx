import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CircleAlert, FileText } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { GeneratedLabel } from "@/components/GeneratedLabel";
import { SchoolCrest } from "@/components/SchoolCrest";
import { Button, buttonVariants } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/infotip";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Sheet } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { type ThesisJob, thesisId, thesisState } from "@/features/account/accountApi";
import type { DocAction, DocItem } from "@/features/project/documents";
import { RESUME_TIP, resumeChargeText, resumeFailure } from "@/features/project/DraftResume";
import { TopupAction } from "@/features/wallet/TopupAction";
import { useTopupPath } from "@/features/wallet/walletApi";
import { api } from "@/lib/api";
import { downloadBusyLabel, downloadThesis } from "@/lib/download";
import { fmtBJMonthDay, fmtBJMonthDayTime } from "@/lib/time";
import { STATUS_TONE, TONE_TEXT } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { supportHref } from "@/features/support/contacts";
import { AdvancedBadge } from "@/features/project/AdvancedGate";
import { isAdvancedProject, workbenchOffered } from "@/features/project/edition";

/** 「我的论文」那份清单的几样小件（数据和那一句人话在 documents.ts）：/projects 的卡片、个人中心概览上的一行、
 *  论文外订单的详情抽屉、下载按钮。卡片照外卖订单：一句人话 + 一个主按钮；整张卡也点得进去（去处理 = 直接打开那一份）。 */

/** 那一句人话前面的小记号：要处理的是橙色感叹号，在生成的是一枚小活动指示器（2026-10-14 以前是绿色呼吸点），做完的是一个勾 */
export function DocumentStatus({ item, className }: { item: DocItem; className?: string }) {
  return (
    <p
      className={cn(
        "flex min-w-0 items-start gap-2 text-body-sm leading-5",
        item.tone === "attention" ? "font-medium text-warning-foreground dark:text-warning" : "text-muted-foreground",
        className,
      )}
    >
      <span aria-hidden className="flex h-5 shrink-0 items-center">
        {item.tone === "attention" ? (
          <CircleAlert className="size-3.5" />
        ) : item.tone === "running" ? (
          // 状态色全站一套：进行中蓝、完成绿（lib/tones.ts 的 STATUS_TONE），要处理的那句照旧是黄
          <Spinner size="xs" className={TONE_TEXT[STATUS_TONE.running]} />
        ) : item.tone === "done" ? (
          <Check className={cn("size-3.5", TONE_TEXT[STATUS_TONE.done])} strokeWidth={2.5} />
        ) : (
          <span className="size-1.5 rounded-full bg-muted-foreground/40" />
        )}
      </span>
      <span className="min-w-0">{item.sentence}</span>
    </p>
  );
}

export function DownloadButton({ id, size = "sm", className }: { id: string; size?: "sm" | "default"; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null | undefined>(undefined);
  return (
    <Button
      size={size}
      className={cn("press shrink-0 rounded-full px-4", className)}
      loading={busy}
      onClick={async () => {
        setBusy(true);
        setProgress(undefined);
        try {
          await downloadThesis(id, setProgress);
        } catch (caught) {
          toast.error("没能下载", (caught as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? downloadBusyLabel(progress) : "下载"}
    </Button>
  );
}

/** 卡片上那一个主按钮：去处理、下载是实心的（要你动手），查看、继续是描边的 */
export function DocumentAction({ action, className }: { action: DocAction; className?: string }) {
  if (action.kind === "download") return <DownloadButton id={action.jobId} className={className} />;
  const solid = action.label === "去处理";
  return (
    <Link
      to={action.to}
      className={cn(buttonVariants({ size: "sm", variant: solid ? "default" : "outline" }), "press shrink-0 rounded-full px-4", className)}
    >
      {action.label}
    </Link>
  );
}

/** 出问题的地方就地一个“联系客服”（文字链接，不抢主按钮）：去客服页——留言、联系方式、常见问题都在那里；
 *  代理的站点上那一页是这家代理的联系方式（SupportPage 自己分），这里不用另判 */
export function SupportLink({ className }: { className?: string }) {
  return (
    <Link to={supportHref("thesis_aftersale")} className={cn("shrink-0 text-body-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline", className)}>
      联系客服
    </Link>
  );
}

/** 卡片左下角的小字：论文是最近一次动静，论文外的订单是哪天下的单 */
function When({ item }: { item: DocItem }) {
  const at = item.type === "order" ? item.job?.created_at : item.activityAt;
  const day = fmtBJMonthDay(at);
  if (!day) return <span />;
  return (
    <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
      <span>{item.type === "order" ? "下单" : "最近更新"}</span>
      <span className="tabular-nums">{day}</span>
    </span>
  );
}

/** /projects 上的一张卡。整张卡点得进去（盖一层链接），主按钮浮在上面单独点 */
export function DocumentCard({ item }: { item: DocItem }) {
  const project = item.project;
  const meta = project ? [project.school, project.major].filter(Boolean).join(" · ") : "";
  return (
    <article className="group relative flex h-full flex-col gap-3 rounded-xl border bg-card px-5 py-4 card-lift">
      <Link to={item.href} aria-label={item.title} className="absolute inset-0 z-[1] rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" />
      <div className="min-w-0 space-y-1">
        <h2 className="line-clamp-2 text-base font-semibold leading-6" data-no-convert>
          {item.title}
        </h2>
        {project ? (
          <p className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            {/* 没有校徽图的学校画校名首字（和模板库一样）；以前留一块空白占位，学校名前面空出一截、和别的卡对不齐 */}
            {project.school && <SchoolCrest school={project.school} className="size-6 text-micro" />}
            <span className="truncate">{meta || "还没填学校和专业"}</span>
            {/* 哪一版（和版本筛选同一个口径，features/project/edition.ts）；这个站点没有高级版时不标 */}
            {workbenchOffered(project) && (isAdvancedProject(project) ? <AdvancedBadge className="relative z-[2]" />
              : <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-2xs font-medium" data-testid="edition-badge">普通版</span>)}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">全文订单（不在任何论文里）</p>
        )}
      </div>
      <div className="space-y-2">
        <DocumentStatus item={item} />
        {item.tone === "running" && item.progress !== null && <ProgressBar value={item.progress} size="sm" label="生成进度" />}
      </div>
      <div className="mt-auto flex items-center justify-between gap-3 pt-1">
        <When item={item} />
        {item.tone === "attention" ? (
          // 停下来、要处理的那一份：主按钮旁就地放一个“联系客服”（照外卖、电商订单出问题时的做法，2026-10-09）
          <span className="flex shrink-0 items-center gap-3">
            <SupportLink className="relative z-[2]" />
            <DocumentAction action={item.action} className="relative z-[2]" />
          </span>
        ) : (
          <DocumentAction action={item.action} className="relative z-[2]" />
        )}
      </div>
    </article>
  );
}

/** 个人中心概览上“最近的论文”的一行：题目、那一句人话、主按钮 */
export function DocumentRow({ item }: { item: DocItem }) {
  return (
    <li className="relative flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-accent/30 sm:px-5">
      <Link to={item.href} aria-label={item.title} className="absolute inset-0 z-[1] outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50" />
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
        <FileText className="size-[18px]" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="truncate text-body-lg font-medium leading-6" data-no-convert>
          {item.title}
        </p>
        <DocumentStatus item={item} className="[&>span:last-child]:truncate" />
      </div>
      <DocumentAction action={item.action} className="relative z-[2]" />
    </li>
  );
}

/** 论文外的那一单（/projects?order=…）的小详情：进度、生成好了下载、停下来了接着生成或找客服。
 *  2026-11-28 起点开那一单会先把它放进一篇论文、直接去论文页（步骤和记录都在那里，见 ProjectsPage）；
 *  这个小详情只在没放成时兜底（网络断了、老后端没有那个接口），原来能做的事一样不少。 */
export function OrderSheet({ job, item, open, onOpenChange }: { job: ThesisJob | undefined; item: DocItem | undefined; open: boolean; onOpenChange: (open: boolean) => void }) {
  const client = useQueryClient();
  const id = job ? thesisId(job) : "";
  const state = job ? thesisState(job) : "active";
  const topup = useTopupPath(open && state === "needs_action");
  const [notice, setNotice] = useState<{ text: string; topUp: boolean } | null>(null);
  // 列表接口不带续跑价：停下来、能续跑的单打开时按单条接口读一次（继续生成要不要再付费，2026-10-04 门户对账 P0-8）
  const resumable = open && state === "needs_action" && Boolean(job?.resume_available) && Boolean(id);
  const detail = useQuery({
    queryKey: ["thesis", id],
    queryFn: () => api.get<ThesisJob>(`/theses/${id}`),
    enabled: resumable,
  });
  const resume = useMutation({
    // 要再付费的：服务端先回 402，全站的付费确认框弹出来，确认了才带着确认价重发（lib/api.ts）
    mutationFn: () => api.post<{ charged_yuan?: number }>(`/theses/${id}/retry`),
    onSuccess: (reply) => {
      setNotice(null);
      const charged = Number(reply?.charged_yuan || 0);
      toast.success("已从断点继续生成", charged > 0 ? `本次支付 ¥${charged.toFixed(2)}` : "本次不另收费");
      void client.invalidateQueries({ queryKey: ["theses"] });
      void client.invalidateQueries({ queryKey: ["thesis", id] });
      void client.invalidateQueries({ queryKey: ["wallet"] });
    },
    onError: (error) => {
      // 确认框里点了“先不用了”：什么都没发生，不说；402 余额不够给付款的出路；409 价格或状态变了：以服务端为准重新读
      const failure = resumeFailure(error);
      setNotice(failure);
      if (failure && !failure.topUp) {
        void client.invalidateQueries({ queryKey: ["theses"] });
        void client.invalidateQueries({ queryKey: ["thesis", id] });
      }
    },
  });
  const priceNote = resumable ? resumeChargeText(detail.data?.resume_charge) : "";
  const done = state === "done";
  const downloadable = done && job?.artifact_available !== false && Boolean(id);
  return (
    <Sheet
      open={open && Boolean(job)}
      onOpenChange={(next) => {
        if (!next) setNotice(null);
        onOpenChange(next);
      }}
      title={<span data-no-convert>{job?.title || "未命名论文"}</span>}
      description="全文订单（不在任何论文里）"
    >
      {job && item && (
        <div className="space-y-5">
          <div className="space-y-2 rounded-2xl bg-muted/50 px-4 py-3.5">
            <DocumentStatus item={item} className="text-sm" />
            {item.tone === "running" && item.progress !== null && <ProgressBar value={item.progress} label="生成进度" />}
          </div>
          <dl className="space-y-2 text-sm">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">下单时间</dt>
              <dd className="tabular-nums">{fmtBJMonthDayTime(job.created_at) || "—"}</dd>
            </div>
            {done && job.finished_at && (
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-muted-foreground">生成好的时间</dt>
                <dd className="tabular-nums">{fmtBJMonthDayTime(job.finished_at)}</dd>
              </div>
            )}
          </dl>
          {item.tone === "running" && (
            <p className="text-body-sm leading-6 text-muted-foreground">可以关掉页面，好了回来这里下载。</p>
          )}
          {downloadable && (
            // 按钮和那行标识分开站：以前两个行内元素挤在一行、紧挨着（2026-11-29）
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <DownloadButton id={id} size="default" className="w-full sm:w-auto" />
              <GeneratedLabel />
            </div>
          )}
          {done && !downloadable && (
            <div className="space-y-3">
              <p className="text-body-sm leading-6 text-muted-foreground">文件已过保存期被清理了。需要的话联系客服，说一下题目和下单时间。</p>
              <Link to={supportHref("thesis_aftersale")} className={cn(buttonVariants({ variant: "outline" }), "rounded-full px-5")}>
                联系客服
              </Link>
            </div>
          )}
          {state === "needs_action" && (
            <div className="space-y-3">
              <p className="text-body-sm leading-6 text-muted-foreground">
                {job.resume_available ? "生成进度已保存，可以从停下的地方接着生成，不用重新下单。" : "这一单没法从断点接着生成，联系客服帮你处理。"}
                {priceNote && <span className="ml-1">{priceNote}</span>}
              </p>
              {job.resume_available ? (
                <div className="flex items-center gap-2">
                  <Button loading={resume.isPending} className="rounded-full px-5" onClick={() => resume.mutate()}>
                    继续生成
                  </Button>
                  <InfoTip text={RESUME_TIP} />
                  <SupportLink className="ml-2" />
                </div>
              ) : (
                <Link to={supportHref("thesis_aftersale")} className={cn(buttonVariants(), "rounded-full px-5")}>
                  联系客服
                </Link>
              )}
              {notice && (
                <p className="flex flex-wrap items-center gap-x-2 text-body-sm text-destructive">
                  <span>{notice.text}</span>
                  {notice.topUp && <TopupAction href={topup.href} label={topup.label} />}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
