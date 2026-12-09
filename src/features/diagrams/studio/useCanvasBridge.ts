import { type RefObject, useCallback, useEffect, useRef } from "react";

import type { ExportFormat } from "@/features/diagrams/studio/ExportMenu";
import { BUSY } from "@/lib/busyCopy";

/** 画布（自托管 draw.io，跑在 iframe 里）发回来的消息（JSON 嵌入协议）。 */
export type CanvasMessage = { event?: string; xml?: string; data?: string; format?: string; message?: string };

/** 绘图工作台和画布 iframe 的 postMessage 往返：发消息、收消息分派、导出请求排队等回信。
 *  从 DiagramStudioPage 里原样搬出来（整理批 10）。
 *
 *  收消息的监听和原来一样只在挂载时登记一次（原来的依赖 post / tryInit / fitCanvas / tidyCanvasChrome 都不会变），
 *  所以 handlers 用的是挂载那一次渲染里的回调；要读最新值的回调自己走 ref。 */
export function useCanvasBridge(
  iframeRef: RefObject<HTMLIFrameElement | null>,
  xmlRef: RefObject<string>,
  handlers: {
    configure: () => void;
    init: () => void;
    load: () => void;
    autosave: (message: CanvasMessage) => void;
    save: (message: CanvasMessage) => void;
  },
) {
  const exportQueue = useRef<Array<(data: CanvasMessage) => void>>([]);

  const post = useCallback((message: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(JSON.stringify(message), "*");
  }, [iframeRef]);

  // ---- 嵌入协议 ----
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
        case "configure":
          handlers.configure();
          break;
        case "init":
          handlers.init();
          break;
        case "load":
          handlers.load();
          break;
        case "autosave":
          handlers.autosave(message);
          break;
        case "save":
          handlers.save(message);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在挂载时登记一次，见上面的说明
  }, [post]);

  const requestExport = useCallback((format: ExportFormat, extra: Record<string, unknown> = {}) => {
    return new Promise<CanvasMessage>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        const index = exportQueue.current.indexOf(handler);
        if (index >= 0) exportQueue.current.splice(index, 1);
        reject(new Error("画布导出超时"));
      }, 30000);
      const handler = (data: CanvasMessage) => {
        window.clearTimeout(timer);
        resolve(data);
      };
      exportQueue.current.push(handler);
      post({ action: "export", format, xml: xmlRef.current, spin: BUSY.exporting, background: "#ffffff", border: 12, ...extra });
    });
  }, [post, xmlRef]);

  return { post, requestExport };
}
