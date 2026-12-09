import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { renderAsync } from "docx-preview";

import { Button } from "@/components/ui/button";
import { readSession } from "@/lib/api";
import { BUSY } from "@/lib/busyCopy";
import { cn } from "@/lib/utils";

/** 在浏览器里直接把 Word 文件排出来（docx-preview）。
 *
 * 之前的预览是服务端 LibreOffice 转 PDF 再截成位图：慢、模糊，而且 LibreOffice 对
 * 带下划线的空格和制表位的画法和 Word 不一样，封面上的横线经常不见。docx-preview 按
 * OOXML 自己排版，分页、页边距、页眉页脚、下划线、制表位都照 Word 的规则来，字体用
 * 本机的宋体黑体，看到的就是 Word 里的样子。
 *
 * 看法有两种：
 * · 侧栏里按容器宽度整体缩放（A4 210mm 宽）。鼠标移上去是“取景框 + 查看窗”（2026-10-07 重做，用户：以前那个放大镜
 *   “太奇怪了，根本用不了”）：缩略页上框出一块，旁边弹出一块大窗按原大（100%）显示框里的字——和电商看商品大图一样。
 *   以前是跟着鼠标走的圆镜片：正好盖住要看的地方；倍率是缩略图的五六倍，只看得到几个字、一动就晃；镜片里的副本宽度写死
 *   794、和缩略页的版面对不上，看到的位置是偏的。现在查看窗不挡鼠标，副本和缩略页同一个版面宽度、同一套样式，位置一一对应；
 *   位置每帧更新一次（requestAnimationFrame），不走 React 重绘。手机（没有悬停）、两边都放不下、缩略页本来就接近原大时
 *   不弹查看窗，点一下照旧全屏看。
 * · 点一下打开全屏看图：整页放大到能读的尺寸，可缩放、翻页、滚动。 */

const RENDER_OPTIONS = {
  className: "docx",
  inWrapper: true,
  ignoreWidth: false,
  ignoreHeight: false,
  breakPages: true,
  renderHeaders: true,
  renderFooters: true,
  renderFootnotes: true,
  useBase64URL: true,
  ignoreLastRenderedPageBreak: false,
} as const;

const PAGE_GAP = 12;          // 页与页之间的空隙（index.css 里 section.docx 的下边距）
// 查看窗的倍率：尽量一眼看到整行（鼠标上下移就能一行行往下读，不用左右找），字不小于原大的八成（小四号约 13 像素，照样能读）；
// 窗子够宽就按原大
const PANE_ZOOM_MAX = 1;
const PANE_ZOOM_MIN = 0.8;
const PANE_MAX_W = 760;       // 查看窗最宽 / 最高（屏幕像素）
const PANE_MAX_H = 620;
const PANE_MIN_W = 300;       // 旁边放不下这么宽就不弹
const PANE_GAP = 14;          // 查看窗离预览的距离
const EDGE = 16;              // 离窗口边缘至少这么远
const MAGNIFY_BELOW = 0.9;    // 缩略页不到原大的九成才用查看窗；再大直接就能看清

