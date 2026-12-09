/** 点缀色对照表（用户 2026-12-06：“小图标也可以加一点颜色有点区分度……不要破坏高级感，在一些有必要的地方加一点颜色”）。
 *
 *  色值在 index.css（--tint-*，亮 / 暗各一套），这里只管“什么东西用哪个色”。规矩：
 *  - 按类别 / 含义分配，同一类在全站同一个色，不按顺序彩虹轮换；
 *  - 只上小图标（前景色）和它身后的浅底小方块（components/ui/icon-chip.tsx），主按钮、正文、页面与大卡片底色不上色；
 *  - 一屏里点缀色只出现在少数几处：列表里每行都有图标时，图标前景上色即可，不必每行都垫浅底方块。
 *  Tailwind 只认写全的类名，所以下面每一格都是完整的字符串，别拼。 */

export type Tone = "blue" | "indigo" | "purple" | "pink" | "red" | "orange" | "yellow" | "green" | "teal" | "gray";

/** 图标前景色 */
export const TONE_TEXT: Record<Tone, string> = {
  blue: "text-tint-blue",
  indigo: "text-tint-indigo",
  purple: "text-tint-purple",
  pink: "text-tint-pink",
  red: "text-tint-red",
  orange: "text-tint-orange",
  yellow: "text-tint-yellow",
  green: "text-tint-green",
  teal: "text-tint-teal",
  gray: "text-tint-gray",
};

/** 浅底 + 前景（图标方块） */
export const TONE_CHIP: Record<Tone, string> = {
  blue: "bg-tint-blue-soft text-tint-blue",
  indigo: "bg-tint-indigo-soft text-tint-indigo",
  purple: "bg-tint-purple-soft text-tint-purple",
  pink: "bg-tint-pink-soft text-tint-pink",
  red: "bg-tint-red-soft text-tint-red",
  orange: "bg-tint-orange-soft text-tint-orange",
  yellow: "bg-tint-yellow-soft text-tint-yellow",
  green: "bg-tint-green-soft text-tint-green",
  teal: "bg-tint-teal-soft text-tint-teal",
  gray: "bg-tint-gray-soft text-tint-gray",
};

/** 实底 + 反色字：只给“标识”用（检测系统的字标 components/DetectMark.tsx），一块很小的品牌色；别的地方照旧用浅底 */
export const TONE_SOLID: Record<Tone, string> = {
  blue: "bg-tint-blue text-background",
  indigo: "bg-tint-indigo text-background",
  purple: "bg-tint-purple text-background",
  pink: "bg-tint-pink text-background",
  red: "bg-tint-red text-background",
  orange: "bg-tint-orange text-background",
  yellow: "bg-tint-yellow text-background",
  green: "bg-tint-green text-background",
  teal: "bg-tint-teal text-background",
  gray: "bg-tint-gray text-background",
};

/** 高级版的专属色：Pro 小标、上锁图标 */
export const PRO_TONE: Tone = "indigo";

// ── 工具分类（工具页五类、顶栏下拉、页脚、首页功能卡都按它） ─────────────────────────────

/** 工具总页的五类（features/tools/toolGroups.ts）各一个色 */
export type ToolGroupId = "write" | "find" | "compute" | "draw" | "revise";

export const TOOL_GROUP_TONE: Record<ToolGroupId, Tone> = {
  write: "blue",
  find: "teal",
  compute: "green",
  draw: "purple",
  revise: "orange",
};

/** 功能 id → 归哪一类（工具总页的分组也从这里取，见 features/tools/toolGroups.ts） */
export const TOOL_GROUP_PRODUCTS: Record<ToolGroupId, string[]> = {
  write: ["topic-generator", "outline-generator", "defense-speech", "ppt"],
  find: ["reference-search", "company-data", "similarity-check"],
  compute: ["questionnaire", "stats"],
  draw: ["figures", "science-charts", "frameworks", "diagram", "er-designer", "design-boards", "engineering-figures"],
  revise: ["paragraph-rewrite", "deduplicate", "reference-format", "format-templates"],
};

