import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, Download, FileText, History as HistoryIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CheckDot, choiceClass } from "@/components/ui/choice";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { ProgressStatus } from "@/components/ui/progress-status";
import { Skeleton } from "@/components/ui/skeleton";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { DetectMark } from "@/components/DetectMark";
import { GeneratedLabel } from "@/components/GeneratedLabel";
import { QuickPayRemember } from "@/features/billing/QuickPayRemember";
import { useQuickPay, useSetQuickPay, withinQuickPay } from "@/features/billing/quickPay";
import { copyText } from "@/features/tools/clipboard";
import { chipClass } from "@/lib/segmented";
import { fmtBJMonthDayTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import {
  BUSY_STATES, confirmOrder, downloadOrderFile, fetchOrder, fetchOrders, hideOrder, shortfall,
  type AigcSummary, type Order, type ProductKey, type SeenPrice, type ServiceKey,
} from "@/features/detection/api";

/** 检测与降重三个工作台（查重复率 / 查 AIGC 率 / 降重降 AI 率，pages/tools/DetectionTool.tsx）共用的零件：
 *  左栏的设置卡、检测系统一排胶囊、一单的状态（报价确认 → 进行中 → 结果 / 失败已退款）、历史记录。 */

// ───────────────────────── 左栏与提示 ─────────────────────────

/** 左栏的一张设置卡：小标题 + 内容（照“先选条件、再贴内容”的顺序竖着排） */
export function SideCard({ title, hint, children, className }: {
  title: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-2xl border border-border/70 bg-card p-4 surface-shadow", className)}>
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      <div className="mt-3">{children}</div>
      {hint && <p className="mt-2.5 text-xs leading-5 text-muted-foreground">{hint}</p>}
    </section>
  );
}

/** 一组可点的卡片（改写类型、改写强度）：左边可以放一枚图标 + 标题 + 一句说明 + 右边的价，选中是一抹灰 + 小圆勾。
 *  和查重复率的版本卡（pages/tools/PlagiarismWorkspace.tsx）同一个摆法：记号在左、名称一行、价格固定在右。 */
export function ChoiceList<T extends string>({ value, onChange, items, ariaLabel }: {
  value: T;
  onChange: (value: T) => void;
  items: { value: T; title: string; desc?: string; extra?: React.ReactNode; lead?: React.ReactNode }[];
  ariaLabel: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="space-y-2">
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button key={item.value} type="button" role="radio" aria-checked={active} onClick={() => onChange(item.value)}
            className={choiceClass({ active, className: "flex w-full items-center gap-3 rounded-xl px-3 py-2.5" })}>
            {item.lead}
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{item.title}</span>
              {item.desc && <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{item.desc}</span>}
            </span>
            {item.extra && <span className="shrink-0 text-xs tabular-nums">{item.extra}</span>}
            <CheckDot on={active} />
          </button>
        );
      })}
    </div>
  );
}

/** 检测系统：一排胶囊，单选（全部摆出来，不藏在下拉里）。每家前面一枚自己画的字标（components/DetectMark.tsx），一眼分得开 */
export function PlatformChips({ value, onChange, platforms }: {
  value: string;
  onChange: (value: string) => void;
  platforms: { key: string; label: string }[];
}) {
  return (
    <div role="radiogroup" aria-label="检测系统" className="flex flex-wrap gap-1.5">
      {platforms.map((item) => (
        <button key={item.key} type="button" role="radio" aria-checked={value === item.key} onClick={() => onChange(item.key)}
          className={chipClass({ active: value === item.key, outlined: true, className: "min-h-7 gap-1.5 pl-1.5 pr-2.5" })}>
          <DetectMark name={item.key || item.label} size="xs" decorative />
          {item.label}
        </button>
      ))}
    </div>
  );
}

