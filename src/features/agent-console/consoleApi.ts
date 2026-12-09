/** 代理体系（docs/agent_program.md）：申请成为代理、代理后台的类型与读写接口、几个小工具。
 *  接口在 backend/agent_console_routes.py；这里的字段就是对外给代理看的那一份（不含任何内部字段）。 */

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { API_BASE, ApiError, api, notifyUnauthorized, readSession } from "@/lib/api";

// ── 申请成为代理 ────────────────────────────────────────────────────────────────────────

export type Option = { value: string; label: string };

export type PartnerApplication = {
  id: number;
  status: "pending" | "approved" | "rejected" | "withdrawn";
  status_label: string;
  name: string;
  contact: string;
  scale: string;
  scale_label: string;
  modes: string[];
  mode_labels: string[];
  note: string;
  reject_reason: string;
  agent_code: string;
  created_at: string;
  reviewed_at: string;
};

export type PartnerStatus = {
  application: PartnerApplication | null;
  /** 有值 = 你是这家代理的所有者，能进代理后台 */
  agent: { code: string; name: string; disabled: boolean } | null;
  can_apply: boolean;
  reason: string;
  message: string;
  options: { scales: Option[]; modes: Option[] };
};

export const PARTNER_STATUS_KEY = ["partner-application"];

export function usePartnerStatus(enabled = true) {
  return useQuery({
    queryKey: PARTNER_STATUS_KEY,
    queryFn: () => api.get<PartnerStatus>("/partner/application"),
    enabled,
    staleTime: 60 * 1000,
  });
}

// ── 代理后台 ───────────────────────────────────────────────────────────────────────────

export type SiteUrls = { path_url: string; subdomain_url: string; subdomain_live: boolean; cname_target: string };

export type ConsoleAgent = {
  code: string;
  name: string;
  display_name: string;
  /** 单独设过品牌名没有（没设时分站用的是代理登记的名称）：概览的上手清单按它打勾 */
  brand_configured?: boolean;
  billing_mode: "commission" | "prepaid" | "wallet" | string;
  commission_rate: number | null;
  retail_multiplier: number | null;
  site_enabled: boolean;
  disabled: boolean;
  created_at: string;
  api_key: { configured: boolean; prefix: string };
  site: SiteUrls;
};

export type ConsoleOverview = {
  agent: ConsoleAgent;
  customers: number;
  /** 自己注册来的客户（分站、自建前端；不含接口开的号）：上手清单“把分站地址发给客户”按它打勾 */
  signup_customers?: number;
  new_customers_30d: number;
  orders_30d: number;
  done_30d: number;
  active_orders: number;
  sales_30d_yuan: number;
  sales_label: string;
  /** funded：现在有余额，或平台给钱包加过款（上手清单“往钱包里预存”按它打勾） */
  wallet?: { balance_yuan: number; retail_multiplier: number; funded?: boolean };
  commission?: { rate: number; month: string; month_commission_yuan: number };
  /** 计费模式与一句话说明（2026-10-22）；预存模式另带名下客户余额合计（零售元）与钱包现在最多还能划多少（零售元） */
  billing?: ConsoleBilling;
};

export type ConsoleBilling = {
  mode: "commission" | "prepaid" | "wallet" | string;
  /** 直接扣代理钱包：客户的单从哪儿扣（agent_wallet）、近 30 天净消耗（平台元） */
  charge_from?: string;
  spent_30d_yuan?: number;
  label: string;
  summary: string;
  customer_balance_yuan?: number;
  customers_with_balance?: number;
  wallet_balance_yuan?: number;
  wallet_creditable_yuan?: number;
  retail_multiplier?: number;
};

export const OVERVIEW_KEY = ["agent-console", "overview"];

export function useConsoleOverview() {
  return useQuery({
    queryKey: OVERVIEW_KEY,
    queryFn: () => api.get<ConsoleOverview>("/agent-console/overview"),
    staleTime: 30 * 1000,
  });
}

export type Page<T> = { total: number; limit: number; offset: number; items: T[] };

export type ConsoleCustomer = {
  id: number;
  account: string;
  display_name: string;
  balance_yuan: number;
  orders: number;
  disabled: boolean;
  created_at: string;
};

