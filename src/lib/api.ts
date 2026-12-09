/** 和后端说话的唯一入口。
 *
 * 登录态的钥匙名 ``thesis-portal-session-v1`` 沿用自老门户（切换期两端同时在线，得共用一把；老门户 2026-10-29
 * 已删）。别改名：一改，所有已登录的客户都会被踢下线。
 *
 * 白标嵌入（/embed/…）用另一把钥匙 ``thesis-embed-session-v1``，而且**永远不读**直营那把：
 * 别人的网站把我们框进去时，要是能借到直营会话，就能替客户点按钮。托管分站（/s/<编号>/、子域名、自有域名、
 * 前端部署包）按分站各用一把 ``thesis-site-session-v1:<编号>``：路径分站和平台同源，不分开就会和直营会话、
 * 别家分站的会话串在一起。切换放在下面三个函数里，所有直接 ``readSession().token`` 的地方（下载、取图、上传）自动跟着走。
 *
 * 前端部署包（代理自己部署）的接口在别的域名上：``API_BASE`` 是 config.js 里的平台地址 + /api/v1，
 * 绕过 ``request()`` 的 ``fetch("/api/…")`` 在 main.tsx 里统一补上平台地址，``<img src>`` 这类用 ``apiUrl()``。
 */

import {
  askChargeConfirm,
  canQuickPay,
  CONFIRM_HEADER,
  isChargeConfirm,
  isFreeQuotaExhausted,
  newChargeRequestId,
  notifyQuickPay,
  QUICK_HEADER,
  REQUEST_ID_HEADER,
  showFreeQuotaExhausted,
  touchPrice,
} from "@/lib/chargeConfirm";
import { EMBED_MODE, SHELL_API_ORIGIN, SITE_MODE, SITE_SESSION_SUFFIX, siteCode } from "@/lib/embedMode";
import { oversizedUpload } from "@/lib/uploadLimits";

const PORTAL_SESSION_KEY = "thesis-portal-session-v1";
const EMBED_SESSION_KEY = "thesis-embed-session-v1";
const SITE_SESSION_KEY = `thesis-site-session-v1:${SITE_SESSION_SUFFIX}`;

/** 这一页用哪把钥匙：嵌入 / 分站在页面加载时按地址定下，之后不变（见 lib/embedMode.ts）。 */
function sessionKey(): string {
  if (EMBED_MODE) return EMBED_SESSION_KEY;
  return SITE_MODE ? SITE_SESSION_KEY : PORTAL_SESSION_KEY;
}

/** 平台接口所在的站点：同源时是空串；前端部署包是 config.js 里的 apiBase（https://平台域名）。 */
export const API_ORIGIN = SHELL_API_ORIGIN;
export const API_BASE = `${API_ORIGIN}/api/v1`;

/** 平台那边的地址（接口 /api/…、校徽 /school-logos/…、画布 /drawio/…）→ 浏览器该请求的地址。
 *  同源部署原样返回；前端部署包补上平台地址（部署包自己的服务器上没有这些东西）。 */
export function apiUrl(path: string): string {
  if (!API_ORIGIN || typeof path !== "string") return path;
  return /^\/(api|school-logos|drawio)\//.test(path) ? `${API_ORIGIN}${path}` : path;
}

// 客户端和管理端共用这一层 fetch，但拿的是两把不同的钥匙：管理员的浏览器里
// 两个身份同时存在是常事，混用会让客户端拿着管理员令牌去调接口。每个入口
// 在启动时告诉这一层"我这边的令牌从哪儿取"。
let tokenProvider: () => string = () => readSession().token;

// 带着令牌请求却收到 401 = 登录过期。客户端注册这个回调去清会话、跳登录页；
// 管理端有自己的凭据体系，不注册就保持原样（把错误抛给页面）。
// 回调拿得到"是哪把令牌被拒的"：嵌入模式靠它认出换票之前发出去的旧请求，不让它把新会话清掉。
let unauthorizedHandler: ((token?: string) => void) | null = null;
export function setUnauthorizedHandler(next: ((token?: string) => void) | null) {
  unauthorizedHandler = next;
}

/** 不经 request() 自己发的请求（带令牌下载、取图片）收到 401 时也走同一个登录过期处理。 */
export function notifyUnauthorized(token?: string) {
  unauthorizedHandler?.(token);
}

