import { useEffect, useState } from "react";

import type { Locale } from "@/lib/locale";

import { API_BASE, ApiError, apiUrl, readSession, requestRaw } from "@/lib/api";
import { fmtBJMonthDayTime } from "@/lib/time";

/** 绘图工作台接口的形状。以 backend/diagram_studio_routes.py 的 `_doc_row` / `_template_row` 为准。 */

export type DiagramRow = {
  id: string;
  title: string;
  kind: string;
  source: "manual" | "ai" | "import" | "thesis" | "template" | string;
  job_id: string;
  figure_name: string;
  has_thumbnail: boolean;
  created_at: string;
  updated_at: string;
};

export type DiagramDetail = DiagramRow & { xml: string };

/** 模板库的一张卡片。系统模板、大家共享的只有名字、图型、缩略图（服务端只给这些）；自己的模板另带审批状态、
 *  退回原因、用过几次。图的 XML 只在套用时按编号取。 */
export type TemplateRow = {
  id: string;
  title: string;
  category: string;
  description?: string;
  creator_label?: string;
  is_owner: boolean;
  visibility: "private" | "shared" | "system" | string;
  review_status?: "" | "pending" | "approved" | "rejected" | string;
  review_note?: string;
  share_requested_at?: string;
  reviewed_at?: string;
  use_count?: number;
  has_thumbnail: boolean;
  system: boolean;
  created_at?: string;
  updated_at: string;
};

export type TemplateLibrary = { system?: TemplateRow[]; shared?: TemplateRow[]; mine: TemplateRow[] };

export type AiReply = { ok: boolean; type: string; title: string; xml: string };

export type AiStreamEvent =
  | { event: "partial"; title: string; xml: string; nodes: number; edges: number }
  | { event: "done"; type: string; title: string; xml: string }
  | { event: "error"; message: string }
  | { event: "ping" };

/** 自动出图的流式版：服务端每多画出一个节点就推一张 XML 快照，画布边生成边显示。
 *  逐条回调 onEvent；done / error 之后结束。传 signal 可以中途取消。
 *
 *  要边收边读，不能经 request()；发请求这一步走 requestRaw，规矩和 request() 一样：「开始之前」、付费确认框（402 确认后
 *  带确认价重发）、登录过期、出错读 detail.message 抛 ApiError（status 在上面，页面按 404 / 405 退回一次性接口）。 */