export function useConsoleCustomers(q: string, offset: number, limit = 20) {
  return useQuery({
    queryKey: ["agent-console", "customers", q, offset, limit],
    queryFn: () =>
      api.get<Page<ConsoleCustomer> & { billing_mode: string }>(
        `/agent-console/customers?q=${encodeURIComponent(q)}&offset=${offset}&limit=${limit}`,
      ),
    placeholderData: keepPreviousData,
  });
}

export type ConsoleOrder = {
  id: string;
  title: string;
  state: string;
  state_label: string;
  amount_yuan: number;
  created_at: string;
  finished_at: string;
  customer: { id: number; account: string; display_name: string } | null;
};

export function useConsoleOrders(q: string, state: string, offset: number, limit = 20) {
  return useQuery({
    queryKey: ["agent-console", "orders", q, state, offset, limit],
    queryFn: () =>
      api.get<Page<ConsoleOrder> & { filters: Option[] }>(
        `/agent-console/orders?q=${encodeURIComponent(q)}&state=${encodeURIComponent(state)}&offset=${offset}&limit=${limit}`,
      ),
    placeholderData: keepPreviousData,
  });
}

export type WalletTransaction = {
  id: number;
  amount_yuan: number;
  balance_after_yuan: number;
  kind: string;
  kind_label: string;
  user_id: number | null;
  retail_amount_yuan: number | null;
  multiplier: number | null;
  note: string;
  /** 直接扣代理钱包的单：订单号（论文订单号或 chg-<扣款号>）、收费项 */
  order_ref?: string;
  item_key?: string;
  item_label?: string;
  created_at: string;
};

/** 直接扣代理钱包：近 30 天消耗，按收费项分组（平台元） */
export type WalletUsage = {
  days: number;
  charged_yuan: number;
  refunded_yuan: number;
  net_yuan: number;
  items: { item: string; item_label: string; orders: number; charged_yuan: number; refunded_yuan: number; net_yuan: number }[];
};

export type MonthRow = { month: string; orders: number; revenue_yuan: number; commission_yuan: number };

/** 佣金明细的合计（2026-10-03 起读明细：下单时固化的比例、退款冲回）：待确认 / 待结算 / 已结算 / 已打款 */
export type CommissionTotals = {
  orders: number;
  pending_yuan: number;
  confirmed_yuan: number;
  settled_yuan: number;
  reversed_yuan: number;
  paid_yuan: number;
  earned_yuan: number;
};

/** 平台按月出的结算单：金额出单后不可改，打款后带流水号 */
export type StatementRow = {
  id: number;
  period: string;
  period_label: string;
  order_count: number;
  commission_yuan: number;
  reversal_yuan: number;
  total_yuan: number;
  status: string;
  status_label: string;
  paid_at: string | null;
  transfer_ref: string;
};

export type ConsoleWallet =
  | {
      billing_mode: "prepaid";
      balance_yuan: number;
      retail_multiplier: number;
      transactions: WalletTransaction[];
      total: number;
      limit: number;
      offset: number;
      topup_hint: string;
    }
  | {
      billing_mode: "wallet";
      billing_mode_label: string;
      balance_yuan: number;
      transactions: WalletTransaction[];
      total: number;
      limit: number;
      offset: number;
      usage_30d?: WalletUsage | null;
      topup_hint: string;
      export_path: string;
    }
  | {
      billing_mode: "commission";
      rate: number;
      months: MonthRow[];
      current_month: MonthRow;
      settle_hint: string;
      totals?: CommissionTotals;
      statements?: StatementRow[];
    };

export function useConsoleWallet(offset: number, limit = 20) {
  return useQuery({
    queryKey: ["agent-console", "wallet", offset, limit],
    queryFn: () => api.get<ConsoleWallet>(`/agent-console/wallet?offset=${offset}&limit=${limit}`),
    placeholderData: keepPreviousData,
  });
}

export type DomainRow = {
  domain: string;
  status: "pending" | "verified" | string;
  status_label: string;
  tls_ready: boolean;
  method: string;
  message: string;
  added_at: string;
  checked_at: string;
  verified_at: string;
  url: string;
};