/** 带 code 的 403 里，有几种说的不是“这一个接口不让用”，而是“这个账号现在整个用不了”：账号已停用 account_disabled
 *  （2026-10-03 后台审计 P1-2）、后台重置过密码还没设新密码 password_change_required（P1-7）。
 *  被停用的客户以前每个接口各回一句红字，列表页把失败画成“还没有论文单元”，顶栏照样是已登录。
 *  这类错误交给入口统一处理：code → 处理函数。客户端在 lib/session.tsx 登记（停用：清会话、跳说明页；要改密码：
 *  要登录的页面先显示“请先设置新密码”）；管理端有自己的凭据体系，不登记就照常抛给页面。再加一种就是多登记一个 code，
 *  request() 不用改。处理函数拿得到 detail（code、message，以及服务端带的其他字段：停用原因 reason、重置时间 reset_at……）
 *  和这次带的令牌（没带是空串：登录、注册这类）。 */
export type AccountGateDetail = { code: string; message: string; reason?: string; reset_at?: string };
type AccountGateHandler = (detail: AccountGateDetail, token: string) => void;
const accountGates = new Map<string, AccountGateHandler>();

export function setAccountGateHandler(code: string, handler: AccountGateHandler | null) {
  if (handler) accountGates.set(code, handler);
  else accountGates.delete(code);
}

/** 登记过的账号级 403 就交给它处理，返回处理了没有。不经 request() 自己发的请求（第三方登录换票）也走这里。 */
export function notifyAccountGate(status: number, detail: unknown, token = ""): boolean {
  if (status !== 403 || !detail || typeof detail !== "object") return false;
  const value = detail as Record<string, unknown>;
  const handler = accountGates.get(String(value.code || ""));
  if (!handler) return false;
  const reason = typeof value.reason === "string" ? value.reason.trim() : "";
  const resetAt = typeof value.reset_at === "string" ? value.reset_at : "";
  handler(
    {
      code: String(value.code),
      message: String(value.message || ""),
      ...(reason ? { reason } : {}),
      ...(resetAt ? { reset_at: resetAt } : {}),
    },
    token,
  );
  return true;
}

export function setTokenProvider(next: () => string) {
  tokenProvider = next;
}

/** 第一次生成之前的「开始之前」（lib/generationNotice.ts 登记）：发生成类的写请求前先问一句，客户点了“我知道了”才发。
 *  返回 false = 客户没点（关了框），这一次请求不发。没登记（管理端、单元测试）就照常发；嵌入和分站也登记（免责声明全覆盖）。 */
type GenerationGate = (path: string, method: string) => Promise<boolean>;
let generationGate: GenerationGate | null = null;

export function setGenerationGate(next: GenerationGate | null) {
  generationGate = next;
}

/** 客户在「开始之前」框里没点“我知道了”：这一次请求没发出去（页面当成取消，不当成出错） */
export const GENERATION_NOTICE_DECLINED = "generation_notice_declined";
/** 付费确认框里客户点了“先不用了”：这一次没付费、没做（页面当成取消，不当成出错）。以前抛出去的还是
 *  charge_confirm_required，全局出错提示认不出来，客户自己点了取消还弹一条红色“没有成功”（2026-10-04 对账审计 P2-16） */
export const CHARGE_CONFIRM_DECLINED = "charge_confirm_declined";
/** 今天的免费次数用完了（429 daily_quota_exhausted），「免费次数用完了」的弹窗已经弹出来说清楚了：不再弹“没有成功”
 *  （同一件事说两遍）；认 userCancelled 的页面也不另写红字，没认的那几处只写一句和弹窗同样说法的短话。detail 里其余字段
 *  （quota、name……）原样留着 */
export const FREE_QUOTA_SHOWN = "free_quota_dialog_shown";
/** 客户在上传进度条上点了“取消”：这一次没传完、没做（页面当成取消，不当成出错） */
export const UPLOAD_CANCELLED = "upload_cancelled";

/** 这次失败是客户自己取消的（「开始之前」没点“我知道了”、付费确认框点了“先不用了”），或者已经在弹窗里跟客户说清楚了
 *  （免费次数用完的弹窗）：不弹错误提示 */
export function userCancelled(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  const code = (error.detail as { code?: unknown } | null)?.code;
  return code === GENERATION_NOTICE_DECLINED || code === CHARGE_CONFIRM_DECLINED || code === FREE_QUOTA_SHOWN || code === UPLOAD_CANCELLED;
}

