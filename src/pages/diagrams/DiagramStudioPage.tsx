import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import { api } from "@/lib/api";
import { BUSY } from "@/lib/busyCopy";
import { fmtBJTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { confirmAction } from "@/lib/confirm";
import { BackLink } from "@/components/BackLink";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { useLocale } from "@/lib/locale";
import { exportPolicy, exportTicket, pngDataUrlToPdfBlob, stampDataUrl, stampSvgDataUrl } from "@/lib/watermark";
import { guardCanvasExports, type GuardableUi } from "@/features/diagrams/canvasExportGuard";
import { BLANK_KIND, DIAGRAM_KINDS, KIND_BY_ID, KindGlyph, KindPopover, type KindAction } from "@/features/diagrams/DiagramKinds";
import {
  EMPTY_XML,
  canvasUrl,
  dataUrlToBlob,
  safeFilename,
  saveFile,
  saveWithThumbnail,
  type DiagramDetail,
  type TemplateRow,
} from "@/features/diagrams/diagramApi";
import {
  PANEL_TAB_HEIGHT,
  type CanvasWindow,
  type CanvasUi,
  CANVAS_FONTS,
  useSiteDark,
  applyCanvasAccent,
  siteCanvasCss,
} from "@/features/diagrams/canvasCss";
import { type ExportFormat, ExportMenu } from "@/features/diagrams/studio/ExportMenu";
import { TemplatesPanel } from "@/features/diagrams/studio/TemplatesPanel";
import { AutoDrawPanel } from "@/features/diagrams/studio/AutoDrawPanel";
import { ImportPanel } from "@/features/diagrams/studio/ImportPanel";
import { HelpPanel } from "@/features/diagrams/studio/HelpPanel";
import { ChartPanel, chartCells, chartMetaOf, type ChartCell, type ChartGraph } from "@/features/diagrams/studio/ChartPanel";
import { SaveTemplateDialog } from "@/features/diagrams/studio/SaveTemplateDialog";
import { useCanvasBridge } from "@/features/diagrams/studio/useCanvasBridge";

/** 绘图工作台：左边是模板 / AI / 导入，中间是画布，顶上是标题、保存与导出。
 *
 * 画布是自托管的 draw.io，跑在 iframe 里，和这一页用 postMessage 说话（JSON 嵌入协议）。
 * 我们这边只做三件事：把 XML 送进去、把改动收回来存到账号里、按需要它导出图片。
 * 形状库、连线、撤销、对齐、Visio 导入、LaTeX 公式这些都是画布自带的，不再造一套。 */

/** 左栏页签：「形状」就是画布原生的形状库，其余是我们的面板，叠在同一位置。 */
/** 「统计图」只在画布里有统计图节点时才出现：点中那张图，改数据 / 样式原位重画。 */
type Panel = "shapes" | "templates" | "ai" | "import" | "help" | "chart";

export function DiagramStudioPage() {
  const { docId = "new" } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const isNew = docId === "new";
  const templateId = search.get("template") || "";

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const xmlRef = useRef<string>("");
  const readyRef = useRef(false);
  const initialXmlRef = useRef<string | null>(null);

  const [title, setTitle] = useState("未命名图");
  const [kind, setKind] = useState(() => {
    const wanted = search.get("kind") || "";
    return wanted && wanted !== BLANK_KIND && KIND_BY_ID[wanted] ? wanted : "";
  });
  const [currentId, setCurrentId] = useState(isNew ? "" : docId);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState("");
  const [panel, setPanel] = useState<Panel>((search.get("panel") as Panel) || "shapes");
  // 画布形状库那一栏在 iframe 里的位置与尺寸；我们的面板就叠在这块地方，随它拖宽窄一起变
  const [sidebarRect, setSidebarRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  // 画布自己的下拉菜单、对话框都画在 iframe 里，会被我们叠上去的面板压住一角；它们打开时面板让路
  const [canvasPopupOpen, setCanvasPopupOpen] = useState(false);
  const [canvasReady, setCanvasReady] = useState(false);
  const [templateDialog, setTemplateDialog] = useState(false);
  const [aiType, setAiType] = useState(() => (KIND_BY_ID[kind]?.ai ? kind : DIAGRAM_KINDS.find((k) => k.ai)!.id));

  const dark = useSiteDark();
  const { locale } = useLocale();
  const localeRef = useRef(locale);
  localeRef.current = locale;
  // 深浅色只决定画布的首帧；之后的切换在线做（setDarkMode），不重载、不丢图
  const initialDarkRef = useRef(dark);
  const [src, setSrc] = useState(() => canvasUrl(initialDarkRef.current, locale));
  const pendingInitRef = useRef(false);
  const uiRef = useRef<CanvasUi | null>(null);
  // 画布里的统计图：当前选中的那张（没选中是 null）和一共几张（0 张就不出「统计图」页签）
  const [chartCell, setChartCell] = useState<ChartCell | null>(null);
  const [chartCount, setChartCount] = useState(0);
  const chartGraph = useCallback((): ChartGraph | null => {
    const graph = uiRef.current?.editor?.graph as unknown as ChartGraph | undefined;
    return graph && typeof graph.getModel === "function" && typeof graph.getSelectionModel === "function" ? graph : null;
  }, []);
  /** 跟上画布此刻的选中：只选中了一张统计图就把它交给「统计图」面板，并把面板摆到眼前。 */
  const syncChart = useCallback(() => {
    try {
      const graph = chartGraph();
      if (!graph) return;
      const cell = (graph.getSelectionCount?.() ?? 1) === 1 ? graph.getSelectionCell() : null;
      const picked = chartMetaOf(cell) ? cell : null;
      setChartCell(picked);
      const count = chartCells(graph).length;
      setChartCount(count);
      if (picked) setPanel("chart");
      else if (!count) setPanel((now) => (now === "chart" ? "shapes" : now));   // 统计图删光了，页签收掉，回形状库
    } catch {
      /* 画布内部结构变了就当没有统计图，其余照常 */
    }
  }, [chartGraph]);

  // ---- 初始内容：已有的图 / 模板 / 空白 ----
  const existing = useQuery({
    queryKey: ["diagram", docId],
    queryFn: () => api.get<DiagramDetail>(`/diagrams/${encodeURIComponent(docId)}`),
    enabled: !isNew,
  });
  const template = useQuery({
    queryKey: ["diagram-template", templateId],
    queryFn: () => api.get<TemplateRow & { xml: string }>(`/diagrams/templates/${encodeURIComponent(templateId)}`),
    enabled: isNew && Boolean(templateId),
  });

  useEffect(() => {
    if (initialXmlRef.current !== null) return;
    if (!isNew) {
      if (existing.data) {
        initialXmlRef.current = existing.data.xml || EMPTY_XML;
        setTitle(existing.data.title);
        setKind(existing.data.kind);
      }
      return;
    }
    if (templateId) {
      if (template.data) {
        initialXmlRef.current = template.data.xml || EMPTY_XML;
        setTitle(template.data.title);
        setKind(template.data.category);
      }
      return;
    }
    initialXmlRef.current = EMPTY_XML;
  }, [isNew, templateId, existing.data, template.data]);

  // ---- 嵌入协议（和画布 iframe 的 postMessage 往返在 useCanvasBridge；这里只管每种消息怎么处理） ----
  const { post, requestExport } = useCanvasBridge(iframeRef, xmlRef, {
    configure: () => {
      // 画布此刻还没建界面。先登记一个插件回调，界面建好后它会把实例交给我们——
      // 之后切深浅色就能直接调 setDarkMode，而不是整个 iframe 重载。
      try {
        const win = iframeRef.current?.contentWindow as CanvasWindow | null;
        applyCanvasAccent(win);
        win?.Draw?.loadPlugin?.((ui) => {
          uiRef.current = ui;
          applyCanvasAccent(win);
          try {
            chartGraph()?.getSelectionModel().addListener("change", syncChart);
          } catch {
            /* 登记不上就没有「统计图」面板，画布照常用 */
          }
          // 画布自带的导出 / 复制为图片 / 打印也走水印（打印与 PDF 改走带水印的位图 PDF）
          void guardCanvasExports(ui as GuardableUi, { onPdf: () => pdfExportRef.current() });
        });
      } catch {
        /* 拿不到实例就退回"只换样式变量" */
      }
      post({
        action: "configure",
        config: {
          css: siteCanvasCss(initialDarkRef.current),
          // draw.io 的字体菜单只列字符串项；对象形式（{fontFamily}）没带 fontUrl 会被当成网页字体而不显示
          defaultFonts: CANVAS_FONTS,
          defaultVertexStyle: { fontFamily: "Microsoft YaHei", fontSize: 12 },
          defaultEdgeStyle: { fontFamily: "Microsoft YaHei", fontSize: 11 },
          // 论文插图是黑白打印的：默认配色收敛到深浅灰 + 一个强调色
          presetColors: ["FFFFFF", "F5F5F5", "E6E6E6", "BFBFBF", "808080", "404040", "000000", "1F4E79", "DEEAF6"],
          simpleLabels: true,
        },
      });
    },
    init: () => {
      readyRef.current = true;
      pendingInitRef.current = true;
      tryInit();
    },
    load: () => {
      // 画布把 XML 载入完成后再适应窗口；稍等一帧让它先把页面尺寸算出来
      window.setTimeout(fitCanvas, 60);
      window.setTimeout(tidyCanvasChrome, 80);
      window.setTimeout(syncChart, 120);
    },
    autosave: (message) => {
      if (message.xml) {
        xmlRef.current = message.xml;
        setDirty(true);
      }
    },
    save: (message) => {
      // 监听只在挂载时登记，直接调 save 会拿到挂载那次渲染的标题、图型、编号（新建的图按 Ctrl+S 每次都新建一张“未命名图”），
      // 所以经 saveRef 取最新的 save
      if (message.xml) xmlRef.current = message.xml;
      void saveRef.current?.(true);
    },
  });

  /** 藏掉画布菜单栏里和我们重复或指向外部的菜单：「文件」（导入 / 导出 / 打印）和「帮助」（外链）。
   *  按菜单文字找，不按位置——位置会随版本和语言变。中英两种文案都认。 */
  const tidyCanvasChrome = useCallback(() => {
    let doc: Document | null | undefined;
    try {
      doc = iframeRef.current?.contentDocument;   // 跨源（前端部署包）时是 null；个别浏览器直接抛错
    } catch {
      return;
    }
    if (!doc) return;
    const hidden = new Set(["文件", "帮助", "其它", "其他", "檔案", "說明", "File", "Help", "Extras"]);
    doc.querySelectorAll<HTMLElement>(".geMenubar > .geItem").forEach((item) => {
      if (hidden.has(item.textContent?.trim() || "")) item.style.display = "none";
    });
  }, []);

  /** 带着当前 XML 重载画布（tryInit 会把 xmlRef 灌回去，客户改到一半的图不丢）。 */
  function reloadCanvas(isDark: boolean) {
    readyRef.current = false;
    setCanvasReady(false);
    setSrc(`${canvasUrl(isDark, localeRef.current)}&reload=${Date.now()}`);
  }

  /** 让画布跟上站点此刻的主题：更新注入的样式变量，再让它自己切深浅色（不重载）。 */
  const applyCanvasTheme = useCallback((isDark: boolean) => {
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
    style.textContent = siteCanvasCss(isDark);
    const ui = uiRef.current;
    try {
      const current = win.Editor?.isDarkMode?.();
      if (ui && typeof ui.setDarkMode === "function" && current !== undefined && current !== isDark) {
        ui.setDarkMode(isDark);
      }
    } catch {
      /* 画布内部结构变了就只换样式变量，不影响使用 */
    }
    // setDarkMode 会把拖放目标色等常量重设回蓝，切完再刷一遍绿；菜单栏可能重建，重复项再藏一次
    applyCanvasAccent(win);
    window.setTimeout(tidyCanvasChrome, 200);
    // 兜底：画布真没切过去（拿不到实例、内部结构变了），就带着当前 XML 重载一次。
    // 宁可闪一下，也不能让外壳是深色、画布内部还是浅色那种"黑字看不清"。
    try {
      if (win.Editor?.isDarkMode && win.Editor.isDarkMode() !== isDark) reloadCanvas(isDark);
    } catch {
      /* 读不到就不重载 */
    }
  }, []);
  useEffect(() => {
    if (canvasReady) applyCanvasTheme(dark);
  }, [dark, canvasReady, applyCanvasTheme]);
  // 站点切了语言：draw.io 的界面语言只能在加载时定，带着手里的 XML 重载一次
  const mountedLocaleRef = useRef(locale);
  useEffect(() => {
    if (mountedLocaleRef.current === locale) return;
    mountedLocaleRef.current = locale;
    reloadCanvas(dark);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在语言变化时重载
  }, [locale]);

  const openPanel = useCallback((next: Panel) => {
    setPanel(next);
    if (next !== "shapes" && !sidebarRect) {
      const ui = uiRef.current;
      try {
        ui?.actions?.get?.("toggleShapes")?.funct?.();
      } catch {
        /* 展不开就算了 */
      }
    }
  }, [sidebarRect]);

  // 量画布形状库那一栏的位置：它能被拖宽、能被收起，所以隔一会儿量一次；变了才 setState
  useEffect(() => {
    if (!canvasReady) return;
    let last = "";
    const measure = () => {
      const doc = iframeRef.current?.contentDocument;
      const el = doc?.querySelector(".geSidebarContainer") as HTMLElement | null;
      if (!el || !doc?.defaultView) {
        if (last !== "none") { last = "none"; setSidebarRect(null); }
        return;
      }
      const rect = el.getBoundingClientRect();
      const style = doc.defaultView.getComputedStyle(el);
      const visible = style.display !== "none" && style.visibility !== "hidden" && rect.width > 60;
      const key = visible ? `${Math.round(rect.left)},${Math.round(rect.top)},${Math.round(rect.width)},${Math.round(rect.height)}` : "none";
      if (key === last) return;
      last = key;
      setSidebarRect(visible ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : null);
    };
    let lastPopup = false;
    const watchPopups = () => {
      const doc = iframeRef.current?.contentDocument;
      const open = !!doc && Array.from(doc.querySelectorAll<HTMLElement>(".mxPopupMenu, .geDialog, .geTransDialog, .geBackground"))
        .some((el) => el.offsetParent !== null && el.getBoundingClientRect().width > 0);
      if (open !== lastPopup) {
        lastPopup = open;
        setCanvasPopupOpen(open);
      }
    };
    measure();
    watchPopups();
    const timer = window.setInterval(measure, 400);
    const popupTimer = window.setInterval(watchPopups, 120);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(popupTimer);
    };
  }, [canvasReady, src]);

  /** 触发画布自带的动作（导出对话框、从本机导入…）。拿不到实例或没有这个动作就返回 false，调用方走兜底。 */
  const runCanvasAction = useCallback((name: string): boolean => {
    const ui = uiRef.current;
    try {
      const action = ui?.actions?.get?.(name);
      if (!action?.funct) return false;
      action.funct();
      return true;
    } catch {
      return false;
    }
  }, []);

  /** 一打开就是铺满的：有内容按内容适应窗口，空白图让整页填满视口。 */
  const fitCanvas = useCallback(() => {
    const ui = uiRef.current;
    const graph = ui?.editor?.graph;
    if (!ui?.actions?.get || !graph?.model?.getChildCount || !graph.getDefaultParent) return;
    try {
      const count = graph.model.getChildCount(graph.getDefaultParent());
      const action = ui.actions.get(count > 0 ? "fitWindow" : "fitPage");
      action?.funct?.();
    } catch {
      /* 内置动作名变了就保持画布默认视图 */
    }
  }, []);

  const loadIntoCanvas = useCallback((xml: string) => {
    xmlRef.current = xml;
    post({ action: "load", xml, autosave: 1, title: "", modified: "unsavedChanges" });
  }, [post]);

  // 画布 init 可能先于数据到达：两边都到齐才载入。切换深浅色会重载画布、再来一次 init，
  // 这时把手里最新的 XML 灌回去，客户改到一半的图不丢。
  const tryInit = useCallback(() => {
    if (!readyRef.current || !pendingInitRef.current || initialXmlRef.current === null) return;
    pendingInitRef.current = false;
    loadIntoCanvas(xmlRef.current || initialXmlRef.current);
    setCanvasReady(true);
  }, [loadIntoCanvas]);
  useEffect(() => { tryInit(); }, [tryInit, existing.data, template.data]);

  const thumbnail = useCallback(async () => {
    try {
      const reply = await requestExport("png", { scale: 0.5, border: 8 });
      const data = reply.data || "";
      return data.startsWith("data:image/png") && data.length < 900_000 ? data : "";
    } catch {
      return "";
    }
  }, [requestExport]);

  // ---- 保存 ----
  const save = useCallback(async (withThumbnail: boolean) => {
    if (!xmlRef.current || saving) return;
    setSaving(true);
    try {
      const thumb = withThumbnail ? await thumbnail() : "";
      const body: Record<string, unknown> = { title: title.trim() || "未命名图", kind, xml: xmlRef.current };
      if (thumb) body.thumbnail = thumb;
      // 大图带着缩略图超了上限（413）就不带缩略图再存一次：图要紧，缩略图服务端会补
      if (currentId) {
        await saveWithThumbnail((payload) => api.put(`/diagrams/${encodeURIComponent(currentId)}`, payload), body);
      } else {
        body.source = templateId ? "template" : search.get("panel") === "ai" ? "ai" : "manual";
        const created = await saveWithThumbnail((payload) => api.post<DiagramDetail>("/diagrams", payload), body);
        setCurrentId(created.id);
        navigate(`/diagrams/${encodeURIComponent(created.id)}`, { replace: true });
      }
      setDirty(false);
      setSavedAt(fmtBJTime(Date.now()));
      client.invalidateQueries({ queryKey: ["diagrams"] });
      post({ action: "status", message: "已保存", modified: false });
    } catch (error) {
      toast.error("保存失败", (error as Error).message);
    } finally {
      setSaving(false);
    }
  }, [saving, thumbnail, title, kind, currentId, templateId, search, navigate, client, post]);
  // 画布发来的 save（Ctrl+S）在挂载时登记的监听里，经这个 ref 拿最新的 save
  const saveRef = useRef(save);
  saveRef.current = save;

  // 改动后 20 秒自动存一次；关页前若还有没存的，浏览器会问一句
  useEffect(() => {
    if (!dirty) return;
    const timer = window.setTimeout(() => { void save(true); }, 20000);
    return () => window.clearTimeout(timer);
  }, [dirty, save]);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  // ---- 导出 ----
  const exporting = useRef(false);
  // 画布自带的打印 / 导出 PDF 改走这里（带水印的位图 PDF）；doExport 每次渲染都是新函数，用 ref 拿最新的
  const pdfExportRef = useRef<() => void>(() => undefined);
  const [watermarked, setWatermarked] = useState(true);
  useEffect(() => {
    let alive = true;
    void exportPolicy().then((policy) => { if (alive) setWatermarked(policy.watermark); });
    return () => { alive = false; };
  }, []);
  const doExport = async (format: ExportFormat | "drawio" | "jpg" | "vsdx" | "xmlpng") => {
    if (exporting.current) return;
    exporting.current = true;
    try {
      const policy = await exportPolicy();
      if (policy.watermark && (format === "drawio" || format === "vsdx")) {
        // 源文件拿去 draw.io / Visio 一开就是没水印的原图：开通无水印导出后才给（图在账号里一直能接着改）
        toast.error("导出源文件需要开通无水印导出", "图已存在你的账号里，随时可以回来接着改；现在可以导出带水印的 PNG / SVG / PDF。");
        return;
      }
      if (format === "drawio") {
        // 源文件盖不了水印：开了无水印导出的账号这一份扣一次（领票），扣不到就不给
        const ticket = await exportTicket(xmlRef.current, "drawio");
        if (ticket.watermark) {
          setWatermarked(true);
          toast.error("导出源文件需要开通无水印导出", "图已存在你的账号里，随时可以回来接着改；现在可以导出带水印的 PNG / SVG / PDF。");
          return;
        }
        saveFile(safeFilename(title, "drawio"), xmlRef.current, "application/xml");
        return;
      }
      // 优先用画布自己的导出对话框（分辨率、透明底、是否嵌源文件都能选），拿不到实例再走协议直出。
      // 画布的对话框最后经 saveData 下载：那里每一份都先领票（canvasExportGuard），有资格扣一次、没资格盖水印。
      const native: Record<string, string> = { png: "exportPng", xmlpng: "exportPng", svg: "exportSvg", pdf: "exportPdf", jpg: "exportJpg", vsdx: "exportVsdx" };
      const stampable = format === "png" || format === "jpg" || format === "xmlpng" || format === "svg" || format === "pdf";
      // 要盖水印：PNG / JPG / SVG 直接盖，PDF 是矢量盖不上，就先出 300 dpi 位图盖好再包成 PDF。.drawio / Visio 源文件在上面已经拦下。
      const exportStamped = async (text: string) => {
        if (format === "svg") {
          const reply = await requestExport("svg", { scale: 2 });
          const data = reply.data || "";
          if (!data.startsWith("data:")) throw new Error("画布没有返回图片");
          saveFile(safeFilename(title, "svg"), dataUrlToBlob(stampSvgDataUrl(data, text)), "image/svg+xml");
          return;
        }
        const reply = await requestExport("png", { scale: 3, border: 16 });
        if (!(reply.data || "").startsWith("data:image/")) throw new Error("画布没有返回图片");
        if (format === "jpg") {
          saveFile(safeFilename(title, "jpg"), dataUrlToBlob(await stampDataUrl(reply.data || "", text, "image/jpeg")), "image/jpeg");
          return;
        }
        const png = await stampDataUrl(reply.data || "", text);
        if (format === "pdf") {
          saveFile(safeFilename(title, "pdf"), await pngDataUrlToPdfBlob(png), "application/pdf");
          return;
        }
        saveFile(safeFilename(title, "png"), dataUrlToBlob(png), "image/png");
      };
      if (policy.watermark && stampable) {
        await exportStamped(policy.text);
        return;
      }
      if (native[format] && runCanvasAction(native[format])) return;
      if (format === "jpg" || format === "vsdx") {
        toast.error("当前画布不支持这个格式", "请改用 PNG 或 .drawio 源文件。");
        return;
      }
      const reply = await requestExport(format, format === "pdf" ? {} : { scale: 2 });
      const data = reply.data || "";
      if (!data.startsWith("data:")) throw new Error("画布没有返回图片");
      // 协议直出的这一份也先领票：有资格扣一次给原图，次数刚好用完就照样盖水印
      const ticket = await exportTicket(data, format);
      if (ticket.watermark) {
        setWatermarked(true);
        await exportStamped(ticket.text);
        return;
      }
      const ext = format === "svg" ? "svg" : format === "pdf" ? "pdf" : "png";
      saveFile(safeFilename(title, ext), dataUrlToBlob(data));
    } catch (error) {
      toast.error("导出失败", (error as Error).message);
    } finally {
      exporting.current = false;
    }
  };
  pdfExportRef.current = () => { void doExport("pdf"); };

  // ---- 载入模板 / AI 结果 / 导入文件 ----
  const replaceCanvas = async (xml: string, label: string) => {
    if (dirty && !(await confirmAction({ title: "替换当前的图？", description: "当前图还有没保存的改动，替换后会丢失。", confirmLabel: "替换", tone: "danger" }))) return;
    loadIntoCanvas(xml);
    setDirty(true);
    toast.success(`已载入${label}`);
  };
  const mergeIntoCanvas = (xml: string, label: string) => {
    post({ action: "merge", xml });
    setDirty(true);
    window.setTimeout(fitCanvas, 120);
    toast.success(`已把${label}并入当前图`, "新内容在画布左上角，拖到合适位置即可。");
  };

  // ---- 自动出图的边生成边显示 ----
  // 生成期间画布显示的是正在长出来的图（autosave 关掉，不会把半成品存进去）；原图先收在 previewBackupRef。
  const previewBackupRef = useRef<string | null>(null);
  const previewCanvas = useCallback((xml: string) => {
    if (previewBackupRef.current === null) previewBackupRef.current = xmlRef.current || initialXmlRef.current || EMPTY_XML;
    post({ action: "load", xml, autosave: 0, title: "", modified: "unsavedChanges" });
  }, [post]);
  /** 生成结束后：keep = 用生成的图替换；merge = 回到原图再把生成的并进去；discard = 回到原图 */
  const finishPreview = useCallback((mode: "keep" | "merge" | "discard", xml: string) => {
    const backup = previewBackupRef.current;
    previewBackupRef.current = null;
    if (mode === "keep") {
      loadIntoCanvas(xml);
      setDirty(true);
      return;
    }
    // 还没进过预览（第一张快照之前就失败、被停止、被服务端拦下）：画布上一直是原图，不用动。
    // 以前这里载入 backup ?? 空图，原图被一张空白图冲掉（对账 P1-23）
    if (backup !== null) loadIntoCanvas(backup);
    if (mode === "merge") {
      window.setTimeout(() => {
        post({ action: "merge", xml });
        setDirty(true);
        window.setTimeout(fitCanvas, 120);
      }, backup !== null ? 150 : 0);
    }
  }, [loadIntoCanvas, post, fitCanvas]);

  const importFile = async (file: File) => {
    const name = file.name.toLowerCase();
    if (name.endsWith(".vsdx") || name.endsWith(".vsd")) {
      toast.error("Visio 文件请在画布里导入", "画布顶部菜单 → 文件 → 导入 → 从设备，选择 .vsdx 即可，画布会把它转成可编辑的图。");
      return;
    }
    if (name.endsWith(".png") || name.endsWith(".svg")) {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      replaceCanvas(dataUrl, "图片里嵌的图");
      return;
    }
    const text = await file.text();
    if (!text.includes("<mxfile") && !text.includes("<mxGraphModel")) {
      toast.error("不是 draw.io 格式", "支持 .drawio / .xml，以及 draw.io 导出的带内容的 .png / .svg。");
      return;
    }
    replaceCanvas(text, file.name);
  };

  const loading = (!isNew && existing.isLoading) || (isNew && Boolean(templateId) && template.isLoading);
  const loadError = (!isNew && existing.error) || (isNew && template.error);

  return (
    <div className="flex h-[calc(100vh-3.5rem)] min-h-[560px] flex-col">
      {/* 顶栏 */}
      <div className="relative z-10 flex flex-wrap items-center gap-2 border-b bg-background/80 px-4 py-2 backdrop-blur">
        {/* 全站同一个「返回」的工具条版本：上一层是绘图工具的「我的图」（/draw/files）——从那里点进来的退回去（滚动位置还在），
            从一键画图、各类图送进来的或直接打开的都跳到我的图（图就存在那里） */}
        <BackLink compact />
        <Input
          value={title}
          onChange={(event) => { setTitle(event.target.value); setDirty(true); }}
          className="h-8 w-56 text-sm font-medium"
          placeholder="给这张图起个名"
        />
        <KindPopover
          value={kind}
          title="这张图是什么类型"
          onPick={(picked) => {
            if (picked.id === BLANK_KIND) {
              // 空白画布：不设图型，回到形状库直接画
              setKind("");
              setDirty(true);
              openPanel("shapes");
              return;
            }
            // 选了类型就把"下一步"摆到眼前：自动出图面板预选这个类型，描述一句就能出结构
            setKind(picked.id);
            setAiType(picked.id);
            setDirty(true);
            openPanel("ai");
            toast.success(`已选「${picked.name}」`, "在左侧描述内容即可自动出结构；也可以直接在画布上画。");
          }}
          onAction={(action: KindAction) => openPanel(action === "template" ? "templates" : "import")}
          trigger={(
            <button type="button" className="flex h-8 items-center gap-1.5 rounded-md border px-2 text-sm transition-colors hover:bg-accent" title="选择图型">
              {kind ? <KindGlyph id={kind} hue={KIND_BY_ID[kind]?.hue ?? 200} className="kind-glyph-sm" /> : null}
              <span className={cn(!kind && "text-muted-foreground")}>{kind || "图型"}</span>
              <span className="text-xs text-muted-foreground">▾</span>
            </button>
          )}
        />
        <span className="text-xs text-muted-foreground">
          {saving ? BUSY.saving : dirty ? "有未保存的改动" : savedAt ? `已保存 ${savedAt}` : ""}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <ExportMenu onExport={doExport} disabled={!canvasReady} watermarked={watermarked} />
          <Button size="sm" variant="outline" disabled={!canvasReady} onClick={() => setTemplateDialog(true)}>存为模板</Button>
          <Button size="sm" disabled={!canvasReady || saving} onClick={() => void save(true)}>保存</Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* 画布；我们的面板叠在它的形状库那一栏上，看起来是同一个左栏 */}
        <div className="relative min-w-0 flex-1 bg-white">
          {canvasReady && sidebarRect && !loadError && (
            <div
              className={cn(
                "absolute z-20 flex flex-col overflow-hidden bg-muted transition-opacity duration-150",
                canvasPopupOpen && "pointer-events-none opacity-0",
              )}
              style={{
                left: sidebarRect.left,
                top: sidebarRect.top,
                width: sidebarRect.width,
                height: panel === "shapes" ? PANEL_TAB_HEIGHT : sidebarRect.height,
              }}
            >
              <div className="flex shrink-0 items-stretch border-b text-xs" style={{ height: PANEL_TAB_HEIGHT }}>
                {([["shapes", "形状"], ...(chartCount > 0 ? [["chart", "统计图"] as const] : []), ["templates", "模板"], ["ai", "自动出图"], ["import", "导入"], ["help", "帮助"]] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    data-studio-tab={key}
                    className={cn(
                      "flex-1 whitespace-nowrap px-1 transition-colors",
                      panel === key ? "border-b-2 border-foreground font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                    onClick={() => setPanel(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {panel !== "shapes" && (
                <div className="min-h-0 flex-1 overflow-y-auto border-r p-3">
                  {panel === "templates" && <TemplatesPanel onReplace={replaceCanvas} onMerge={mergeIntoCanvas} />}
                  {panel === "ai" && (
                    <AutoDrawPanel
                      type={aiType}
                      onType={setAiType}
                      onKind={setKind}
                      onPreview={previewCanvas}
                      onFinish={finishPreview}
                      hasContent={() => !!(xmlRef.current && xmlRef.current !== EMPTY_XML && /vertex="1"/.test(xmlRef.current))}
                      currentXml={() => xmlRef.current}
                    />
                  )}
                  {panel === "import" && <ImportPanel onFile={importFile} onMerge={mergeIntoCanvas} onNativeImport={() => runCanvasAction("import")} />}
                  {panel === "help" && <HelpPanel />}
                  {panel === "chart" && (
                    <ChartPanel
                      graph={chartGraph()}
                      cell={chartCell}
                      onPick={(cell) => {
                        const graph = chartGraph();
                        graph?.setSelectionCell?.(cell);
                        graph?.scrollCellToVisible?.(cell);
                      }}
                      onChanged={() => setDirty(true)}
                    />
                  )}
                </div>
              )}
            </div>
          )}
          {loadError ? (
            <div className="grid h-full place-items-center text-sm text-destructive">{(loadError as Error).message}</div>
          ) : (
            <iframe
              ref={iframeRef}
              title="画布"
              src={src}
              className="h-full w-full border-0"
              allow="clipboard-read; clipboard-write"
            />
          )}
          {(loading || !canvasReady) && !loadError && (
            // 不透明：把画布自带的那屏英文启动页盖住，用站点自己的加载样式
            <div className="absolute inset-0 grid place-items-center bg-background">
              <div className="canvas-loading flex flex-col items-center gap-3 text-sm text-muted-foreground">
                <KindGlyph id={kind || "流程图"} hue={200} className="canvas-loading-glyph" />
                <span>正在打开画布…</span>
              </div>
            </div>
          )}
        </div>
      </div>

      <SaveTemplateDialog
        open={templateDialog}
        onOpenChange={setTemplateDialog}
        title={title}
        kind={kind}
        getXml={() => xmlRef.current}
        getThumbnail={thumbnail}
      />
    </div>
  );
}

// ---------- 导出菜单 ----------
