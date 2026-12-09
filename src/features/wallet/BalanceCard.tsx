import { ChevronRight, Clock } from "lucide-react";
import { Link } from "react-router-dom";

import { cn } from "@/lib/utils";
import { EMBED_MODE } from "@/lib/embedMode";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError } from "@/components/ui/load-error";
import { type PaymentMethods, useWalletHistory, yuanText } from "@/features/wallet/walletApi";

/** 钱包最上面那张卡（钱包页）：可用余额（大字）、充值（主按钮）。明细、会员与套餐在个人中心的导航里，卡上不再摆入口。
 *  充值只有在线支付：一家都没开通时按钮是灰的，下面直说“在线支付开通中，暂时还不能充值”（不给别的付款办法）。
 *  预存代理的客户（白标嵌入，或者 payments/methods 说 recharge_via_agent）不在平台充值：按钮换成“联系代理充值”。
 *
 *  variant="tile"：个人中心概览上的数字卡（和「会员与套餐」「我的论文」并排）：整张卡点进钱包，充值按钮单独点；
 *  还有没付的充值单时底下一行提示（单子本身在钱包页上摆着）。 */
export function BalanceCard({
  methods,
  methodsError = false,
  onRecharge,
  onContact,
  partnerName = "",
  variant = "card",
  pendingCount = 0,
  className,
}: {
  methods?: PaymentMethods;
  /** 付款方式没取到（网络问题）：按钮先灰着，提示刷新 */
  methodsError?: boolean;
  onRecharge: () => void;
  /** 预存代理的客户点“联系代理充值” */
  onContact?: () => void;
  /** 嵌入版：代理的品牌名（按钮写“联系某某充值”） */
  partnerName?: string;
  variant?: "card" | "tile";
  /** tile：还没付的充值单有几张 */
  pendingCount?: number;
  className?: string;
}) {
  const summary = useWalletHistory("all", 5);
  const first = summary.data?.pages[0];
  const viaAgent = EMBED_MODE || Boolean(methods?.recharge_via_agent);
  const agentName = methods?.recharge_via_agent?.name || partnerName;
  const canRecharge = Boolean(methods?.available);
  // 在线支付还没开通：直说，并给一个能走通的出路——联系客服（以前只有一个灰着的充值按钮，钱的审计 P2-12）
  const onlinePending = !viaAgent && !methodsError && Boolean(methods && !methods.available);
  const notice = viaAgent
    ? ""
    : methodsError
      ? "暂时取不到付款方式，请稍后刷新页面再试"
      : onlinePending
        ? `${methods?.unavailable_message || "在线支付开通中，暂时还不能充值"}，需要充值请联系客服`
        : "";

  if (variant === "tile") {
    return (
      <section
        className={cn(
          "group relative flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border bg-card p-4 sm:p-5",
          "card-lift",
          className,
        )}
      >
        {/* 整张卡点进钱包；充值按钮浮在它上面单独点（链接里不能再套按钮） */}
        <Link to="/account/wallet" aria-label="钱包" className="absolute inset-0 z-[1] rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" />
        <span className="relative flex items-center gap-1 text-body-sm text-muted-foreground">
          余额
          <ChevronRight className="size-3.5 transition-transform duration-300 group-hover:translate-x-0.5 motion-reduce:transition-none" />
        </span>
        <div className="relative mt-1 flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
          {summary.isLoading ? (
            <Skeleton className="h-8 w-28" />
          ) : (
            <span className="text-2xl font-semibold tracking-tight tabular-nums">{first ? yuanText(first.balance_yuan) : summary.isError ? "—" : yuanText(0)}</span>
          )}
          <span className="relative z-[2]">
            {viaAgent ? (
              <Button size="sm" variant="secondary" className="press max-w-[11rem] rounded-full px-4" onClick={onContact}>
                <span className="truncate">{agentName ? `联系${agentName}充值` : "联系客服充值"}</span>
              </Button>
            ) : (
              <Button size="sm" className="press rounded-full px-5" disabled={!canRecharge} onClick={onRecharge}>
                充值
              </Button>
            )}
          </span>
        </div>
        <span className="relative mt-auto line-clamp-2 pt-2 text-xs leading-5 text-muted-foreground">
          {pendingCount > 0
            ? `${pendingCount} 笔充值还没付款`
            : notice || (summary.isError ? "暂时读不到余额，请稍后刷新" : EMBED_MODE ? "用来生成论文" : "用来生成论文、买套餐")}
        </span>
      </section>
    );
  }

  return (
    <section
      className={cn(
        // 和个人中心里别的卡片一个样子：16px 圆角、细边、不投影。2026-10-14 去掉右上角那团主色光晕（飘在卡外的装饰，
        // 和旁边会员、我的论文两张卡不像一套）
        "relative overflow-hidden rounded-2xl border bg-card p-5 sm:p-7",
        className,
      )}
    >
      <div className="relative flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">可用余额</p>
          {summary.isLoading ? (
            <Skeleton className="mt-2 h-11 w-44" />
          ) : (
            <p className="mt-1 text-display-lg font-semibold leading-tight tracking-tight tabular-nums">
              {first ? yuanText(first.balance_yuan) : summary.isError ? "—" : yuanText(0)}
            </p>
          )}
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          {viaAgent ? (
            <Button className="h-11 flex-1 rounded-full px-6 sm:flex-none" variant="secondary" onClick={onContact}>
              {agentName ? `联系${agentName}充值` : "联系客服充值"}
            </Button>
          ) : (
            <Button className="press h-11 flex-1 rounded-full px-8 text-body-lg sm:flex-none" disabled={!canRecharge} onClick={onRecharge}>
              充值
            </Button>
          )}
        </div>
      </div>
      {summary.isError && !first && (
        <LoadError title="余额暂时读不到" error={summary.error} compact className="mt-4" retrying={summary.isFetching} onRetry={() => void summary.refetch()} />
      )}
      {notice && (
        <p className="relative mt-4 flex items-center gap-2 text-body-sm text-muted-foreground animate-in fade-in duration-300 motion-reduce:animate-none">
          <Clock className="size-4 shrink-0" />
          {notice}
          {onlinePending && (
            <Link to="/support" className="shrink-0 font-medium text-foreground underline underline-offset-4">
              联系客服
            </Link>
          )}
        </p>
      )}
    </section>
  );
}
