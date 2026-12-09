import { BRAND_WATERMARK } from "@/brand";
import { api, readSession } from "@/lib/api";
import { PARTNER_MODE } from "@/lib/embedMode";

/** 导出水印（前端侧）。看图（预览）不盖水印：服务端出的预览图已经垫好浅色网格（watermark_middleware）；
 *  导出才盖——服务端出的下载文件由后端出口盖，画布导出是在浏览器里完成的，这里补上同一套水印（颜色、透明度、
 *  斜排与后端一致）。docs/pricing_payments.md §5。
 *
 *  - exportPolicy()：只看一眼（不扣次数）——这个账号现在导出要不要加水印、写哪句；画布导出菜单的"带水印"字样、
 *    源文件格式锁不锁按它。缓存 5 分钟。
 *  - exportTicket()：真导出一份文件之前领票。开了无水印导出（会员 / 按次包）的账号这一下由后端扣一次，票据号由后端发
 *    （一次性，用过作废；以前按前端算的内容指纹扣次，同一个指纹能无限次领“不盖水印”，2026-10-03 钱的审计 P1-10），
 *    回 watermark=false 才能给原图；领不到按"加水印"。
 *  字不写死在这里：只有拿不到策略、或策略里的字是空的时候才用兜底的那一句——水印永远不能是空的。
 *  管理员也加；代理的客户（嵌入、分站、部署包、接口开的号）写代理的水印文字（后端 watermark_text_for 定）。 */

/** 与后端 watermark.OPACITY（64/255）一致 */
const OPACITY = 0.25;
const FILL = `rgba(80, 80, 80, ${OPACITY})`;

// 构建时由 vite.config.ts 的 define 换成 true / false：只有 BUILD_TARGET=shell（前端部署包）是 true
declare const __SHELL_BUILD__: boolean;

/** 兜底：平台站点上与后端 watermark.WATERMARK_TEXT 一致（品牌字样只写在 brand.tsx）；代理站点（嵌入、分站、部署包）里
 *  绝不能露出平台的名字和域名，用和后端 watermark_middleware.NEUTRAL_WATERMARK 一样的中性一句（门户对账 P1-9）。
 *  前端部署包构建时就定成中性那句：平台的名字加域名不进部署包的产物（2026-10-06 防泄露 B10）。 */
const SHELL_BUILD = typeof __SHELL_BUILD__ !== "undefined" && __SHELL_BUILD__;
const DEFAULT_TEXT = SHELL_BUILD || PARTNER_MODE ? "样图 · 仅供参考" : BRAND_WATERMARK;

type Policy = { watermark: boolean; text: string };
// 按会话缓存：换了会话（嵌入换票换了人）水印字可能不同
let cached: { at: number; token: string; value: Policy } | null = null;

export async function exportPolicy(): Promise<Policy> {
  const token = readSession().token;
  if (cached && cached.token === token && Date.now() - cached.at < 5 * 60 * 1000) return cached.value;
  try {
    const reply = await api.get<Partial<Policy>>("/tools/export-policy");
    const text = String(reply?.text ?? "").trim() || DEFAULT_TEXT;
    const value: Policy = { watermark: reply?.watermark !== false, text };
    cached = { at: Date.now(), token, value };
    return value;
  } catch {
    // 拿不到策略时按"加水印"处理：宁可多加，不能漏
    return { watermark: true, text: DEFAULT_TEXT };
  }
}

/** 浏览器里导出一份文件（画布导出、复制为图片、画布出的 PNG）之前领票：这一份要不要盖水印、写哪句。
 *  一份导出领一张（票据号后端发、用一次作废）；data 是要导出的内容，不上传、也不再参与扣次。领不到按"加水印"。 */