/** 目录分类 → 没写进上表的新功能落到哪一类 */
export const TOOL_GROUP_FALLBACK: Record<string, ToolGroupId> = {
  writing: "write",
  polish: "revise",
  evidence: "compute",
  diagram: "draw",
};

/** 不是小工具、但菜单里也有图标的几项 */
const PRODUCT_TONE_EXTRA: Record<string, Tone> = {
  "thesis-project": "blue",
  "capstone-dev": "pink",
  "sample-search": "teal",
  support: "gray",
};

export function toolGroupOf(productId: string, category = ""): ToolGroupId | null {
  for (const [group, ids] of Object.entries(TOOL_GROUP_PRODUCTS) as Array<[ToolGroupId, string[]]>) {
    if (ids.includes(productId)) return group;
  }
  return TOOL_GROUP_FALLBACK[category] ?? null;
}

/** 一个功能（或菜单里的一行）用哪个色：绘图那几行（draw:<大类>）一律绘图色 */
export function productTone(productId: string, category = ""): Tone {
  if (productId.startsWith("draw:")) return TOOL_GROUP_TONE.draw;
  if (PRODUCT_TONE_EXTRA[productId]) return PRODUCT_TONE_EXTRA[productId];
  const group = toolGroupOf(productId, category);
  return group ? TOOL_GROUP_TONE[group] : "gray";
}

// ── 文件类型（大家熟悉的约定：Word 蓝、Excel 绿、PPT 橙、PDF 红、图片紫、压缩包黄、代码 / 文本灰） ──────────

const FILE_TONE: Record<string, Tone> = {
  doc: "blue", docx: "blue", odt: "blue", rtf: "blue", wps: "blue",
  xls: "green", xlsx: "green", xlsm: "green", ods: "green", csv: "green", tsv: "green", sav: "green", dta: "green",
  ppt: "orange", pptx: "orange", pps: "orange", ppsx: "orange", pot: "orange", potx: "orange", odp: "orange", key: "orange",
  pdf: "red",
  png: "purple", jpg: "purple", jpeg: "purple", gif: "purple", webp: "purple", svg: "purple", bmp: "purple",
  tif: "purple", tiff: "purple", emf: "purple", wmf: "purple", eps: "purple", drawio: "purple",
  zip: "yellow", rar: "yellow", "7z": "yellow", tar: "yellow", gz: "yellow", tgz: "yellow",
};

/** 按文件名（或扩展名、MIME）认色；认不出的一律灰 */
export function fileTone(nameOrExt: string): Tone {
  const raw = (nameOrExt || "").toLowerCase().trim();
  if (raw.includes("/")) {
    if (raw.startsWith("image/")) return "purple";
    if (raw.includes("pdf")) return "red";
    if (raw.includes("spreadsheet") || raw.includes("excel") || raw.includes("csv")) return "green";
    if (raw.includes("presentation") || raw.includes("powerpoint")) return "orange";
    if (raw.includes("word")) return "blue";
  }
  const ext = raw.includes(".") ? raw.slice(raw.lastIndexOf(".") + 1) : raw;
  return FILE_TONE[ext] ?? "gray";
}

// ── 论文环节：按含义分组，和工具分类同一套（写的蓝、查的青、算的绿、改的橙） ─────────────────────
// 任务书与开题是前期文书（黄）、答辩稿与答辩 PPT 是答辩（粉），同组同色；环节名见 features/project/stageMeta.ts

const STAGE_TONE: Record<string, Tone> = {
  task_book: "yellow",
  proposal: "yellow",
  lit_review: "teal",
  questionnaire: "green",
  draft: "blue",
  revision: "orange",
  defense_speech: "pink",
  ppt: "pink",
};

export function stageTone(key: string): Tone {
  return STAGE_TONE[key] ?? "gray";
}

// ── 状态：进行中蓝、完成绿、失败红、待你处理黄（和 ui/badge、管理端 StatusBadge 同一套） ─────────────

export type StatusKind = "running" | "done" | "failed" | "waiting" | "idle";

export const STATUS_TONE: Record<StatusKind, Tone> = {
  running: "blue",
  done: "green",
  failed: "red",
  waiting: "yellow",
  idle: "gray",
};
