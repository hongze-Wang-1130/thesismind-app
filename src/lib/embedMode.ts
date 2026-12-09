/** 页面是哪种"代理形态"，页面加载时按地址定一次，站内跳转不会改变它（docs/white_label_embed.md §4、docs/agent_program.md §3）：
 *
 *  - **白标嵌入** `/embed/…`：代理把工作台嵌进自己的网站（iframe）或给客户一个链接，会话只能由代理换票换来；
 *  - **托管分站**：同一个客户端换成代理的品牌，客户在这里自己注册登录，注册的人归这家代理。三种地址：
 *    路径分站 `/s/<编号>/…`（路由 basename 是 /s/<编号>）、子域名 / 代理自有域名（前端机兜底 server 在页面里
 *    放一个 `window.__THESIS_SITE_HOST__` 标记，按 location.hostname 认品牌）、前端部署包（代理自己部署，
 *    `/config.js` 给出平台接口地址和代理编号）。
 *
 *  两种形态合称 PARTNER_MODE：平台的首页、客服工单与悬浮客服按钮、法律页、公告、推广都不出现，页头和标题栏是代理的。
 *  路由的 basename 是 /embed 或 /s/<编号>，站内导航出不了这个前缀；真要离开只能整页跳转，那就是重新加载、重新判断。
 *
 *  这个文件不依赖任何别的模块（api.ts、i18n.tsx 都要读它），只放"是哪种形态""站内地址怎么拼"这几件事。
 */

export const EMBED_BASENAME = "/embed";

/** /embed 或 /embed/… 才算；/embedded 这种不算。 */
export const EMBED_MODE = typeof window !== "undefined" && /^\/embed(\/|$)/.test(window.location.pathname);

// 构建时由 vite.config.ts 的 define 换成 true / false：只有 BUILD_TARGET=shell 的产物才认 /config.js
declare const __SHELL_BUILD__: boolean;

/** 代理编号：新编号 3–24 位，老代理有 2–32 位的，都要认得出 */
const CODE_RE = /^[a-z0-9][a-z0-9-]{1,31}$/;

export type ShellConfig = { apiBase: string; agentCode: string };

/** 前端部署包的 /config.js：`window.THESIS_SHELL_CONFIG = { apiBase, agentCode }`。
 *  apiBase 必须是 https 的站点地址（本机调试可以是 http://localhost / 127.0.0.1），不带路径。 */
function readShellConfig(): { config: ShellConfig | null; error: string } {
  if (typeof __SHELL_BUILD__ === "undefined" || !__SHELL_BUILD__ || typeof window === "undefined") return { config: null, error: "" };
  const raw = (window as unknown as { THESIS_SHELL_CONFIG?: Record<string, unknown> }).THESIS_SHELL_CONFIG;
  const base = String(raw?.apiBase ?? "").trim();
  const agentCode = String(raw?.agentCode ?? "").trim().toLowerCase();
  let origin = "";
  try {
    const url = new URL(base);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if ((url.protocol === "https:" || (local && url.protocol === "http:")) && url.pathname.replace(/\/+$/, "") === "") origin = url.origin;
  } catch {
    origin = "";
  }
  if (!origin) return { config: null, error: "config.js 里的 apiBase 不对：要写成 https://平台域名（不带路径）" };
  if (!CODE_RE.test(agentCode)) return { config: { apiBase: origin, agentCode: "" }, error: "config.js 里的 agentCode（代理编号）不对" };
  return { config: { apiBase: origin, agentCode }, error: "" };
}

const SHELL = readShellConfig();
const PATH_SITE =
  typeof window !== "undefined" && !EMBED_MODE ? /^\/s\/([a-z0-9][a-z0-9-]{1,31})(?:\/|$)/.exec(window.location.pathname) : null;
/** 前端机兜底 server（子域名分站、代理自有域名）在 index.html 里放的标记，见 deploy/nginx-frontend-sites.conf */
const HOST_FLAG = typeof window !== "undefined" && Boolean((window as unknown as { __THESIS_SITE_HOST__?: unknown }).__THESIS_SITE_HOST__);

