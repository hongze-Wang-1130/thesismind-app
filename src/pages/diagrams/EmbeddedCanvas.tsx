import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

import { BUSY } from "@/lib/busyCopy";
import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/locale";
import { CANVAS_FONTS, applyCanvasAccent, siteCanvasCss, useSiteDark, type CanvasWindow } from "@/features/diagrams/canvasCss";
import { canvasUrl } from "@/features/diagrams/diagramApi";
import { stampIfNeeded } from "@/lib/watermark";
import { guardCanvasExports, type GuardableUi } from "@/features/diagrams/canvasExportGuard";

/** 嵌在工具页里的小画布：给一份 XML 就能看、能拖、能改字；父组件通过 ref 取回 XML、导出 PNG、换一张图。
 *  没有形状库和页脚（这类页面的图是系统排好的，客户只是微调），菜单栏只留 编辑 / 查看 / 排列。
 *  深浅色、字体、强调色和绘图工作台一套。 */

export type EmbeddedCanvasHandle = {
  /** 换一张图（会替换画布内容） */
  load: (xml: string) => void;
  /** 当前画布上的 XML（客户改过的） */
  getXml: () => string;
  /** 导出 PNG data URL；scale 1 = 屏幕像素。stamp=true 时按导出策略加水印（给客户下载用；缩略图不加） */
  exportPng: (scale?: number, options?: { stamp?: boolean }) => Promise<string>;
};

type CanvasMessage = { event?: string; xml?: string; data?: string };

const EMBED_CSS = [
  // 这类页面不需要形状库、页脚、格式面板之外的东西
  "body.geEditor .geSidebarContainer, body.geEditor .geFooterContainer, body.geEditor .geHsplit { display: none !important; }",
  "body.geEditor .geDiagramContainer { left: 0 !important; }",
  "body.geEditor .geMenubarContainer .geStatus { display: none !important; }",
].join(" ");

