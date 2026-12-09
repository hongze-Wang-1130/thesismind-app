import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { newChargeRequestId } from "@/lib/chargeConfirm";
import { useSession } from "@/lib/session";

/** 定价与收款的客户侧接口（docs/pricing_payments.md）：报价、会员与次数、充值方式。金额一律是字符串（两位小数），
 *  预存代理的客户拿到的已经是零售价，前端不换算。 */

export type ItemQuote = {
  item: string;
  label: string;
  enabled: boolean;
  /** true 才收钱；false 时 price_yuan 是 "0.00"，界面上不摆价格 */
  charge: boolean;
  price_yuan: string;
  group?: string;
  // 小工具才有：今天的免费次数
  product?: string;
  name?: string;
  daily_free_quota?: number | null;
  allowance?: number;
  used_today?: number;
  free_left?: number;
  bonus?: number;
};

export type Plan = {
  id: number;
  kind: "pack" | "subscription";
  kind_label: string;
  name: string;
  description: string;
  summary: string;
  price_yuan: string;
  quantity: number | null;
  duration_days: number | null;
  entitlements: Record<string, boolean | number>;
};

export type PlanCatalog = {
  switches: { pack: boolean; subscription: boolean };
  plans: Plan[];
  single_export: { price_yuan: string; label: string } | null;
  /** 会员卡在套餐权益以外的那几条（price_rules.member_benefits，后台「价目」里配）：订阅总开关关着时是 null；
   *  monthly_kchars 只列配了数的（降重 / 降 AI 率 / AIGC 检测每月免费几千字） */
  member_benefits?: { tool_free: boolean; monthly_kchars: { label: string; kchars: number }[] } | null;
};

export type Grant = {
  id: number;
  kind: "pack" | "subscription";
  source: "purchase" | "grant";
  plan_name: string;
  entitlements: Record<string, boolean | number>;
  /** 按次包装的是什么：watermark_free_export（次）/ rewrite_kchars（千字） */
  credit_key?: string;
  quantity_total: number;
  quantity_used: number;
  quantity_left: number | null;
  starts_at: string | null;
  ends_at: string | null;
  state: "active" | "upcoming" | "expired" | "used_up" | "revoked";
  created_at: string;
  note: string;
};

export type EntitlementSummary = {
  watermark_free_export: { active: boolean; subscription_until: string | null; credits_left: number };
  tool_daily_bonus: number;
  thesis_discount_pct: number;
  /** 统一收费第一期（2026-12-05）：会员卡权益与降重字数包；会员与预付包默认不开卖，没有时都是 0 / false */
  member?: boolean;
  site_discount_pct?: number;
  monthly_gift_yuan?: number;
  tool_unlimited?: boolean;
  advanced_unlocks?: { per_period: number; used: number; left: number; period_starts_at: string | null };
  rewrite_kchars?: { kchars_left: number };
  subscriptions: Grant[];
  packs: Grant[];
  history: Grant[];
};

export function useItemQuote(item: string, enabled = true) {
  return useQuery({
    queryKey: ["item-quote", item],
    queryFn: () => api.get<ItemQuote>(`/pricing/quote?item=${encodeURIComponent(item)}`),
    enabled: enabled && Boolean(item),
    // 按次收费的工具页标题下的价（ToolPriceNote）：后台改了价、开关了收费，过一会儿再读就跟上；真扣钱时服务端还会再报一次价
    staleTime: 30 * 1000,
  });
}

// ── 公开的价：首页价格一行、价格明细、客服页的常见问题（2026-10-03，C 端评审 P0-1 / P1-3）────────────────────────
// 一律读接口、不写死：后台改了千字价、开了加项，这几处跟着变。带了令牌就按这位客户报（预存代理的客户是零售价），
// 所以查询键里带上是谁：在这一页里登录了，不能还摆着没登录时的价。

export type PublicQuote = {
  price_yuan: string;
  /** 千字价（元） */
  per_kilo: number;
  /** 计价字数（服务端按字数区间折算过，可能和传进去的不一样） */
  word_count: number;
  base_yuan: string;
  addons?: { key: string; name: string; amount_yuan: string }[];
  /** 有会员折扣时才有（pricing._discounted_quote）：折前总价、打几折、减了多少；price_yuan 已经是折后价，千字价是折前的 */
  list_price_yuan?: string;
  discount_pct?: number;
  discount_yuan?: string;
};

