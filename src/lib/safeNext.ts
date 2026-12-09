import { ROUTER_BASENAME } from "@/lib/embedMode";

/** 登录、注册、第三方登录回来以后去哪（?next=）：只认站内的路由路径，别的一律回默认页。凡是读 next 的地方都用这一个。
 *
 *  2026-10-03 后台审计 P1-1：以前登录页和第三方登录回调页各写一份，登录页那份只拦 //、不拦反斜杠——已登录的人点开
 *  /login?next=/%5Cexample.com，路由把 /\example.com 当成外站地址（浏览器解析网址时 \ 等同 /）当场抛错，整页白屏。
 *
 *  - 只认 / 开头的站内路径。// 开头（协议相对）、带反斜杠（含编码过的 %5C）、带控制字符（浏览器解析网址时会删掉
 *    Tab、换行，/\t/x.com 就成了 //x.com）、完整网址（https://…）一律不要；最后用浏览器自己的网址解析再核一遍：
 *    拼到本站上来源不变才算站内（路由跳转前也是这么判的，两边一致就不会再抛错）；
 *  - 不回登录、注册、找回密码、第三方登录回调这几页自己：登录完又落回登录页就是原地打转；
 *  - 托管分站（/s/<编号>/…）、白标嵌入（/embed/…）的路由带 basename，next 一律是去掉 basename 的站内路径
 *    （RequireAuth、登录过期跳转都这么带）。有人把带前缀的完整路径塞进来（/s/<编号>/projects），去掉本站的前缀照样认；
 *    别家分站、嵌入的前缀在这里不是站内页面，不认。 */

export const DEFAULT_NEXT = "/projects";

const AUTH_PAGES = /^\/(login|register|reset-password|oauth)(\/|$)/i;
const PARTNER_PREFIX = /^\/(s\/[^/]*|embed)(\/|$)/i;
const CONTROL = /[\u0000-\u001f\u007f]/;
const PROBE = "https://next.invalid";

/** 去掉本站的 basename：/s/<编号>/projects → /projects；不是本站前缀的原样返回 */
function stripBasename(path: string): string {
  const base = ROUTER_BASENAME;
  if (!base || !path.startsWith(base)) return path;
  const rest = path.slice(base.length);
  if (!rest) return "/";
  if (rest.startsWith("/")) return rest;
  return rest.startsWith("?") || rest.startsWith("#") ? `/${rest}` : path;
}

function decoded(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

/** 不安全的写法：协议相对、反斜杠（原样或 %5C）、控制字符 */
function unsafe(text: string): boolean {
  return text.startsWith("//") || text.includes("\\") || /%5c/i.test(text) || CONTROL.test(text);
}

export function safeNext(raw: unknown, fallback: string = DEFAULT_NEXT): string {
  const text = stripBasename(typeof raw === "string" ? raw.trim() : "");
  if (!text.startsWith("/") || text.length > 600 || unsafe(text)) return fallback;
  // 解码一层再看一遍：%2F%2F、%09 这类编码过的写法解出来同样不能是上面那几种
  const once = decoded(text);
  if (once === null || unsafe(once)) return fallback;
  let url: URL;
  try {
    url = new URL(text, PROBE);
  } catch {
    return fallback;
  }
  if (url.origin !== PROBE) return fallback;
  // 路由按解码后的路径、不分大小写匹配：/LOGIN、/x/../login、/%6Cogin 都是登录页
  const path = decoded(url.pathname) ?? url.pathname;
  if (AUTH_PAGES.test(path) || PARTNER_PREFIX.test(path)) return fallback;
  return text;
}
