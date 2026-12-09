import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";

import { api } from "@/lib/api";
import { safeNext } from "@/lib/safeNext";
import { useEmbed } from "@/lib/embed";
import { TOPUP_ROUTE, topUpLabel } from "@/lib/embedBrand";
import { EMBED_MODE } from "@/lib/embedMode";

/** 钱包的接口（个人中心 → 钱包）：余额与明细、充值方式、充值单（待支付 → 已到账 / 已关闭）。
 *  充值只有在线支付（微信支付 / 支付宝，付款通知一到自动到账）；一家都没开通时不能充值。下单方式按环境选（payEnv.ts）：
 *  电脑扫码、微信里直接调起、手机浏览器跳到微信付。
 *  金额都是服务端算好的字符串，预存代理的客户已经是零售元，这里不换算。 */

export type WalletGroup = "all" | "recharge" | "consume" | "refund";

export type WalletRelated =
  | { type: "recharge"; order_no: string }
  | { type: "thesis"; id: string; order_no: string; title?: string; project_id?: string }
  | { type: "charge"; id: number; order_no: string; item: string; item_label: string; project_id?: string };

export type WalletTx = {
  id: number;
  kind: string;
  kind_label: string;
  status: "pending" | "done" | "void" | string;
  status_label: string;
  /** 列表上的状态徽标：待支付 / 已到账 / 已关闭 / 已退回（老的线下单还可能是“财务确认中”）；消费没有 */
  badge: string;
  title: string;
  direction: "in" | "out";
  amount: number;
  amount_yuan: string;
  balance_after: number;
  note: string;
  created_at: string;
  /** 北京时间的 YYYY-MM */
  month: string;
  related: WalletRelated | null;
};

export type WalletPage = {
  balance: number;
  balance_yuan: string;
  pending_recharge_yuan: string;
  group: WalletGroup;
  transactions: WalletTx[];
  has_more: boolean;
  next_before: number | null;
  month_totals: Record<string, { in_yuan: string; out_yuan: string }>;
};

export type PayMethodId = "wechat" | "alipay";
/** native 扫码 / jsapi 微信里调起 / h5 手机浏览器跳到微信 */
export type TradeType = "native" | "jsapi" | "h5";

export type PaymentMethods = {
  /** 开通了的在线支付：trade_types 是这一家能用的下单方式；jsapi_authorized：微信里付款要的身份确认过没有 */
  online: { id: PayMethodId; label: string; trade_types?: TradeType[]; jsapi_authorized?: boolean }[];
  /** 能不能充值（至少一家开通了） */
  available: boolean;
  /** 一家都没开通时给客户看的那句（“在线支付开通中，暂时还不能充值”）；找代理充值的客户是 null */
  unavailable_message: string | null;
  all: { id: PayMethodId; label: string; available: boolean }[];
  presets: string[];
  amount_min: string;
  amount_max: string;
  recharge_via_agent: { name: string; contact: Record<string, string> } | null;
};

/** expired：二维码过了有效期（30 分钟）、还没收到付款——单子 status 仍是 pending（付款通知晚到照样入账），
 *  但已经付不了钱了（2026-10-04 对账审计 P2-11：以前前端不认这一档，过期的单照样摆着二维码等付款） */
export type RechargeStage = "awaiting_payment" | "expired" | "confirming" | "done" | "void";

/** 微信里调起支付（WeixinJSBridge getBrandWCPayRequest）要的六个参数，服务端签好 */
export type JsapiParams = { appId: string; timeStamp: string; nonceStr: string; package: string; signType: string; paySign: string };

/** 下单时才有：二维码内容、服务端画好的模块矩阵（每行一串 0/1）与白边格数；或者付款链接；微信里调起的参数；手机浏览器跳转地址 */
export type PayInfo = {
  qr_code?: string;
  qr_rows?: string[];
  qr_border?: number;
  pay_url?: string;
  trade_type?: TradeType;
  jsapi?: JsapiParams;
  h5_url?: string;
};

