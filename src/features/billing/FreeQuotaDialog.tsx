import { Dialog as Base } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { useEntitlements, usePlanCatalog, type Plan } from "@/features/billing/billingApi";
import { QuickPayRemember } from "@/features/billing/QuickPayRemember";
import { useSetQuickPay } from "@/features/billing/quickPay";
import { RechargeSheet } from "@/features/wallet/RechargeSheet";
import { usePayMethods, useTopupPath, useWalletBalance, withTopupReturn } from "@/features/wallet/walletApi";
import { readSession } from "@/lib/api";
import type { ChargeConfirmDetail, FreeQuotaDetail } from "@/lib/chargeConfirm";
import { useEmbed } from "@/lib/embed";
import { EMBED_MODE } from "@/lib/embedMode";
import { bjTodayKey } from "@/lib/time";
import { cn } from "@/lib/utils";

/** 「今天的免费次数用完了」（2026-10-15 用户：“全系统不要加这个提示词，就是做成用到数量了自动弹出那种免费次数已用尽的那种动画
 *  和开订阅或者提示充值的”）。工具页标题下面那行“今天还能免费用 N 次；用完之后每次 ¥…，用前会先问你”去掉了，改成用完的那一刻
 *  （服务端说免费次数用完了：402 带 daily_free_quota，或 429 daily_quota_exhausted）由全站的 ChargeConfirmHost 自动弹这个框：
 *
 *  - 一枚“次数”标记：一圈实线收拢成空、数字从 1 翻到 0，一秒左右，只动 transform / opacity（index.css「免费次数用完」），
 *    减少动效时直接是收好的样子；同一个工具一天只动一次，之后再弹是静止的；
 *  - 一句话：每天免费几次、今天的用完了、明天自动恢复；收费开着时写超出后每次多少钱、现在余额（都是 402 里服务端此刻的报价）；
 *  - 开会员能多几次：读 /plans 里套餐的 tool_daily_bonus（多个订阅取最大、不叠加，所以只有比现在手上的多才提）；没有就不说；
 *  - 动作：开通会员（去会员与套餐）、去充值（在线支付开通了就在这里打开充值抽屉，充完回到这个框；预存代理的客户、在线支付还没开通
 *    时按服务端给的去处）、这次按次付费继续（就是以前那个“这一次要付费，确认吗”，合进这个框里，不弹两次）、先不用了。
 *  白标嵌入没有会员与套餐（代理的客户由代理管），充值是“联系代理充值”——和个人中心、以前的确认框同一个规矩。 */

export type FreeQuotaAsk =
  | { kind: "charge"; detail: ChargeConfirmDetail; animate: boolean }
  | { kind: "exhausted"; detail: FreeQuotaDetail; animate: boolean };

// ── 这个工具今天弹过没有（动画只放一次）、客户关掉过没有（收费关着时不再弹）：按账号 + 北京日期记在本机 ─────────────────
// 存不进本地（私密窗口、被框着的第三方页面）就只记在这一页里

const MEMORY_KEY = "thesis-free-quota-v1";
type Memory = { day: string; user: number; seen: string[]; dismissed: string[] };
let pageMemory: Memory | null = null;

function blankMemory(): Memory {
  return { day: bjTodayKey(), user: Number(readSession().user?.id ?? 0), seen: [], dismissed: [] };
}

function readMemory(): Memory {
  const fresh = blankMemory();
  let stored: Memory | null = pageMemory;
  try {
    const raw = localStorage.getItem(MEMORY_KEY);
    if (raw) stored = JSON.parse(raw) as Memory;
  } catch {
    // 读不到就用这一页里记的
  }
  if (!stored || stored.day !== fresh.day || stored.user !== fresh.user) return fresh;
  return { ...fresh, seen: Array.isArray(stored.seen) ? stored.seen : [], dismissed: Array.isArray(stored.dismissed) ? stored.dismissed : [] };
}

function writeMemory(next: Memory) {
  pageMemory = next;
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify(next));
  } catch {
    // 存不下就只在这一页里有效
  }
}

/** 一个工具的记号：产品 id，没有就用名字 */
export function quotaKey(detail: { product?: string; name?: string; item?: string }): string {
  return String(detail.product || detail.item || detail.name || "tool");
}

/** 今天第一次为这个工具弹：返回 true（要放动画），顺手记下 */
export function firstShowToday(key: string): boolean {
  const memory = readMemory();
  if (memory.seen.includes(key)) return false;
  writeMemory({ ...memory, seen: [...memory.seen, key] });
  return true;
}

/** 收费关着的那种（429）客户今天关掉过：再用这个工具就照普通错误提示一句，不再弹框 */
export function dismissedToday(key: string): boolean {
  return readMemory().dismissed.includes(key);
}

export function rememberDismissed(key: string) {
  const memory = readMemory();
  if (!memory.dismissed.includes(key)) writeMemory({ ...memory, dismissed: [...memory.dismissed, key] });
}