/** 传文件时要的两样（2026-12 等待反馈补齐）：onProgress 报真实的已传比例（0~1，按字节算，不编）；传完字节、等服务端读文件时
 *  报 1。signal 用来取消（进度条上的“取消”），取消抛 UPLOAD_CANCELLED。 */
export type UploadOptions = { onProgress?: (ratio: number) => void; signal?: AbortSignal };

/** 带上传进度的发送：fetch 拿不到上传进度，只能用 XMLHttpRequest。回一个和 fetch 一样的 Response，后面的读法一行不改。
 *  网络断了抛 TypeError（和 fetch 一样），取消抛 UPLOAD_CANCELLED。 */
function sendWithProgress(url: string, init: RequestInit & { headers: Headers }, upload: UploadOptions): Promise<Response> {
  return new Promise((resolve, reject) => {
    const cancelled = () => new ApiError(0, "已取消上传", { code: UPLOAD_CANCELLED, message: "已取消上传" });
    if (upload.signal?.aborted) return reject(cancelled());
    const xhr = new XMLHttpRequest();
    xhr.open(String(init.method || "POST").toUpperCase(), url);
    xhr.responseType = "blob";
    init.headers.forEach((value, key) => xhr.setRequestHeader(key, value));
    // 只在整数百分比变了时才回调，大文件不至于触发上千次重渲染
    let reported = -1;
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || !event.total) return;
      const percent = Math.min(100, Math.floor((event.loaded / event.total) * 100));
      if (percent === reported) return;
      reported = percent;
      upload.onProgress?.(percent / 100);
    };
    xhr.upload.onload = () => upload.onProgress?.(1);
    const onAbort = () => xhr.abort();
    upload.signal?.addEventListener("abort", onAbort, { once: true });
    const finish = () => upload.signal?.removeEventListener("abort", onAbort);
    xhr.onload = () => {
      finish();
      const headers = new Headers();
      for (const line of xhr.getAllResponseHeaders().trim().split(/[\r\n]+/)) {
        const at = line.indexOf(":");
        if (at > 0) headers.append(line.slice(0, at).trim(), line.slice(at + 1).trim());
      }
      // 1xx / 204 这类不带正文的状态码，Response 不许带 body
      const body = [101, 204, 205, 304].includes(xhr.status) ? null : (xhr.response as Blob | null);
      resolve(new Response(body, { status: xhr.status, statusText: xhr.statusText, headers }));
    };
    xhr.onerror = () => {
      finish();
      reject(new TypeError("Failed to fetch"));
    };
    xhr.onabort = () => {
      finish();
      reject(cancelled());
    };
    upload.onProgress?.(0);
    xhr.send(init.body as XMLHttpRequestBodyInit);
  });
}

export type SessionUser = {
  id: number;
  username: string;
  display_name?: string;
  avatar?: string;
  /** 后台重置过密码、还没设新密码（/auth/me 才带）：要先设新密码才能用别的功能；password_reset_at 是北京时间 */
  must_change_password?: boolean;
  password_reset_at?: string;
};

type Session = { token: string; user: SessionUser | null };

// 嵌入模式另在内存里留一份：被框在代理网站里时，拦第三方 Cookie 的浏览器会连 iframe 的 localStorage
// 一起禁掉（读写都抛错）。换票换来的会话至少要在这一页里有效，不然一进去每个接口都是 401。
let embedMemory: Session | null = null;

export function readSession(): Session {
  try {
    const raw = localStorage.getItem(sessionKey());
    const value = raw ? JSON.parse(raw) : null;
    if (value && typeof value === "object") {
      return { token: String(value.token || ""), user: value.user ?? null };
    }
  } catch {
    // 私密窗口、禁用站点数据、损坏的 JSON——当作没登录，别让整个应用白屏
  }
  if (EMBED_MODE && embedMemory) return embedMemory;
  return { token: "", user: null };
}

export function writeSession(session: Session) {
  if (EMBED_MODE) embedMemory = session;
  try {
    localStorage.setItem(sessionKey(), JSON.stringify(session));
  } catch {
    /* 存不下就只在本次会话里有效 */
  }
}

export function clearSession() {
  if (EMBED_MODE) embedMemory = null;
  try {
    localStorage.removeItem(sessionKey());
  } catch {
    /* 同上 */
  }
}