export type RechargeOrderView = {
  order_no: string;
  /** wechat / alipay；offline 是线下付款停用前的老单 */
  channel: string;
  channel_label: string;
  /** native / jsapi / h5（老单空着） */
  trade_type?: string;
  /** 线下付款停用前的老单：只能取消，不会自动到账 */
  legacy: boolean;
  status: "pending" | "done" | "void";
  status_label: string;
  stage: RechargeStage;
  stage_label: string;
  steps: { key: string; label: string; at: string | null }[];
  amount: number;
  amount_yuan: string;
  received_yuan: string | null;
  created_at: string;
  processed_at: string | null;
  /** 待支付的单：二维码到什么时候失效（北京时间） */
  expires_at?: string | null;
  cancelled_by_customer: boolean;
  can_cancel: boolean;
  pay?: PayInfo | null;
};

export function useWalletHistory(group: WalletGroup, pageSize = 20, enabled = true) {
  return useInfiniteQuery({
    queryKey: ["wallet", "history", group, pageSize],
    queryFn: ({ pageParam }) =>
      api.get<WalletPage>(`/wallet?group=${group}&limit=${pageSize}${pageParam ? `&before=${pageParam}` : ""}`),
    initialPageParam: 0 as number,
    getNextPageParam: (last) => (last.has_more && last.next_before ? last.next_before : undefined),
    enabled,
  });
}

export function usePayMethods(enabled = true) {
  return useQuery({
    queryKey: ["payment-methods"],
    queryFn: () => api.get<PaymentMethods>("/payments/methods"),
    enabled,
    staleTime: 60 * 1000,
  });
}

/** 没结果的充值单（待支付）：一直摆在钱包上，付款通知到了自己会变 */
export function useOpenRecharges(enabled = true) {
  return useQuery({
    queryKey: ["wallet", "open-recharges"],
    queryFn: () => api.get<{ items: RechargeOrderView[] }>("/wallet/recharges"),
    enabled,
    refetchInterval: (query) => ((query.state.data?.items.length ?? 0) > 0 ? 15000 : false),
  });
}

export function useRechargeOrder(orderNo: string | null, poll: boolean) {
  return useQuery({
    queryKey: ["wallet", "recharge", orderNo],
    queryFn: () => api.get<RechargeOrderView>(`/wallet/recharges/${orderNo}`),
    enabled: Boolean(orderNo),
    refetchInterval: (query) => (poll && query.state.data?.status === "pending" ? 3000 : false),
  });
}

/** 余额不够时去哪：和服务端 402 里的 topup 同一个口径（billing.topup_hint）——预存代理的客户找代理（嵌入 / 分站是代理的
 *  联系卡片）；在线支付开通了去个人中心充值；还没开通（现在就是）找客服：「在线支付开通中，请联系客服」。
 *  以前一律写“去充值”，点过去是一个灰着的充值按钮（2026-10-03 钱的审计 P2-12）。/support 在白标嵌入、分站里会转到代理的联系卡片。 */
export function useTopupPath(enabled = true): { label: string; href: string } {
  const { name, partnerTopUp } = useEmbed();
  const here = useLocation();
  const methods = usePayMethods(enabled && !EMBED_MODE && !partnerTopUp);
  if (partnerTopUp) return { label: topUpLabel(name), href: TOPUP_ROUTE };
  const agent = methods.data?.recharge_via_agent;
  if (agent) return { label: `联系${agent.name}充值`, href: TOPUP_ROUTE };
  if (methods.data?.available) return { label: "去充值", href: withTopupReturn("/account", here) };
  return { label: "在线支付开通中，请联系客服", href: "/support" };
}

/** 平台充值的去处（服务端 402 里的 topup.href、上面的“去充值”）：个人中心概览 / 钱包。代理的联系卡片（/account#topup）、
 *  客服（/support）不算——那边不在本站付款，没有“到账”这一下 */
const RECHARGE_PATHS = new Set(["/account", "/account/", "/account/wallet"]);
const WALLET_PATH = "/account/wallet";

/** 刚才那一页（只认站内路径，lib/safeNext 同一套规矩：协议相对、反斜杠、完整网址、登录页都不要）；就是钱包本身的不要 */
export function safeTopupReturn(raw: unknown): string {
  const path = safeNext(raw, "");
  return path && !path.startsWith(WALLET_PATH) ? path : "";
}

