/** 第三方一键登录（微信 / QQ / GitHub / Google）和后端说话的几件事（backend/social_login、docs/social_login.md）。
 *
 *  - 登录页问 `GET /auth/oauth/providers` 哪几个按钮能显示：`status: "on"`（.env 配齐 + 后台开放）能点；
 *    `status: "preview"`（后台选了「只显示图标」）只画一个灰的“即将开放”，点了提示一句、不跳转；关着的不回；
 *  - 点按钮整页跳 `/api/v1/auth/oauth/<家>/start?next=…`，对方授权完回到门户 `/oauth/callback#ticket=…`；
 *  - 回调页拿票据 `POST /auth/oauth/exchange` 换登录令牌（第一次来的身份先给客户确认新建）。
 *
 *  白标嵌入与代理分站（PARTNER_MODE）不出现第三方登录：调用方自己判断，这里不管。
 *  换票用裸 fetch、不带 Authorization：这一步本来就是“还没登录”，浏览器里残留的旧令牌不该掺进来；
 *  同源请求默认带 Cookie（服务端用它认“是不是发起登录的那个浏览器”）。
 */

import { API_BASE, apiUrl, type SessionUser } from "@/lib/api";

/** wechat_mp：用服务号登录（按站点配，多品牌第 6 批，lib/wechatMp.ts）——电脑上扫码、微信里静默授权，不走 start 跳转 */
export type SocialProviderId = "wechat" | "qq" | "github" | "google" | "wechat_mp";

/** on = 能用；preview = 只显示图标（即将开放）；off 只出现在个人中心里已绑定的那几家 */
export type SocialProviderStatus = "on" | "preview" | "off";

export type SocialProvider = {
  id: SocialProviderId;
  name: string;
  /** 老版本后端不带这个字段（那时只回能用的几家）：缺省当 on */
  status?: Exclude<SocialProviderStatus, "off">;
  /** 不空 = 当前域名不在这家的回调白名单里，点了会先跳到这个域名去登录（preview 的恒为空） */
  bounce_host: string;
  /** wechat_mp = 服务号登录（扫码 / 静默授权），别的家没有这一项 */
  flow?: "wechat_mp";
};

export type LinkedProvider = {
  id: SocialProviderId;
  name: string;
  status?: SocialProviderStatus;
  available: boolean;
  linked: boolean;
  display_name: string;
  linked_at: string | null;
  last_login_at: string | null;
  can_unlink: boolean;
  /** 不空 = 这家只能在那个域名上绑定 */
  link_host: string;
  flow?: "wechat_mp";
};

export type ExchangeReply =
  | { pending: true; provider: SocialProviderId; provider_name: string; display_name: string; email_in_use: boolean; next: string }
  | { pending?: false; token: string; user: SessionUser; next: string; provider: SocialProviderId; created: boolean; notice: string };

export const PROVIDER_NAMES: Record<string, string> = { wechat: "微信", qq: "QQ", github: "GitHub", google: "Google", wechat_mp: "微信" };

export function providerName(id: string | null | undefined): string {
  return PROVIDER_NAMES[String(id || "")] || "第三方";
}

/** 登录页按钮的状态：后端没给（老版本）就是能用的 */
export function providerStatus(item: Pick<SocialProvider, "status">): "on" | "preview" {
  return item.status === "preview" ? "preview" : "on";
}

/** 点了“即将开放”的那家时弹的一句（和后端 service.preview_message 同一句） */
export function previewMessage(name: string): string {
  return `${name}登录正在开通，先用手机号或其他方式登录`;
}

/** 发起登录的地址（整页跳转）。邀请码只在注册页、认过是有效的时候带上。 */
export function startUrl(id: string, next: string, invite?: { code: string; source: "link" | "code" } | null): string {
  const params = new URLSearchParams({ next });
  if (invite?.code) {
    params.set("invite", invite.code);
    params.set("invite_source", invite.source);
  }
  return apiUrl(`/api/v1/auth/oauth/${encodeURIComponent(id)}/start?${params.toString()}`);
}

export class ExchangeError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** 换票。开发模式下 StrictMode 会把副作用跑两遍：同一张票同一种请求只发一次，第二遍拿同一个结果。 */
let inflight: { key: string; promise: Promise<ExchangeReply> } | null = null;

/** ``termsVersion``：新建账号前本人勾了同意条款时交上去的那一版（components/ConsentCheckbox.tsx 的 consentVersion），
 *  服务端和时间一起记在新账号上（backend/terms_consent.py）；没勾、或者只是登录已有账号时不带 */
export function exchangeTicket(ticket: string, create = false, termsVersion = ""): Promise<ExchangeReply> {
  const key = `${ticket}:${create ? "create" : "peek"}`;
  if (inflight?.key === key) return inflight.promise;
  const promise = fetch(`${API_BASE}/auth/oauth/exchange`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      create ? { ticket, create: true, ...(termsVersion ? { agree: true, terms_version: termsVersion } : {}) } : { ticket },
    ),
  }).then(async (response) => {
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = payload?.detail;
      const code = typeof detail === "object" && detail ? String(detail.code || "") : "";
      const message =
        typeof detail === "string" ? detail : typeof detail === "object" && detail?.message ? String(detail.message) : `登录没有成功（${response.status}）`;
      throw new ExchangeError(response.status, code, message);
    }
    return payload as ExchangeReply;
  });
  inflight = { key, promise };
  return promise;
}

/** 回调页 # 片段里的错误码 → 给客户看的话 */
export function callbackErrorMessage(code: string, provider: string): string {
  const name = providerName(provider);
  switch (code) {
    case "cancelled":
      return `你取消了${name}授权，没有登录。`;
    case "state_invalid":
      return "这次登录已经过期（或者链接被打开了两次），请回到登录页重新点一次。";
    case "state_mismatch":
      return "请在同一个浏览器里完成登录：浏览器要允许本站的 Cookie。回到登录页重新点一次就好。";
    case "provider_unavailable":
      return `${name}登录暂未开放，请换用手机号或邮箱登录。`;
    case "provider_unknown":
      return "不支持这种登录方式。";
    case "provider_error":
      return `${name}那边暂时没有响应，请稍后再试，或者换用手机号 / 邮箱登录。`;
    case "account_disabled":
      return "这个账号已被禁用，请联系客服。";
    case "admin_forbidden":
      return "管理员账号只用密码登录，不能用第三方账号登录或绑定。";
    case "identity_taken":
      return `这个${name}已经绑定在另一个账号上了。一个${name}只能绑一个账号：先用它登录那个账号解绑，再回来绑定。`;
    case "provider_linked":
      return `你已经绑定了一个${name}，要换的话先在个人中心解绑。`;
    case "wrong_host":
      return `${name}登录要在指定的网址上进行，请回到登录页重新点一次。`;
    case "rate_limited":
      return "操作太频繁了，请过几分钟再试。";
    case "snapshot":
      return "请先点页面下方的「使用完整服务」，再登录。";
    default:
      return "登录没有成功，请回到登录页重新试一次。";
  }
}
