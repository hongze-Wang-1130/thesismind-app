import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus } from "lucide-react";

import { api } from "@/lib/api";
import { type Described, Loading, Notice, ZoomButton, messageOf, useBlobUrl } from "@/features/project/chatViewer/shared";

/** PDF：浏览器自带的看法；显示不了（多数手机）就逐页图 + 一层能选中复制的文字。 */
type PdfLayout = { pages: { w: number; h: number; spans: [number, number, number, number, string][] }[]; total: number; truncated: boolean };

export function PdfView({ data, base }: { data: Described; base: string }) {
  const native = typeof navigator !== "undefined" && navigator.pdfViewerEnabled === true;
  // 客户自己传的 PDF 看原件（data.raw），助手发的走预览口径
  if (native) return <NativePdf path={data.raw || `${base}/file?v=${data.version}&part=pdf`} title={data.name} />;
  return <PagedPdf data={data} base={base} />;
}

function NativePdf({ path, title }: { path: string; title: string }) {
  const { url, failed } = useBlobUrl(path);
  if (failed) return <Notice title="PDF 没取回来" detail={failed} />;
  if (!url) return <Loading label="正在打开 PDF" />;
  return <iframe title={title} src={`${url}#view=FitH`} className="h-full w-full border-0 bg-white" />;
}

function PagedPdf({ data, base }: { data: Described; base: string }) {
  const layout = useQuery({
    queryKey: ["chat-open-pdf", base, data.version],
    queryFn: () => api.get<PdfLayout>(`${base}/pdf?v=${data.version}`),
  });
  const [zoom, setZoom] = useState(1);
  const holder = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(Math.max(240, element.clientWidth - 32)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={holder} className="relative h-full overflow-auto bg-muted/40 px-4 py-4">
      {layout.isLoading && <Loading label="正在打开 PDF" />}
      {layout.isError && <Notice title="PDF 打不开" detail={messageOf(layout.error, "先下载到本机看。")} />}
      <div className="mx-auto flex flex-col items-center gap-3">
        {(layout.data?.pages ?? []).map((page, index) => (
          <PdfPage key={index} base={base} version={data.version} number={index + 1} page={page} width={width * zoom} />
        ))}
        {layout.data?.truncated && <p className="text-caption text-muted-foreground">只显示前 {layout.data.pages.length} 页，完整的请下载。</p>}
      </div>
      <div className="glass-menu sticky bottom-2 mx-auto mt-3 flex w-fit items-center gap-0.5 rounded-full p-1 shadow-sm">
        <ZoomButton label="缩小" onClick={() => setZoom((value) => Math.max(0.5, value / 1.2))}><Minus className="size-4" /></ZoomButton>
        <span className="w-12 text-center text-caption tabular-nums text-muted-foreground">{Math.round(zoom * 100)}%</span>
        <ZoomButton label="放大" onClick={() => setZoom((value) => Math.min(3, value * 1.2))}><Plus className="size-4" /></ZoomButton>
        {layout.data && <span className="px-2 text-caption text-muted-foreground">共 {layout.data.total} 页</span>}
      </div>
    </div>
  );
}

function PdfPage({ base, version, number, page, width }: {
  base: string; version: number; number: number; page: PdfLayout["pages"][number]; width: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(number <= 2);
  useEffect(() => {
    if (visible || !ref.current) return;
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setVisible(true), { rootMargin: "600px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [visible]);
  const { url } = useBlobUrl(visible ? `${base}/pdf/${number}.png?v=${version}` : null);
  const height = (width * page.h) / Math.max(1, page.w);
  return (
    <div ref={ref} className="relative bg-white shadow-sm" style={{ width, height }}>
      {url ? <img src={url} alt={`第 ${number} 页`} className="absolute inset-0 h-full w-full" draggable={false} /> : null}
      {/* 透明文字层：能选中、复制，和页面上的字对齐 */}
      <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${page.w} ${page.h}`} preserveAspectRatio="none">
        {page.spans.map(([x, y, w, h, text], index) => (
          <text key={index} x={x} y={y + h * 0.82} fontSize={h * 0.92} textLength={w} lengthAdjust="spacingAndGlyphs"
                fill="transparent" style={{ whiteSpace: "pre" }}>
            {text}
          </text>
        ))}
      </svg>
    </div>
  );
}
