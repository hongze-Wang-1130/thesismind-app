/** 邀请码推广员（backend/promoters.py）：分享出去的邀请链接是落地页 /invite/码（pages/InviteLandingPage.tsx），
 *  落地页上的“立即注册”跳 /register?invite=码。以前发出去的 /register?invite=码 照样认。
 *
 *  点进来的人不一定马上注册——先看落地页、逛首页，过一会儿才点“注册”。所以页面加载时（任何一页）就把
 *  ?invite= 记下来，落地页认出邀请码后也记一次（localStorage，30 天），注册页再取出来交给注册接口。已经记着一个
 *  没过期的就不覆盖：先点的那条链接为准（和后端“首次绑定为准”一个口径）；注册页地址里自己带着 ?invite= 时以地址为准——
 *  页面上会写明“张** 邀请你”，客户看得见是谁。
 *
 *  白标嵌入与托管分站（代理的客户）没有推广：这里什么都不读不写。
 */

import { PARTNER_MODE } from "@/lib/embedMode";

const KEY = "thesis-invite-code-v1";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CODE_RE = /^[A-Z0-9]{4,16}$/;

/** 和后端 normalize_code 同一套：不分大小写，空格、横线、下划线忽略；格式不对返回空串。 */
export function normalizeInvite(raw: string | null | undefined): string {
  const text = String(raw || "").replace(/[\s\-_]+/g, "").toUpperCase();
  return CODE_RE.test(text) ? text : "";
}

export function readStoredInvite(): string {
  if (PARTNER_MODE) return "";
  try {
    const raw = localStorage.getItem(KEY);
    const value = raw ? JSON.parse(raw) : null;
    if (!value || typeof value !== "object") return "";
    if (typeof value.at !== "number" || Date.now() - value.at > TTL_MS) {
      localStorage.removeItem(KEY);
      return "";
    }
    return normalizeInvite(value.code);
  } catch {
    return "";
  }
}

export function clearStoredInvite(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* 存不了就算了 */
  }
}

/** 记下一个邀请码（先到先得：已经记着一个没过期的就不动）。 */
export function rememberInvite(raw: string | null | undefined): void {
  if (PARTNER_MODE || typeof window === "undefined") return;
  const code = normalizeInvite(raw);
  if (!code || readStoredInvite()) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));
  } catch {
    /* 隐私模式存不了：落地页的注册按钮、注册页地址里还带着邀请码，照样能用 */
  }
}

/** 页面加载时调用一次：地址里带 ?invite= 就记下来（老的邀请链接、落地页跳过来的注册页）。 */
export function captureInviteFromUrl(): void {
  if (PARTNER_MODE || typeof window === "undefined") return;
  rememberInvite(new URLSearchParams(window.location.search).get("invite"));
}

/** 注册页地址：带着邀请码去，注册页会写明“张** 邀请你”。 */
export function registerHref(code: string): string {
  const normalized = normalizeInvite(code);
  return normalized ? `/register?invite=${encodeURIComponent(normalized)}` : "/register";
}

/** 在微信内置浏览器里（下载按钮不灵，要“长按图片保存”）。 */
export function inWeChat(): boolean {
  return typeof navigator !== "undefined" && /MicroMessenger/i.test(navigator.userAgent || "");
}