export type PublicAddon = { key: string; name: string; unit: "per_doc" | "per_kilo"; price_yuan: string; amount_yuan?: string; description: string };

/** 全文报价（GET /pricing/quote?words=，匿名可调）。enabled=false：托管分站、白标嵌入没登录时不报——匿名报的是平台价，不是代理的价 */
export function usePublicQuote(words = 10000, enabled = true) {
  const { user } = useSession();
  return useQuery({
    queryKey: ["public-quote", words, user?.id ?? 0],
    queryFn: () => api.get<PublicQuote>(`/pricing/quote?words=${words}`),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

/** 不分专业都能加的加项（GET /pricing/addons，不带专业只列适用全部专业的），价格明细里逐项列出来 */
export function usePublicAddons(words = 10000, enabled = true) {
  const { user } = useSession();
  return useQuery({
    queryKey: ["public-addons", words, user?.id ?? 0],
    queryFn: () => api.get<{ items: PublicAddon[] }>(`/pricing/addons?words=${words}`),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

/** 全文以外各收费项现在的价（GET /pricing/items）：任务书这类文件每生成一次的价；charge=false 的不收钱 */
export function usePublicItems(enabled = true) {
  const { user } = useSession();
  return useQuery({
    queryKey: ["public-items", user?.id ?? 0],
    queryFn: () => api.get<{ items: ItemQuote[] }>("/pricing/items"),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

/** "80.00" → "80"，"80.50" → "80.5"：价格一行里写整数更好读；不是数字原样返回 */
export function yuanShort(value: string | number | undefined | null): string {
  const number = Number(value);
  if (value === undefined || value === null || value === "" || !Number.isFinite(number)) return String(value ?? "");
  return String(Math.round(number * 100) / 100);
}

/** 10000 → "1 万字"，12500 → "1.25 万字"，8000 → "8000 字" */
export function wordsLabel(words: number): string {
  if (words >= 10000) return `${Math.round((words / 10000) * 100) / 100} 万字`;
  return `${words} 字`;
}

/** enabled=false：白标嵌入没有会员与套餐（代理的客户由代理管），个人中心的导航、概览就不去读 */
export function usePlanCatalog(enabled = true) {
  return useQuery({ queryKey: ["plans"], queryFn: () => api.get<PlanCatalog>("/plans"), enabled });
}

export function useEntitlements(enabled = true) {
  return useQuery({ queryKey: ["entitlements"], queryFn: () => api.get<EntitlementSummary>("/entitlements"), enabled });
}

/** 一次购买的编号：打开购买确认框时生成（newPurchaseRequestId），这一次的确认框里超时、断线后再点用同一个号——
 *  服务端按编号去重，只买一次；成功或关掉确认框后下一次再生成。以前每次点击生成新号，“超时重试”实际是买两次
 *  （2026-10-03 钱的审计 P2-15）。 */
export const newPurchaseRequestId = newChargeRequestId;

/** 买套餐 / 单次无水印导出：带上打开确认框时生成的编号（requestId）和客户看到的价。 */
export function usePurchase() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ planId, price, requestId }: { planId: number | "watermark"; price: string; requestId: string }) =>
      api.post<{ replayed: boolean; balance_yuan?: string }>(
        planId === "watermark" ? "/entitlements/watermark-free-export/purchase" : `/plans/${planId}/purchase`,
        { request_id: requestId, expected_price_yuan: price },
      ),
    onSuccess: () => {
      for (const key of ["entitlements", "plans", "wallet"]) client.invalidateQueries({ queryKey: [key] });
    },
    // 失败由购买确认框自己摆出来（价变了换成新价再确认、套餐下架了说清楚），不再另弹一条
    meta: { quiet: true },
  });
}

/** 北京日期（到天）：订阅到期、权益生效时间 */
export function dayOf(value?: string | null): string {
  if (!value) return "";
  return String(value).slice(0, 10);
}

/** 20 → "8"，15 → "8.5"（打几折） */
export function foldOf(pct: number): string {
  const value = (100 - pct) / 10;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