export class ApiError extends Error {
  status: number;
  detail: unknown;
  /** 服务端这次请求的编号（响应头 X-Request-ID；跨域读不到响应头时用 detail.request_id）。页面出错时当错误号给客户，
   *  客服拿它查日志（2026-10-03 后台审计 P1-1）。 */
  requestId: string;
  constructor(status: number, message: string, detail?: unknown, requestId = "") {
    super(message);
    this.status = status;
    this.detail = detail;
    this.requestId = requestId;
  }
}

/** 后端把"尚未开放"这类情况放在 detail 里，带 code 和中文说明。 */
export type NotOpenYet = { code: string; name: string; message: string };

export function notOpenYet(error: unknown): NotOpenYet | null {
  if (!(error instanceof ApiError)) return null;
  const detail = error.detail as Record<string, unknown> | null;
  if (!detail || typeof detail !== "object") return null;
  const code = String(detail.code || "");
  if (code !== "product_not_open_yet" && code !== "stage_not_open_yet") return null;
  return {
    code,
    name: String(detail.name || ""),
    message: String(detail.message || ""),
  };
}

/** 这个浏览器的设备号：第一次用时随机生成、存在本地（不是指纹，清掉浏览器数据就换一个）。
 *  每个接口请求都带 X-Device-Id，后端只存哈希，推广“自己邀请自己”的风控（同一设备）用（backend/devices.py）。
 *  本地存储被禁（第三方 iframe 等）时这一页用内存里的一个。 */
const DEVICE_KEY = "thesis-device-id-v1";
let deviceMemory = "";
export function deviceId(): string {
  if (deviceMemory) return deviceMemory;
  try {
    const saved = localStorage.getItem(DEVICE_KEY) || "";
    if (/^[A-Za-z0-9_-]{16,64}$/.test(saved)) {
      deviceMemory = saved;
      return saved;
    }
  } catch {
    // 读不到就生成一个只在这一页用的
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  deviceMemory = "d" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    localStorage.setItem(DEVICE_KEY, deviceMemory);
  } catch {
    // 存不下也不要紧
  }
  return deviceMemory;
}

/** 代理分站的编号（路径分站 /s/<编号>/、前端部署包的 agentCode、按域名认出来的分站）：每个请求带 X-Site-Agent，
 *  后端据此知道这是哪家代理的命名空间——账号按站点隔离（多品牌，2026-10-22），在分站登录只认这家代理的客户。 */
function withSiteAgent(headers: Headers) {
  const code = siteCode();
  if (code && !headers.has("X-Site-Agent")) headers.set("X-Site-Agent", code);
}

