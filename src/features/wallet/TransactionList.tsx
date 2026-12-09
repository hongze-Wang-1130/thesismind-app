import {
  ArrowDownLeft,
  BadgeCheck,
  ChevronRight,
  FileText,
  Gift,
  HandCoins,
  type LucideIcon,
  RotateCcw,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { cn } from "@/lib/utils";
import { fmtBJ, fmtBJMonthDayTime } from "@/lib/time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { DetailList } from "@/components/ui/summary-row";
import { monthTitle, useWalletHistory, type WalletGroup, type WalletTx, yuanText } from "@/features/wallet/walletApi";

/** 钱包明细：全部 / 充值 / 消费 / 退款，按月分组（月合计），一页一页往下加载，点一笔看详情。
 *  ``compact``：个人中心里只摆最近几笔，不分页签、不分页，底下“全部明细 ›”。 */

const ICON: Record<string, LucideIcon> = {
  recharge: ArrowDownLeft,
  consume: FileText,
  plan_purchase: BadgeCheck,
  refund: RotateCcw,
  agent_credit: HandCoins,
  agent_reclaim: HandCoins,
  admin_adjust: SlidersHorizontal,
  promo_transfer: Gift,
  member_gift: Gift,
};

const TABS: { value: WalletGroup; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "recharge", label: "充值" },
  { value: "consume", label: "消费" },
  { value: "refund", label: "退款" },
];

function badgeVariant(tx: WalletTx): "warning" | "success" | "muted" | "outline" {
  if (tx.status === "void") return "muted";
  if (tx.status === "pending") return "warning";
  return tx.badge === "已到账" || tx.badge === "已退回" ? "success" : "outline";
}

function amountClass(tx: WalletTx): string {
  if (tx.status === "void") return "text-muted-foreground line-through";
  if (tx.status === "pending") return "text-muted-foreground";
  // 进账、出账都是正文色，靠“+ / −”分（2026-10-14 黑白主题：以前进账的数字和图标底都是绿色，一屏账单花花绿绿）
  return "text-foreground";
}

function signed(tx: WalletTx): string {
  const value = Math.abs(Number(tx.amount_yuan));
  return `${tx.direction === "in" ? "+" : "−"}¥${value.toFixed(2)}`;
}

function Row({ tx, onOpen }: { tx: WalletTx; onOpen: () => void }) {
  const Icon = ICON[tx.kind] ?? Wallet;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-[4.5rem] w-full items-center gap-3 rounded-xl px-2 py-3 text-left transition-colors duration-200 hover:bg-accent/50 motion-reduce:transition-none"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-lg">{tx.title}</span>
        <span className="block text-xs text-muted-foreground">{fmtBJMonthDayTime(tx.created_at)}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <span className={cn("text-body-lg font-semibold tabular-nums", amountClass(tx))}>{signed(tx)}</span>
        {tx.badge && <Badge variant={badgeVariant(tx)}>{tx.badge}</Badge>}
      </span>
    </button>
  );
}

function DetailSheet({ tx, onClose }: { tx: WalletTx | null; onClose: () => void }) {
  const related = tx?.related ?? null;
  const projectId = related && "project_id" in related ? related.project_id : undefined;
  return (
    <Sheet open={Boolean(tx)} onOpenChange={(open) => !open && onClose()} title={tx?.title || "明细"}>
      {tx && (
        <div className="space-y-5">
          <div className="rounded-2xl bg-secondary/60 px-5 py-6 text-center">
            <p className={cn("text-3xl font-semibold tabular-nums tracking-tight", amountClass(tx))}>{signed(tx)}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {tx.kind_label}
              {tx.badge ? ` · ${tx.badge}` : ""}
            </p>
          </div>
          <DetailList
            rows={[
              { key: "time", label: "时间", value: fmtBJ(tx.created_at) || tx.created_at },
              { key: "id", label: "交易单号", value: <span className="font-mono">{tx.id}</span> },
              ...(related?.order_no
                ? [{ key: "order", label: "订单号", value: <span className="font-mono">{related.order_no}</span> }]
                : []),
              ...(tx.status === "done"
                ? [{ key: "after", label: "余额", value: yuanText(tx.balance_after), sub: "这一笔之后的余额" }]
                : [{ key: "after", label: "余额", value: tx.status === "void" ? "没有入账" : "还没进余额", sub: tx.status_label }]),
              ...(tx.note ? [{ key: "note", label: "备注", value: tx.note }] : []),
            ]}
          />
          {projectId && (
            <Link to={`/projects/${projectId}`} className="flex items-center justify-between rounded-xl border px-4 py-3 text-sm hover:bg-accent/40">
              去看这篇论文
              <ChevronRight className="size-4 text-muted-foreground" />
            </Link>
          )}
          {!projectId && related?.type === "recharge" && (
            <p className="text-xs text-muted-foreground">进度见上方充值卡片。</p>
          )}
        </div>
      )}
    </Sheet>
  );
}