// ── 标记：一圈实线收拢成空、数字 1 → 0 ─────────────────────────────────────────────────────────

export function FreeQuotaMark({ animate, className }: { animate: boolean; className?: string }) {
  return (
    <span data-slot="free-quota-mark" data-animate={animate || undefined} aria-hidden="true" className={cn("quota-mark", className)}>
      <span className="quota-mark-track" />
      <span className="quota-mark-ring" />
      <span className="quota-mark-digits" data-no-convert>
        <span className="quota-mark-from">1</span>
        <span className="quota-mark-to">0</span>
      </span>
    </span>
  );
}

/** 套餐里每天多给的免费次数最多的那个（多个订阅取最大、不叠加）：比现在手上的多才值得提 */
function bestToolBonus(plans: Plan[] | undefined): { plan: Plan | null; bonus: number } {
  let best: { plan: Plan | null; bonus: number } = { plan: null, bonus: 0 };
  for (const plan of plans ?? []) {
    const bonus = Number(plan.entitlements?.tool_daily_bonus ?? 0);
    if (Number.isFinite(bonus) && bonus > best.bonus) best = { plan, bonus };
  }
  return best;
}

function money(value: string | number | undefined | null): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

export function FreeQuotaDialog({ ask, onPay, onDismiss, onLeave }: {
  ask: FreeQuotaAsk | null;
  /** 这次按次付费继续（402：带确认价重发） */
  onPay: () => void;
  /** 关掉 / 先不用了 */
  onDismiss: () => void;
  /** 要离开这一页去开会员、去别处充值：先把这一次当没付费处理掉 */
  onLeave: () => void;
}) {
  const navigate = useNavigate();
  const here = useLocation();
  const { partnerTopUp } = useEmbed();
  // 关的时候内容别先消失（面板还在淡出）：留着最后一次的
  const last = useRef<FreeQuotaAsk | null>(ask);
  if (ask) last.current = ask;
  const view = ask ?? last.current;
  const open = Boolean(ask);
  const [recharging, setRecharging] = useState(false);
  // 去充值时这个框先收起来、充完再回来：回来时标记不再动一遍
  const [still, setStill] = useState(false);
  // 小额付款不再确认：客户自己关掉过、这一笔又在上限以内——给一个勾选，勾了再付就重新打开（存在账号上）
  const [remember, setRemember] = useState(false);
  const setQuickPay = useSetQuickPay();
  useEffect(() => {
    setStill(false);
    setRecharging(false);
    setRemember(false);
  }, [ask]);

  const charge = view?.kind === "charge" ? view.detail : null;
  const exhausted = view?.kind === "exhausted" ? view.detail : null;
  const offerMembership = !EMBED_MODE;
  const catalog = usePlanCatalog(open && offerMembership);
  const mine = useEntitlements(open && offerMembership);
  const methods = usePayMethods(open && !EMBED_MODE && !partnerTopUp);
  const topupPath = useTopupPath(open);
  // 充完值回到这个框：余额按现在的算（开着这个框时读一次，充值到账会刷新 wallet 下面的查询）
  const liveBalance = useWalletBalance(open && Boolean(charge));

  if (!view) return null;
  const name = (charge?.name ?? exhausted?.name ?? "").trim();
  const quota = charge ? charge.daily_free_quota : exhausted?.quota;
  const line = name && typeof quota === "number"
    ? `「${name}」每天免费 ${quota} 次，今天的已经用完，明天自动恢复。`
    : "今天的免费次数已经用完，明天自动恢复。";

  const { plan, bonus } = bestToolBonus(catalog.data?.plans);
  const current = Number(mine.data?.tool_daily_bonus ?? 0);
  const memberOffer = offerMembership && Boolean(plan) && bonus > current && !mine.isLoading;
  const offerLine = !memberOffer
    ? ""
    : current > 0 && plan
      ? `换成「${plan.name}」，每个工具每天多 ${bonus} 次免费（现在多 ${current} 次）`
      : `开通会员后，每个工具每天多 ${bonus} 次免费`;

  const price = charge?.price_yuan ?? "";
  const balanceText = liveBalance.data ?? charge?.balance_yuan ?? "";
  const enough = charge ? (liveBalance.data !== undefined ? money(liveBalance.data) >= money(price) : charge.enough_balance !== false) : false;
  const shortfall = charge ? Math.max(0, money(price) - money(balanceText)).toFixed(2) : "";

  // 去充值：在线支付开通了、不是代理的客户——就在这里打开充值抽屉；不然按服务端给的去处（联系代理充值 / 在线支付开通中，请联系客服）
  const platformRecharge = !EMBED_MODE && !partnerTopUp && Boolean(methods.data?.available) && !methods.data?.recharge_via_agent;
  const topupLabel = platformRecharge ? "去充值" : charge?.topup?.label || topupPath.label;
  const topupHref = charge?.topup?.href || topupPath.href;
  // 收费关着的（429）：充值帮不上这一次，只在能开会员时给（会员用余额买）
  const showTopup = Boolean(charge) || memberOffer;

  const goMembership = () => {
    onLeave();
    navigate("/account/membership");
  };
  const goTopup = () => {
    if (platformRecharge) {
      setStill(true);
      setRecharging(true);
      return;
    }
    onLeave();
    // 去钱包充值：带上这一页，到账后能回来（walletApi.withTopupReturn）
    navigate(withTopupReturn(topupHref || "/account", here));
  };

  type Action = { key: string; label: string; onClick: () => void; disabled?: boolean };
  const actions: Action[] = [];
  if (memberOffer) actions.push({ key: "member", label: "开通会员", onClick: goMembership });
  const quick = charge?.quick_pay;
  const offerQuick = Boolean(quick && !quick.preference && enough && money(price) <= money(quick.limit_yuan));
  const payNow = () => {
    if (offerQuick && remember) setQuickPay.mutate(true);
    onPay();
  };
  const pay: Action | null = charge ? { key: "pay", label: `这次付 ¥${price} 继续`, onClick: payNow, disabled: !enough } : null;
  const topup: Action | null = showTopup ? { key: "topup", label: topupLabel, onClick: goTopup } : null;
  // 主按钮是最能接着往下走的那一个：能开会员就是开会员；余额够就是这次付费继续；不够就是去充值
  if (pay && enough) actions.push(pay);
  if (topup) actions.push(topup);
  if (pay && !enough) actions.push(pay);

  return (
    <>
      <Base.Root open={open && !recharging} onOpenChange={(next) => { if (!next) onDismiss(); }}>
        <Base.Portal>
          <Base.Backdrop className="glass-scrim fixed inset-0 z-40 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Base.Popup
            data-testid="free-quota-dialog"
            data-kind={view.kind}
            className={cn(
              "glass-panel fixed left-1/2 top-1/2 z-50 max-h-[88vh] w-[92vw] max-w-[380px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl px-5 pb-5 pt-7 text-center outline-none sm:px-6",
              "transition-[opacity,transform] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0",
            )}
          >
            <Base.Close aria-label="关闭" className="absolute right-3 top-3 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
              <X className="size-4" />
            </Base.Close>
            <FreeQuotaMark animate={view.animate && !still} className="mx-auto" />
            <Base.Title className="mt-4 text-heading font-semibold tracking-tight">今天的免费次数用完了</Base.Title>
            <Base.Description className="mt-1.5 text-balance text-sm leading-6 text-muted-foreground">{line}</Base.Description>

            {charge && (
              <div className="mt-4 space-y-1.5 rounded-2xl bg-secondary/60 px-4 py-3 text-left text-sm" data-testid="free-quota-price">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-muted-foreground">超出后每次</span>
                  <span className="text-lg font-semibold tabular-nums">{`¥${price}`}</span>
                </div>
                <div className="flex items-baseline justify-between gap-3 text-body-sm">
                  <span className="text-muted-foreground">现在余额</span>
                  <span className="tabular-nums">{`¥${balanceText}`}</span>
                </div>
                <p className="pt-0.5 text-xs leading-5 text-muted-foreground">用余额支付，没做成自动退回。</p>
              </div>
            )}
            {charge && !enough && (
              <p className="mt-2 rounded-lg bg-warning/10 px-3 py-2 text-left text-body-sm text-warning-foreground dark:text-warning">
                {`余额不够这一次，还差 ¥${shortfall}。`}
              </p>
            )}
            {offerQuick && <QuickPayRemember className="mt-3 justify-center" limit={quick?.limit_yuan} checked={remember} onChange={setRemember} />}
            {offerLine && <p className="view-enter mt-4 text-body-sm leading-5 text-foreground/80" data-testid="free-quota-offer">{offerLine}</p>}

            <div className="mt-5 space-y-2">
              {actions.map((action, index) => (
                <Button
                  key={action.key}
                  data-action={action.key}
                  size="lg"
                  variant={index === 0 && !action.disabled ? "default" : "outline"}
                  className="press w-full"
                  disabled={action.disabled}
                  onClick={action.onClick}
                >
                  {action.label}
                </Button>
              ))}
              <Button data-action="dismiss" variant={actions.length ? "ghost" : "default"} size={actions.length ? "default" : "lg"}
                className={cn("w-full", actions.length && "text-muted-foreground")} onClick={onDismiss}>
                {charge ? "先不用了" : "知道了"}
              </Button>
            </div>
          </Base.Popup>
        </Base.Portal>
      </Base.Root>
      {platformRecharge && <RechargeSheet open={recharging} onOpenChange={setRecharging} methods={methods.data} />}
    </>
  );
}
