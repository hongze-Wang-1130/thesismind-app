/** 要从余额扣钱、请求里没带确认价时，后端先回 402 ``charge_confirm_required``（带价格），不会悄悄扣钱：
 *  小工具超出每日免费次数、这个工具开了按次收费；论文下单、环节文档没带确认价（页面加载时收费还没开，2026-10-03 起）。
 *  这里是“问客户一句”的那一层：api.ts 收到这种 402 就交给注册进来的确认框（ChargeConfirmHost），
 *  客户点了确认，再带 ``X-Charge-Confirm: <价格>`` 和这一次点击的编号重发同一个请求；点了取消就当没发生。
 *
 *  小工具今天的免费次数用完（2026-10-15 用户：“做成用到数量了自动弹出那种免费次数已用尽的那种动画和开订阅或者提示充值的”，
 *  工具页标题下面那行“今天还能免费用 N 次”同时去掉）：
 *  - 收费项开着：还是上面那个 402，带 ``daily_free_quota``——确认框换成「今天的免费次数用完了」那一版（动画、开通会员、去充值、
 *    这次按次付费继续合在一个框里，不弹两次）；
 *  - 收费项关着：429 ``daily_quota_exhausted``（带 product / name / quota）——同一个框，没有“这次付费继续”。api.ts 交给
 *    注册进来的 ``setFreeQuotaHandler``，框弹出来了这一次的错误就算“客户已经知道了”（userCancelled 认得，不再另弹红字）。
 *
 *  没注册确认框（管理端、单元测试）时原样把错误抛给页面，和以前一样。
 */

export type ChargeConfirmDetail = {
  code: "charge_confirm_required";
  message: string;
  item: string;
  product?: string;
  name?: string;
  daily_free_quota?: number;
  price_yuan: string;
  balance_yuan: string;
  need_yuan?: string;
  enough_balance?: boolean;
  shortfall_yuan?: string;
  /** 有会员折扣时：原价、折扣百分比、省了多少、怎么叫（统一报价确认卡把原价划掉） */
  list_price_yuan?: string;
  discount_pct?: number;
  discount_yuan?: string;
  discount_label?: string;
  /** 没做成怎么办（“没做成自动退回余额”） */
  refund_note?: string;
  /** 去哪充：预存代理的客户找代理；在线支付还没开通时找客服（support）；开通了去个人中心充值 */
  topup?: { via: "agent" | "platform" | "support"; href: string; label: string; name?: string } | null;
  /** 小额付款不再确认（2026-12-06）：直营客户才有这一段。eligible = 这一笔现在可以不弹框；limit_yuan 是单笔上限；
   *  preference 是客户自己的偏好开没开（关着时确认框里摆“以后 ¥x 以内不再确认”） */
  quick_pay?: { eligible: boolean; reason: string | null; limit_yuan: string; preference: boolean } | null;
  /** 这一次带了免确认的声明、服务端没放行的原因（超上限、偏好关着、今天累计到上限、价变了、余额不够） */
  confirm_reason?: string;
};

/** 429 ``daily_quota_exhausted``：今天的免费次数用完、这个工具没开按次收费（billing._free_quota_message） */
export type FreeQuotaDetail = {
  code: "daily_quota_exhausted";
  message: string;
  /** 今天一共能免费用几次（含会员每天多的） */
  quota?: number;
  product?: string;
  name?: string;
  item?: string;
};

/** 这一笔是不是小工具超出免费次数（确认框里多一句“明天又有免费次数”） */
export function isToolCharge(detail: ChargeConfirmDetail): boolean {
  return String(detail.item || "").startsWith("tool.");
}

/** 这个 402 是不是“今天的免费次数用完了、超出的这一次要付费”：弹「免费次数用完了」那一版，不弹普通的付费确认框。
 *  按次收费的工具（答辩稿、答辩 PPT）、论文下单、环节文档没有每日免费次数，不带 daily_free_quota，照旧是普通的确认框。 */
export function isFreeQuotaOverage(detail: ChargeConfirmDetail): boolean {
  return isToolCharge(detail) && typeof detail.daily_free_quota === "number";
}

export const CONFIRM_HEADER = "X-Charge-Confirm";
export const REQUEST_ID_HEADER = "X-Charge-Request-Id";
/** 这一次没有弹确认框（小额付款不再确认）：服务端会核对够不够免确认的条件，不够照旧回 402 */
export const QUICK_HEADER = "X-Charge-Quick";