/** 前端部署包（代理自己部署的客户端）：接口走 config.js 里的平台地址 */
export const SHELL_MODE = Boolean(SHELL.config) || Boolean(SHELL.error);
/** config.js 写错了：给代理看的一句话（页面上直接显示，免得一片空白找不到原因） */
export const SHELL_CONFIG_ERROR = SHELL.error;
/** 平台接口的站点地址：直营 / 嵌入 / 分站同源，是空串；前端部署包是 config.js 里的 apiBase */
export const SHELL_API_ORIGIN = SHELL.config?.apiBase ?? "";

/** 托管分站：路径分站、子域名 / 自有域名、前端部署包 */
export const SITE_MODE = !EMBED_MODE && Boolean(PATH_SITE || SHELL_MODE || HOST_FLAG);
/** 代理品牌的页面（嵌入或分站）：平台自己的首页、客服、法律页、公告、推广都不出现 */
export const PARTNER_MODE = EMBED_MODE || SITE_MODE;
export const SITE_BASENAME = PATH_SITE ? `/s/${PATH_SITE[1]}` : "";
/** react-router 的 basename：/embed、/s/<编号>，其余没有 */
export const ROUTER_BASENAME: string | undefined = EMBED_MODE ? EMBED_BASENAME : SITE_BASENAME || undefined;

/** 分站按什么认品牌：编号（路径分站、部署包）或浏览器里的域名（子域名、自有域名） */
export const SITE_LOOKUP: string = !SITE_MODE
  ? ""
  : PATH_SITE
    ? `agent=${encodeURIComponent(PATH_SITE[1])}`
    : SHELL.config?.agentCode
      ? `agent=${encodeURIComponent(SHELL.config.agentCode)}`
      : HOST_FLAG
        ? `host=${encodeURIComponent(window.location.hostname)}`
        : "";

/** 分站会话钥匙的后缀：路径分站和平台同源，必须按编号分开放，不能和直营会话、别家分站的会话混用 */
export const SITE_SESSION_SUFFIX = PATH_SITE?.[1] || SHELL.config?.agentCode || "host";

// 子域名 / 自有域名要等按域名认出品牌才知道编号（lib/embed.tsx 认出来后填进来）；注册时带上它
let siteCodeValue = PATH_SITE?.[1] || SHELL.config?.agentCode || "";

/** 这个分站的代理编号（注册时带上，客户归这家代理）；不是分站、或域名还没认出来是空串。 */
export function siteCode(): string {
  return SITE_MODE ? siteCodeValue : "";
}

export function setSiteCode(code: string) {
  if (SITE_MODE && !siteCodeValue && CODE_RE.test(code)) siteCodeValue = code;
}

/** 站内路由路径 → 浏览器里的地址。只给绕过路由的地方用（`<a href>`、`window.location`、`window.open`）：
 *  路由自己的 Link / navigate 会自动补 basename，不要再套这一层。接口路径（/api/…）不要传进来。 */
export function appHref(path: string): string {
  if (!ROUTER_BASENAME || !path.startsWith("/") || path.startsWith("//")) return path;
  return `${ROUTER_BASENAME}${path}`;
}

/** 浏览器地址里的路径 → 站内路由路径（去掉 basename）：登录过期跳登录页时带回来的 ?next= 要用它。 */
export function routerPath(pathname: string = typeof window !== "undefined" ? window.location.pathname : "/"): string {
  if (ROUTER_BASENAME && (pathname === ROUTER_BASENAME || pathname.startsWith(`${ROUTER_BASENAME}/`))) {
    return pathname.slice(ROUTER_BASENAME.length) || "/";
  }
  return pathname || "/";
}

/** 当前页面是不是被别的页面框着（iframe）。跨源时读 window.top 的属性会抛错，比较引用不会。 */
export function isFramed(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

// 标签页标题：代理形态下由代理品牌决定（embed.tsx 设置），i18n 切语言时不能把它换回平台名。
let embedTitle = PARTNER_MODE ? "…" : "";

export function setEmbedTitle(title: string) {
  if (!PARTNER_MODE) return;
  embedTitle = title || "…";
  document.title = embedTitle;
}

/** 代理形态下应当显示的标签页标题；直营模式返回 null（照旧由 i18n 按语言处理）。 */
export function embedDocumentTitle(): string | null {
  return PARTNER_MODE ? embedTitle : null;
}
