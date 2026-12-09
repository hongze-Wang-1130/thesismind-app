/** 邀请码推广员（backend/promoters.py、promoter_routes.py、promoter_poster.py）：推广中心的类型、读写接口、几个小工具。
 *  白标嵌入与托管分站（代理的客户）没有推广：PARTNER_MODE 下一律不请求。 */

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { BRAND_NAME } from "@/brand";
import { API_BASE, api, notifyUnauthorized, readSession } from "@/lib/api";
import { PARTNER_MODE } from "@/lib/embedMode";
import { tr } from "@/lib/i18n";

export type PromoterEarnings = {
  /** 待结算：好友已付款、订单还没完成，或完成了还在结算期（7 天）里 */
  pending_yuan: number;
  /** 可用：可以转余额、满门槛可以提现（被退款冲回时可能是负数） */
  available_yuan: number;
  /** 提现中 */
  frozen_yuan: number;
  /** 累计已打款 */
  withdrawn_yuan: number;
  /** 累计转入账户余额 */
  transferred_yuan: number;
  /** 累计已入账（扣掉冲回） */
  earned_yuan: number;
};

export type PromoterWithdrawal = {
  id: number;
  amount_yuan: number;
  /** cancelled：推广员在财务开始处理之前自己撤回的 */
  status: "pending" | "paid" | "rejected" | "cancelled";
  status_label: string;
  channel: "alipay" | "wechat" | string;
  channel_label: string;
  /** 列表里一律打码 */
  payee_account: string;
  payee_name: string;
  transfer_ref: string;
  reject_reason: string;
  created_at: string;
  processed_at: string | null;
  /** 冲抵：被退款冲成负数时从这笔提现里扣掉的欠款（申请额 = 打款额 amount_yuan + 冲抵） */
  offset_yuan?: number;
  /** 客户申请的金额 */
  requested_yuan?: number;
  /** 财务还没开始处理：可以自己撤回（钱回可提现） */
  cancellable?: boolean;
  /** 财务已经在处理：不能撤回了，填错了找客服 */
  reviewing?: boolean;
};

export type PromoterOverview = {
  eligible: boolean;
  ineligible_reason: string;
  ineligible_message: string;
  withdraw_min_yuan: number;
  joined: boolean;
  /** 现行比例，百分数文字："10"、"12.5" */
  rate_percent: string;
  rate_is_default: boolean;
  upcoming_rate: { rate_percent: string; effective_at: string } | null;
  status?: "active" | "disabled";
  code?: string;
  invite_path?: string;
  joined_at?: string | null;
  counts?: { invited: number; paying: number };
  earnings?: PromoterEarnings;
  /** 待结算的组成（2026-10-03）：订单进行中 / 订单完成、结算期里；期满自动转为可提现 */
  holding?: { hold_days: number; ordering_yuan: number; settling_yuan: number; next_release_at: string | null };
  can_transfer?: boolean;
  can_withdraw?: boolean;
  pending_withdrawal?: PromoterWithdrawal | null;
};

export type PromoterLedgerItem = {
  id: number;
  kind: string;
  kind_label: string;
  bucket: "pending" | "available" | "frozen" | string;
  amount_yuan: number;
  pending_after_yuan: number;
  balance_after_yuan: number;
  frozen_after_yuan: number;
  rate_percent: string | null;
  base_yuan: number | null;
  /** 打码的好友称呼（佣金那几类才有） */
  invitee: string;
  note: string;
  created_at: string;
};

export type Page<T> = { items: T[]; total: number; limit: number; offset: number };

export const PROMOTER_KEY = ["promoter"] as const;

/** 推广中心首屏（要登录）。没登录的页面（「邀请有礼」给游客看的那一版）传 enabled=false。 */
export function usePromoter(enabled = true) {
  return useQuery({
    queryKey: PROMOTER_KEY,
    queryFn: () => api.get<PromoterOverview>("/promoter"),
    enabled: enabled && !PARTNER_MODE,
    staleTime: 30_000,
  });
}