export function TransactionList({ compact = false }: { compact?: boolean }) {
  const [group, setGroup] = useState<WalletGroup>("all");
  const [open, setOpen] = useState<WalletTx | null>(null);
  const history = useWalletHistory(compact ? "all" : group, compact ? 5 : 20);
  const pages = history.data?.pages ?? [];
  const items = pages.flatMap((page) => page.transactions);
  const totals = Object.assign({}, ...pages.map((page) => page.month_totals)) as Record<string, { in_yuan: string; out_yuan: string }>;
  const months: { month: string; rows: WalletTx[] }[] = [];
  for (const tx of items) {
    const last = months[months.length - 1];
    if (last && last.month === tx.month) last.rows.push(tx);
    else months.push({ month: tx.month, rows: [tx] });
  }

  return (
    <div className="space-y-4">
      {!compact && <Segmented ariaLabel="明细类型" value={group} onChange={setGroup} options={TABS} />}
      {history.isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : history.isError ? (
        // 读失败和“还没有”分开、给重试（components/ui/load-error.tsx），不只摆一行红字
        <LoadError title="收支明细加载失败" error={history.error} compact retrying={history.isFetching} onRetry={() => void history.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon={Wallet} size="sm" title={group === "all" ? "还没有任何收支" : `还没有${TABS.find((tab) => tab.value === group)?.label}记录`}>
          {group === "all" ? "充值以后，每一笔进出都会记在这里。" : null}
        </EmptyState>
      ) : compact ? (
        <div className="divide-y divide-border/60">
          {items.map((tx) => <Row key={tx.id} tx={tx} onOpen={() => setOpen(tx)} />)}
        </div>
      ) : (
        <div className="space-y-6">
          {months.map(({ month, rows }) => (
            <section key={month} className="space-y-1 animate-in fade-in duration-300 motion-reduce:animate-none">
              <div className="sticky top-14 z-10 -mx-2 flex items-baseline justify-between bg-background/85 px-2 py-2 backdrop-blur">
                <h3 className="text-sm font-semibold">{monthTitle(month)}</h3>
                {totals[month] && (
                  <p className="text-xs text-muted-foreground tabular-nums">
                    收入 {yuanText(totals[month].in_yuan)} · 支出 {yuanText(totals[month].out_yuan)}
                  </p>
                )}
              </div>
              <div className="divide-y divide-border/60">
                {rows.map((tx) => <Row key={tx.id} tx={tx} onOpen={() => setOpen(tx)} />)}
              </div>
            </section>
          ))}
          {history.hasNextPage && (
            <div className="flex justify-center">
              <Button variant="outline" loading={history.isFetchingNextPage} onClick={() => history.fetchNextPage()}>
                加载更多
              </Button>
            </div>
          )}
          {!history.hasNextPage && items.length > 0 && <p className="text-center text-xs text-muted-foreground">没有更早的了</p>}
        </div>
      )}
      <DetailSheet tx={open} onClose={() => setOpen(null)} />
    </div>
  );
}
