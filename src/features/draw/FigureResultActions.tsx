import { ChevronDown, Download, PenTool } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { api } from "@/lib/api";
import { BUSY } from "@/lib/busyCopy";
import { blobToDataUrl } from "@/lib/download";
import { pngDataUrlToPdfBlob } from "@/lib/watermark";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/infotip";
import { MoreMenu, type MoreMenuItem } from "@/components/ui/more-menu";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { postForFile, safeFilename, saveFile } from "@/features/diagrams/diagramApi";

/** 统计图、分析框架图出图后的那一排动作（2026-11-29 统一方案）：下载 PNG、更多格式（SVG / PDF）、在画布里接着改。
 *
 * - 下载走各自的 …/export（和出图同一份请求体）：PNG 原图、SVG 矢量图由服务端出，出口中间件盖水印或扣一次无水印导出；
 *   PDF 和设计类图版、工程图一样，在浏览器里把导出的 PNG 包成单页。下载不计每日免费次数。
 * - 在画布里接着改走 …/to-canvas：整张图作为一张图片存进「我的图」并打开画布，能加框、加注、和别的图拼版；
 *   图里的字和数要改，回这里改了再送一次。本机排版、不问模型，不计次（和设计类图版送进画布同一口径）。
 *
 * ``body()`` 返回 null 表示数据没填好（调用方已经提示过）。 */
export function FigureResultActions({ base, body, title, disabled, editable }: {
  /** "/tools/science-charts" | "/tools/frameworks" */
  base: string;
  body: () => Record<string, unknown> | null;
  title: string;
  disabled?: boolean;
  /** 送进画布以后还能在画布里改数据、样式原位重画的（统计图，2026-12-06）：ⓘ 里换一句说明 */
  editable?: boolean;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState<"" | "png" | "svg" | "pdf" | "canvas">("");

  const download = async (format: "png" | "svg" | "pdf") => {
    const request = body();
    if (!request) return;
    setBusy(format);
    try {
      if (format === "pdf") {
        const { blob } = await postForFile(`${base}/export`, { ...request, format: "png" });
        saveFile(safeFilename(title, "pdf"), await pngDataUrlToPdfBlob(await blobToDataUrl(blob)), "application/pdf");
      } else {
        const { blob, filename } = await postForFile(`${base}/export`, { ...request, format });
        saveFile(filename || safeFilename(title, format), blob, blob.type);
      }
    } catch (error) {
      toast.error("没导出来", (error as Error).message);
    } finally {
      setBusy("");
    }
  };

  const toCanvas = async () => {
    const request = body();
    if (!request) return;
    setBusy("canvas");
    try {
      const doc = await api.post<{ id: string }>(`${base}/to-canvas`, { ...request, title });
      navigate(`/diagrams/${encodeURIComponent(doc.id)}`);
    } catch (error) {
      toast.error("没放进画布", (error as Error).message);
      setBusy("");
    }
  };

  const formats: MoreMenuItem[] = [
    { key: "svg", label: "SVG 矢量图", hint: "放大不糊", disabled: disabled || Boolean(busy), onSelect: () => void download("svg") },
    { key: "pdf", label: "PDF", disabled: disabled || Boolean(busy), onSelect: () => void download("pdf") },
  ];

  return (
    <>
      <Button size="sm" variant="outline" className="press" loading={busy === "png"} disabled={disabled || Boolean(busy)} onClick={() => void download("png")}>
        <Download />
        下载 PNG
      </Button>
      <MoreMenu items={formats} label="更多格式" align="start" className="h-8 w-auto gap-1 rounded-xl px-3 text-body-sm data-[popup-open]:bg-accent">
        {busy === "svg" || busy === "pdf" ? BUSY.exporting : "更多格式"}
        <ChevronDown className="size-3.5" />
      </MoreMenu>
      <span className="inline-flex items-center gap-1.5">
        <TextButton tone="default" loading={busy === "canvas"} disabled={disabled || (Boolean(busy) && busy !== "canvas")} onClick={() => void toCanvas()}>
          <PenTool />
          在画布里接着改
        </TextButton>
        <InfoTip text={editable
          ? "存进「我的图」并打开画布：能加框、加箭头和注释，和别的图拼在一起。在画布里点中这张图，左边出「数据 / 样式」，改数据、图名、轴名、配色、图型后原位重画，位置大小不变。送进画布、在画布里重画都不计次数。"
          : "整张图作为一张图片存进「我的图」并打开画布：能加框、加箭头和注释，和别的图拼在一起，导出 PNG / SVG / PDF。图里的字和数要改，回这里改好再送一次。送进画布不计次数。"} />
      </span>
    </>
  );
}
