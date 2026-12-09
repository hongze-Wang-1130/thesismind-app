import { API_ORIGIN, apiUrl } from "@/lib/api";

/** 前端部署包（代理自己部署，docs/agent_program.md §3）：平台接口在别的域名上。
 *
 *  ``request()`` 和 ``${API_BASE}…`` 已经是平台地址；还有一些地方拿接口给的站内路径直接 ``fetch("/api/…")``
 *  （下载成稿、带令牌取图）。这里在页面启动时把 ``window.fetch`` 包一层：以 /api/ 开头的相对地址补上平台地址，
 *  其余原样。直营、嵌入、分站都和平台同源，``API_ORIGIN`` 是空串，什么都不做。 */
export function installShellFetch() {
  if (!API_ORIGIN || typeof window === "undefined" || typeof window.fetch !== "function") return;
  const native = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
    native(typeof input === "string" ? apiUrl(input) : input, init)) as typeof window.fetch;
}
