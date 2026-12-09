import { ROUTER_BASENAME } from "@/lib/embedMode";

/** 整页跳转之间带一句话（2026-10-03 后台审计 P1-2、P2-13）：
 *  - 登录过期 / 被踢下线 → 登录页：说一句“登录已过期，请重新登录”，账号替他填好；
 *  - 账号被停用 → “账号已停用”说明页：后台写了停用原因就带上。
 *
 *  放 sessionStorage（只在这个标签页里），不进地址栏：地址里的话谁都能编一句发给客户（“你的账号涉嫌违规，请加 QQ…”），
 *  账号也不该出现在网址、浏览记录和服务器日志里。存不了（隐私模式、被框在别人网站里时存储被拦）就不带，页面照常能用。
 *  托管分站和平台同源：按路由前缀分开放，别家分站的话不会串过来。 */

const PREFIX = `thesis-session-notice-v1:${ROUTER_BASENAME || "portal"}`;
const EXPIRED_KEY = `${PREFIX}:expired`;
const DISABLED_KEY = `${PREFIX}:disabled`;
/** 登录过期的提示只在跳过去的那一会儿有效：过了这么久再打开登录页不再说“过期” */
const EXPIRED_TTL_MS = 10 * 60 * 1000;
/** 停用说明：同一个标签页里一天内刷新都还在 */
const DISABLED_TTL_MS = 24 * 60 * 60 * 1000;

type Stored = Record<string, unknown> & { at: number };

function write(key: string, value: Record<string, unknown>) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ ...value, at: Date.now() }));
  } catch {
    /* 存不了就不带 */
  }
}

function read(key: string, ttl: number): Stored | null {
  try {
    const raw = sessionStorage.getItem(key);
    const value = raw ? (JSON.parse(raw) as Stored) : null;
    if (value && typeof value === "object" && typeof value.at === "number" && Date.now() - value.at < ttl) return value;
  } catch {
    /* 读不了、坏了：当作没有 */
  }
  return null;
}

function forget(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* 同上 */
  }
}

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

/** 登录过期：记下是哪个账号（手机号 / 邮箱才记——别的用户名在登录框里也用不上） */
export function noteSessionExpired(account: string) {
  const value = text(account, 64);
  write(EXPIRED_KEY, { account: /^1[3-9]\d{9}$/.test(value) || value.includes("@") ? value : "" });
}

/** 登录页进来时读一次（useState 初始化里读，渲染保持纯净），读完由 forgetSessionExpired 清掉：再刷新不再说“过期” */
export function readSessionExpired(): { account: string } | null {
  const value = read(EXPIRED_KEY, EXPIRED_TTL_MS);
  return value ? { account: text(value.account, 64) } : null;
}

export function forgetSessionExpired() {
  forget(EXPIRED_KEY);
}

export function noteAccountDisabled(detail: { message?: string; reason?: string }) {
  write(DISABLED_KEY, { message: text(detail.message, 200), reason: text(detail.reason, 200) });
}

/** 说明页读（不清：刷新照样看得到）；有没有记录也决定这一页是不是“刚被停用跳过来的” */
export function readAccountDisabled(): { message: string; reason: string } | null {
  const value = read(DISABLED_KEY, DISABLED_TTL_MS);
  return value ? { message: text(value.message, 200), reason: text(value.reason, 200) } : null;
}

/** 换了账号登录成功：上一个账号的停用说明不再留着 */
export function forgetAccountDisabled() {
  forget(DISABLED_KEY);
}