/** 去充值时带上“到账后回哪”（2026-10-29 体检 B7：以前充完值落在钱包，回不到刚才的订单）：平台充值一律去钱包、打开充值面板
 *  （?recharge=1），带上刚才那一页的站内地址（?return=）；到账后面板上给“回到刚才的页面”。别的去处原样返回。 */
export function withTopupReturn(href: string, here?: { pathname: string; search?: string } | null): string {
  const target = String(href || "");
  const path = target.split(/[?#]/)[0];
  if (target.includes("#") || !RECHARGE_PATHS.has(path)) return target;
  const back = here ? safeTopupReturn(`${here.pathname}${here.search ?? ""}`) : "";
  const query = new URLSearchParams({ recharge: "1" });
  if (back) query.set("return", back);
  return `${WALLET_PATH}?${query.toString()}`;
}

/** 现在的余额（钱包第一页带的那个数）；只在要用时才取（确认框打开时） */
export function useWalletBalance(enabled = true) {
  return useQuery({
    queryKey: ["wallet", "balance"],
    queryFn: () => api.get<WalletPage>("/wallet?group=all&limit=1"),
    enabled,
    staleTime: 5 * 1000,
    select: (page) => page.balance_yuan,
  });
}

export function useRefreshWallet() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ["wallet"] });
}

/** 下单：带上打开充值面板时生成的请求号（requestId）。超时、断线后再点用同一个号，服务端回同一张单，不会重复下单；
 *  同金额同付款方式 5 分钟内还没付的单也复用（钱的审计 P2-6）。 */
export function useCreateRecharge() {
  const refresh = useRefreshWallet();
  return useMutation({
    mutationFn: ({ amount, channel, requestId, tradeType, returnPath }: {
      amount: string;
      channel: PayMethodId;
      requestId?: string;
      tradeType?: TradeType;
      /** 手机浏览器付完回到哪一页（站内路径） */
      returnPath?: string;
    }) =>
      // 回包就是这张单（customer_view）+ 二维码：status / stage 用来认出“同一个请求号的单已经关了 / 过期了”
      api.post<{ order_no: string; channel: PayMethodId; pay: PayInfo | null; reused?: boolean; status?: string; stage?: string }>("/wallet/recharge", {
        amount: Number(amount),
        channel,
        ...(requestId ? { request_id: requestId } : {}),
        ...(tradeType && tradeType !== "native" ? { trade_type: tradeType } : {}),
        ...(returnPath ? { return_path: returnPath } : {}),
      }),
    onSuccess: refresh,
    // 下单失败摆在充值面板的确认页上（create.isError），全局不再另弹一条（P2-16）
    meta: { quiet: true },
  });
}

/** 微信里付款前确认身份：拿服务号网页授权的跳转地址（整页跳过去，回来地址上带 code、state） */
export function wechatAuthUrl(returnPath: string) {
  return api.post<{ url: string }>("/payments/wechat/oauth-url", { return_path: returnPath });
}

/** 授权回来：把 code、state 交给服务端换身份 */
export function exchangeWechatCode(code: string, state: string) {
  return api.post<{ ok: boolean }>("/payments/wechat/oauth-code", { code, state });
}

export function useCancelRecharge() {
  const refresh = useRefreshWallet();
  return useMutation({
    mutationFn: (orderNo: string) => api.post<RechargeOrderView>(`/wallet/recharges/${orderNo}/cancel`),
    onSuccess: refresh,
    // 取消失败：充值面板里摆在下面（cancel.isError），钱包卡片上自己弹一条；全局不再另弹（P2-16：以前同一句弹两次）
    meta: { quiet: true },
  });
}

/** 充值金额：1–100000，最多两位小数。返回错误提示（空串 = 合格）。 */
export function amountProblem(text: string, min = 1, max = 100000): string {
  const value = text.trim();
  if (!value) return "请填充值金额";
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return "金额只能是数字，最多两位小数";
  const number = Number(value);
  if (number < min) return `最少充 ¥${min}`;
  if (number > max) return `一次最多充 ¥${max}`;
  return "";
}

export function yuanText(value: string | number): string {
  return `¥${Number(value || 0).toFixed(2)}`;
}

/** 2026-10 → 2026年10月 */
export function monthTitle(month: string): string {
  const [year, number] = month.split("-");
  return year && number ? `${year}年${Number(number)}月` : month;
}
