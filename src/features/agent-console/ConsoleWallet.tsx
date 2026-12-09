import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError } from "@/components/ui/load-error";
import { EmptyLine, Pager, Section, Tile } from "@/features/agent-console/ConsoleParts";
import { billingPlain, downloadWithSession, money, multiplierText, percent, useConsoleWallet } from "@/features/agent-console/consoleApi";
import { fmtBJMonthDayTime } from "@/lib/time";
import { toast } from "@/components/ui/toast";

const PAGE = 20;

/** 导出钱包流水（最近 90 天，CSV）：带登录令牌下载，存成文件 */
function ExportButton({ path }: { path: string }) {
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      await downloadWithSession(path.replace(/^\/api\/v1/, ""), "agent-wallet.csv");
    } catch (error) {
      toast.error("导出失败", (error as Error)?.message || "请稍后再试");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button size="sm" variant="outline" loading={busy} onClick={() => void run()}>
      导出流水
    </Button>
  );
}

/** 钱包与结算：预存模式看钱包余额与流水（加款找平台财务）；分成模式看佣金（下单时固化的比例、退款冲回）、
 *  按月对账和平台出的结算单（2026-10-03 起读佣金明细，backend/agent_commissions.py）。 */
export function ConsoleWallet() {
  const [offset, setOffset] = useState(0);
  const wallet = useConsoleWallet(offset, PAGE);
  if (wallet.isLoading) return <Skeleton className="h-64" />;
  if (wallet.isError || !wallet.data) return <LoadError title="预存余额读不到" error={wallet.error} compact retrying={wallet.isFetching} onRetry={() => void wallet.refetch()} />;
  const data = wallet.data;

  if (data.billing_mode === "wallet") {
    const usage = data.usage_30d;
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Tile label="钱包余额（平台价）" value={money(data.balance_yuan)} tip="你预存在平台的钱。名下客户的每一单下单时按平台价从这里扣，失败、退款自动退回。" />
          {usage && (
            <Tile
              label={`近 ${usage.days} 天消耗`}
              value={money(usage.net_yuan)}
              hint={`扣 ${money(usage.charged_yuan)} · 退回 ${money(usage.refunded_yuan)}`}
              delay={50}
            />
          )}
        </div>
        <Section title="怎么扣钱" tip="你自己向客户收钱、自己显示余额；我们这边每一单直接从你的代理钱包扣，不用给客户划余额。">
          <p className="text-sm leading-relaxed text-muted-foreground">{data.topup_hint}</p>
        </Section>
        {usage && usage.items.length > 0 && (
          <Section title={`近 ${usage.days} 天按收费项`}>
            <ul className="divide-y">
              {usage.items.map((item) => (
                <li key={item.item} className="flex items-center gap-x-4 py-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate">{item.item_label || item.item}</span>
                  <span className="text-xs text-muted-foreground">{item.orders} 单</span>
                  <span className="w-24 text-right tabular-nums">{money(item.net_yuan)}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}
        <Section title="钱包流水" action={<ExportButton path={data.export_path} />}>
          {data.transactions.length === 0 ? (
            <EmptyLine>还没有流水。</EmptyLine>
          ) : (
            <ul className="divide-y">
              {data.transactions.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm">
                  <Badge variant="muted">{row.kind_label}</Badge>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {[row.item_label, row.order_ref ? `订单 ${row.order_ref}` : "", row.user_id ? `客户 #${row.user_id}` : "", row.note]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <span className="text-xs text-muted-foreground">{fmtBJMonthDayTime(row.created_at)}</span>
                  <span className={row.amount_yuan < 0 ? "w-24 text-right tabular-nums" : "w-24 text-right tabular-nums text-success"}>
                    {row.amount_yuan > 0 ? "+" : ""}
                    {money(row.amount_yuan)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Pager total={data.total} limit={PAGE} offset={offset} onChange={setOffset} />
        </Section>
      </div>
    );
  }

  if (data.billing_mode === "prepaid") {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Tile label="钱包余额（平台价）" value={money(data.balance_yuan)} tip="你预存在平台的钱。给客户划余额时按平台价从这里扣，收回时退回来。" />
          <Tile
            label="零售倍率"
            value={`×${multiplierText(data.retail_multiplier)}`}
            hint={`客户价 = 平台价 × ${multiplierText(data.retail_multiplier)}`}
            tip={billingPlain({ billing_mode: "prepaid", retail_multiplier: data.retail_multiplier, commission_rate: null }).tip}
            delay={50}
          />
        </div>
        <Section title="怎么加款">
          <p className="text-sm leading-relaxed text-muted-foreground">{data.topup_hint}</p>
        </Section>
        <Section title="钱包流水">
          {data.transactions.length === 0 ? (
            <EmptyLine>还没有流水。</EmptyLine>
          ) : (
            <ul className="divide-y">
              {data.transactions.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm">
                  <Badge variant="muted">{row.kind_label}</Badge>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {row.user_id ? `客户 #${row.user_id}` : ""}
                    {row.user_id && row.retail_amount_yuan !== null ? ` · 客户 ${row.retail_amount_yuan > 0 ? "+" : ""}${money(row.retail_amount_yuan)}` : ""}
                    {row.note ? `${row.user_id ? " · " : ""}${row.note}` : ""}
                  </span>
                  <span className="text-xs text-muted-foreground">{fmtBJMonthDayTime(row.created_at)}</span>
                  <span className={row.amount_yuan < 0 ? "w-24 text-right tabular-nums" : "w-24 text-right tabular-nums text-success"}>
                    {row.amount_yuan > 0 ? "+" : ""}
                    {money(row.amount_yuan)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Pager total={data.total} limit={PAGE} offset={offset} onChange={setOffset} />
        </Section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="分成比例" value={percent(data.rate)} hint="改比例只影响以后的单" />
        <Tile label={`本月佣金（${data.current_month.month}）`} value={money(data.current_month.commission_yuan)} hint={`${data.current_month.orders} 单完成`} delay={50} />
        {data.totals && (
          <Tile label="待结算" value={money(data.totals.confirmed_yuan)} hint={`进行中的单 ${money(data.totals.pending_yuan)}`} delay={100} />
        )}
        {data.totals && (
          <Tile label="已打款" value={money(data.totals.paid_yuan)} hint={`已结算 ${money(data.totals.settled_yuan)}`} delay={150} />
        )}
      </div>
      {(data.statements ?? []).length > 0 && (
        <Section title="结算单" tip="平台按北京时间自然月出结算单，金额出单后不会再变；打款后显示打款单号。退款冲回在出单之后的，从下一期里扣。">
          <ul className="divide-y">
            {(data.statements ?? []).map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm">
                <span className="w-32 shrink-0 tabular-nums">{row.period_label}</span>
                <span className="text-muted-foreground">{row.order_count} 单{row.reversal_yuan ? ` · 冲回 ${money(row.reversal_yuan)}` : ""}</span>
                <Badge variant={row.status === "paid" ? "success" : "warning"}>{row.status_label}</Badge>
                {row.transfer_ref ? <span className="font-mono text-xs text-muted-foreground">{row.transfer_ref}</span> : null}
                <span className="ml-auto font-medium tabular-nums">{money(row.total_yuan)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title="按月对账" tip={data.settle_hint}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm [&_td]:py-2.5 [&_th]:pb-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground">
            <thead>
              <tr>
                <th>月份</th>
                <th className="text-right">完成订单</th>
                <th className="text-right">成交额</th>
                <th className="text-right">佣金</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.months.map((row) => (
                <tr key={row.month}>
                  <td className="tabular-nums">{row.month}</td>
                  <td className="text-right tabular-nums">{row.orders}</td>
                  <td className="text-right tabular-nums">{money(row.revenue_yuan)}</td>
                  <td className="text-right font-medium tabular-nums">{money(row.commission_yuan)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}
