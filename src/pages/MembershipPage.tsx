import { useQueryClient } from "@tanstack/react-query";
import { Check, Gem, Layers, Sprout, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { LoadError } from "@/components/ui/load-error";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import { IconChip } from "@/components/ui/icon-chip";
import type { Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import {
  dayOf,
  type EntitlementSummary,
  foldOf,
  type Grant,
  newPurchaseRequestId,
  type Plan,
  type PlanCatalog,
  useEntitlements,
  usePlanCatalog,
  usePurchase,
  wordsLabel,
  yuanShort,
} from "@/features/billing/billingApi";
import { PackMeter, packTotals } from "@/features/billing/PackMeter";
import { TopupAction } from "@/features/wallet/TopupAction";
import { useTopupPath, useWalletHistory } from "@/features/wallet/walletApi";

/** 个人中心 →「会员与套餐」（/account/membership）。
 *
 *  上半页是套餐选择（2026-12-05 改版）：居中大标题，三张并排的卡——免费 → 会员（推荐，唯一的黑按钮）→ 字数包（卡里分段切档）。
 *  每张卡从上到下：线条图标、名字、一句短语、大号价格、全宽按钮、按钮下一行灰字、分隔线、勾号列表。字要少：一条勾号一行，不写说明段。
 *  价格、权益一律从接口来（/plans 的套餐与 member_benefits），后台关了订阅 / 按次包，对应的卡就不摆。
 *  下半页是“我现在有的 / 买过的”。用余额买，价是这位客户的价（预存代理的客户已乘倍率）。
 *  白标嵌入版没有这一页（pages/AccountPage.tsx 里跳回个人中心）。 */

const STATE_LABEL: Record<Grant["state"], { label: string; variant: "success" | "muted" | "warning" | "outline" }> = {
  active: { label: "生效中", variant: "success" },
  upcoming: { label: "待生效", variant: "outline" },
  expired: { label: "已到期", variant: "muted" },
  used_up: { label: "已用完", variant: "muted" },
  revoked: { label: "已退款收回", variant: "warning" },
};

/** 套餐 / 权益里会员那几项，一项一句（卡片的勾号、买过的记录共用） */
function memberLines(entitlements: Record<string, boolean | number>): string[] {
  const lines: string[] = [];
  if (entitlements.site_discount_pct) lines.push(`全站 ${foldOf(Number(entitlements.site_discount_pct))} 折`);
  if (entitlements.monthly_gift_yuan) lines.push(`每月送 ${entitlements.monthly_gift_yuan} 元余额`);
  if (entitlements.tool_unlimited) lines.push("小工具不限次");
  if (entitlements.advanced_unlocks_monthly) lines.push(`每月 ${entitlements.advanced_unlocks_monthly} 篇高级版免费开通`);
  if (entitlements.watermark_free_export) lines.push("导出无水印");
  if (entitlements.tool_daily_bonus) lines.push(`小工具每天多 ${entitlements.tool_daily_bonus} 次`);
  if (entitlements.thesis_discount_pct) lines.push(`全文生成 ${foldOf(Number(entitlements.thesis_discount_pct))} 折`);
  return lines;
}

function grantLine(grant: Grant): string {
  if (grant.kind === "pack") {
    if (grant.credit_key === "rewrite_kchars") return `降重 / 降 AIGC 字数 ${grant.quantity_total} 千字，已用 ${grant.quantity_used} 千字`;
    return `无水印导出 ${grant.quantity_total} 次，已用 ${grant.quantity_used} 次`;
  }
  const span = grant.starts_at && grant.ends_at ? `（${dayOf(grant.starts_at)} 至 ${dayOf(grant.ends_at)}）` : "";
  return memberLines(grant.entitlements).join("、") + span;
}

/** 会员卡的勾号：套餐自己的权益 + 后台「价目」里配的会员免费口径（小工具免费、每月免费字数；同样千字数的几项并成一条） */
function memberCardLines(plan: Plan, benefits: PlanCatalog["member_benefits"]): string[] {
  const lines = memberLines(plan.entitlements);
  if (benefits?.tool_free && !plan.entitlements.tool_unlimited) lines.splice(Math.min(2, lines.length), 0, "小工具不限次");
  const byAmount = new Map<number, string[]>();
  for (const row of benefits?.monthly_kchars ?? []) byAmount.set(row.kchars, [...(byAmount.get(row.kchars) ?? []), row.label]);
  for (const [kchars, labels] of byAmount) {
    lines.push(labels.length > 1 ? `${labels.join("、")}每月各 ${kchars} 千字免费` : `${labels[0]}每月 ${kchars} 千字免费`);
  }
  return lines;
}

/** 价格后面的小单位：30 天 →“/月”，365 天 →“/年”，别的 →“/ N 天” */
function periodUnit(days: number | null): string {
  if (!days) return "";
  if (days >= 28 && days <= 31) return "/月";
  if (days >= 365 && days <= 366) return "/年";
  return `/ ${days} 天`;
}

/** 按次包在分段控件里叫什么：字数包按字数，别的按次数 */
function packLabel(plan: Plan): string {
  if (plan.entitlements.rewrite_kchars) return wordsLabel((plan.quantity ?? 0) * 1000);
  return `${plan.quantity ?? 0} 次`;
}

/** "2027-01-04…" →“1 月 4 日”（不是今年的带上年份） */
function monthDay(value: string): string {
  const [year, month, day] = dayOf(value).split("-").map(Number);
  if (!year || !month || !day) return dayOf(value);
  const prefix = year !== new Date().getFullYear() ? `${year} 年 ` : "";
  return `${prefix}${month} 月 ${day} 日`;
}

/** 会员到哪天：生效中的和已经续上、还没开始的订阅里最晚的那天 */
function memberUntil(summary: EntitlementSummary | undefined): string | null {
  if (!summary?.member) return null;
  const ends = [...summary.subscriptions, ...summary.history]
    .filter((grant) => grant.kind === "subscription" && (grant.state === "active" || grant.state === "upcoming") && grant.ends_at)
    .map((grant) => String(grant.ends_at));
  return ends.length ? ends.sort().at(-1) ?? null : null;
}

/** requestId：点按钮打开确认框时生成（setBuying 那里），这一次确认框里重试都用它，服务端只买一次 */
type Buying = { id: number | "watermark"; name: string; price: string; summary: string; requestId: string; member?: boolean };

/** 买的时候价刚调过（409 price_changed，这一次没扣钱）、套餐刚下架（plan_unavailable / item_unavailable）：服务端的话和新价 */
function purchaseProblem(error: unknown): { code: string; message: string; price?: string } | null {
  if (!(error instanceof ApiError)) return error ? { code: "", message: (error as Error).message } : null;
  const detail = error.detail as { code?: string; price_yuan?: string } | null;
  return { code: String(detail?.code || ""), message: error.message, price: detail?.price_yuan || undefined };
}

function BuyDialog({ buying, balance, onClose, onRepriced, onBought }: {
  buying: Buying | null;
  balance: number | null;
  onClose: () => void;
  /** 买成了：从别处带 next 进来的（开通卡的“开会员更划算”）回到那一页接着做 */
  onBought?: () => void;
  /** 服务端说价变了：确认框换成新价（同一个请求号——上一次没扣钱），客户再确认一次 */
  onRepriced: (price: string) => void;
}) {
  const client = useQueryClient();
  const purchase = usePurchase();
  const topup = useTopupPath(Boolean(buying));
  const short = buying && balance !== null && balance < Number(buying.price);
  const problem = purchaseProblem(purchase.error);
  // 套餐下架了 / 不再单卖：这一单买不成了，按钮灰着，列表已经重新读过
  const gone = problem?.code === "plan_unavailable" || problem?.code === "item_unavailable";
  // 换一个要买的东西（打开确认框）：上一次的错误不带过来
  useEffect(() => {
    purchase.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在换了要买的东西时清
  }, [buying?.requestId]);
  return (
    <Dialog open={Boolean(buying)} onOpenChange={(open) => !open && onClose()} title={buying ? `买「${buying.name}」` : ""}
      description={buying?.summary}>
      {buying && (
        <div className="space-y-5">
          <div className="flex items-baseline justify-between rounded-xl bg-secondary/60 px-4 py-3">
            <span className="text-sm text-muted-foreground">用余额支付</span>
            <span className="text-2xl font-semibold tabular-nums">¥{buying.price}</span>
          </div>
          {balance !== null && <p className="text-sm text-muted-foreground">现在余额 ¥{balance.toFixed(2)}。</p>}
          {short && (
            <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning-foreground dark:text-warning">
              余额不够。<TopupAction href={topup.href} label={topup.label} onLeave={onClose} />
            </p>
          )}
          {/* 这一次没买成：价变了（上面已经换成现在的价）、套餐下架了、余额不够……服务端的话原样摆在框里 */}
          {problem && (
            <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning-foreground dark:text-warning" data-testid="purchase-problem">
              {problem.message}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              先不买了
            </Button>
            <Button
              loading={purchase.isPending}
              disabled={Boolean(short) || gone}
              onClick={() =>
                purchase.mutate(
                  { planId: buying.id, price: buying.price, requestId: buying.requestId },
                  {
                    onSuccess: () => {
                      toast.success(buying.member ? "会员已开通" : "买好了", onBought ? "已经生效，回到刚才的页面接着做。" : buying.member ? "头像上会多一枚会员标，权益现在就能用。" : "已经生效，可以在下面看到。");
                      onClose();
                      onBought?.();
                    },
                    onError: (error) => {
                      // 价刚调过 / 套餐刚下架：套餐列表重新读，卡片上换成现在的价；变价的确认框换成新价，客户再确认一次
                      // （2026-10-04 对账审计 P1-6：以前只在成功时刷新，确认框和卡片一直停在旧价，再点还是 409）
                      const found = purchaseProblem(error);
                      if (found && ["price_changed", "plan_unavailable", "item_unavailable"].includes(found.code)) {
                        client.invalidateQueries({ queryKey: ["plans"] });
                      }
                      if (found?.code === "price_changed" && found.price) onRepriced(found.price);
                    },
                  },
                )
              }
            >
              {`确认支付 ¥${buying.price}`}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

// ───────────────────────── 套餐选择卡 ─────────────────────────

/** 一张套餐卡的骨架。价格、按钮、分隔线、勾号在每张卡里同一个位置：顶上一行（图标 + 可选的分段控件）高度固定，
 *  名字和短语各占一行（短语超长截断），三张卡并排时价格和按钮横着对齐。 */
function TierCard({
  icon: Icon,
  tone,
  name,
  phrase,
  aside,
  price,
  unit,
  action,
  note,
  lead,
  lines,
  featured,
  testId,
}: {
  icon: LucideIcon;
  /** 图标方块的点缀色：免费绿、会员橙、字数包蓝（lib/tones.ts） */
  tone: Tone;
  name: string;
  phrase: string;
  aside?: React.ReactNode;
  price: string;
  unit?: string;
  action: React.ReactNode;
  note: string;
  lead?: string;
  lines: string[];
  featured?: boolean;
  testId: string;
}) {
  return (
    <article
      data-testid={testId}
      className={cn(
        "flex flex-col rounded-2xl border bg-card p-6",
        featured ? "surface-shadow border-foreground/25 dark:border-foreground/30" : "border-border/70",
      )}
    >
      <div className="flex h-10 items-center justify-between gap-3">
        <IconChip icon={Icon} tone={tone} size="lg" strokeWidth={1.6} />
        {aside}
      </div>
      <h3 className="mt-4 text-heading font-semibold tracking-tight">{name}</h3>
      <p className="mt-1 truncate text-body-sm text-muted-foreground">{phrase}</p>
      <p className="mt-5 flex items-baseline gap-1">
        <span className="text-display font-semibold tracking-tight tabular-nums">{price}</span>
        {unit && <span className="text-body-sm text-muted-foreground">{unit}</span>}
      </p>
      <div className="mt-5">{action}</div>
      <p className="mt-2.5 text-center text-caption text-muted-foreground">{note}</p>
      <hr className="my-5 border-border/70" />
      {lead && <p className="mb-3 text-body-sm font-medium">{lead}</p>}
      <ul className="space-y-2.5">
        {lines.map((line) => (
          <li key={line} className="flex items-start gap-2.5 text-body-sm leading-5">
            <Check className="mt-0.5 size-4 shrink-0 text-foreground/70" strokeWidth={2} aria-hidden />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

function PlanPicker({ catalog, summary, onBuy }: {
  catalog: PlanCatalog;
  summary: EntitlementSummary | undefined;
  onBuy: (buying: Buying) => void;
}) {
  const member = catalog.plans.find((plan) => plan.kind === "subscription") ?? null;
  const packs = catalog.plans.filter((plan) => plan.kind === "pack");
  const [packId, setPackId] = useState<string>("");
  const pack = packs.find((plan) => String(plan.id) === packId) ?? packs[0] ?? null;
  const until = memberUntil(summary);
  const isMember = Boolean(summary?.member);
  const allWords = packs.length > 0 && packs.every((plan) => plan.entitlements.rewrite_kchars);
  const buy = (plan: Plan, name = plan.name) =>
    onBuy({ id: plan.id, name, price: plan.price_yuan, summary: plan.summary, requestId: newPurchaseRequestId(), member: plan.kind === "subscription" });

  const cards: React.ReactNode[] = [
    <TierCard
      key="free"
      testId="tier-free"
      icon={Sprout}
      tone="green"
      name="免费"
      phrase="先用起来，用多少付多少"
      price="¥0"
      action={
        <Button variant="outline" size="lg" className="w-full" disabled>
          {isMember ? "基础方案" : "当前方案"}
        </Button>
      }
      note="不用开通"
      lines={["论文按篇付费，先看报价", "小工具每天有免费次数", "大纲免费看"]}
    />,
  ];

  if (member) {
    cards.push(
      <TierCard
        key="member"
        testId="tier-member"
        featured
        icon={Gem}
        tone="orange"
        name={member.name}
        phrase={member.description || "常写论文更划算"}
        price={`¥${yuanShort(member.price_yuan)}`}
        unit={periodUnit(member.duration_days)}
        action={
          <Button size="lg" className="press w-full" onClick={() => buy(member)}>
            {isMember ? (until ? `当前套餐 · 到期 ${monthDay(until)}` : "当前套餐") : `开通${member.name}`}
          </Button>
        }
        note={isMember ? `点按钮续费，顺延 ${member.duration_days ?? 0} 天` : "到期不自动续费"}
        lead="包含免费版的全部，另加："
        lines={memberCardLines(member, catalog.member_benefits)}
      />,
    );
  }

  if (pack) {
    const perKilo = pack.entitlements.rewrite_kchars && pack.quantity ? Number(pack.price_yuan) / pack.quantity : 0;
    cards.push(
      <TierCard
        key="pack"
        testId="tier-pack"
        icon={Layers}
        tone="blue"
        name={allWords ? "字数包" : "预付包"}
        phrase={pack.description || (pack.entitlements.rewrite_kchars ? "降重、降 AI 率按字数扣" : "一次买好，用一次扣一次")}
        aside={
          packs.length > 1 ? (
            <Segmented
              ariaLabel="选包"
              value={String(pack.id)}
              onChange={setPackId}
              options={packs.map((plan) => ({ value: String(plan.id), label: packLabel(plan) }))}
            />
          ) : undefined
        }
        price={`¥${yuanShort(pack.price_yuan)}`}
        unit={`/ ${packLabel(pack)}`}
        action={
          <Button variant="outline" size="lg" className="press w-full" onClick={() => buy(pack)}>
            {`买 ${packLabel(pack)}`}
          </Button>
        }
        note="不过期，用完为止"
        lead="包含免费版的全部，另加："
        lines={[
          pack.entitlements.rewrite_kchars ? `降重 / 降 AI 率 ${packLabel(pack)}` : `无水印导出 ${packLabel(pack)}`,
          ...(perKilo ? [`约 ¥${perKilo.toFixed(2)} / 千字`] : []),
          pack.entitlements.rewrite_kchars ? "按实际字数扣" : "导出一次扣一次",
        ]}
      />,
    );
  }

  return (
    <div
      className={cn(
        "grid gap-4",
        cards.length === 3 && "lg:grid-cols-3",
        cards.length === 2 && "sm:grid-cols-2",
        cards.length === 1 && "mx-auto max-w-sm",
      )}
    >
      {cards}
    </div>
  );
}

// ───────────────────────── 我现在有的 ─────────────────────────

/** 现在有的：只列有的那几项（没有会员、没有包的客户，上面免费卡写着“当前方案”，这里不摆一排“没有”） */
function CurrentList({ summary }: { summary: ReturnType<typeof useEntitlements> }) {
  const data = summary.data;
  if (summary.isLoading) return <Skeleton className="h-24" />;
  if (!data) {
    // 读失败不能什么都不摆（客户以为自己没有会员）：说读失败、给重试
    return summary.isError
      ? <LoadError title="会员权益暂时读不到" error={summary.error} compact retrying={summary.isFetching} onRetry={() => void summary.refetch()} />
      : null;
  }
  const watermark = data.watermark_free_export;
  const rows: { label: string; value: string }[] = [
    ...(watermark.subscription_until ? [{ label: "导出无水印", value: `到 ${dayOf(watermark.subscription_until)}` }] : []),
    ...(watermark.credits_left ? [{ label: "无水印导出", value: `还剩 ${watermark.credits_left} 次` }] : []),
    ...(data.site_discount_pct ? [{ label: "会员折扣", value: `全站 ${foldOf(data.site_discount_pct)} 折` }] : []),
    ...(data.monthly_gift_yuan ? [{ label: "每月赠送", value: `${data.monthly_gift_yuan} 元余额` }] : []),
    ...(data.tool_unlimited ? [{ label: "小工具", value: "不限次" }] : data.tool_daily_bonus ? [{ label: "小工具", value: `每天多 ${data.tool_daily_bonus} 次` }] : []),
    ...(data.advanced_unlocks?.per_period
      ? [{ label: "高级版开通", value: `本月还能开 ${data.advanced_unlocks.left} 篇` }]
      : []),
    ...(data.thesis_discount_pct ? [{ label: "全文生成", value: `${foldOf(data.thesis_discount_pct)} 折` }] : []),
  ];
  const pack = packTotals(data);
  if (!rows.length && !pack.total) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-title font-semibold tracking-tight">我现在有的</h2>
      <PackMeter totals={pack} />
      {rows.length > 0 && <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border bg-card">
        {rows.map((row) => (
          <li key={row.label} className="flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5">
            <span className="text-muted-foreground">{row.label}</span>
            <span className="font-medium tabular-nums">{row.value}</span>
          </li>
        ))}
      </ul>}
    </section>
  );
}

export function MembershipPage() {
  const catalog = usePlanCatalog();
  const summary = useEntitlements();
  const walletPage = useWalletHistory("all", 5);
  const wallet = walletPage.data?.pages[0];
  const topup = useTopupPath();
  const [buying, setBuying] = useState<Buying | null>(null);
  const navigate = useNavigate();
  // ?next=/projects/…：从高级版开通卡点“开会员更划算”来的，买完回去接着开（只认站内地址）
  const [params] = useSearchParams();
  const rawNext = params.get("next") || "";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "";
  const single = catalog.data?.single_export ?? null;
  const history = summary.data?.history ?? [];
  const balance = wallet ? Number(wallet.balance ?? 0) : null;

  return (
    <div className="space-y-10">
      <div>
        {/* 全站同一个「返回」：从个人中心点进来的退回个人中心，从别处来的（余额不足弹窗、顶栏菜单）退回那一页 */}
        <BackLink title="会员与套餐" />
        <header className="mx-auto max-w-xl pt-2 text-center sm:pt-4">
          <h1 className="text-display-sm font-semibold tracking-tight sm:text-display">选一个适合你的方案</h1>
          <p className="mt-2 text-body-sm text-muted-foreground tabular-nums">
            {balance !== null ? `用余额支付 · 现在余额 ¥${balance.toFixed(2)}` : "用余额支付"}
          </p>
        </header>
      </div>

      <section aria-label="套餐" className="space-y-6">
        {catalog.isLoading ? (
          <div className="grid gap-4 lg:grid-cols-3">
            <Skeleton className="h-96 rounded-2xl" />
            <Skeleton className="h-96 rounded-2xl max-lg:hidden" />
            <Skeleton className="h-96 rounded-2xl max-lg:hidden" />
          </div>
        ) : catalog.isError && !catalog.data ? (
          <LoadError title="套餐暂时读不到" error={catalog.error} compact retrying={catalog.isFetching} onRetry={() => void catalog.refetch()} />
        ) : catalog.data ? (
          <PlanPicker catalog={catalog.data} summary={summary.data} onBuy={setBuying} />
        ) : null}

        {/* 卡片下面：一行链接 + 几行脚注 */}
        <div className="space-y-3 text-center">
          <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-body-sm">
            <TopupAction href={topup.href} label={topup.label} className="font-normal" />
            <Link to="/account/wallet" className="underline underline-offset-4">钱包与明细</Link>
            {single && (
              <button
                type="button"
                className="underline underline-offset-4"
                onClick={() =>
                  setBuying({ id: "watermark", name: "单次无水印导出", price: single.price_yuan, summary: "下一次导出的图不带水印。",
                    requestId: newPurchaseRequestId() })
                }
              >
                {`单次无水印导出 ¥${yuanShort(single.price_yuan)}`}
              </button>
            )}
          </p>
          <div className="space-y-0.5 text-caption text-muted-foreground">
            <p>会员折扣不与其他优惠叠加，取最优惠的一项。</p>
            <p>套餐用余额购买，余额不够先充值。</p>
          </div>
        </div>
      </section>

      <CurrentList summary={summary} />

      {history.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-title font-semibold tracking-tight">买过的、送的</h2>
          <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border bg-card">
            {history.map((grant) => {
              const meta = STATE_LABEL[grant.state] ?? { label: grant.state, variant: "muted" as const };
              return (
                <li key={grant.id} className="flex items-start gap-3 px-4 py-3.5 text-sm sm:px-5">
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 font-medium">
                      {grant.plan_name || (grant.kind === "pack" ? "次卡" : "会员")}
                      {grant.source === "grant" && <span className="text-xs font-normal text-muted-foreground">平台赠送</span>}
                    </span>
                    <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{grantLine(grant)}</span>
                    <span className="block text-xs leading-5 text-muted-foreground tabular-nums">{dayOf(grant.created_at)}</span>
                  </span>
                  <Badge variant={meta.variant}>{meta.label}</Badge>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <BuyDialog
        buying={buying}
        balance={balance}
        onClose={() => setBuying(null)}
        onRepriced={(price) => setBuying((current) => (current ? { ...current, price } : current))}
        onBought={next ? () => navigate(next) : undefined}
      />
    </div>
  );
}