export const EmbeddedCanvas = forwardRef<EmbeddedCanvasHandle, {
  xml: string;
  className?: string;
  /** 客户改了画布（autosave）时通知父组件 */
  onChange?: (xml: string) => void;
}>(function EmbeddedCanvas({ xml, className, onChange }, ref) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const readyRef = useRef(false);
  const xmlRef = useRef(xml);
  const pendingXmlRef = useRef<string | null>(xml);
  const exportQueue = useRef<Array<(data: CanvasMessage) => void>>([]);
  const dark = useSiteDark();
  const { locale } = useLocale();
  // 嵌入画布不要纸页、网格、标尺：图就是图，加载后铺满可视区
  const [src] = useState(() => canvasUrl(dark, locale, { pv: "0", grid: "0", ruler: "0" }));
  const [loading, setLoading] = useState(true);

  const post = useCallback((message: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(JSON.stringify(message), "*");
  }, []);

  const loadXml = useCallback((next: string) => {
    xmlRef.current = next;
    if (!readyRef.current) {
      pendingXmlRef.current = next;
      return;
    }
    post({ action: "load", xml: next, autosave: 1, title: "", modified: "unsavedChanges" });
  }, [post]);

  // 父组件换了 xml（重新排版、隐藏属性、换表）就重载
  useEffect(() => {
    if (xml && xml !== xmlRef.current) loadXml(xml);
  }, [xml, loadXml]);

  const tidyMenus = useCallback(() => {
    let doc: Document | null | undefined;
    try {
      doc = iframeRef.current?.contentDocument;   // 跨源时是 null；个别浏览器直接抛错
    } catch {
      return;
    }
    if (!doc) return;
    const hidden = new Set(["文件", "帮助", "其它", "其他", "檔案", "說明", "File", "Help", "Extras"]);
    doc.querySelectorAll<HTMLElement>(".geMenubar > .geItem").forEach((item) => {
      if (hidden.has(item.textContent?.trim() || "")) item.style.display = "none";
    });
  }, []);

  type UiWindow = CanvasWindow & { __thesisUi?: { actions?: { get?: (name: string) => { funct?: () => void } | null | undefined }; setDarkMode?: (dark: boolean) => void } };
  const fit = useCallback(() => {
    const win = iframeRef.current?.contentWindow as UiWindow | null;
    try {
      // 没有纸页时 fitWindow 按内容铺满；再夹一下上限，两三个框的小图不要被放成海报
      win?.__thesisUi?.actions?.get?.("fitWindow")?.funct?.();
      const graph = (win as unknown as { __thesisUi?: { editor?: { graph?: { view?: { scale?: number }; zoomTo?: (s: number, c?: boolean) => void } } } })?.__thesisUi?.editor?.graph;
      if (graph?.view?.scale && graph.view.scale > 1.4 && graph.zoomTo) graph.zoomTo(1.4, true);
    } catch {
      /* 内置动作名变了就保持默认视图 */
    }
  }, []);

  const applyTheme = useCallback((isDark: boolean) => {
    const win = iframeRef.current?.contentWindow as CanvasWindow | null;
    let doc: Document | undefined;
    try {
      // 前端部署包里画布在平台域名下（跨源 iframe）：读 document 直接抛 SecurityError，整页会崩。
      // 读不到就只靠 configure 时带进去的样式（对账存疑 F2）
      doc = win?.document;
    } catch {
      return;
    }
    if (!win || !doc?.head) return;
    let style = doc.getElementById("thesis-site-theme") as HTMLStyleElement | null;
    if (!style) {
      style = doc.createElement("style");
      style.id = "thesis-site-theme";
      doc.head.appendChild(style);
    }
    style.textContent = siteCanvasCss(isDark) + " " + EMBED_CSS;
    try {
      const current = win.Editor?.isDarkMode?.();
      const ui = (win as UiWindow).__thesisUi;
      if (ui?.setDarkMode && current !== undefined && current !== isDark) ui.setDarkMode(isDark);
    } catch {
      /* 只换样式变量 */
    }
    applyCanvasAccent(win);
    window.setTimeout(tidyMenus, 200);
  }, [tidyMenus]);
  useEffect(() => {
    if (!loading) applyTheme(dark);
  }, [dark, loading, applyTheme]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      if (typeof event.data !== "string" || !event.data.startsWith("{")) return;
      let message: CanvasMessage;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      switch (message.event) {
        case "configure": {
          const win = iframeRef.current?.contentWindow as CanvasWindow | null;
          try {
            win?.Draw?.loadPlugin?.((ui) => {
              (win as UiWindow).__thesisUi = ui as UiWindow["__thesisUi"];
              applyCanvasAccent(win);
              // 快捷键复制为图片、打印这些画布自带的出口也走水印
              void guardCanvasExports(ui as GuardableUi);
            });
          } catch {
            /* 拿不到实例就只换样式 */
          }
          post({
            action: "configure",
            config: {
              css: siteCanvasCss(dark) + " " + EMBED_CSS,
              // draw.io 的字体菜单只列字符串项；对象形式（{fontFamily}）没带 fontUrl 会被当成网页字体而不显示
              defaultFonts: CANVAS_FONTS,
              defaultVertexStyle: { fontFamily: "Microsoft YaHei", fontSize: 12 },
              defaultEdgeStyle: { fontFamily: "Microsoft YaHei", fontSize: 11 },
              presetColors: ["FFFFFF", "F5F5F5", "E6E6E6", "BFBFBF", "808080", "404040", "000000"],
              simpleLabels: true,
            },
          });
          break;
        }
        case "init":
          readyRef.current = true;
          setLoading(false);
          if (pendingXmlRef.current !== null) {
            const next = pendingXmlRef.current;
            pendingXmlRef.current = null;
            loadXml(next);
          }
          break;
        case "load":
          window.setTimeout(fit, 80);
          window.setTimeout(tidyMenus, 100);
          break;
        case "autosave":
          if (message.xml) {
            xmlRef.current = message.xml;
            onChange?.(message.xml);
          }
          break;
        case "save":
          if (message.xml) {
            xmlRef.current = message.xml;
            onChange?.(message.xml);
          }
          break;
        case "export": {
          const resolve = exportQueue.current.shift();
          resolve?.(message);
          break;
        }
        default:
          break;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [post, loadXml, fit, tidyMenus, dark, onChange]);

  useImperativeHandle(ref, () => ({
    load: loadXml,
    getXml: () => xmlRef.current,
    exportPng: (scale = 2, options = {}) => new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        exportQueue.current = exportQueue.current.filter((item) => item !== handler);
        reject(new Error("画布导出超时"));
      }, 20000);
      const handler = (data: CanvasMessage) => {
        window.clearTimeout(timer);
        if (data.data && data.data.startsWith("data:image/png")) {
          if (options.stamp) stampIfNeeded(data.data).then(resolve, () => resolve(data.data!));
          else resolve(data.data);
        } else reject(new Error("画布没有返回图片"));
      };
      exportQueue.current.push(handler);
      post({ action: "export", format: "png", xml: xmlRef.current, spin: BUSY.exporting, background: "#ffffff", border: 16, scale });
    }),
  }), [loadXml, post]);

  return (
    <div className={cn("relative overflow-hidden rounded-xl border bg-muted", className)}>
      <iframe ref={iframeRef} src={src} title="画布" className="h-full w-full" />
      {loading && (
        <div className="canvas-loading absolute inset-0 grid place-items-center bg-muted text-xs text-muted-foreground">正在打开画布…</div>
      )}
    </div>
  );
});