/** 推广收益动过之后：首屏、明细、提现记录、邀请的好友、钱包余额都重读。 */
export function useRefreshPromoter() {
  const client = useQueryClient();
  return () => {
    client.invalidateQueries({ queryKey: PROMOTER_KEY });
    client.invalidateQueries({ queryKey: ["promoter-ledger"] });
    client.invalidateQueries({ queryKey: ["promoter-withdrawals"] });
    client.invalidateQueries({ queryKey: ["promoter-invitees"] });
    client.invalidateQueries({ queryKey: ["wallet"] });
  };
}

export function useJoinPromoter() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<PromoterOverview>("/promoter/join"),
    onSuccess: (reply) => {
      client.setQueryData(PROMOTER_KEY, reply);
      // 顶栏、横幅按“开没开通”决定摆什么
      client.invalidateQueries({ queryKey: PROGRAM_KEY });
    },
  });
}

/** 「邀请有礼」的公开信息（不用登录）；带着令牌还告诉你能不能开通、开没开通。 */
export type PromoterProgram = {
  rate_percent: string;
  rate_is_default: boolean;
  upcoming_rate: { rate_percent: string; effective_at: string } | null;
  withdraw_min_yuan: number;
  viewer: {
    signed_in: boolean;
    eligible: boolean;
    joined: boolean;
    status: "active" | "disabled" | null;
    ineligible_reason: string;
    /** 开通了的：自己的邀请链接（站内路径） */
    invite_path: string | null;
  };
};

export const PROGRAM_KEY = ["promoter-program"] as const;

/** 顶栏入口、个人中心卡片、论文列表横幅、成稿后的提示都读这一个（便宜：不对账）。signedIn 进查询键：登录 / 退出后重读。 */
export function useProgram(signedIn: boolean) {
  return useQuery({
    queryKey: [...PROGRAM_KEY, signedIn],
    queryFn: () => api.get<PromoterProgram>("/promoter/program"),
    enabled: !PARTNER_MODE,
    staleTime: 5 * 60_000,
  });
}

/** 这个人该不该看到推广入口：嵌入模式不看；没登录的看（注册后能开通）；登录了的只有能开通或已开通的看。 */
export function referralVisible(program: PromoterProgram | undefined): boolean {
  if (PARTNER_MODE || !program) return false;
  const viewer = program.viewer;
  return !viewer.signed_in || viewer.eligible || viewer.joined;
}

export type PromoterInvitee = {
  /** 打码的称呼：张**、138****0002 */
  name: string;
  registered_at: string | null;
  status: "registered" | "ordered";
  status_label: string;
};

/** 一页一页往下读（offset 分页）。以前“再看 N 条”是把 limit 越加越大，超过服务端上限（好友 100、明细 200）
 *  就再也翻不动了（2026-10-04 对账审计 P2-12）。没有下一页 = 已经读到 total 或这一页是空的。 */
export function nextOffset<T>(last: Page<T>): number | undefined {
  const reached = last.offset + last.items.length;
  return last.items.length > 0 && reached < last.total ? reached : undefined;
}

export function useInvitees(enabled: boolean, pageSize = 20) {
  return useInfiniteQuery({
    queryKey: ["promoter-invitees", pageSize],
    queryFn: ({ pageParam }) => api.get<Page<PromoterInvitee>>(`/promoter/invitees?limit=${pageSize}&offset=${pageParam}`),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    enabled: enabled && !PARTNER_MODE,
    staleTime: 30_000,
  });
}

/** 当面扫的二维码：服务端给模块矩阵（和海报上的是同一个图案），页面画成 SVG。 */
export type PromoterQr = { url: string; code: string; size: number; border: number; rows: string[] };

function siteOrigin() {
  return typeof window === "undefined" ? "" : window.location.origin;
}

