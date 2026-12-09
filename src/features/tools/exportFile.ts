import { toast } from "@/components/ui/toast";

export type ExportFile = { filename: string; mime: string; content: string };

/** 导出类格式（BibTeX / RIS）直接生成文件让浏览器保存，文件名和类型都听接口的。 */
export function downloadExport(file: ExportFile) {
  const blob = new Blob([file.content], { type: file.mime || "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.filename || "references.txt";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  toast.success(`已下载 ${link.download}`);
}