export async function exportTicket(_data: string, format = "png", kind = "canvas"): Promise<Policy> {
  const token = readSession().token;
  try {
    const reply = await api.post<Partial<Policy>>("/tools/export-ticket", { kind, format });
    const value: Policy = { watermark: reply?.watermark !== false, text: String(reply?.text ?? "").trim() || DEFAULT_TEXT };
    // 次数刚好用完时，菜单上的"带水印"字样也跟着变
    if (cached && cached.token === token) cached = { ...cached, value: { ...cached.value, watermark: value.watermark } };
    return value;
  } catch {
    return { watermark: true, text: (cached?.token === token && cached.value.text) || DEFAULT_TEXT };
  }
}

/** 把水印斜着平铺到一张图（PNG / JPG / WebP 的 data URL）上，按 outMime 返回新的 data URL。
 *  重新编码会顺带去掉"可编辑 PNG"里嵌的源图。 */
export async function stampDataUrl(dataUrl: string, text: string, outMime = "image/png"): Promise<string> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图片解码失败"));
    img.src = dataUrl;
  });
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  if (outMime !== "image/png") {
    // JPG 没有透明通道：先铺白底
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(image, 0, 0);
  const size = Math.max(14, Math.round(Math.min(canvas.width, canvas.height) / 22));
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((-30 * Math.PI) / 180);
  ctx.font = `${size}px "Microsoft YaHei", "PingFang SC", Arial, sans-serif`;
  ctx.fillStyle = FILL;
  ctx.textBaseline = "middle";
  const textWidth = ctx.measureText(text).width;
  const stepX = textWidth * 1.6;
  const stepY = size * 6;
  const reach = Math.hypot(canvas.width, canvas.height);
  let row = 0;
  for (let y = -reach; y < reach; y += stepY, row += 1) {
    for (let x = -reach + (row % 2 ? stepX / 2 : 0); x < reach; x += stepX) {
      ctx.fillText(text, x, y);
    }
  }
  ctx.restore();
  return outMime === "image/png" ? canvas.toDataURL("image/png") : canvas.toDataURL(outMime, 0.92);
}

function decodeDataUrl(dataUrl: string): { mime: string; text: string } {
  const comma = dataUrl.indexOf(",");
  const head = dataUrl.slice(0, comma);
  const body = dataUrl.slice(comma + 1);
  const mime = head.slice(5).split(";")[0] || "application/octet-stream";
  if (/;base64/i.test(head)) {
    const bin = atob(body);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return { mime, text: new TextDecoder().decode(bytes) };
  }
  return { mime, text: decodeURIComponent(body) };
}

function encodeUtf8DataUrl(mime: string, text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(bin)}`;
}

/** 给 SVG 文本铺水印：加一个斜排文字的 pattern，盖满整张图（矢量，缩放不糊）；去掉 draw.io 嵌在 content 属性里的
 *  可编辑源图（拿去 draw.io 一开就是没水印的原图）。盖过的（带 data-tm-watermark）原样返回。 */
export function stampSvgText(svg: string, text: string): string {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const rootEl = doc.documentElement as unknown as SVGSVGElement | null;
  if (!rootEl || rootEl.nodeName.toLowerCase() !== "svg") return svg;
  if (rootEl.hasAttribute("data-tm-watermark")) return svg;
  rootEl.removeAttribute("content");
  rootEl.setAttribute("data-tm-watermark", "1");
  const ns = "http://www.w3.org/2000/svg";
  const width = parseFloat(rootEl.getAttribute("width") || "") || (rootEl.viewBox?.baseVal?.width ?? 800);
  const height = parseFloat(rootEl.getAttribute("height") || "") || (rootEl.viewBox?.baseVal?.height ?? 600);
  const size = Math.max(12, Math.round(Math.min(width, height) / 22));
  let defs = rootEl.querySelector("defs");
  if (!defs) {
    defs = doc.createElementNS(ns, "defs");
    rootEl.insertBefore(defs, rootEl.firstChild);
  }
  const pattern = doc.createElementNS(ns, "pattern");
  const id = `tm-watermark-${Date.now().toString(36)}`;
  pattern.setAttribute("id", id);
  pattern.setAttribute("patternUnits", "userSpaceOnUse");
  pattern.setAttribute("width", String(size * 14));
  pattern.setAttribute("height", String(size * 6));
  pattern.setAttribute("patternTransform", "rotate(-30)");
  const label = doc.createElementNS(ns, "text");
  label.setAttribute("x", String(size));
  label.setAttribute("y", String(size * 3));
  label.setAttribute("font-size", String(size));
  label.setAttribute("font-family", "Microsoft YaHei, PingFang SC, Arial, sans-serif");
  label.setAttribute("fill", "#505050");
  label.setAttribute("fill-opacity", String(OPACITY));
  label.textContent = text;
  pattern.appendChild(label);
  defs.appendChild(pattern);
  const cover = doc.createElementNS(ns, "rect");
  // 用 viewBox 坐标铺满；没有 viewBox 就按宽高
  const vb = rootEl.getAttribute("viewBox");
  if (vb) {
    const [x, y, w, h] = vb.split(/[\s,]+/).map(Number);
    cover.setAttribute("x", String(x || 0));
    cover.setAttribute("y", String(y || 0));
    cover.setAttribute("width", String(w || width));
    cover.setAttribute("height", String(h || height));
  } else {
    cover.setAttribute("width", String(width));
    cover.setAttribute("height", String(height));
  }
  cover.setAttribute("fill", `url(#${id})`);
  cover.setAttribute("pointer-events", "none");
  rootEl.appendChild(cover);
  const out = new XMLSerializer().serializeToString(doc);
  return out.startsWith("<?xml") ? out : `<?xml version="1.0" encoding="UTF-8"?>\n${out}`;
}

