import { FileArchive, FileCode, FileImage, FileSpreadsheet, FileText, Presentation, type LucideIcon } from "lucide-react";

import { TONE_CHIP, TONE_TEXT, fileTone, type Tone } from "@/lib/tones";

/** 文件类型的图标与颜色（对话里的文件卡片、文件库、工作台、下载卡片同一份）：颜色按大家熟悉的约定（lib/tones.ts 的 fileTone），
 *  图标按大类：文档、表格、演示、图片、压缩包、代码。 */
const CODE = new Set(["py", "js", "ts", "tsx", "jsx", "java", "c", "cpp", "h", "cs", "go", "rs", "php", "sql", "json", "xml", "html", "css", "r", "m", "ipynb", "sh", "vue", "kt", "swift", "do", "sps", "yaml", "yml", "toml", "ini", "bat"]);

export function fileIcon(name: string): LucideIcon {
  const raw = (name || "").toLowerCase();
  const ext = raw.includes(".") ? raw.slice(raw.lastIndexOf(".") + 1) : raw;
  if (CODE.has(ext)) return FileCode;
  const tone: Tone = fileTone(raw);
  if (tone === "green") return FileSpreadsheet;
  if (tone === "orange") return Presentation;
  if (tone === "purple") return FileImage;
  if (tone === "yellow") return FileArchive;
  return FileText;
}

/** 图标方块（浅底 + 前景）的类名 */
export function fileChipClass(name: string): string {
  return TONE_CHIP[fileTone(name)];
}

/** 只给图标上前景色（行内的小图标） */
export function fileTextClass(name: string): string {
  return TONE_TEXT[fileTone(name)];
}