export type DnsInstructions = {
  cname: { type: string; host: string; value: string };
  a: { type: string; host: string; values: string[] };
};

export type ConsoleSite = {
  code: string;
  site_enabled: boolean;
  urls: SiteUrls;
  domains: DomainRow[];
  max_domains: number;
  instructions: DnsInstructions;
  embed: { ticket_endpoint: string; iframe: string; ticket_ttl_seconds: number };
};

export const SITE_KEY = ["agent-console", "site"];

export function useConsoleSite() {
  return useQuery({ queryKey: SITE_KEY, queryFn: () => api.get<ConsoleSite>("/agent-console/site") });
}

export type BrandFields = {
  name: string;
  logo_url: string;
  primary_color: string;
  contact: { text: string; qr_url: string; url: string };
  watermark_text: string;
  legal_url: string;
};

export const BRAND_KEY = ["agent-console", "brand"];

/** brand 是存的原样（编辑表单用）；effective 是客户实际看到的（分站、嵌入、前端部署包同一份，名称没设时用代理登记的名称）；
 *  name_source 说名称从哪来：brand 设过 / agent_name 用的登记名 / code 用的代理编号。 */
export type ConsoleBrand = {
  brand: BrandFields;
  effective?: Omit<BrandFields, "watermark_text">;
  name_source?: "brand" | "agent_name" | "code";
  effective_watermark: string;
};

export function useConsoleBrand() {
  return useQuery({
    queryKey: BRAND_KEY,
    queryFn: () => api.get<ConsoleBrand>("/agent-console/brand"),
  });
}

/** 给编程助手用的文档地址：只给生成过没有、打了码的地址、被读了几次；完整地址只在生成 / 重置那一次返回（库里只存哈希）。 */
export type DocsLinkInfo = {
  configured: boolean;
  prefix: string;
  masked_url: string;
  created_at: string;
  fetches_30d: number;
  last_fetched_day: string;
};

export type DocsLinkIssued = { url: string; openapi_url: string; prefix: string; created_at: string };

export type ConsoleDeveloper = {
  api_base: string;
  api_key: { configured: boolean; prefix: string };
  allowed_origins: string[];
  automatic_origins: string[];
  webhooks_available: boolean;
  shell_available: boolean;
  /** 开发者文档最近一次更新（手册“版本与更新记录”的第一条） */
  docs?: { updated: string; changes: string[] };
  docs_link?: DocsLinkInfo;
  /** 测试密钥（2026-10-21）：只给前缀；近 30 天测试调用量（和正式台账分开） */
  test_key?: { configured: boolean; prefix: string; created_at: string; calls_30d: number };
  /** 平台此刻对代理开放了哪些功能（后台「代理可用的功能」） */
  features?: { key: string; name: string; summary: string; enabled: boolean }[];
};

export type ConsoleSandbox = {
  customers: number;
  calls_30d: number;
  errors_30d: number;
  settings: { push_webhooks: boolean };
  webhook_test_secret: string;
  recent_events: { id: string; type: string; object_id: string; created_at: string; push: { status: string; response: string } }[];
};

export const SANDBOX_KEY = ["agent-console", "sandbox"];

export function useConsoleSandbox(enabled: boolean) {
  return useQuery({ queryKey: SANDBOX_KEY, queryFn: () => api.get<ConsoleSandbox>("/agent-console/sandbox"), enabled });
}

export const DEVELOPER_KEY = ["agent-console", "developer"];

export function useConsoleDeveloper() {
  return useQuery({ queryKey: DEVELOPER_KEY, queryFn: () => api.get<ConsoleDeveloper>("/agent-console/developer") });
}

/** 「在线查看文档」：服务端发一个 30 分钟有效的普通地址，按钮就是一个 <a target="_blank">。
 *  以前是带会话取回 HTML 塞进 blob: 地址再开新窗口：飞书 / 微信内置浏览器、拦弹窗的浏览器里拿不到窗口，退回的 blob: 跳转又被拒，
 *  点了没反应也不报错。这里每 10 分钟、回到页面时各换一次新的，点的时候总还有至少 20 分钟。 */