export async function streamAiDiagram(
  body: { type: string; description: string; lang?: string; current_xml?: string; style?: string },
  onEvent: (event: AiStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await requestRaw("/diagrams/ai/stream", {
    method: "POST",
    headers: { Accept: "text/event-stream" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.body) throw new ApiError(response.status, "浏览器读不了边画边显示的结果，请刷新后再试", null);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index: number;
    while ((index = buffer.indexOf("\n\n")) >= 0) {
      const chunk = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      const line = chunk.split("\n").find((part) => part.startsWith("data: "));
      if (!line) continue;
      // 只有解析这一步兜着（半截数据忽略）；回调里抛的错（比如收到 error 事件）要原样往外抛——
      // 以前整个包在 try 里，error 事件被当成半截数据吞掉，页面一直等不到失败（对账 P1-24）
      let event: AiStreamEvent | null = null;
      try {
        event = JSON.parse(line.slice(6)) as AiStreamEvent;
      } catch {
        event = null;
      }
      if (event) onEvent(event);
    }
  }
}

/** 向导出 / 打包接口要一份文件（POST JSON 回二进制）：规矩同 request()（lib/api.ts requestRaw：402 弹确认框、
 *  401 交登录过期处理、错误读 detail.message），文件名优先用服务端给的。以前各页自己 fetch，只抛“（状态码）”。 */
export async function postForFile(path: string, body: unknown): Promise<{ blob: Blob; filename: string }> {
  const response = await requestRaw(path, { method: "POST", body: JSON.stringify(body ?? {}) });
  const disposition = response.headers.get("Content-Disposition") || "";
  const match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  let filename = "";
  if (match) {
    try {
      filename = decodeURIComponent(match[1]);
    } catch {
      filename = match[1];
    }
  }
  return { blob: await response.blob(), filename };
}

/** 存图 / 自动保存 / 存为模板：带着缩略图超了请求体上限（413）就去掉缩略图再存一次——图本身要紧，
 *  缩略图服务端会按 XML 补渲一张（对账 P1-25）。 */
export async function saveWithThumbnail<T>(send: (body: Record<string, unknown>) => Promise<T>, body: Record<string, unknown>): Promise<T> {
  try {
    return await send(body);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 413 || !body.thumbnail) throw error;
    const rest = { ...body };
    delete rest.thumbnail;
    return send(rest);
  }
}

export const TEMPLATE_CATEGORIES = ["流程图", "架构图", "UML", "E-R 图", "分析框架", "技术路线", "其他"];

/** 自托管的 draw.io 画布地址。嵌入协议用 JSON（proto=json），语言中文，
 *  公式排版（math=1）打开——LaTeX 公式直接写在节点里就能显示。
 *  布局用经典固定式（ui=kennedy）：左侧形状库、右侧格式面板、顶部菜单与工具栏都钉住，
 *  画论文图比精简界面的浮动窗口稳；深浅色只决定首帧（dark=1/0），之后跟着站点主题在线切换。
 *
 *  不连任何外部服务（2026-10-06 防泄露 B10）：stealth=1 关掉要外部服务的功能（服务端导出、日志、实时协作），
 *  lockdown=1 再把云盘、插件、实时缓存这些外部请求一并关掉——导出全在浏览器里做（嵌入协议的 export），
 *  手绘风格的字体用包里自带的那份。不用 offline=1：它会打开 service worker（publish-drawio.sh 特意删了它）、
 *  把画布当成离线独立应用，嵌入用不上。部署时 /drawio/ 另有一层 CSP 只许同源（deploy/nginx-frontend-locations.conf），
 *  画布里谁想连外部浏览器都会拦下；说明见 deploy/frontend-server-runbook.md「绘图画布不连外部」。 */
const CANVAS_LANG: Record<Locale, string> = { "zh-CN": "zh", "zh-HK": "zh-tw", en: "en" };

export function canvasUrl(dark: boolean, locale: Locale = "zh-CN", extra: Record<string, string> = {}): string {
  const params = new URLSearchParams({
    embed: "1",
    proto: "json",
    spin: "1",
    ui: "kennedy",
    dark: dark ? "1" : "0",
    lang: CANVAS_LANG[locale] || "zh",
    libraries: "1",
    noSaveBtn: "1",
    noExitBtn: "1",
    saveAndExit: "0",
    math: "1",
    configure: "1",
    stealth: "1",
    lockdown: "1",
    ...extra,
  });
  return apiUrl(`/drawio/index.html?${params.toString()}`);
}

/** 一张空图。draw.io 载入它后是一张干净的画纸。 */
export const EMPTY_XML =
  '<mxfile host="thesis"><diagram name="第 1 页" id="page-1"><mxGraphModel dx="1000" dy="600" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="827" pageHeight="1169" math="1"><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>';

/** 北京时间 "9月27日 23:30"（不随浏览器时区）；认不出的原样给回 */
export function shortWhen(value: string): string {
  if (!value) return "";
  return fmtBJMonthDayTime(value) || value;
}

export const REVIEW_LABEL: Record<string, string> = {
  pending: "共享审核中",
  approved: "已共享",
  rejected: "共享被退回",
};

/** 取过的缩略图留在内存里（地址 → 图）：同一张图这一次打开页面只取一遍，切走再回来、换筛选都是立刻出来，不再闪骨架。
 *  留最近 600 张，超了从最早的开始放掉。正在取的同一个地址只发一个请求。 */
const IMAGE_CACHE = new Map<string, string>();
const IMAGE_PENDING = new Map<string, Promise<string>>();
const IMAGE_CACHE_MAX = 600;

function loadTokenImage(address: string): Promise<string> {
  const pending = IMAGE_PENDING.get(address);
  if (pending) return pending;
  const { token } = readSession();
  const task = fetch(address, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
    .then(async (response) => {
      if (!response.ok) throw new Error(String(response.status));
      const objectUrl = URL.createObjectURL(await response.blob());
      IMAGE_CACHE.set(address, objectUrl);
      if (IMAGE_CACHE.size > IMAGE_CACHE_MAX) {
        const oldest = IMAGE_CACHE.keys().next().value as string;
        URL.revokeObjectURL(IMAGE_CACHE.get(oldest) ?? "");
        IMAGE_CACHE.delete(oldest);
      }
      return objectUrl;
    })
    .finally(() => IMAGE_PENDING.delete(address));
  IMAGE_PENDING.set(address, task);
  return task;
}

/** 带令牌取缩略图。普通 <img src> 不带 Authorization，接口会拒。
 *  ``version``：这张图的内容指纹（目录里给的），带上后服务端让浏览器长期缓存；没有就不带（服务端留一天）。
 *  以前各处一律带 "1"，对不上指纹，服务端回 no-cache，每次打开都重新问一遍（2026-12-06 用户反馈）。 */
export function useTokenImage(path: string, enabled: boolean, version: string) {
  // 路径自带查询串（如 ?style=warm）时用 & 接，否则 style 会被拼成 "warm?v=1"，服务端认不出来退回默认色
  const address = !enabled || !path ? "" : `${API_BASE}${path}${version ? `${path.includes("?") ? "&" : "?"}v=${encodeURIComponent(version)}` : ""}`;
  const [loaded, setLoaded] = useState<{ address: string; url: string }>({ address: "", url: "" });
  useEffect(() => {
    if (!address || IMAGE_CACHE.has(address)) return;
    let cancelled = false;
    loadTokenImage(address)
      .then((url) => { if (!cancelled) setLoaded({ address, url }); })
      .catch(() => { if (!cancelled) setLoaded({ address, url: "" }); });
    return () => { cancelled = true; };
  }, [address]);
  if (!address) return "";
  return IMAGE_CACHE.get(address) ?? (loaded.address === address ? loaded.url : "");
}

/** 把 data URL 或文本存成文件。 */
export function saveFile(filename: string, content: string | Blob, mime = "application/octet-stream") {
  const blob = typeof content === "string" ? new Blob([content], { type: mime }) : content;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(",", 2);
  const mime = /data:([^;]+)/.exec(head)?.[1] || "application/octet-stream";
  if (head.includes(";base64")) {
    const bytes = atob(body);
    const array = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i += 1) array[i] = bytes.charCodeAt(i);
    return new Blob([array], { type: mime });
  }
  return new Blob([decodeURIComponent(body)], { type: mime });
}

export function safeFilename(title: string, ext: string): string {
  const base = (title || "未命名图").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 60);
  return `${base}.${ext}`;
}