export async function request<T>(path: string, options: RequestInit = {}, upload?: UploadOptions): Promise<T> {
  const token = tokenProvider();
  const headers = new Headers(options.headers);
  if (!headers.has("X-Device-Id")) headers.set("X-Device-Id", deviceId());
  withSiteAgent(headers);
  // FormData 让浏览器自己带 multipart 边界；手动写 Content-Type 反而上传不了
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  // 调用方自己带了凭据的（登录页刚拿到、还没存的新令牌）以它为准，不拿本地存的旧令牌顶掉
  if (token && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${token}`);

  // 大部分接口在 /api/v1 下；管理端的老接口（/api/admin/...、/api/jobs 等）没有版本前缀，
  // 以 /api/ 开头的路径就原样请求。
  const url = path.startsWith("/api/") ? apiUrl(path) : `${API_BASE}${path}`;
  // 后端发版重启的那一两分钟里网关会回 502 / 503 / 504（两台前端机的日志里 502 全落在发版窗口）。
  // 只读请求（GET）自动等一等再试，客户不必看到"请求失败（502）"；写操作不重放，免得重复提交。
  const method = String(options.method || "GET").toUpperCase();
  // 传文件：先按服务端的整请求上限把文件加起来算一遍（lib/uploadLimits.ts），超了当场说，不用传完才被拒
  if (options.body instanceof FormData) {
    const tooLarge = oversizedUpload(path, options.body);
    if (tooLarge) throw new ApiError(413, tooLarge, { code: "request_too_large", message: tooLarge });
  }
  if (method !== "GET" && generationGate && !(await generationGate(path, method))) {
    throw new ApiError(0, "已取消，这次没有生成", { code: GENERATION_NOTICE_DECLINED, message: "已取消，这次没有生成" });
  }
  // 传文件且页面要进度：走 XMLHttpRequest（fetch 拿不到上传进度）；其余照旧 fetch
  let response =
    upload && options.body instanceof FormData
      ? await sendWithProgress(url, { ...options, headers }, upload)
      : await fetch(url, { ...options, headers, signal: options.signal ?? upload?.signal });
  if (method === "GET") {
    for (const wait of [1000, 3000, 6000]) {
      if (![502, 503, 504].includes(response.status)) break;
      await new Promise((resolve) => setTimeout(resolve, wait));
      response = await fetch(url, { ...options, headers });
    }
  }
  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }

  if (!response.ok) {
    if (response.status === 401 && token && unauthorizedHandler) {
      // 用户点开哪一页都不该看见一句红字"登录已失效"然后自己找登录入口。
      unauthorizedHandler(token);
    }
    const detail = (payload as { detail?: unknown } | null)?.detail;
    // 账号整个用不了（停用、要先改密码……）：交给登记过的处理函数；这一次的错误照常抛给调用方
    notifyAccountGate(response.status, detail, token);
    const requestId =
      response.headers.get("X-Request-ID") ||
      (detail && typeof detail === "object" && "request_id" in detail ? String((detail as { request_id: unknown }).request_id || "") : "");
    // 要付费（小工具超出免费次数且开了按次收费、论文下单没带确认价……）先问客户一句，确认了带确认价重发同一个请求；
    // 免费次数用完（收费关着）弹「免费次数用完了」
    const retry = await billingGate(response.status, detail, headers, options.headers, requestId);
    if (retry) return withQuickReceipt(retry, () => request<T>(path, { ...options, headers: retry }, upload));
    // 后端的错误要么是一句话，要么是带 code 的对象。两种都要能显示出来，
    // 不能一律降级成"请求失败（400）"——那句话对客户毫无用处。
    const message =
      typeof detail === "string"
        ? detail
        : detail && typeof detail === "object" && "message" in detail
          ? String((detail as { message: unknown }).message)
          : [502, 503, 504].includes(response.status)
            ? "系统正在更新，请稍候一两分钟再试"
            : `请求失败（${response.status}）`;
    throw new ApiError(response.status, message, detail, requestId);
  }
  return payload as T;
}

/** 后端错误体 → 给客户看的一句话（和 request() 同一个读法：一句话，或带 code 的对象里的 message）。 */
export function apiErrorMessage(status: number, detail: unknown): string {
  if (typeof detail === "string" && detail) return detail;
  if (detail && typeof detail === "object" && "message" in detail && (detail as { message: unknown }).message) {
    return String((detail as { message: unknown }).message);
  }
  return [502, 503, 504].includes(status) ? "系统正在更新，请稍候一两分钟再试" : `请求失败（${status}）`;
}

/** 不能走 request() 的请求（流式出图要边收边读、下载要二进制回包）也按 request() 那一套规矩走：带令牌和设备号；
 *  传文件先按上限算一遍；生成类的先问「开始之前」；401 交给登录过期处理、账号级 403 交给登记的处理函数；402 付费确认弹
 *  统一确认框，确认后带确认价和新的请求号重发；出错读 detail.message 抛 ApiError（status 在上面，调用方按状态码判断，
 *  比如流式接口不在时退回一次性接口）。以前这几处自己 fetch：402 不弹确认框、错误显示 JSON 原文、401 不带令牌（对账 P1-1）。
 *  返回 ok 的 Response，body 由调用方自己读。 */
export async function requestRaw(path: string, options: RequestInit = {}): Promise<Response> {
  const token = tokenProvider();
  const headers = new Headers(options.headers);
  if (!headers.has("X-Device-Id")) headers.set("X-Device-Id", deviceId());
  withSiteAgent(headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${token}`);
  const url = path.startsWith("/api/") ? apiUrl(path) : `${API_BASE}${path}`;
  const method = String(options.method || "GET").toUpperCase();
  if (options.body instanceof FormData) {
    const tooLarge = oversizedUpload(path, options.body);
    if (tooLarge) throw new ApiError(413, tooLarge, { code: "request_too_large", message: tooLarge });
  }
  if (method !== "GET" && generationGate && !(await generationGate(path, method))) {
    throw new ApiError(0, "已取消，这次没有生成", { code: GENERATION_NOTICE_DECLINED, message: "已取消，这次没有生成" });
  }
  const response = await fetch(url, { ...options, headers });
  if (response.ok) return response;
  let text = "";
  try {
    text = await response.text();
  } catch {
    // 读不出错误体就按状态码说
  }
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  if (response.status === 401 && token && unauthorizedHandler) unauthorizedHandler(token);
  const detail = (payload as { detail?: unknown } | null)?.detail;
  notifyAccountGate(response.status, detail, token);
  const requestId =
    response.headers.get("X-Request-ID") ||
    (detail && typeof detail === "object" && "request_id" in detail ? String((detail as { request_id: unknown }).request_id || "") : "");
  const retry = await billingGate(response.status, detail, headers, options.headers, requestId);
  if (retry) return withQuickReceipt(retry, () => requestRaw(path, { ...options, headers: retry }));
  throw new ApiError(response.status, apiErrorMessage(response.status, detail), detail, requestId);
}

