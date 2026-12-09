/** 用服务号登录（多品牌第 6 批，backend/wechat_mp_login.py、wechat_mp_routes.py）和后端说话的几件事。
 *
 *  - 电脑上：`POST /auth/wechat-mp/qr` 要一张二维码（回 login_id 和一个随机的 key：key 只留在这一页的内存里，
 *    不进地址栏、不进本地存储，换个浏览器拿不到票）→ 每 2 秒 `POST /auth/wechat-mp/qr/poll` 问一次 → 扫过了拿到票据，
 *    已绑账号的 `exchange` 换登录令牌，第一次来的先 `bind-phone` 验手机号（号码有账号就绑上去，没有就建号）。
 *  - 微信里：整页跳 `/api/v1/auth/wechat-mp/start?next=…` 走静默授权，回到 /oauth/callback#ticket=…&provider=wechat_mp，
 *    票据认发起时种下的 Cookie（同源请求默认带上）。
 *  - 账户页绑定：电脑上同样要一张二维码（`/account/wechat-mp/qr`，扫到就绑），微信里 `/account/wechat-mp/link` 回授权地址。
 *
 *  登录前的几个请求用裸 fetch、不带 Authorization：这时本来就还没登录，浏览器里残留的旧令牌不该掺进来。
 */

import { API_BASE, apiUrl, deviceId, type SessionUser } from "@/lib/api";
import { inWeChat } from "@/lib/invite";

export const MP_PROVIDER = "wechat_mp";

export type QrStart = {
  login_id: string;
  key: string;
  qr_code: string;
  qr_rows?: string[];
  qr_border?: number;
  expires_in: number;
  interval: number;
};

export type QrPoll =
  | { status: "waiting"; expires_in: number }
  | { status: "expired" | "used" | "linked" }
  | { status: "scanned"; ticket: string; need_phone: boolean }
  | { status: "failed"; code: string; message: string };

export type MpSignedIn = { token: string; user: SessionUser; next: string; provider: string; created: boolean };
export type MpPending = { pending: true; need_phone: true; provider: string; next: string };

export class MpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Device-Id": deviceId() },
    body: JSON.stringify(body ?? {}),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = payload?.detail;
    const code = typeof detail === "object" && detail ? String(detail.code || "") : "";
    const message =
      typeof detail === "string"
        ? detail
        : typeof detail === "object" && detail?.message
          ? String(detail.message)
          : [502, 503, 504].includes(response.status)
            ? "系统正在更新，请稍候一两分钟再试"
            : `没有成功（${response.status}）`;
    throw new MpError(response.status, code, message);
  }
  return payload as T;
}

export function startQr(next: string, invite?: { code: string; source: "link" | "code" } | null): Promise<QrStart> {
  return post<QrStart>("/auth/wechat-mp/qr", { next, ...(invite?.code ? { invite: invite.code, invite_source: invite.source } : {}) });
}

export function pollQr(loginId: string, key: string): Promise<QrPoll> {
  return post<QrPoll>("/auth/wechat-mp/qr/poll", { login_id: loginId, key });
}

/** 换票：同一张票同一种请求只发一次（开发模式 StrictMode 会把副作用跑两遍） */
let inflight: { key: string; promise: Promise<MpSignedIn | MpPending> } | null = null;

export function exchangeMp(ticket: string, key = ""): Promise<MpSignedIn | MpPending> {
  const id = `${ticket}:${key}`;
  if (inflight?.key === id) return inflight.promise;
  const promise = post<MpSignedIn | MpPending>("/auth/wechat-mp/exchange", key ? { ticket, key } : { ticket });
  inflight = { key: id, promise };
  return promise;
}

export function bindPhone(body: {
  ticket: string;
  key?: string;
  phone: string;
  code: string;
  termsVersion: string;
  invite?: { code: string; source: "link" | "code" } | null;
}): Promise<MpSignedIn> {
  return post<MpSignedIn>("/auth/wechat-mp/bind-phone", {
    ticket: body.ticket,
    ...(body.key ? { key: body.key } : {}),
    phone: body.phone,
    code: body.code,
    agree: true,
    terms_version: body.termsVersion,
    ...(body.invite?.code ? { invite_code: body.invite.code, invite_source: body.invite.source } : {}),
  });
}

/** 微信里：整页跳去静默授权 */
export function silentStartUrl(next: string, invite?: { code: string; source: "link" | "code" } | null): string {
  const params = new URLSearchParams({ next });
  if (invite?.code) {
    params.set("invite", invite.code);
    params.set("invite_source", invite.source);
  }
  return apiUrl(`/api/v1/auth/wechat-mp/start?${params.toString()}`);
}

/** 在微信内置浏览器里（电脑上的微信客户端也算：它扫不了自己屏幕上的码，一样走静默授权） */
export function inWeChatBrowser(): boolean {
  return inWeChat();
}

// ───────────────────────── 微信里打开、没登录：静默登录一次 ─────────────────────────

const AUTO_KEY = "thesis-wxmp-auto-v1";

/** 这个标签页里已经自动试过一次了（不管成没成：没绑的人点了“暂不登录”就别再拽他去授权） */
export function autoTried(): boolean {
  try {
    return sessionStorage.getItem(AUTO_KEY) === "1";
  } catch {
    return true;   // 存不了就当试过：宁可不自动，也不来回跳
  }
}

export function markAutoTried(): void {
  try {
    sessionStorage.setItem(AUTO_KEY, "1");
  } catch {
    // 存不了：autoTried 那边已经当试过了
  }
}