// ── 小额付款不再确认（2026-12-06 用户：“每个大大小小的工具每次用都显示价格真的很奇怪”）──────────────────────────
// 价已经写在页面的主按钮上（features/billing/PayTag.tsx 把它显示的价登记到这里），金额不超过上限时点了就做：
// api.ts 收到 402 报价，这一项的价和按钮上显示的一分不差、服务端说可以免确认（quick_pay.eligible），就不弹框，
// 直接带确认价 + 请求号 + X-Charge-Quick 重发；差一样都照旧弹确认框。绝不按客户没看到的价付。

const shownPrices = new Map<string, { price: string; count: number }>();
const priceListeners = new Set<(item: string) => void>();

/** 按钮上正显示着这一项的价：登记；返回的函数在按钮不显示这个价了的时候调（取消登记） */
export function markPriceShown(item: string, price: string): () => void {
  const current = shownPrices.get(item);
  if (current && current.price === price) current.count += 1;
  else shownPrices.set(item, { price, count: 1 });
  return () => {
    const entry = shownPrices.get(item);
    if (!entry || entry.price !== price) return;
    entry.count -= 1;
    if (entry.count <= 0) shownPrices.delete(item);
  };
}

/** 这一笔能不能不弹框：服务端说可以，而且页面上显示着的就是这个价 */
export function canQuickPay(detail: ChargeConfirmDetail): boolean {
  return Boolean(detail.quick_pay?.eligible) && shownPrices.get(detail.item)?.price === detail.price_yuan;
}

/** 这一项刚报过价 / 刚扣过钱：按钮上的价重新读一次（免费次数用完了，按钮要从不带价变成带价） */
export function onPriceTouched(listener: (item: string) => void): () => void {
  priceListeners.add(listener);
  return () => {
    priceListeners.delete(listener);
  };
}

export function touchPrice(item: string) {
  for (const listener of priceListeners) listener(item);
}

/** 免确认的那一次请求有结果了：做成了提示“已付 ¥x，余额 ¥y”，没做成提示已退回（ChargeConfirmHost 登记，按请求号查回执） */
type QuickPayNotifier = (requestId: string, ok: boolean) => void;
let quickPayNotifier: QuickPayNotifier | null = null;

export function setQuickPayNotifier(next: QuickPayNotifier | null) {
  quickPayNotifier = next;
}

export function notifyQuickPay(requestId: string, ok: boolean) {
  quickPayNotifier?.(requestId, ok);
}

type Handler = (detail: ChargeConfirmDetail) => Promise<boolean>;
/** 返回弹了没有：同一个工具今天已经弹过、客户关掉了，就不再弹（照旧按普通错误提示一句），免得每点一次都被同一个框拦一下 */
type FreeQuotaHandler = (detail: FreeQuotaDetail) => boolean;

let handler: Handler | null = null;
let freeQuotaHandler: FreeQuotaHandler | null = null;

export function setChargeConfirmHandler(next: Handler | null) {
  handler = next;
}

export function setFreeQuotaHandler(next: FreeQuotaHandler | null) {
  freeQuotaHandler = next;
}

export function isChargeConfirm(detail: unknown): detail is ChargeConfirmDetail {
  return Boolean(detail && typeof detail === "object" && (detail as { code?: unknown }).code === "charge_confirm_required");
}

export function isFreeQuotaExhausted(detail: unknown): detail is FreeQuotaDetail {
  return Boolean(detail && typeof detail === "object" && (detail as { code?: unknown }).code === "daily_quota_exhausted");
}

/** 有确认框就问；没有返回 null（调用方照原样报错）。 */
export function askChargeConfirm(detail: ChargeConfirmDetail): Promise<boolean> | null {
  return handler ? handler(detail) : null;
}

/** 免费次数用完（收费关着）：有弹窗就弹，返回弹了没有；没登记（管理端）或这次不弹，返回 false（调用方照原样报错）。 */
export function showFreeQuotaExhausted(detail: FreeQuotaDetail): boolean {
  return freeQuotaHandler ? freeQuotaHandler(detail) : false;
}

export function newChargeRequestId(): string {
  try {
    return `c-${crypto.randomUUID()}`;
  } catch {
    return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
