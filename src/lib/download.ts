import { API_BASE, notifyAccountGate, notifyUnauthorized, readSession } from "@/lib/api";
import { BUSY } from "@/lib/busyCopy";

/** 下载进度回调：ratio 是 0~1；服务端没给总长度（或内容压缩过、长度对不上）时传 null，只表示"已经在收数据了"。 */
export type DownloadProgress = (ratio: number | null) => void;

/** 下载成稿要带上令牌，所以不能用一个普通的 <a href>——浏览器不会给它加请求头。
 *  取回来再交给浏览器保存，文件名用服务端给的那个。 */
export async function downloadThesis(jobId: string, onProgress?: DownloadProgress): Promise<string> {
  return downloadAuthorized(`${API_BASE}/theses/${jobId}/download`, "全文生成结果.zip", onProgress);
}

/** 单元里不走任务号的环节文件（任务书 / 开题报告 / 答辩稿）。 */
export async function downloadDeliverable(projectId: string, deliverableId: string, onProgress?: DownloadProgress): Promise<string> {
  return downloadAuthorized(`${API_BASE}/projects/${projectId}/deliverables/${deliverableId}/file`, "文档.docx", onProgress);
}

/** 修改环节版本线上的某一版。 */
export async function downloadRevision(projectId: string, roundId: string, fallbackName: string, onProgress?: DownloadProgress): Promise<string> {
  return downloadAuthorized(`${API_BASE}/projects/${projectId}/revisions/${roundId}/file`, fallbackName, onProgress);
}

/** 某一步的某一版（任务书 / 开题 / 答辩稿 / PPT 走 versions/{id}/file，初稿线走 revisions/{id}/file）。
 *  path 是版本接口给的相对路径（DocVersion.download）。 */
export async function downloadVersionFile(projectId: string, path: string, fallbackName: string, onProgress?: DownloadProgress): Promise<string> {
  return downloadAuthorized(`${API_BASE}/projects/${projectId}/${path}`, fallbackName, onProgress);
}

/** 下载按钮在忙时的字。progress：undefined 还没收到数据（服务端在打包），null 在收但不知道总长，数字是 0~1。
 *  以前整个下载过程都只显示"准备中…"，大压缩包要等很久，客户以为没反应。 */
export function downloadBusyLabel(progress: number | null | undefined): string {
  if (progress === undefined) return BUSY.preparing;
  if (progress === null) return BUSY.downloading;
  return `下载中 ${Math.round(progress * 100)}%`;
}

/** 出图工具的下载（下载 PNG、问卷 / 统计结果里的图、对话里的图）：向导出接口要文件——服务端出原图分辨率，
 *  盖水印（开了无水印导出的账号扣一次、给原图）。页面上显示的图是预览（垫了网格、限了分辨率），不能直接存成文件。
 *  ``body`` 给了就 POST JSON，否则 GET。 */
export async function fetchFigureFile(path: string, body?: unknown): Promise<{ blob: Blob; filename: string }> {
  const { token } = readSession();
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(path.startsWith("/api/") ? path : `${API_BASE}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 401) notifyUnauthorized(token);
  if (!response.ok) {
    let message = `下载失败（${response.status}）`;
    try {
      const data = await response.json();
      if (typeof data?.detail === "string") message = data.detail;
      else if (data?.detail?.message) message = String(data.detail.message);
    } catch {
      /* 不是 JSON */
    }
    throw new Error(message);
  }
  return { blob: await response.blob(), filename: filenameOf(response, "") };
}

/** 向导出接口要一张图并存下来（文件名优先用服务端给的）；回存下来的文件名（useDownload 拿它说“已下载 文件名”）。 */
export async function downloadFigure(path: string, fallbackName: string, body?: unknown): Promise<string> {
  const { blob, filename } = await fetchFigureFile(path, body);
  saveBlob(blob, filename || fallbackName);
  return filename || fallbackName;
}

/** Blob → data URL（把下载的 PNG 包成 PDF 时用）。 */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("读不出下载的图片"));
    reader.readAsDataURL(blob);
  });
}

function filenameOf(response: Response, fallbackName: string): string {
  const disposition = response.headers.get("content-disposition") || "";
  const match = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i);
  if (!match?.[1]) return fallbackName;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // 立刻回收会让某些浏览器拿不到内容，给它一点时间
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** 带令牌的下载没成：和 request() 同一套规矩（2026-10-04 对账审计 P2-28）——401 交给登录过期处理，账号整个用不了的
 *  403 交给入口统一处理，服务端的话原样给客户（一句话，或带 code 的 {message}），网关 5xx 说正在更新。
 *  以前只说“下载失败（404）”，文件过了保存期、没权限、登录过期都是这一句，401 也不跳登录。 */
export async function downloadFailure(response: Response, token: string): Promise<Error> {
  if (response.status === 401 && token) notifyUnauthorized(token);
  let detail: unknown = null;
  try {
    detail = (await response.json())?.detail;
  } catch {
    /* 不是 JSON */
  }
  notifyAccountGate(response.status, detail, token);
  if (typeof detail === "string" && detail.trim()) return new Error(detail);
  const message = detail && typeof detail === "object" ? (detail as { message?: unknown }).message : undefined;
  if (typeof message === "string" && message.trim()) return new Error(message);
  if ([502, 503, 504].includes(response.status)) return new Error("系统正在更新，请稍候一两分钟再试");
  return new Error(`下载失败（${response.status}）`);
}

async function downloadAuthorized(href: string, fallbackName: string, onProgress?: DownloadProgress): Promise<string> {
  const { token } = readSession();
  const response = await fetch(href, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw await downloadFailure(response, token);
  const filename = filenameOf(response, fallbackName);
  const blob = await readBody(response, onProgress);
  saveBlob(blob, filename);
  return filename;
}

/** 边收边报进度。成稿压缩包动辄几十 MB，以前 response.blob() 一口气等完，
 *  按钮上一直是"准备中…"，客户以为卡死了反复点。 */
async function readBody(response: Response, onProgress?: DownloadProgress): Promise<Blob> {
  const type = response.headers.get("content-type") || "";
  if (!onProgress || !response.body) return response.blob();
  // 走了 gzip / br 时 Content-Length 是压缩后的字节数，和读到的解压后字节对不上，百分比会乱跳，干脆不报
  const encoding = (response.headers.get("content-encoding") || "identity").toLowerCase();
  const declared = Number(response.headers.get("content-length"));
  const total = encoding === "identity" && Number.isFinite(declared) && declared > 0 ? declared : 0;
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;
  // 只在整数百分比变了时才回调，几十 MB 的包不至于触发上千次重渲染
  let reported = 0;
  onProgress(total ? 0 : null);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      chunks.push(value);
      received += value.byteLength;
      if (total) {
        const percent = Math.min(100, Math.floor((received / total) * 100));
        if (percent !== reported) {
          reported = percent;
          onProgress(percent / 100);
        }
      }
    }
  } catch {
    throw new Error("下载中断，请重试");
  }
  if (total) onProgress(1);
  return new Blob(chunks, type ? { type } : undefined);
}