/** 给 SVG data URL 铺水印，返回新的 SVG data URL。 */
export function stampSvgDataUrl(dataUrl: string, text: string): string {
  const { text: svg } = decodeDataUrl(dataUrl);
  return encodeUtf8DataUrl("image/svg+xml", stampSvgText(svg, text));
}

/** 把一张 PNG data URL 包成单页 PDF（图按 JPEG 嵌入）。画布的 PDF 是矢量、没法盖水印，
 *  带水印导出时就走"先出高清位图再包 PDF"。页面尺寸按 300 dpi 折算成点。 */
export async function pngDataUrlToPdfBlob(dataUrl: string, dpi = 300): Promise<Blob> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图片解码失败"));
    img.src = dataUrl;
  });
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持画布");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0);
  const jpeg = canvas.toDataURL("image/jpeg", 0.92);
  const jpegBytes = Uint8Array.from(atob(jpeg.slice(jpeg.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  const wPt = (canvas.width * 72) / dpi;
  const hPt = (canvas.height * 72) / dpi;
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (chunk: Uint8Array | string) => {
    const bytes = typeof chunk === "string" ? enc.encode(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const obj = (n: number, body: string, stream?: Uint8Array) => {
    offsets[n] = length;
    push(`${n} 0 obj\n${body}\n`);
    if (stream) {
      push("stream\n");
      push(stream);
      push("\nendstream\n");
    }
    push("endobj\n");
  };
  push("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt.toFixed(2)} ${hPt.toFixed(2)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>`, jpegBytes);
  const content = enc.encode(`q ${wPt.toFixed(2)} 0 0 ${hPt.toFixed(2)} 0 0 cm /Im0 Do Q`);
  obj(5, `<< /Length ${content.length} >>`, content);
  const xref = length;
  push(`xref\n0 6\n0000000000 65535 f \n`);
  for (let n = 1; n <= 5; n += 1) push(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}

/** 浏览器里导出一张 PNG：先领票（有无水印导出资格的这一下扣一次），要盖就盖，不要盖原样返回。 */
export async function stampIfNeeded(dataUrl: string): Promise<string> {
  const ticket = await exportTicket(dataUrl, "png");
  if (!ticket.watermark) return dataUrl;
  try {
    return await stampDataUrl(dataUrl, ticket.text);
  } catch {
    return dataUrl;
  }
}