/** 当前选择：一列“名称 · 值”，最后一行是价 */
export function SummaryCard({ rows, price }: { rows: [string, React.ReactNode][]; price?: React.ReactNode }) {
  return (
    <SideCard title="当前选择">
      <dl className="space-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right">{value || "—"}</dd>
          </div>
        ))}
      </dl>
      {price && <div className="mt-3 border-t border-border/70 pt-3 text-sm">{price}</div>}
    </SideCard>
  );
}

/** 输入 / 结果两栏里的一栏：标题行（左标题、右计数或格式说明）+ 内容 */
export function Pane({ title, aside, children, className }: {
  title: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex min-h-[26rem] flex-col rounded-2xl border border-border/70 bg-card surface-shadow", className)}>
      <header className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
        <h3 className="text-sm font-medium">{title}</h3>
        {aside && <span className="text-xs tabular-nums text-muted-foreground">{aside}</span>}
      </header>
      <div className="flex min-h-0 flex-1 flex-col p-4">{children}</div>
    </section>
  );
}

// ───────────────────────── 一单：报价确认、进行中、结果 ─────────────────────────

const FACT_KEYS = ["product_name", "class_label", "file_name"] as const;

/** 一单现在怎么样：读文件 → 待确认（弹报价框）→ 排队 / 处理中 → 完成（结果）/ 没成功（已退款）。每 3 秒刷一次直到停下。 */
export function OrderStatus({ orderId, onReset, onDone, seenPrice }: {
  orderId: string;
  onReset: () => void;
  /** 这一单是刚才在这一页点主按钮提交的，按钮上写着这个价（小额付款不再确认）：报价和它对得上、金额在上限以内就直接付，
   *  不弹确认框。从历史记录里点开的、整篇论文的那种不传——照旧弹框确认 */
  seenPrice?: SeenPrice | null;
  /** 完成时把这一单交给页面（AIGC 检测把分段明细摆到下面整宽的一块） */
  onDone?: (order: Order) => void;
}) {
  const client = useQueryClient();
  const order = useQuery({
    queryKey: ["detection-order", orderId],
    queryFn: () => fetchOrder(orderId),
    refetchInterval: (query) => {
      const data = query.state.data as Order | undefined;
      return data && BUSY_STATES.has(data.state) ? 3000 : false;
    },
  });
  const data = order.data;
  const [confirming, setConfirming] = useState(false);
  // 小额付款不再确认：价已经写在按钮上、金额在上限以内——直接付（服务端再核对一遍，不放行就照旧弹确认框）
  const quickPay = useQuickPay(Boolean(seenPrice));
  const quickTried = useRef(false);
  useEffect(() => {
    quickTried.current = false;
  }, [orderId]);
  const quick = useMutation({
    mutationFn: (price: string) => confirmOrder(orderId, price, true),
    meta: { quiet: true },
    onSuccess: (next) => {
      client.setQueryData(["detection-order", orderId], next);
      for (const key of ["detection-orders", "quick-pay", "wallet"]) void client.invalidateQueries({ queryKey: [key] });
      if (next.quick_paid) toast.success(`已付 ¥${next.quick_paid.paid_yuan}`, `余额 ¥${next.quick_paid.balance_yuan}`);
    },
    onError: () => setConfirming(true),
  });
  const quoted = data?.state === "quoted";
  const price = data?.price_yuan ?? "";
  const quickWaiting = Boolean(seenPrice) && quickPay.isLoading;
  useEffect(() => {
    if (!quoted || quickWaiting || quickTried.current) return;
    quickTried.current = true;
    const matches = seenPrice === "unit" || (Boolean(seenPrice) && seenPrice === price);
    if (matches && withinQuickPay(quickPay.data, price)) quick.mutate(price);
    else setConfirming(true);
    // quick 是稳定的 mutation 对象，不进依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoted, quickWaiting, seenPrice, price, quickPay.data]);
  useEffect(() => {
    if (data && (data.state === "done" || data.state === "failed")) void client.invalidateQueries({ queryKey: ["detection-orders"] });
    if (data?.state === "done") onDone?.(data);
  }, [client, data, data?.state, onDone]);

  if (order.isLoading) return <Skeleton className="h-48 rounded-xl" />;
  if (order.isError || !data) {
    return <LoadError title="没有读到这一单" error={order.error} retrying={order.isFetching} onRetry={() => void order.refetch()} />;
  }
  const facts = [
    ...FACT_KEYS.map((key) => data.options[key]), data.platform_label, data.rewrite_type_label, data.strength_label,
    data.chars ? `${data.chars.toLocaleString()} 字` : "",
  ].filter(Boolean).join(" · ");

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">{data.state_label}</p>
          {facts && <p className="mt-0.5 text-xs text-muted-foreground">{facts}</p>}
        </div>
        <TextButton onClick={onReset}>再提交一份</TextButton>
      </div>

      {data.state === "parsing" && (
        <ProgressStatus label="正在读取文件、计算字数" details="一般不到一分钟。" />
      )}
      {data.state === "quoted" && quick.isPending && <ProgressStatus label="正在付款并开始处理" />}
      {data.state === "quoted" && !quick.isPending && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/50 px-4 py-3">
          <p className="text-sm">报价 <span className="text-lg font-semibold tabular-nums">¥{data.price_yuan}</span></p>
          <Button onClick={() => setConfirming(true)}>确认并付款</Button>
        </div>
      )}
      {(data.state === "queued" || data.state === "running" || data.state === "review") && (
        <ProgressStatus
          label={data.state === "queued" ? "排队中" : data.service === "plagiarism" ? "检测系统正在比对" : "正在处理"}
          meta={data.progress ? `${data.progress}%` : undefined}
          value={data.progress}
          details={
            data.service === "plagiarism"
              ? "一般 10–60 分钟，可以关掉页面。"
              : "一般一两分钟，可以关掉页面。"
          }
        />
      )}
      {(data.state === "failed" || data.state === "cancelled") && (
        <div role="alert" className="space-y-1 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
          <p className="font-medium">{data.state_label}</p>
          <p className="text-muted-foreground">{data.error || "这一次没有处理成功，请稍后再试或联系客服。"}</p>
          {data.state === "failed" && data.price_yuan && <p className="text-muted-foreground">已付的 ¥{data.price_yuan} 已经退回余额。</p>}
        </div>
      )}
      {data.state === "done" && <ResultView order={data} />}

      <QuoteDialog order={data} open={confirming && data.state === "quoted"} onOpenChange={setConfirming} />
    </div>
  );
}

