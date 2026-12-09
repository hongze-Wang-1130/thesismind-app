import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";

import { Skeleton } from "@/components/ui/skeleton";
import { dayOf, foldOf, useEntitlements, usePlanCatalog } from "@/features/billing/billingApi";
import { packTotals } from "@/features/billing/PackMeter";
import { EMBED_MODE } from "@/lib/embedMode";
import { bjTodayKey } from "@/lib/time";
import { cn } from "@/lib/utils";

/** 个人中心的「会员与套餐」：现在有什么（一个关键数 + 一句话），点进 /account/membership 看能买什么、买过什么。
 *  白标嵌入没有这一项（代理的客户由代理管）；什么都没有、后台也没开任何套餐和单次购买时整项不出现（导航、概览都看 visible）。 */

export type MembershipSummary = {
  loading: boolean;
  /** 有东西可看：现在有权益、买过 / 送过，或者后台开了能买的 */
  visible: boolean;
  /** 订阅生效中（信息头上的“会员”徽标） */
  member: boolean;
  /** 关键数：剩 89 天 / 剩 3 次 / 生效中 / 未开通 */
  value: string;
  /** 一句话：导出无水印到 2026-12-31 · 小工具每天多 2 次 */
  detail: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** 订阅还剩几天（按北京日期算，到期那天算 0） */
function daysUntil(day: string): number {
  const end = Date.parse(`${day}T00:00:00Z`);
  const today = Date.parse(`${bjTodayKey()}T00:00:00Z`);
  if (Number.isNaN(end) || Number.isNaN(today)) return 0;
  return Math.max(0, Math.round((end - today) / DAY_MS));
}

/** active=false 时不发请求（顶栏头像菜单只在打开时才要它）；取过的留在缓存里，下次打开先用上次的 */
export function useMembershipSummary(active = true): MembershipSummary {
  const enabled = !EMBED_MODE && active;
  const summary = useEntitlements(enabled);
  const catalog = usePlanCatalog(enabled);
  const data = summary.data;
  const loading = enabled && (summary.isLoading || catalog.isLoading);
  const sellable = (catalog.data?.plans.length ?? 0) > 0 || Boolean(catalog.data?.single_export);
  const until = dayOf(data?.watermark_free_export.subscription_until);
  const credits = data?.watermark_free_export.credits_left ?? 0;
  const member = Boolean(until) || Boolean(data?.subscriptions?.some((grant) => grant.state === "active"));

  const pack = packTotals(data);
  const extras: string[] = [];
  if (pack.total) extras.push(`字数包剩 ${pack.left} / ${pack.total} 千字`);
  if (data?.site_discount_pct) extras.push(`全站打 ${foldOf(data.site_discount_pct)} 折`);
  if (data?.tool_unlimited) extras.push("小工具不限次");
  else if (data?.tool_daily_bonus) extras.push(`小工具每天多 ${data.tool_daily_bonus} 次`);
  if (data?.thesis_discount_pct) extras.push(`全文生成打 ${foldOf(data.thesis_discount_pct)} 折`);

  let value = "未开通";
  let detail = "导出无水印、小工具多几次免费、全文生成打折";
  if (until) {
    const left = daysUntil(until);
    value = left > 0 ? `剩 ${left} 天` : "今天到期";
    // 日期放最前面：卡片窄、折成两行时不会把日期从中间断开
    detail = [`${until} 到期`, "导出无水印", ...extras].join(" · ");
  } else if (credits > 0) {
    value = `剩 ${credits} 次`;
    detail = ["无水印导出，导出一次用一次", ...extras].join(" · ");
  } else if (extras.length) {
    value = "生效中";
    detail = extras.join(" · ");
  } else if (data?.history?.length) {
    detail = "买过的、送的都在里面";
  }

  const owned = Boolean(until) || credits > 0 || extras.length > 0 || Boolean(data?.history?.length);
  return { loading, visible: enabled && !loading && (owned || sellable), member, value, detail };
}

/** 概览上的那张数字卡：会员与套餐 → 关键数 → 一句话。 */
export function MembershipCard({ summary, className }: { summary: MembershipSummary; className?: string }) {
  if (summary.loading) return <Skeleton className={cn("h-[7.5rem] rounded-2xl", className)} />;
  if (!summary.visible) return null;
  return (
    <Link
      to="/account/membership"
      className={cn(
        "group flex h-full min-w-0 flex-col rounded-2xl border bg-card p-4 card-lift sm:p-5",
        "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        className,
      )}
    >
      <span className="flex min-w-0 items-center gap-1 text-body-sm text-muted-foreground">
        <span className="truncate">会员与套餐</span>
        <ChevronRight className="size-3.5 shrink-0 transition-transform duration-300 group-hover:translate-x-0.5 motion-reduce:transition-none" />
      </span>
      {/* 手机上和「我的论文」各占半行，数字小一号（英文“30 days left”才放得下一行） */}
      <span className={cn("mt-1 text-xl font-semibold tracking-tight tabular-nums sm:text-2xl", summary.value === "未开通" && "text-muted-foreground")}>
        {summary.value}
      </span>
      <span className="mt-auto line-clamp-2 pt-2 text-xs leading-5 text-muted-foreground">{summary.detail}</span>
    </Link>
  );
}