async function fetchDocx(url: string, revision?: string, given?: string): Promise<Blob> {
  const token = given || readSession().token;
  const response = await fetch(`${url}${url.includes("?") ? "&" : "?"}rev=${encodeURIComponent(revision || "")}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new Error(`（${response.status}）`);
  return response.blob();
}

type Pane = { side: "left" | "right"; left: number; width: number; height: number; zoom: number };

/** 这台设备能不能“悬停”：有鼠标（或触控板）才有查看窗；手机、平板只有点一下全屏看，提示也不说“鼠标移上去” */
function canHover(): boolean {
  try {
    return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  } catch {
    return true;
  }
}

export function DocxPreview({ url, revision, className, label = "模板预览", token }: {
  url: string;
  revision?: string;
  className?: string;
  /** 用哪把令牌取文件（默认客户站的登录；后台页面传后台的令牌） */
  token?: string;
  /** 全屏查看时顶上的标题（默认“模板预览”：模板库在用；答辩稿工具页传“答辩稿预览”） */
  label?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const paneRoot = useRef<HTMLDivElement>(null);
  const paneContent = useRef<HTMLDivElement>(null);
  const pageBadge = useRef<HTMLSpanElement>(null);
  const blobRef = useRef<Blob | null>(null);
  const cloneHtml = useRef("");
  const raf = useRef(0);
  // 鼠标在屏幕上的位置（clientX / clientY）：答辩稿那种在可滚动框里的预览，滚动时鼠标没动、缩略页动了，按屏幕坐标重算才对得上
  const pointer = useRef<{ cx: number; cy: number } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [scale, setScale] = useState(1);
  const [pages, setPages] = useState(0);
  const [pane, setPane] = useState<Pane | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    setPane(null);
    (async () => {
      try {
        const blob = await fetchDocx(url, revision, token);
        if (cancelled || !host.current) return;
        blobRef.current = blob;
        host.current.innerHTML = "";
        await renderAsync(blob, host.current, undefined, RENDER_OPTIONS);
        if (cancelled) return;
        // 查看窗里放同一份排版结果的副本（连同 docx-preview 写进来的样式）：渲染完记一份，弹窗时放进去，之后只挪位置
        cloneHtml.current = host.current.innerHTML;
        setPages(host.current.querySelectorAll("section.docx").length);
        setState("ready");
      } catch (caught) {
        if (cancelled) return;
        setError((caught as Error).message);
        setState("error");
      }
    })();
    return () => { cancelled = true; };
  }, [url, revision, token]);

  // 按容器宽度缩放：A4 页宽 210mm ≈ 794px（96dpi），侧栏只有三百多像素
  useEffect(() => {
    const measure = () => {
      const width = box.current?.clientWidth || 0;
      const page = host.current?.querySelector("section.docx") as HTMLElement | null;
      const pageWidth = page?.offsetWidth || 794;
      setScale(!width ? 1 : Math.min(1, width / pageWidth));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [state, pages]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const pageHeight = (host.current?.querySelector("section.docx") as HTMLElement | null)?.offsetHeight || 1123;
  const totalHeight = pages ? (pageHeight + PAGE_GAP) * pages * scale : 0;
  const magnify = state === "ready" && scale < MAGNIFY_BELOW && canHover();

  // 查看窗放哪边：预览左边空得下就放左边（模板工作台的预览在右侧栏），否则右边；两边都放不下就不弹
  const placePane = (): Pane | null => {
    const rect = viewport.current?.getBoundingClientRect();
    if (!rect) return null;
    const leftRoom = rect.left - PANE_GAP - EDGE;
    const rightRoom = window.innerWidth - rect.right - PANE_GAP - EDGE;
    const height = Math.min(PANE_MAX_H, window.innerHeight - EDGE * 2);
    const docW = host.current?.offsetWidth || 794;
    // 宽度：放得下整行就刚好整行（原大到八成之间），放不下就按八成、看到一部分（取景框标着是哪一块）
    const sized = (room: number) => {
      const zoom = Math.min(PANE_ZOOM_MAX, Math.max(PANE_ZOOM_MIN, Math.min(PANE_MAX_W, room) / docW));
      return { width: Math.min(PANE_MAX_W, room, Math.ceil(docW * zoom)), zoom };
    };
    if (leftRoom >= PANE_MIN_W && leftRoom >= rightRoom) {
      const { width, zoom } = sized(leftRoom);
      return { side: "left", left: rect.left - PANE_GAP - width, width, height, zoom };
    }
    if (rightRoom >= PANE_MIN_W) {
      const { width, zoom } = sized(rightRoom);
      return { side: "right", left: rect.right + PANE_GAP, width, height, zoom };
    }
    return null;
  };

  // 鼠标位置 → 取景框（缩略页上）和查看窗里的那一块（原大）。直接改样式，不经过 React
  const paint = () => {
    raf.current = 0;
    const client = pointer.current;
    const content = host.current;
    const rect = viewport.current?.getBoundingClientRect();
    if (!client || !pane || !content || !rect) return;
    const at = { x: client.cx - rect.left, y: client.cy - rect.top };
    const docW = content.offsetWidth;               // 缩放前的版面宽：查看窗里的副本用同一个宽度，排版一模一样
    const docH = content.offsetHeight;
    const viewW = pane.width / pane.zoom;           // 查看窗里看得到的一块（原大坐标）
    const viewH = pane.height / pane.zoom;
    const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));
    const docX = clamp(at.x / scale - viewW / 2, Math.max(0, docW - viewW));
    const docY = clamp(at.y / scale - viewH / 2, Math.max(0, docH - viewH));
    if (frame.current) {
      const f = frame.current.style;
      f.width = `${Math.min(docW, viewW) * scale}px`;
      f.height = `${Math.min(docH, viewH) * scale}px`;
      f.transform = `translate(${docX * scale}px, ${docY * scale}px)`;
    }
    if (paneContent.current) {
      paneContent.current.style.transform = `translate(${-docX * pane.zoom}px, ${-docY * pane.zoom}px) scale(${pane.zoom})`;
    }
    if (pageBadge.current) {
      const page = Math.min(pages || 1, Math.floor((at.y / scale) / (pageHeight + PAGE_GAP)) + 1);
      pageBadge.current.textContent = `第 ${page} 页`;
    }
    if (paneRoot.current) {
      // 查看窗跟着鼠标上下走（中心对着鼠标），不出窗口
      const top = Math.max(EDGE, Math.min(window.innerHeight - pane.height - EDGE, client.cy - pane.height / 2));
      paneRoot.current.style.top = `${top}px`;
    }
  };

  const track = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!magnify || event.pointerType !== "mouse") return;
    pointer.current = { cx: event.clientX, cy: event.clientY };
    if (!pane) {
      const placed = placePane();
      if (placed) setPane(placed);
      return;
    }
    if (!raf.current) raf.current = requestAnimationFrame(paint);
  };

  // 查看窗一出来就把副本放进去、按当前鼠标位置画一次
  useEffect(() => {
    if (!pane || !paneContent.current) return;
    paneContent.current.innerHTML = cloneHtml.current;
    paint();
    // paint 读的是 ref 和当前这一帧的值，只在查看窗出现（或换位置）时补画一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pane]);

  // 查看窗开着时：外面的框滚动了重画一次；窗口大小变了重新定查看窗的位置
  useEffect(() => {
    if (!pane) return;
    const onScroll = () => {
      if (!raf.current) raf.current = requestAnimationFrame(paint);
    };
    const onResize = () => setPane(placePane());
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pane]);

  const leave = () => {
    pointer.current = null;
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    setPane(null);
  };

  return (
    <div ref={box} className={cn("relative", className)}>
      {state === "loading" && <p className="py-6 text-center text-xs text-muted-foreground">正在排版预览…</p>}
      {state === "error" && <p className="py-6 text-center text-xs text-muted-foreground">预览暂时打不开 {error}</p>}
      <div
        ref={viewport}
        className={cn("docx-preview-viewport relative overflow-hidden", state === "ready" && "cursor-zoom-in")}
        style={{ height: totalHeight || undefined }}
        onClick={() => {
          if (state !== "ready") return;
          leave();
          setOpen(true);
        }}
        onPointerEnter={track}
        onPointerMove={track}
        onPointerLeave={leave}
        // 查看窗本身就说明了怎么用：浏览器自带的悬停提示只在不弹查看窗时给，免得叠在查看窗上
        title={magnify ? undefined : "点一下全屏查看"}
      >
        {/* 文档内容不进界面翻译（data-no-convert）：那是客户自己的字，英文界面也原样显示 */}
        <div ref={host} data-no-convert className="origin-top-left" style={{ transform: `scale(${scale})`, width: `${100 / scale}%` }} />
        {/* 取景框：查看窗里显示的就是框住的这一块 */}
        {pane && (
          <div
            ref={frame}
            aria-hidden
            className="pointer-events-none absolute left-0 top-0 z-10 rounded-xs ring-[1.5px] ring-foreground/60 shadow-[0_0_0_9999px_rgba(0,0,0,0.10)]"
          />
        )}
      </div>
      {state === "ready" && (
        <p className="mt-1 text-right text-xs text-muted-foreground">
          {magnify ? `共 ${pages} 页 · 鼠标移上去看局部原大 · 点一下全屏查看` : `共 ${pages} 页 · 点一下全屏查看`}
        </p>
      )}
      {pane && createPortal(
        <div
          ref={paneRoot}
          aria-hidden
          className="pointer-events-none fixed z-[70] overflow-hidden rounded-xl border bg-white shadow-hero"
          style={{ left: pane.left, top: EDGE, width: pane.width, height: pane.height }}
        >
          {/* 同一套 docx-preview 样式（.docx-preview-viewport）、同一个版面宽度：和缩略页逐像素对得上 */}
          <div className="docx-preview-viewport">
            <div ref={paneContent} data-no-convert className="origin-top-left" style={{ width: host.current?.offsetWidth || 794 }} />
          </div>
          <span
            ref={pageBadge}
            className="absolute left-2.5 top-2.5 rounded-md bg-black/55 px-1.5 py-0.5 text-2xs leading-4 text-white tabular-nums"
          />
        </div>,
        document.body,
      )}
      {open && blobRef.current && <DocxLightbox blob={blobRef.current} pages={pages} label={label} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** 全屏看图：深色幕布，页面按窗口高度适配，可缩放、翻页、滚动；Esc 关闭。 */
function DocxLightbox({ blob, pages, label, onClose }: { blob: Blob; pages: number; label: string; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [page, setPage] = useState(1);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!host.current) return;
      host.current.innerHTML = "";
      await renderAsync(blob, host.current, undefined, RENDER_OPTIONS);
      if (cancelled) return;
      // 初始：整页高度贴合窗口
      const first = host.current.querySelector("section.docx") as HTMLElement | null;
      const available = (viewport.current?.clientHeight || window.innerHeight) - 24;
      if (first && first.offsetHeight > 0) setZoom(Math.min(1.6, Math.max(0.4, available / first.offsetHeight)));
      setReady(true);
    })();
    return () => { cancelled = true; };
  }, [blob]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "+" || event.key === "=") setZoom((z) => Math.min(3, z + 0.2));
      if (event.key === "-") setZoom((z) => Math.max(0.3, z - 0.2));
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const pageEl = () => host.current?.querySelector("section.docx") as HTMLElement | null;
  const pageStride = () => ((pageEl()?.offsetHeight || 1123) + PAGE_GAP) * zoom;
  const goTo = (n: number) => {
    const target = Math.max(1, Math.min(pages || 1, n));
    setPage(target);
    viewport.current?.scrollTo({ top: (target - 1) * pageStride(), behavior: "smooth" });
  };
  const fitWidth = () => {
    const width = (viewport.current?.clientWidth || window.innerWidth) - 48;
    const pw = pageEl()?.offsetWidth || 794;
    setZoom(Math.min(3, width / pw));
  };
  const fitHeight = () => {
    const height = (viewport.current?.clientHeight || window.innerHeight) - 24;
    const ph = pageEl()?.offsetHeight || 1123;
    setZoom(Math.min(3, height / ph));
  };

  return createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col bg-black/85 text-white backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={label}>
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-xs text-white/60">{ready ? `第 ${page} / ${pages || 1} 页 · ${Math.round(zoom * 100)}%` : BUSY.formatting}</span>
        <div className="ml-auto flex items-center gap-1">
          <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => goTo(page - 1)} disabled={page <= 1}>上一页</Button>
          <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => goTo(page + 1)} disabled={page >= (pages || 1)}>下一页</Button>
          <span className="mx-1 h-4 w-px bg-white/20" />
          <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => setZoom((z) => Math.max(0.3, z - 0.2))} aria-label="缩小">−</Button>
          <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => setZoom((z) => Math.min(3, z + 0.2))} aria-label="放大">＋</Button>
          <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={fitHeight}>整页</Button>
          <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={fitWidth}>适应宽度</Button>
          <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => setZoom(1)}>100%</Button>
          <span className="mx-1 h-4 w-px bg-white/20" />
          <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={onClose}>关闭 Esc</Button>
        </div>
      </div>
      <div
        ref={viewport}
        className="flex-1 overflow-auto px-6 pb-6"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
        onScroll={(event) => {
          const stride = pageStride();
          if (stride > 0) setPage(Math.max(1, Math.min(pages || 1, Math.round(event.currentTarget.scrollTop / stride) + 1)));
        }}
      >
        <div className="mx-auto w-fit">
          <div ref={host} data-no-convert className="docx-lightbox origin-top-left" style={{ transform: `scale(${zoom})`, width: 794, marginBottom: `${(zoom - 1) * ((pageEl()?.offsetHeight || 1123) + PAGE_GAP) * (pages || 1)}px` }} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
