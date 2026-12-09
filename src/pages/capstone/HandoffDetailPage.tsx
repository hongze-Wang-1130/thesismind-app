import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Download, FileText, Lock, PenLine, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapse } from "@/components/ui/collapse";
import { Dialog } from "@/components/ui/dialog";
import { FileDrop } from "@/components/ui/file-drop";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { Surface, SurfaceHeader } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import {
  type Handoff,
  type HandoffFile,
  type Quote,
  BADGE_VARIANT,
  STATUS_TONE,
  downloadHandoffFile,
  handoffApiPath,
  sizeText,
} from "@/features/capstone/handoffApi";
import { HandoffContactCard, yuan } from "@/features/capstone/HandoffParts";
import { TopupAction } from "@/features/wallet/TopupAction";
import { useTopupPath, useWalletBalance } from "@/features/wallet/walletApi";
import { ApiError, api, userCancelled } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";
import { fmtBJ, fmtBJMonthDay, fmtBJMonthDayTime } from "@/lib/time";
import { useUploadProgress } from "@/lib/useUpload";
import { cn } from "@/lib/utils";
import { DownloadNotice, downloadProblem } from "@/features/support/DownloadNotice";

/** 转人工需求单详情（/capstone/handoff/<需求单号>）：状态时间线（节点依次点亮）、报价与逐期付款（余额不够去充值）、
 *  交付文件下载（付清后给短链）、联系专人（需求单号 + 客服微信）、留言、我的需求与资料、进度记录、取消 / 删除。
 *  客服回复不推送到浏览器：开着页面时隔一会儿看一眼。 */