export function useDocsViewLink() {
  return useQuery({
    queryKey: ["agent-console", "docs-view-link"],
    queryFn: () => api.get<{ path: string; expires_in: number }>("/agent-console/docs/view-link"),
    staleTime: 10 * 60 * 1000,
    refetchInterval: 10 * 60 * 1000,
    refetchOnWindowFocus: true,
  });
}

// ── 小工具 ─────────────────────────────────────────────────────────────────────────────

export function money(value: number | null | undefined) {
  const number = Number(value ?? 0);
  return `${number < 0 ? "-" : ""}¥${Math.abs(number).toFixed(2)}`;
}

export function percent(rate: number | null | undefined) {
  const value = Number(rate ?? 0) * 100;
  return `${Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1)}%`;
}

/** 零售倍率给人看：1.200 → "1.2"、1.500 → "1.5"、1.255 → "1.255"（不留没意义的 0）。 */
export function multiplierText(value: number | null | undefined) {
  const number = Number(value ?? 1) || 1;
  return String(Number(number.toFixed(3)));
}

/** 计费模式的大白话（页头徽标、概览、钱包里用同一套说法；用户 2026-10-03 看不懂“预存 ×1.200”）。
 *  预存：客户价 = 平台价 × k；给客户划 100k 元额度，钱包扣 100 元。分成：客户在平台付钱，按比例拿佣金、按月结算。 */
export function billingPlain(agent: Pick<ConsoleAgent, "billing_mode" | "retail_multiplier" | "commission_rate">) {
  if (agent.billing_mode === "wallet") {
    return {
      badge: "预存 · 直接扣代理钱包",
      tip:
        "直接扣代理钱包：你自己向客户收钱、自己显示余额；名下客户的每一单下单时直接从你的代理钱包按平台价扣，" +
        "失败、退款自动退回钱包，不用给客户划余额。钱包不够时联系平台加款。",
    };
  }
  if (agent.billing_mode === "prepaid") {
    const k = Number(agent.retail_multiplier ?? 1) || 1;
    const retail = Number((100 * k).toFixed(2));
    return {
      badge: `预存模式 · 客户价 = 平台价 × ${multiplierText(k)}`,
      tip:
        `预存模式：你先往平台钱包里存钱（按平台价）。客户看到、付的都是零售价 = 平台价 × ${multiplierText(k)}：` +
        `你给客户划 ${retail} 元余额，钱包只扣 100 元${retail > 100 ? `，多出的 ${Number((retail - 100).toFixed(2))} 元就是你的差价` : ""}。` +
        "倍率由平台和你约定，改了只影响以后划的余额。",
    };
  }
  return {
    badge: `分成模式 · 佣金 ${percent(agent.commission_rate)}`,
    tip: `分成模式：客户在平台付钱，每一单你按 ${percent(agent.commission_rate)} 拿佣金，按北京时间自然月结算；生成失败自动退款的单不算。`,
  };
}

/** 防重复提交的请求号（划额度 / 收回同一笔重放不重复扣）。http 的国内站没有 crypto.randomUUID，要有退路。 */
export function newRequestId() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    /* 落到下面 */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** 复制到剪贴板：没有 navigator.clipboard（http 的国内站）就退回选中文本再复制。 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 落到下面 */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/** 带会话下载（对接文档、OpenAPI、前端部署包）：普通 <a href> 不带 Authorization，取回来再交给浏览器保存。
 *  在线查看不走这条：它是 useDocsViewLink 发的普通地址（见上）。 */
export async function downloadWithSession(path: string, fallbackName: string) {
  const { token } = readSession();
  const response = await fetch(`${API_BASE}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) {
    if (response.status === 401 && token) notifyUnauthorized(token);
    let message = `下载失败（${response.status}）`;
    try {
      const payload = await response.json();
      const detail = payload?.detail;
      if (typeof detail === "string") message = detail;
      else if (detail && typeof detail === "object" && "message" in detail) message = String(detail.message);
    } catch {
      /* 非 JSON 的错误体就用默认文案 */
    }
    throw new ApiError(response.status, message);
  }
  const disposition = response.headers.get("content-disposition") || "";
  const match = /filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i.exec(disposition);
  const name = match ? decodeURIComponent(match[1] || match[2]) : fallbackName;
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
