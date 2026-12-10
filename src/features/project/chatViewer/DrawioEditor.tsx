import { useCallback, useEffect, useRef, useState } from "react";
import { Save } from "lucide-react";

import { api } from "@/lib/api";
import { BUSY } from "@/lib/busyCopy";
import { readLocale } from "@/lib/locale";
import { useTheme } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/infotip";
import { toast } from "@/components/ui/toast";
import { canvasUrl } from "@/features/diagrams/diagramApi";
import { guardCanvasExports, type GuardableUi } from "@/features/diagrams/canvasExportGuard";
import { CANVAS_FONTS, applyCanvasAccent, siteCanvasCss, type CanvasWindow } from "@/features/diagrams/canvasCss";
import { type Described, Loading, Notice, messageOf } from "@/features/project/chatViewer/shared";

/** 结构图 / SVG：放进内嵌画布改，存成新版本（.drawio + SVG + PNG）。
 *  rebuild：只有一张图的，先请后端认出框、线、字拆成图形（…/rebuild）再放进画布；拆不了、或者学生要原样加注，就按原图作底打开。 */
type CanvasMessage = { event?: string; xml?: string; data?: string; format?: string };
type Opened = { xml: string; from?: string; note?: string };
type Mode = "canvas" | "rebuilt" | "overlay";

export function DrawioEditor({ data, base, rebuild = false, onCancel, onSaved }: {
  data: Described; base: string; rebuild?: boolean; onCancel: () => void; onSaved: (version: number) => void;
}) {
  const { dark } = useTheme();
  const frame = useRef<HTMLIFrameElement>(null);
  const xmlRef = useRef<string>("");
  const exportQueue = useRef<Array<(message: CanvasMessage) => void>>([]);
  const [src] = useState(() => canvasUrl(dark, readLocale()));
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<Mode>(rebuild ? "rebuilt" : "canvas");
  const [note, setNote] = useState("");

  const post = useCallback((message: Record<string, unknown>) => {
    frame.current?.contentWindow?.postMessage(JSON.stringify(message), "*");
  }, []);

  const show = useCallback((reply: Opened) => {
    xmlRef.current = reply.xml;
    post({ action: "load", xml: reply.xml, autosave: 1, title: "", modified: "unsavedChanges" });
    setReady(true);
  }, [post]);

  /** 原图作底打开（在上面加框、加注）。 */
  const openOverlay = useCallback((why = "") => {
    setReady(false);
    setMode("overlay");
    setNote(why);
    return api.get<Opened>(`${base}/drawio?v=${data.version}`).then(show);
  }, [base, data.version, show]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || typeof event.data !== "string" || !event.data.startsWith("{")) return;
      let message: CanvasMessage;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.event === "configure") {
        try {
          // 和绘图工作台同一套外观；画布自带的导出也走水印（同源时拿得到实例；前端部署包里跨源拿不到，只靠服务端下载口）
          const win = frame.current?.contentWindow as CanvasWindow | null;
          applyCanvasAccent(win);
          win?.Draw?.loadPlugin?.((ui) => {
            applyCanvasAccent(win);
            void guardCanvasExports(ui as GuardableUi);
          });
        } catch {
          /* 跨源 */
        }
        post({
          action: "configure",
          config: {
            css: siteCanvasCss(dark),
            defaultFonts: CANVAS_FONTS,
            defaultVertexStyle: { fontFamily: "Microsoft YaHei", fontSize: 12 },
            defaultEdgeStyle: { fontFamily: "Microsoft YaHei", fontSize: 11 },
            presetColors: ["FFFFFF", "F5F5F5", "E6E6E6", "BFBFBF", "808080", "404040", "000000", "1F4E79", "DEEAF6"],
            simpleLabels: true,
          },
        });
      } else if (message.event === "init") {
        const opening = rebuild
          ? api
              .post<Opened>(`${base}/rebuild`, { v: data.version })
              .then((reply) => {
                setNote(reply.note || "");
                show(reply);
              })
              // 认不出框和线（照片、截图之类）：按原图作底打开，说一句
              .catch((reason) => openOverlay(messageOf(reason, "这张图认不出框和线，已按原图打开")))
          : api.get<Opened>(`${base}/drawio?v=${data.version}`).then(show);
        opening.catch((reason) => setError(messageOf(reason, "图没取回来")));
      } else if (message.event === "load") {
        try {
          const doc = frame.current?.contentDocument;     // 同源时藏掉和这里重复、或指向外部的菜单
          doc?.querySelectorAll<HTMLElement>(".geMenubar > .geItem").forEach((item) => {
            if (["文件", "帮助", "File", "Help", "檔案", "說明"].includes(item.textContent?.trim() || "")) item.style.display = "none";
          });
        } catch {
          /* 跨源 */
        }
      } else if ((message.event === "autosave" || message.event === "save") && message.xml) {
        xmlRef.current = message.xml;
      } else if (message.event === "export") {
        exportQueue.current.shift()?.(message);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 深浅色只在画布配置那一刻用
  }, [base, data.version, post, rebuild, show, openOverlay]);

  const exportAs = (format: string, extra: Record<string, unknown> = {}) =>
    new Promise<CanvasMessage>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("导出超时")), 30000);
      exportQueue.current.push((message) => {
        window.clearTimeout(timer);
        resolve(message);
      });
      post({ action: "export", format, xml: xmlRef.current, spin: BUSY.saving, background: "#ffffff", border: 10, ...extra });
    });

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const svg = await exportAs("xmlsvg");
      const png = await exportAs("png", { scale: 2 });
      const xml = svg.xml || xmlRef.current;
      const reply = await api.post<{ version: number }>(`${base}/drawio`, { v: data.version, xml, svg: svg.data || "", png: png.data || "" });
      onSaved(reply.version);
    } catch (reason) {
      toast.error("没存上", messageOf(reason, "稍后再试"));
    } finally {
      setSaving(false);
    }
  };

  const lead =
    note || (mode === "rebuilt" ? "已拆成框、线和字，改完点“存成新版本”" : mode === "overlay" ? "在原图上加框、加注，改完点“存成新版本”"
      : "在画布里改：改完点“存成新版本”，原图不动");
  if (error) return <Notice title="画布没打开" detail={error} />;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-1.5 text-caption text-muted-foreground">
        <span className="flex min-w-0 items-center gap-1">
          <span className="min-w-0 truncate" data-testid="drawio-lead">{lead}</span>
          {mode === "rebuilt" && (
            <InfoTip text="按图里的框、线、字拆开，每一块都能单独挪、改、删。认得不准的地方对照原图改一下再存；原图不动。" />
          )}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {mode === "rebuilt" && ready && (
            <Button size="sm" variant="ghost" onClick={() => void openOverlay().catch((reason) => setError(messageOf(reason, "图没取回来")))}
                    disabled={saving}>
              改用原图加注
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={onCancel} disabled={saving}>取消</Button>
          <Button size="sm" onClick={save} loading={saving} disabled={!ready}>
            <Save />
            存成新版本
          </Button>
        </span>
      </div>
      <div className="relative min-h-0 flex-1">
        <iframe ref={frame} title="画布" src={src} className="absolute inset-0 h-full w-full border-0 bg-white" />
        {!ready && <div className="pointer-events-none absolute inset-0 bg-background/80"><Loading label="正在打开画布" /></div>}
      </div>
    </div>
  );
}