/** 时间线：做完的节点依次轻弹点亮，连线从左往右长过去（电脑横排、手机竖排） */
function Timeline({ handoff }: { handoff: Handoff }) {
  const [lit, setLit] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setLit(true), 60);
    return () => window.clearTimeout(timer);
  }, []);
  const nodes = handoff.timeline;
  return (
    <ol className="grid gap-0 sm:flex sm:items-start" aria-label="进度">
      {nodes.map((node, index) => {
        const done = node.state === "done";
        const here = node.state === "current";
        const cancelled = node.state === "cancelled";
        const reached = done || here || cancelled;
        const nextReached = index < nodes.length - 1 && nodes[index + 1].state !== "todo";
        return (
          <li key={node.key} className="relative flex gap-3 pb-5 last:pb-0 sm:flex-1 sm:flex-col sm:items-center sm:gap-2 sm:pb-0 sm:text-center">
            {index < nodes.length - 1 && (
              <>
                <span aria-hidden className="absolute left-[11px] top-6 h-[calc(100%-24px)] w-px overflow-hidden bg-border sm:hidden">
                  <span className="line-fill absolute inset-0 origin-top bg-foreground" style={{ transform: `scaleY(${lit && nextReached ? 1 : 0})`, transitionDelay: `${index * 90}ms` }} />
                </span>
                <span aria-hidden className="absolute left-[calc(50%+16px)] right-[calc(-50%+16px)] top-3 hidden h-px overflow-hidden bg-border sm:block">
                  <span className="line-fill absolute inset-0 bg-foreground" style={{ transform: `scaleX(${lit && nextReached ? 1 : 0})`, transitionDelay: `${index * 90}ms` }} />
                </span>
              </>
            )}
            <span
              key={`${node.key}-${node.state}`}
              className={cn(
                "relative z-[1] flex size-6 shrink-0 items-center justify-center rounded-full text-2xs font-medium transition-colors duration-300",
                reached ? "handoff-node" : "",
                done && "bg-foreground text-background",
                here && "bg-foreground text-background ring-4 ring-foreground/10",
                cancelled && "bg-muted-foreground text-background",
                !reached && "border border-border bg-background text-muted-foreground",
              )}
              style={{ "--d": `${index * 90}ms` } as React.CSSProperties}
            >
              {done ? <Check className="size-3.5" strokeWidth={3} /> : cancelled ? "×" : index + 1}
            </span>
            <span className="min-w-0 pt-0.5 sm:pt-0">
              <span className={cn("block text-body-sm leading-5", reached ? "font-medium text-foreground" : "text-muted-foreground")}>{node.label}</span>
              <span className="block text-2xs leading-4 text-muted-foreground">{node.at ? fmtBJMonthDayTime(node.at) : ""}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function QuoteRow({ quote, onPay, canPay }: { quote: Quote; onPay: () => void; canPay: boolean }) {
  const paid = quote.status === "paid";
  return (
    <li className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
      <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-caption font-medium", paid ? "bg-foreground text-background" : "bg-muted text-muted-foreground")}>
        {paid ? <Check key="paid" className="check-pop size-3.5" strokeWidth={3} /> : quote.seq}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-body-lg leading-6">{quote.name}</p>
        <p className="text-caption leading-5 text-muted-foreground">
          {paid ? `已付 · ${fmtBJ(quote.paid_at)}` : quote.note || "待付"}
          {Number(quote.refunded_yuan) > 0 && ` · 已退 ${yuan(quote.refunded_yuan)}`}
        </p>
      </div>
      <span className="shrink-0 text-lead font-semibold tabular-nums" data-no-convert>{yuan(quote.price_yuan)}</span>
      {!paid && canPay && (
        <Button size="sm" className="press shrink-0" onClick={onPay}>付款</Button>
      )}
    </li>
  );
}

function FileRow({ file, handoffId, lockedText }: { file: HandoffFile; handoffId: string; lockedText?: string }) {
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const download = async () => {
    setBusy(true);
    try {
      await downloadHandoffFile(handoffId, file.id);
    } catch (error) {
      const problem = downloadProblem(error);
      toast.error(problem.title, problem.message);
      // 整单退款了（410 handoff_refunded）：刷新需求单，文件变成锁着、下面那块说明跟着出来
      if (problem.blocking) void client.invalidateQueries({ queryKey: ["handoff", handoffId] });
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="flex items-center gap-3 rounded-xl bg-muted/60 px-3.5 py-2.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground shadow-xs">
        <FileText className="size-4" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-body font-medium">{file.name}</p>
        <p className="truncate text-caption text-muted-foreground">{`${file.kind_label} · ${sizeText(file.size)} · ${fmtBJMonthDay(file.created_at)}`}</p>
      </div>
      {file.downloadable ? (
        <TextButton tone="default" loading={busy} onClick={() => void download()} aria-label={`下载 ${file.name}`}>
          <Download />
          下载
        </TextButton>
      ) : (
        <span className="inline-flex shrink-0 items-center gap-1 text-caption text-muted-foreground">
          <Lock className="size-3.5" />
          {lockedText || "暂不能下载"}
        </span>
      )}
    </li>
  );
}

function Messages({ handoff }: { handoff: Handoff }) {
  const client = useQueryClient();
  const [body, setBody] = useState("");
  const send = useMutation({
    mutationFn: () => api.post<Handoff>(`${handoffApiPath(handoff.id)}/messages`, { body }),
    onSuccess: (next) => {
      setBody("");
      client.setQueryData(["handoff", handoff.id], next);
    },
  });
  return (
    <Surface className="space-y-4">
      <SurfaceHeader title="留言" info="和对接你的客服在这里说；客服回复了会显示在这里，也可以直接加微信聊。" />
      <ul className="space-y-2.5">
        {handoff.messages.map((message, index) => {
          const mine = message.author_role === "user";
          return (
            <li key={message.id} className={cn("bubble-in flex", mine ? "justify-end" : "justify-start")} style={{ animationDelay: `${Math.min(index, 6) * 40}ms` }}>
              <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2.5 text-body leading-6", mine ? "bg-foreground text-background" : "bg-muted")}>
                <p className="whitespace-pre-wrap break-words">{index === 0 && mine ? "提交了需求单" : message.body}</p>
                <p className={cn("mt-1 text-2xs", mine ? "text-background/60" : "text-muted-foreground")}>
                  {`${mine ? "我" : "客服"} · ${fmtBJMonthDayTime(message.created_at)}`}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex items-end gap-2">
        <Textarea rows={2} value={body} maxLength={4000} placeholder="想补充什么、问什么，写在这里" onChange={(event) => setBody(event.target.value)} className="min-h-11 flex-1 rounded-2xl" />
        <Button className="press size-11 shrink-0 rounded-full p-0" aria-label="发送" loading={send.isPending} disabled={!body.trim()} onClick={() => send.mutate()}>
          <Send className="size-4" />
        </Button>
      </div>
      {send.isError && <p className="text-sm text-destructive">{(send.error as Error).message}</p>}
    </Surface>
  );
}

/** 提交以后补 / 改需求单（2026-10-29 体检 B4：提交页写“题目还没定可以先空着”，以前提交以后没有地方补）：题目没结束都能改，
 *  学校、补充说明在付款前能改；改了客服那边的对话里有一句、进度里记一条 */
function EditDetails({ handoff, open, onOpenChange }: { handoff: Handoff; open: boolean; onOpenChange: (open: boolean) => void }) {
  const client = useQueryClient();
  const [title, setTitle] = useState(handoff.title);
  const [school, setSchool] = useState(handoff.school);
  const [note, setNote] = useState(handoff.note);
  const [openedAt, setOpenedAt] = useState(false);
  if (open && !openedAt) {
    setOpenedAt(true);
    setTitle(handoff.title);
    setSchool(handoff.school);
    setNote(handoff.note);
  }
  if (!open && openedAt) setOpenedAt(false);
  const details = Boolean(handoff.can?.edit_details);
  const save = useMutation({
    mutationFn: () => api.patch<Handoff>(handoffApiPath(handoff.id), {
      title: title.trim(), ...(details ? { school: school.trim(), note: note.trim() } : {}),
    }),
    onSuccess: (next) => {
      client.setQueryData(["handoff", handoff.id], next);
      onOpenChange(false);
      toast.success("需求单已更新", "客服那边看得到你改了什么。");
    },
    meta: { quiet: true },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="补充 / 修改需求" description={details ? "付款前题目、学校和补充说明都能改" : "已经付款开工了：题目能改，别的在留言里和客服说"}>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="handoff-title">题目</Label>
          <Input id="handoff-title" value={title} maxLength={200} placeholder="还没定可以先空着" onChange={(event) => setTitle(event.target.value)} />
        </div>
        {details && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="handoff-school">学校</Label>
              <Input id="handoff-school" value={school} maxLength={128} onChange={(event) => setSchool(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="handoff-note">补充说明</Label>
              <Textarea id="handoff-note" rows={3} value={note} maxLength={2000} onChange={(event) => setNote(event.target.value)} />
            </div>
          </>
        )}
        {save.isError && <p className="text-body-sm text-destructive" role="alert">{(save.error as Error).message}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>取消</Button>
          <Button loading={save.isPending} onClick={() => save.mutate()}>保存</Button>
        </div>
      </div>
    </Dialog>
  );
}

function Requirement({ handoff, onEdit }: { handoff: Handoff; onEdit?: () => void }) {
  const client = useQueryClient();
  // 一个资料都还没传、还能传：默认摊开（提交页说“资料可以先跳过、提交后补”，以前补的地方收在折叠里，2026-10-29 体检 B4）
  const [open, setOpen] = useState(() => handoff.files.materials.length === 0 && Boolean(handoff.can?.upload));
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);
  const [unsent, setUnsent] = useState<File[]>([]);
  // 上传进度（文件名 · 已上传 x% · 取消）在 FileDrop 框里画（2026-12 等待反馈补齐）；一个一个传，没成的留一行能重试
  const progress = useUploadProgress();
  const upload = async (files: File[]) => {
    setUploading(true);
    setUploadError(null);
    let index = 0;
    try {
      for (const [at, file] of files.entries()) {
        index = at;
        const form = new FormData();
        form.append("file", file);
        form.append("kind", "other");
        const next = await progress.track(file.name, (options) => api.upload<Handoff>(`${handoffApiPath(handoff.id)}/files`, form, options));
        client.setQueryData(["handoff", handoff.id], next);
      }
      toast.success("资料传好了");
    } catch (error) {
      if (!userCancelled(error)) toast.error("没有传成功", (error as Error).message);
      setUploadError(error);
      // 前面传上的不再重传：重试只传这一个和后面的
      setUnsent(files.slice(index));
    } finally {
      setUploading(false);
    }
  };
  const deadlines = [["midterm", "中期检查"], ["final", "终稿"], ["defense", "答辩"]] as const;
  return (
    <Surface className="space-y-3">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 text-left">
        <span>
          <span className="block text-title font-semibold tracking-tight">我的需求</span>
          <span className="block text-caption text-muted-foreground">{handoff.deliverables.map((item) => item.name).join("、")}</span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-300", open && "rotate-180")} />
      </button>
      <Collapse open={open}>
        <div className="space-y-5 pt-2">
          <dl className="grid gap-x-6 gap-y-2 text-body sm:grid-cols-2">
            {[
              ["专业", `${handoff.major}（${handoff.degree_level}）`],
              ["学校", handoff.school || "没填"],
              ["题目", handoff.title || "还没定"],
              ["预算", handoff.budget_label],
              ...deadlines.filter(([key]) => handoff.deadlines[key]).map(([key, label]) => [label, handoff.deadlines[key] as string]),
              ...(handoff.software.length ? [["指定软件", handoff.software.join("、")]] : []),
            ].map(([label, value]) => (
              <div key={label} className="flex gap-3">
                <dt className="w-16 shrink-0 text-muted-foreground">{label}</dt>
                <dd className="min-w-0 break-words">{value}</dd>
              </div>
            ))}
          </dl>
          <ul className="space-y-3">
            {handoff.deliverables.map((item) => (
              <li key={item.id} className="rounded-xl bg-muted/50 px-4 py-3">
                <p className="text-body font-medium">{item.name}</p>
                {item.spec.length > 0 && (
                  <p className="mt-1 text-body-sm leading-6 text-muted-foreground">{item.spec.map((line) => `${line.label} ${line.value}`).join(" · ")}</p>
                )}
                {item.note && <p className="mt-1 text-body-sm leading-6">{item.note}</p>}
              </li>
            ))}
          </ul>
          {handoff.note && <p className="whitespace-pre-wrap text-body leading-6">{handoff.note}</p>}
          {onEdit && (
            <TextButton tone="default" onClick={onEdit}>
              <PenLine />
              补充 / 修改需求
            </TextButton>
          )}
          <div className="space-y-2">
            <p className="text-body-sm font-medium text-muted-foreground">{`资料 ${handoff.files.materials.length} 个`}</p>
            {handoff.files.materials.length > 0 && (
              <ul className="space-y-2">
                {handoff.files.materials.map((file) => (
                  <FileRow key={file.id} file={file} handoffId={handoff.id} />
                ))}
              </ul>
            )}
            {handoff.can?.upload && (
              <FileDrop multiple busy={uploading} busyLabel="已上传，正在存好…" upload={progress} error={uploadError} onRetry={() => void upload(unsent)} label="补充资料" hint="任务书、规范、样例、底图、照片都行" onFiles={(files) => void upload(files)} className="py-5" />
            )}
          </div>
        </div>
      </Collapse>
    </Surface>
  );
}

function Activity({ handoff }: { handoff: Handoff }) {
  const [open, setOpen] = useState(false);
  const events = [...handoff.events].reverse();
  return (
    <Surface className="space-y-3">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 text-left">
        <span className="text-title font-semibold tracking-tight">进度记录</span>
        <span className="inline-flex items-center gap-1 text-caption text-muted-foreground">
          {`${events.length} 条`}
          <ChevronDown className={cn("size-4 transition-transform duration-300", open && "rotate-180")} />
        </span>
      </button>
      <Collapse open={open}>
        <ol className="space-y-3 pt-2">
          {events.map((event) => (
            <li key={event.id} className="flex gap-3 text-body-sm leading-6">
              <span className="w-24 shrink-0 tabular-nums text-muted-foreground">{fmtBJMonthDayTime(event.at)}</span>
              <span className="min-w-0">
                <span className="text-muted-foreground">{`${event.actor} · `}</span>
                {event.summary}
              </span>
            </li>
          ))}
        </ol>
      </Collapse>
    </Surface>
  );
}

function CancelDialog({ handoff, open, onOpenChange }: { handoff: Handoff; open: boolean; onOpenChange: (open: boolean) => void }) {
  const client = useQueryClient();
  const [reason, setReason] = useState("");
  const mode = handoff.can?.cancel || "";
  const cancel = useMutation({
    mutationFn: () => api.post<{ handoff: Handoff; refunded_yuan: string; mode: string }>(`${handoffApiPath(handoff.id)}/cancel`, { reason }),
    onSuccess: (reply) => {
      client.setQueryData(["handoff", handoff.id], reply.handoff);
      client.invalidateQueries({ queryKey: ["handoffs"] });
      client.invalidateQueries({ queryKey: ["wallet"] });
      onOpenChange(false);
      if (reply.mode === "request") toast.success("取消申请已提交", "客服会联系你核对进度，商量退多少。");
      else if (Number(reply.refunded_yuan) > 0) toast.success("已取消", `${yuan(reply.refunded_yuan)} 已退回余额。`);
      else toast.success("已取消");
    },
    meta: { quiet: true },
  });
  const paid = handoff.totals.paid_yuan;
  const text =
    mode === "refund"
      ? `专人还没开工，取消后已付的 ${yuan(paid)} 全额退回余额。`
      : mode === "request"
        ? "专人已经开工了：提交取消申请后，客服会核对进度，按已经做了多少和你商量退款。"
        : "还没付款，取消后这张需求单就结束了；以后想做可以重新提交。";
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={mode === "request" ? "申请取消" : "取消需求单"} description={handoff.id}>
      <div className="space-y-4">
        <p className="text-body leading-6">{text}</p>
        <Textarea rows={3} value={reason} maxLength={300} placeholder={mode === "request" ? "为什么要取消（必填）" : "为什么要取消（选填）"} onChange={(event) => setReason(event.target.value)} />
        {cancel.isError && <p className="text-sm text-destructive">{(cancel.error as Error).message}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>先不了</Button>
          <Button variant="destructive" loading={cancel.isPending} disabled={mode === "request" && !reason.trim()} onClick={() => cancel.mutate()}>
            {mode === "request" ? "提交申请" : "确认取消"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function PayDialog({ handoff, quote, onClose }: { handoff: Handoff; quote: Quote | null; onClose: () => void }) {
  const client = useQueryClient();
  const topup = useTopupPath(Boolean(quote));
  const balance = useWalletBalance(Boolean(quote));
  const [problem, setProblem] = useState("");
  useEffect(() => setProblem(""), [quote?.id]);
  const pay = useMutation({
    mutationFn: (q: Quote) => api.post<{ handoff: Handoff; balance_yuan: string; replayed: boolean }>(
      `${handoffApiPath(handoff.id)}/quotes/${q.id}/pay`, { expected_price_yuan: q.price_yuan }),
    onSuccess: (reply, q) => {
      client.setQueryData(["handoff", handoff.id], reply.handoff);
      client.invalidateQueries({ queryKey: ["wallet"] });
      client.invalidateQueries({ queryKey: ["handoffs"] });
      onClose();
      toast.success(`「${q.name}」付好了`, reply.handoff.status === "paid" ? "专人会尽快开工，有进展会显示在这一页。" : `余额还剩 ${yuan(reply.balance_yuan)}。`);
    },
    onError: (error) => {
      if (userCancelled(error)) return;
      const detail = (error instanceof ApiError ? error.detail : null) as { code?: string } | null;
      if (detail?.code === "price_changed") {
        void client.invalidateQueries({ queryKey: ["handoff", handoff.id] });
        setProblem("报价刚调整过，按新的价格再确认一次。");
        return;
      }
      setProblem((error as Error).message);
    },
    meta: { quiet: true },
  });
  const current = Number(balance.data ?? NaN);
  const price = Number(quote?.price_yuan ?? 0);
  const short = Number.isFinite(current) && current < price;
  return (
    <Dialog open={Boolean(quote)} onOpenChange={(open) => { if (!open) onClose(); }} title="确认付款" description={`需求单 ${handoff.id}`}>
      {quote && (
        <div className="space-y-5">
          <div className="flex items-baseline justify-between rounded-xl bg-secondary/60 px-4 py-3">
            <span className="text-sm text-muted-foreground">{quote.name}</span>
            <span className="text-2xl font-semibold tabular-nums" data-no-convert>{yuan(quote.price_yuan)}</span>
          </div>
          {quote.note && <p className="text-sm text-muted-foreground">{quote.note}</p>}
          <p className="text-sm text-muted-foreground" data-no-convert>
            {balance.data !== undefined ? `用余额支付，现在余额 ${yuan(balance.data)}。` : "用余额支付。"}
            {handoff.status === "quoted" ? " 付款后安排专人开工；开工前取消全额退回。" : ""}
          </p>
          {short && (
            <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning-foreground dark:text-warning" data-no-convert>
              {`余额不够，还差 ${yuan(price - current)}。`}
              <TopupAction href={topup.href} label={topup.label} className="ml-1" onLeave={onClose} />
            </p>
          )}
          {problem && <p className="text-sm text-destructive" role="alert">{problem}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>先不了</Button>
            <Button loading={pay.isPending} disabled={short} onClick={() => pay.mutate(quote)}>{`确认支付 ${yuan(quote.price_yuan)}`}</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function Detail({ handoff }: { handoff: Handoff }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [paying, setPaying] = useState<Quote | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [editing, setEditing] = useState(false);
  const due = Number(handoff.totals.due_yuan);
  const firstDue = handoff.quotes.find((quote) => quote.status === "pending") ?? null;
  const confirm = useMutation({
    mutationFn: () => api.post<Handoff>(`${handoffApiPath(handoff.id)}/confirm`),
    onSuccess: (next) => {
      client.setQueryData(["handoff", handoff.id], next);
      client.invalidateQueries({ queryKey: ["handoffs"] });
      toast.success("已确认完成", "祝答辩顺利。");
    },
  });
  const hide = useMutation({
    mutationFn: () => api.del(`${handoffApiPath(handoff.id)}`),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["handoffs"] });
      toast.success("已从列表里删除");
      navigate("/capstone/handoff", { replace: true });
    },
  });
  const can = handoff.can;
  const deliveries = handoff.files.deliveries;
  // 付过的各期都全额退回了：交付文件不能再下载（和成品、毕设开发同一条规则，部分退款照常能下）
  const refundedAll = Number(handoff.totals.paid_yuan) > 0 && Number(handoff.totals.refunded_yuan) >= Number(handoff.totals.paid_yuan);
  const showDeliveries = deliveries.length > 0 || handoff.offline_delivered || ["delivered", "completed"].includes(handoff.status);

  return (
    <div className="space-y-5 pb-4">
      <BackLink title={`需求单 ${handoff.id}`} />
      <header className="view-enter space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-body-sm tracking-wider text-muted-foreground" data-no-convert>{handoff.id}</span>
          <Badge key={handoff.status} variant={BADGE_VARIANT[STATUS_TONE[handoff.status]]} className="view-enter">{handoff.status_label}</Badge>
        </div>
        <h1 className="text-heading-lg font-semibold leading-tight tracking-tight sm:text-display-sm">{handoff.title || `${handoff.major} 毕设`}</h1>
        {!handoff.title && handoff.can?.edit_title && (
          <p className="flex flex-wrap items-center gap-x-2 text-body-sm text-muted-foreground" data-testid="handoff-title-missing">
            <span>题目还没定</span>
            <TextButton tone="default" onClick={() => setEditing(true)}>补题目</TextButton>
          </p>
        )}
        <p className="text-body text-muted-foreground">{handoff.hint}</p>
      </header>
      {handoff.can?.edit_title && <EditDetails handoff={handoff} open={editing} onOpenChange={setEditing} />}

      <Surface className="view-enter" style={{ animationDelay: "60ms" }}>
        <Timeline handoff={handoff} />
      </Surface>

      {handoff.cancel_requested && (
        <p className="bubble-in rounded-xl bg-warning/10 px-4 py-3 text-body leading-6">{`你申请了取消（${handoff.cancel_request_reason}），客服会联系你核对进度、商量退款。`}</p>
      )}
      {handoff.status === "cancelled" && handoff.cancel_reason && (
        <p className="rounded-xl bg-muted px-4 py-3 text-body leading-6 text-muted-foreground">{`取消原因：${handoff.cancel_reason}`}</p>
      )}

      <Surface className="view-enter space-y-4" style={{ animationDelay: "100ms" }}>
        <SurfaceHeader title="报价" info="专人看过需求后报价，可以分几期（定金、尾款）。每一期确认后用余额付；开工前取消全额退回。" />
        {handoff.quotes.length === 0 ? (
          <div className="space-y-3">
            <p className="text-body text-muted-foreground">{handoff.status === "cancelled" ? "没有报价" : "专人正在看你的需求，报价出来会显示在这里。"}</p>
            {handoff.status !== "cancelled" && (
              <div className="space-y-2" aria-hidden>
                <span className="skeleton block h-4 w-2/3 rounded-full" />
                <span className="skeleton block h-4 w-1/2 rounded-full" />
              </div>
            )}
          </div>
        ) : (
          <>
            <ul className="divide-y divide-border/60">
              {handoff.quotes.map((quote) => (
                <QuoteRow key={quote.id} quote={quote} canPay={Boolean(can?.pay)} onPay={() => setPaying(quote)} />
              ))}
            </ul>
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border/60 pt-3 text-body-sm text-muted-foreground">
              <span data-no-convert>{`合计 ${yuan(handoff.totals.total_yuan)} · 已付 ${yuan(handoff.totals.paid_yuan)}${Number(handoff.totals.refunded_yuan) > 0 ? ` · 已退 ${yuan(handoff.totals.refunded_yuan)}` : ""}`}</span>
              {due > 0 && <span className="font-medium text-foreground" data-no-convert>{`待付 ${yuan(due)}`}</span>}
            </div>
          </>
        )}
      </Surface>

      {showDeliveries && (
        <Surface className="view-enter space-y-3" style={{ animationDelay: "140ms" }}>
          <SurfaceHeader title="交付文件" info="专人做好的文件放在这里；付清以后可以下载，下载链接几分钟内有效。" />
          {handoff.offline_delivered && <p className="text-body text-muted-foreground">专人已经线下发给你了；有问题在下面留言。</p>}
          {deliveries.length > 0 ? (
            <ul className="space-y-2">
              {deliveries.map((file) => (
                <FileRow key={file.id} file={file} handoffId={handoff.id}
                  lockedText={due > 0 ? `付清 ${yuan(due)} 后可下载` : refundedAll ? "已全额退款" : handoff.status === "cancelled" ? "需求单已取消" : undefined} />
              ))}
            </ul>
          ) : (
            !handoff.offline_delivered && <p className="text-body text-muted-foreground">还没有交付文件。</p>
          )}
          {refundedAll && deliveries.length > 0 && (
            <DownloadNotice title="这张需求单已经全额退款" message="交付文件照常列在这里，但不能再下载了。有疑问可以联系客服。" line="capstone_handoff" />
          )}
          {can?.confirm && (
            <Button className="press h-11 w-full rounded-full sm:w-auto sm:px-8" loading={confirm.isPending} onClick={() => confirm.mutate()}>
              没问题，确认完成
            </Button>
          )}
        </Surface>
      )}

      <Surface className="view-enter space-y-4" style={{ animationDelay: "180ms" }}>
        <SurfaceHeader title="联系专人" info="加客服微信时报需求单号，客服直接调出你的需求。" />
        <HandoffContactCard code={handoff.id} compact />
      </Surface>

      <Messages handoff={handoff} />
      <Requirement handoff={handoff} onEdit={handoff.can?.edit_title ? () => setEditing(true) : undefined} />
      <Activity handoff={handoff} />

      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-2">
        {can?.cancel && (
          <TextButton tone="danger" onClick={() => setCancelling(true)}>{can.cancel === "request" ? "申请取消" : "取消需求单"}</TextButton>
        )}
        {can?.hide && (
          <TextButton
            tone="danger"
            loading={hide.isPending}
            onClick={async () => {
              // 站内确认框（lib/confirm）：删除只是从你的列表里隐藏，报价、付款和交付记录平台都留着（门户体检：以前点了直接删）
              const ok = await confirmAction({
                title: "从列表里删除这张需求单？",
                description: "删除后你的需求单列表里不再显示它；报价、付款和交付记录平台都留着，要找回联系客服。",
                confirmLabel: "删除",
                tone: "danger",
              });
              if (ok) hide.mutate();
            }}
          >
            从列表里删除
          </TextButton>
        )}
      </div>

      {/* 有待付的：手机上吸底一条，付款常在手边 */}
      {due > 0 && firstDue && can?.pay && (
        <div className="sticky bottom-3 z-10 sm:hidden">
          <div className="glass-menu flex items-center gap-3 rounded-2xl px-4 py-2.5">
            <div className="min-w-0">
              <p className="text-caption text-muted-foreground">{`待付 · ${firstDue.name}`}</p>
              <p className="text-xl font-semibold tabular-nums" data-no-convert>{yuan(firstDue.price_yuan)}</p>
            </div>
            <Button className="press ml-auto h-11 rounded-full px-6" onClick={() => setPaying(firstDue)}>付款</Button>
          </div>
        </div>
      )}

      <PayDialog handoff={handoff} quote={paying} onClose={() => setPaying(null)} />
      <CancelDialog handoff={handoff} open={cancelling} onOpenChange={setCancelling} />
    </div>
  );
}

export function HandoffDetailPage() {
  const { handoffId = "" } = useParams();
  const query = useQuery({
    queryKey: ["handoff", handoffId],
    queryFn: () => api.get<Handoff>(handoffApiPath(handoffId)),
    refetchInterval: 30000,
  });
  return (
    <div className="mx-auto w-full max-w-2xl">
      {query.data ? (
        <Detail handoff={query.data} />
      ) : query.isError ? (
        <div className="space-y-4">
          <BackLink title="需求单" />
          <LoadError title="需求单读不出来" error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
        </div>
      ) : (
        <div className="space-y-4">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-24" />
          <Skeleton className="h-40" />
        </div>
      )}
    </div>
  );
}
