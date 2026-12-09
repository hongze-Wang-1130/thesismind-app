import { toast } from "@/components/ui/toast";
import { exportPolicy, exportTicket, stampDataUrl, stampSvgText } from "@/lib/watermark";
import { dataUrlToBlob, saveFile } from "@/features/diagrams/diagramApi";

/** 画布自带的导出口子全部接到水印上（"导出才盖水印"，docs/pricing_payments.md §5）。
 *
 * 画布是同源 iframe 里的 draw.io，页面通过 Draw.loadPlugin 拿到了编辑器实例。它自己的"文件 → 导出为"、
 * 快捷键复制为图片、打印都不经过我们的工具栏：以前客户在画布菜单里点一下就拿到了无水印的图。这里在实例上接管：
 * - saveData（所有本地下载的出口）：每一份导出先领票（exportTicket）——开了无水印导出的账号这一下扣一次、
 *   原样下载；要盖的 PNG / JPG / WebP / SVG 盖好水印再下载，源文件格式（.drawio、XML、HTML、Visio）和矢量 PDF 不给；
 * - writeImageToClipboard（复制为图片）：同样先领票，要盖就先盖再进剪贴板；
 * - 打印、导出 PDF、发布链接、嵌入代码、复制为 SVG：现在就要加水印的账号（export-policy）上改走带水印的位图 PDF（onPdf）
 *   或关掉。 */

type Action = { funct?: (...args: unknown[]) => unknown } | null | undefined;
export type GuardableUi = {
  saveData?: (filename: string, format: string, data: string, mime: string, base64Encoded?: boolean, defaultMode?: unknown) => void;
  writeImageToClipboard?: (dataUrl: string, w?: number, h?: number, mime?: string, success?: () => void, error?: (e: unknown) => void) => void;
  actions?: { get?: (name: string) => Action };
  __thesisExportGuard?: boolean;
};

/** 源文件：拿去 draw.io 一开就是没水印的原图 */
const SOURCE_FORMATS = new Set(["xml", "drawio", "html", "html2", "vsdx", "url", "json", "mermaid"]);
/** 这些动作在要加水印的账号上关掉 */
const BLOCKED_ACTIONS = ["copyAsSvg", "publishLink", "exportUrl", "embedImage", "embedSvg", "embedHtml", "embedIframe",
  "exportHtml", "exportXml", "exportVsdx"];

function blocked(label: string) {
  toast.error(`${label}需要开通无水印导出`, "现在可以在画布上方的「导出」里下载带水印的 PNG / SVG / PDF。");
}

function imageDataUrl(data: string, mime: string, base64Encoded?: boolean): string {
  if (data.startsWith("data:")) return data;
  return base64Encoded ? `data:${mime};base64,${data}` : `data:${mime};charset=utf-8,${encodeURIComponent(data)}`;
}

function svgText(data: string, base64Encoded?: boolean): string {
  if (data.startsWith("data:")) {
    const comma = data.indexOf(",");
    const head = data.slice(0, comma);
    const body = data.slice(comma + 1);
    if (/;base64/i.test(head)) return new TextDecoder().decode(Uint8Array.from(atob(body), (c) => c.charCodeAt(0)));
    return decodeURIComponent(body);
  }
  return base64Encoded ? new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0))) : data;
}

/** 在画布实例上装导出防护。可重复调用（装过的不再装）。 */
export async function guardCanvasExports(ui: GuardableUi | null | undefined, options: { onPdf?: () => void } = {}) {
  if (!ui || ui.__thesisExportGuard) return;
  ui.__thesisExportGuard = true;
  const policy = await exportPolicy();

  const originalSave = ui.saveData?.bind(ui);
  ui.saveData = (rawName, format, data, mime, base64Encoded, defaultMode) => {
    const kind = String(format || "").toLowerCase();
    // 没起标题的图，画布给的文件名只有扩展名（".png"）
    const filename = !rawName || rawName.startsWith(".") ? `未命名图${rawName || ""}` : rawName;
    void (async () => {
      try {
        // 每一份导出先领票：有无水印导出资格的这一下扣一次，原样交给画布自己存
        const ticket = await exportTicket(data, kind || "file");
        if (!ticket.watermark && originalSave) {
          originalSave(rawName, format, data, mime, base64Encoded, defaultMode);
          return;
        }
        if (SOURCE_FORMATS.has(kind)) {
          blocked("导出源文件");
          return;
        }
        if (kind === "pdf") {
          if (options.onPdf) options.onPdf();
          else blocked("导出 PDF");
          return;
        }
        if (kind === "svg" || kind === "xmlsvg" || String(mime).startsWith("image/svg")) {
          const svg = stampSvgText(svgText(data, base64Encoded), ticket.text);
          saveFile(filename.replace(/\.drawio(?=\.svg$)/i, ""), new Blob([svg], { type: "image/svg+xml" }), "image/svg+xml");
          return;
        }
        if (String(mime).startsWith("image/")) {
          // PNG 重新编码后原来嵌在文本块里的源图（"可编辑 PNG"）也一起去掉了
          const outMime = kind === "jpg" || kind === "jpeg" ? "image/jpeg" : kind === "webp" ? "image/webp" : "image/png";
          const stamped = await stampDataUrl(imageDataUrl(data, mime, base64Encoded), ticket.text, outMime);
          saveFile(filename.replace(/\.drawio(?=\.(png|jpe?g|webp)$)/i, ""), dataUrlToBlob(stamped), outMime);
          return;
        }
        blocked("这种格式的导出");
      } catch (error) {
        toast.error("导出失败", (error as Error).message);
      }
    })();
  };

  const originalClipboard = ui.writeImageToClipboard?.bind(ui);
  if (originalClipboard) {
    // 进剪贴板的一律按 PNG 盖（画布给的也是 PNG）
    ui.writeImageToClipboard = (dataUrl, w, h, mime, success, error) => {
      exportTicket(dataUrl, "png", "clipboard")
        .then(async (ticket) => {
          if (!ticket.watermark) return originalClipboard(dataUrl, w, h, mime, success, error);
          const stamped = await stampDataUrl(dataUrl, ticket.text, "image/png");
          return originalClipboard(stamped, w, h, "image/png", success, error);
        })
        .catch((reason) => error?.(reason));
    };
  }

  // 下面这些拿不到"一份文件"去领票：现在就要加水印的账号直接关掉 / 改走带水印的位图 PDF
  if (!policy.watermark) return;
  const actions = ui.actions?.get;
  if (actions) {
    for (const name of BLOCKED_ACTIONS) {
      const action = actions.call(ui.actions, name);
      if (action) action.funct = () => blocked(name.startsWith("copy") ? "复制为 SVG" : name.startsWith("embed") ? "嵌入代码" : name === "publishLink" || name === "exportUrl" ? "发布链接" : "导出源文件");
    }
    for (const name of ["print", "exportPdf"]) {
      const action = actions.call(ui.actions, name);
      if (action) action.funct = () => (options.onPdf ? options.onPdf() : blocked(name === "print" ? "打印" : "导出 PDF"));
    }
  }
}
