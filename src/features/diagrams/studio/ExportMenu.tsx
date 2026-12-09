import { useState } from "react";

import { Button } from "@/components/ui/button";

/** 绘图工作台（pages/diagrams/DiagramStudioPage.tsx）的导出菜单。 */

export type ExportFormat = "png" | "xmlpng" | "svg" | "pdf";

type ExportChoice = ExportFormat | "drawio" | "jpg" | "vsdx";

export function ExportMenu({ onExport, disabled, watermarked }: { onExport: (format: ExportChoice) => void; disabled: boolean; watermarked: boolean }) {
  const [open, setOpen] = useState(false);
  const locked = "开通无水印导出后可用";
  const items: Array<[ExportChoice, string, string]> = watermarked ? [
    ["png", "PNG 图片（带水印）", "高清位图，开通无水印导出后去掉水印"],
    ["svg", "SVG 矢量图（带水印）", "无损缩放，Word 2016+ 可直接插入"],
    ["pdf", "PDF（带水印）", "打印或投稿"],
    ["jpg", "JPEG 图片（带水印）", "体积小，适合网页或幻灯片"],
    ["vsdx", "Visio（.vsdx）", locked],
    ["drawio", ".drawio 源文件", locked + "；图一直存在你的账号里，随时能接着改"],
  ] : [
    ["png", "PNG 图片", "放进文档用这个；可选分辨率、透明底、嵌入源文件"],
    ["svg", "SVG 矢量图", "无损缩放，Word 2016+ 可直接插入"],
    ["pdf", "PDF", "打印或投稿"],
    ["jpg", "JPEG 图片", "体积小，适合网页或幻灯片"],
    ["vsdx", "Visio（.vsdx）", "给用 Visio 的导师或合作者"],
    ["drawio", ".drawio 源文件", "以后还能接着改"],
  ];
  return (
    <div className="relative">
      <Button size="sm" variant="outline" disabled={disabled} onClick={() => setOpen((value) => !value)}>导出</Button>
      {open && (
        <>
          <button type="button" className="fixed inset-0 z-30 cursor-default" aria-label="关闭菜单" onClick={() => setOpen(false)} />
          <div className="glass-panel absolute right-0 z-50 mt-1 w-64 rounded-xl p-1 text-sm shadow-xl">
            {items.map(([format, label, hint]) => (
              <button
                key={format}
                type="button"
                className="block w-full rounded-lg px-3 py-2 text-left transition-colors hover:bg-accent"
                onClick={() => { setOpen(false); onExport(format); }}
              >
                <div className="font-medium">{label}</div>
                <div className="text-xs text-muted-foreground">{hint}</div>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ---------- 模板面板 ----------