function QuoteDialog({ order, open, onOpenChange }: { order: Order; open: boolean; onOpenChange: (open: boolean) => void }) {
  const client = useQueryClient();
  // 客户自己关掉过“小额付款不再确认”、这一单又在上限以内：给一个勾选，勾了就重新打开（存在账号上）
  const quickPay = useQuickPay(open);
  const setQuickPay = useSetQuickPay();
  const [remember, setRemember] = useState(false);
  const offerQuick = Boolean(quickPay.data?.available && !quickPay.data.enabled
    && Number(order.price_yuan) <= Number(quickPay.data.limit_yuan));
  const pay = useMutation({
    mutationFn: () => confirmOrder(order.id, order.price_yuan ?? ""),
    meta: { quiet: true },
    onSuccess: (next) => {
      if (offerQuick && remember) setQuickPay.mutate(true);
      client.setQueryData(["detection-order", order.id], next);
      void client.invalidateQueries({ queryKey: ["detection-orders"] });
      onOpenChange(false);
      toast.success("已开始处理", "可以关掉页面。");
    },
    onError: () => void client.invalidateQueries({ queryKey: ["detection-order", order.id] }),
  });
  const short = shortfall(pay.error);
  const rows: [string, string][] = [
    ["服务", order.service_label],
    ["检测版本", order.options.product_name ?? ""],
    ["专业分类", order.options.class_label ?? ""],
    ["检测系统", order.platform_label],
    ["改写强度", order.strength_label],
    ["计费字数", order.chars ? `${order.chars.toLocaleString()} 字` : ""],
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="确认报价" size="md">
      <div className="space-y-4">
        <dl className="space-y-1.5 text-sm">
          {rows.filter(([, value]) => value).map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="space-y-1 border-t border-border/70 pt-3">
          <p className="text-3xl font-semibold tabular-nums">¥{order.price_yuan}</p>
          <p className="text-xs text-muted-foreground">
            {order.service === "plagiarism" ? "按检测系统读出的字数计价" : `按 ${order.units} 个千字计价（不足一千字按一千字）`}
            ；从余额扣，没做成自动退回。
          </p>
        </div>
        {short ? (
          <div role="alert" className="space-y-2 rounded-xl bg-muted/60 px-3 py-2.5 text-sm">
            <p>{short.message}</p>
            <Link className="font-medium underline underline-offset-4" to="/account/wallet">去充值</Link>
          </div>
        ) : pay.isError ? (
          <p role="alert" className="text-sm text-destructive">{(pay.error as Error).message}</p>
        ) : null}
        {offerQuick && (
          <QuickPayRemember limit={quickPay.data?.limit_yuan} checked={remember} onChange={setRemember} />
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>先不用了</Button>
          <Button loading={pay.isPending} onClick={() => pay.mutate()}>确认并付款 ¥{order.price_yuan}</Button>
        </div>
        {order.expires_at && <p className="text-xs text-muted-foreground">报价 {fmtBJMonthDayTime(order.expires_at)} 前有效。</p>}
      </div>
    </Dialog>
  );
}

function ResultView({ order }: { order: Order }) {
  const [busy, setBusy] = useState("");
  const download = async (kind: string, name: string) => {
    setBusy(kind);
    try {
      await downloadOrderFile(order, kind, name);
    } catch (error) {
      toast.error("没有下载成功", (error as Error).message);
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="flex flex-1 flex-col gap-4">
      {order.summary && <AigcScore summary={order.summary} />}
      {order.has_text && order.result_text !== undefined && (
        <div className="flex flex-1 flex-col gap-2">
          <div className="max-h-[28rem] min-h-40 flex-1 overflow-y-auto whitespace-pre-wrap rounded-xl bg-muted/40 p-4 text-sm leading-7">{order.result_text}</div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" onClick={() => void copyText(order.result_text ?? "", "已复制改写结果")}>
              <Copy className="size-4" aria-hidden />复制
            </Button>
            <Button variant="outline" size="sm" loading={busy === "text"} onClick={() => void download("text", "改写结果.txt")}>
              <Download className="size-4" aria-hidden />下载 .txt
            </Button>
            <GeneratedLabel />
          </div>
        </div>
      )}
      {order.files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {order.files.map((item) => (
            <Button key={item.kind} variant={item.kind === "report_html" ? "outline" : "default"} loading={busy === item.kind}
              onClick={() => void download(item.kind, item.name)}>
              <FileText className="size-4" aria-hidden />下载{item.name}
            </Button>
          ))}
        </div>
      )}
      {order.service === "rewrite_file" && <GeneratedLabel />}
      <p className="text-xs text-muted-foreground">请及时下载。</p>
    </div>
  );
}

// ───────────────────────── AIGC 检测结果 ─────────────────────────

const RISK_LABELS: Record<string, string> = { high: "高度疑似", medium: "中度疑似", low: "轻度疑似", none: "未见明显风险" };

function riskTone(risk: string): string {
  if (risk === "high") return "text-destructive";
  if (risk === "medium") return "text-amber-600 dark:text-amber-400";
  return "text-muted-foreground";
}

/** 总体结果：综合 AIGC 率（大字）+ 风险等级 + 三项占比 */
export function AigcScore({ summary }: { summary: AigcSummary }) {
  const ratios: [string, number | null][] = [
    ["人工写作特征", summary.human_ratio], ["疑似", summary.suspect_ratio], ["生成特征", summary.ai_ratio],
  ];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">综合 AIGC 率</p>
          <p className="text-4xl font-semibold tabular-nums">{summary.rate ?? "—"}<span className="text-xl">%</span></p>
        </div>
        <p className={cn("text-sm font-medium", riskTone(summary.risk))}>{RISK_LABELS[summary.risk] ?? (summary.risk || "—")}</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {ratios.map(([label, value]) => (
          <div key={label} className="rounded-xl bg-muted/50 px-3 py-2">
            <p className="text-caption text-muted-foreground">{label}</p>
            <p className="text-sm font-medium tabular-nums">{value ?? "—"}%</p>
          </div>
        ))}
      </div>
      {summary.sentences != null && <p className="text-xs text-muted-foreground">共检测 {summary.sentences} 句。</p>}
    </div>
  );
}

/** 分段明细：每段的疑似度与风险等级，疑似的排在前面 */
export function AigcSegments({ summary }: { summary: AigcSummary }) {
  const segments = [...summary.segments].sort((a, b) => Number(b.flagged) - Number(a.flagged));
  if (!segments.length) return <p className="text-sm text-muted-foreground">这次没有返回分段明细。</p>;
  return (
    <ul className="space-y-2">
      {segments.slice(0, 120).map((item) => (
        <li key={item.index} className={cn("rounded-xl border px-3 py-2 text-sm leading-6", item.risk === "high" && "border-destructive/40")}>
          <div className="mb-0.5 flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">第 {item.index} 段</span>
            <span className={cn("tabular-nums", riskTone(item.risk))}>
              {RISK_LABELS[item.risk] ?? item.risk}{item.confidence != null ? ` · ${item.confidence}%` : ""}
            </span>
          </div>
          {item.text}
        </li>
      ))}
    </ul>
  );
}

// ───────────────────────── 历史记录 ─────────────────────────

/** 这一页的历史记录（按服务筛）：点一条打开它；没在做的能删（客户删除只隐藏） */
export function HistoryList({ product, services, current, onOpen }: {
  product: ProductKey;
  services: ServiceKey[];
  current: string;
  onOpen: (id: string) => void;
}) {
  const client = useQueryClient();
  const list = useQuery({ queryKey: ["detection-orders", product], queryFn: () => fetchOrders(product) });
  const remove = useMutation({
    mutationFn: (id: string) => hideOrder(id),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["detection-orders"] }),
  });
  if (list.isLoading) return <Skeleton className="h-40 rounded-2xl" />;
  if (list.isError) return <LoadError title="没有读到记录" error={list.error} retrying={list.isFetching} onRetry={() => void list.refetch()} />;
  const items = (list.data?.items ?? []).filter((item) => services.includes(item.service));
  if (!items.length) {
    return <EmptyState icon={HistoryIcon} size="sm" title="还没有记录" />;
  }
  return (
    <ul className="divide-y rounded-2xl border border-border/70 bg-card px-4 surface-shadow">
      {items.map((item) => (
        <li key={item.id} className={cn("flex flex-wrap items-center justify-between gap-3 py-3", item.id === current && "opacity-60")}>
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen(item.id)}>
            <p className="truncate text-sm font-medium">{item.options.file_name || item.options.product_name || item.service_label}</p>
            <p className="text-xs text-muted-foreground">
              {[item.service_label, item.state_label, item.price_yuan ? `¥${item.price_yuan}` : "",
                item.created_at ? fmtBJMonthDayTime(item.created_at) : ""].filter(Boolean).join(" · ")}
            </p>
          </button>
          {!BUSY_STATES.has(item.state) && <TextButton onClick={() => remove.mutate(item.id)}>删除</TextButton>}
        </li>
      ))}
    </ul>
  );
}