export function useInviteQr(enabled: boolean) {
  return useQuery({
    queryKey: ["promoter-qr", siteOrigin()],
    queryFn: () => api.get<PromoterQr>(`/promoter/qr?origin=${encodeURIComponent(siteOrigin())}`),
    enabled: enabled && !PARTNER_MODE,
    staleTime: 10 * 60_000,
  });
}

export type PosterFormat = "gif" | "png";

/** 取分享海报（要带令牌，所以不能直接 <img src>）。origin 是当前站点：海报上的二维码指回这里。 */
export async function fetchPoster(format: PosterFormat): Promise<Blob> {
  const { token } = readSession();
  const href = `${API_BASE}/promoter/poster?format=${format}&origin=${encodeURIComponent(siteOrigin())}`;
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  let response = await fetch(href, { headers });
  // 发版重启那一两分钟网关回 502 / 503 / 504：等一下再试一次
  if ([502, 503, 504].includes(response.status)) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    response = await fetch(href, { headers });
  }
  if (response.status === 401 && token) notifyUnauthorized(token);
  if (!response.ok) {
    let message = `海报生成失败（${response.status}）`;
    try {
      const detail = (await response.json())?.detail;
      if (typeof detail === "string") message = detail;
      else if (detail && typeof detail.message === "string") message = detail.message;
    } catch {
      /* 不是 JSON：用上面那句 */
    }
    throw new Error(message);
  }
  return response.blob();
}

/** data: 地址：微信里长按图片保存 / 识别二维码认这种，blob: 地址在微信里长按存不下来。 */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("读取图片失败"));
    reader.readAsDataURL(blob);
  });
}

export function money(value: number | null | undefined) {
  const number = Number(value ?? 0);
  return `${number < 0 ? "-" : ""}¥${Math.abs(number).toFixed(2)}`;
}

/** 完整的邀请链接：跟着当前站点走（thesismindai.com 或国内站），不写死域名。 */
export function inviteLink(path: string | undefined) {
  if (!path) return "";
  return `${window.location.origin}${path}`;
}

/** 邀请码：邀请链接的最后一段（/invite/<码>，backend/promoters.py 的 invite_path）。只拿到链接的地方（成稿后的那句推荐）用它。 */
export function inviteCodeOf(path: string | null | undefined): string {
  const match = /\/invite\/([^/?#]+)/.exec(path || "");
  return match ? decodeURIComponent(match[1]) : "";
}

/** 「复制邀请文案」复制的那段话（用户 2026-10-03：“复制的内容不止只有链接还有一些说明”，照拼多多 / 美团 / 淘口令的写法），两行：
 *  第一行谁在用、能帮好友做什么，第二行链接和邀请码。被邀请的好友没有优惠（2026-10-01 定的规则），所以只讲产品本身，
 *  不提钱、不提优惠、不提佣金。页面上的预览按行渲染、英文界面逐行翻（translations-en.ts 的 EN_PATTERNS）；
 *  复制的是 tr() 过的同两行，和屏幕上看到的一字不差。 */
export function inviteMessageLines(link: string, code: string): [string, string] {
  return [
    // 系统文案不说“论文”、不提 AI（用户 2026-10-03）
    `我在用 ${BRAND_NAME} 准备毕业设计：选题、大纲到初稿一站式完成，参考文献真实可查，格式按学校模板排好。`,
    code ? `用我的链接注册：${link}（邀请码 ${code}）` : `用我的链接注册：${link}`,
  ];
}

export function inviteMessage(link: string, code: string): string {
  return inviteMessageLines(link, code)
    .map((line) => tr(line))
    .join("\n");
}

/** 防重复提交的请求号。http 的国内站不是安全上下文，没有 crypto.randomUUID，要有退路。 */
export function newRequestId() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    /* 落到下面 */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** 复制到剪贴板。http 的国内站没有 navigator.clipboard，退回到选中文本再复制。 */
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
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand("copy");
    field.remove();
    return ok;
  } catch {
    return false;
  }
}