/** request() 和 requestRaw() 共用的“钱和次数”这一关（lib/chargeConfirm.ts）：
 *  - 402 ``charge_confirm_required``（这次没带确认价）：交给全站的确认框。客户确认了，返回带确认价和新请求号的请求头，调用方
 *    拿它重发同一个请求；客户没确认（点了“先不用了”、关了框、去开会员 / 充值了），抛 CHARGE_CONFIRM_DECLINED；
 *  - 429 ``daily_quota_exhausted``（免费次数用完、收费关着）：弹「免费次数用完了」，弹出来了就抛 FREE_QUOTA_SHOWN；
 *  两种都不当成出错（userCancelled 认得）。没登记弹窗（管理端）或这次不弹，返回 null，调用方照原样报错。
 *  以前 requestRaw 里客户点了“先不用了”抛的还是原来的 402，全局出错提示认不出来，流式出图点了取消照样弹红字。 */
async function billingGate(
  status: number,
  detail: unknown,
  sent: Headers,
  original: HeadersInit | undefined,
  requestId: string,
): Promise<Headers | null> {
  // 带着免确认声明发出去、服务端没放行（超上限、今天累计到上限、价变了、余额不够……）：照旧弹确认框
  if (status === 402 && isChargeConfirm(detail) && (!sent.has(CONFIRM_HEADER) || sent.has(QUICK_HEADER))) {
    touchPrice(detail.item);
    // 小额付款不再确认：价已经写在按钮上、服务端说这一笔可以不弹框——直接带确认价重发（服务端还会再核对一遍）
    if (!sent.has(CONFIRM_HEADER) && canQuickPay(detail)) {
      const retry = new Headers(original);
      retry.set(CONFIRM_HEADER, detail.price_yuan);
      retry.set(REQUEST_ID_HEADER, newChargeRequestId());
      retry.set(QUICK_HEADER, "1");
      return retry;
    }
    const asked = askChargeConfirm(detail);
    if (!asked) return null;
    if (await asked) {
      const retry = new Headers(original);
      retry.set(CONFIRM_HEADER, detail.price_yuan);
      retry.set(REQUEST_ID_HEADER, newChargeRequestId());
      retry.delete(QUICK_HEADER);
      return retry;
    }
    throw new ApiError(status, "已取消，这次没有付费", { ...detail, code: CHARGE_CONFIRM_DECLINED, message: "已取消，这次没有付费" }, requestId);
  }
  if (status === 429 && isFreeQuotaExhausted(detail) && showFreeQuotaExhausted(detail)) {
    // 页面上自己摆错误的那一行（没认 userCancelled 的）写这句短的：和弹窗一个说法，关了弹窗也看得出刚才为什么没做
    throw new ApiError(status, "今天的免费次数用完了，明天自动恢复", { ...detail, code: FREE_QUOTA_SHOWN }, requestId);
  }
  return null;
}

/** 重发的那一次是免确认付的：有结果了告诉页面一声（做成了提示已付多少、没做成提示已退回；ChargeConfirmHost 按请求号查回执）。
 *  重发里又被要求确认、客户改走确认框的，回执查不到这一个请求号，不会多提示。 */
async function withQuickReceipt<R>(retry: Headers, run: () => Promise<R>): Promise<R> {
  const quickId = retry.has(QUICK_HEADER) ? retry.get(REQUEST_ID_HEADER) : null;
  if (!quickId) return run();
  try {
    const out = await run();
    notifyQuickPay(quickId, true);
    return out;
  } catch (error) {
    notifyQuickPay(quickId, false);
    throw error;
  }
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body ?? {}) }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(body ?? {}) }),
  del: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  /** 传文件。要进度条 / 能取消的传 upload（配合 lib/useUpload.ts 的 useUploadProgress 与 FileDrop / UploadProgress） */
  upload: <T>(path: string, form: FormData, upload?: UploadOptions) => request<T>(path, { method: "POST", body: form }, upload),
};
