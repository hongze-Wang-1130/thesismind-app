import {
  Braces,
  ChartColumn,
  Database,
  FolderOpen,
  Grid2x2,
  LayoutTemplate,
  Ruler,
  Shapes,
  SquarePlus,
  WandSparkles,
  Workflow,
  type LucideIcon,
} from "lucide-react";

import type { DrawCategoryId } from "@/lib/drawCatalog";
import type { DrawPage } from "@/lib/toolMeta";

/** 绘图工具的图标，一个大类在哪儿都是同一个：/draw 左栏、手机胶囊、首页新建区每一类的标题、顶栏「绘图工具」下拉的
 *  「新建图」一组（components/CatalogMenuItems.tsx）都按大类 id 取这一份。 */
export const DRAW_CATEGORY_ICONS: Record<DrawCategoryId, LucideIcon> = {
  charts: ChartColumn,
  flow: Workflow,
  frameworks: Grid2x2,
  software: Braces,
  engineering: Ruler,
  design: LayoutTemplate,
};

/** 不是大类的几项：一键画图、全部图型（新建区）、我的图、模板；E-R 图工具页 */
export const DRAW_ICONS = {
  figures: WandSparkles,
  new: SquarePlus,
  er: Database,
  files: FolderOpen,
  templates: Shapes,
} satisfies Record<string, LucideIcon>;

export function drawPageIcon(page: DrawPage): LucideIcon {
  if (page.category) return DRAW_CATEGORY_ICONS[page.category];
  if (page.key === "files") return DRAW_ICONS.files;
  if (page.key === "templates") return DRAW_ICONS.templates;
  return DRAW_ICONS.figures;
}
