import { DRAW_CATEGORIES, TOOL_CATEGORY, categoryPath, generateCategory, isDrawCategory, type DrawCategoryId } from "@/lib/drawCatalog";

/** 有页面的小工具：地址 /tools/<编号> → 页面标题。工具页的标题、返回与面包屑（lib/pageMap.ts）说的名字都用这一份。
 *  画图类的不在这里：2026-10-07 起都收进绘图工具（/draw，见下面的 DRAW_PAGES）。 */
export const TOOL_TITLES: Record<string, string> = {
  topic: "题目生成",
  outline: "大纲生成",
  "reference-search": "文献检索",
  "reference-format": "文献格式统一",
  "company-data": "企业数据",
  questionnaire: "问卷数据分析",
  stats: "统计分析（SPSS 同款）",
  "defense-speech": "答辩稿",
  ppt: "答辩 PPT",
  "paragraph-rewrite": "段落改写",
  "similarity-check": "重复率与 AI 率检测",
  deduplicate: "降重 / 降 AI 率",
};

/** 绘图工具（/draw，pages/draw/DrawShell.tsx）里的每一页：名字、地址、归哪个功能（目录 backend/product_catalog.py 的 id）。
 *
 *  2026-10-07 收成一个工作台（左栏导航 + 右边当前页）；2026-11-13 用户又说“整个绘图工具模块真的很混乱”——左栏、首页、顶栏下拉
 *  三处各分各的组。现在左栏就是“新建图”的大类列表（照亿图 / ProcessOn 新建页：左边大类、右边这一类的图型），三处同一份大类
 *  （lib/drawCatalog.ts 的 DRAW_CATEGORIES）：
 *  - start：一键画图（/draw，首页：上面一键画图，下面新建区——全部图型、最近用过、搜索）；
 *  - category：六个大类（/draw?cat=<id>），这一类的图型网格，点一种直接进能画它的工具并预选好；
 *  - tool：各类图的专门工具页（统计图、分析框架图、E-R 图、设计类图版、工程与仿真图）。不进左栏：在左栏亮它所属的大类，
 *    「返回」回到那一类的图型网格；
 *  - mine：我的图、模板。
 *  名字只在这里和 drawCatalog.ts 写：左栏、手机胶囊、页标题、「返回」与面包屑（lib/pageMap.ts）都读它。 */
export type DrawPageKey =
  | "figures"
  | `cat:${DrawCategoryId}`
  | "charts"
  | "frameworks"
  | "er"
  | "generate"
  | "design-boards"
  | "engineering"
  | "files"
  | "templates";

export type DrawPage = {
  key: DrawPageKey;
  /** 左栏、胶囊、页标题上的名字 */
  title: string;
  /** 点了去哪（站内地址） */
  to: string;
  /** 归目录里哪个功能：开没开放、每日免费次数都按它（大类有几个功能，见 products） */
  product: string;
  /** 大类页：归它的几个功能，全都没开放这一类才算关着 */
  products?: string[];
  group: "start" | "category" | "tool" | "mine";
  /** 大类页、工具页归哪个大类（左栏亮它） */
  category?: DrawCategoryId;
};

const TOOL_PAGES: Array<Omit<DrawPage, "group" | "category">> = [
  { key: "charts", title: "统计图", to: "/draw/charts", product: "science-charts" },
  { key: "frameworks", title: "分析框架图", to: "/draw/frameworks", product: "frameworks" },
  { key: "er", title: "E-R 图", to: "/draw/er", product: "er-designer" },
  // 画布类图型卡、大类页右上角「自动生成」进来的「描述 → 生成」一步（?kind=<画布图型> 或 ?cat=<大类>，pages/draw/DrawGenerate.tsx）：
  // 带图型时页头写那种图型的名字（DrawShell.tsx）；归哪个大类按地址算（drawPageAt）
  { key: "generate", title: "自动生成", to: "/draw/generate", product: "diagram" },
  { key: "engineering", title: "工程与仿真图", to: "/draw/engineering", product: "engineering-figures" },
  { key: "design-boards", title: "设计类图版", to: "/draw/design-boards", product: "design-boards" },
];

export const DRAW_PAGES: DrawPage[] = [
  { key: "figures", title: "一键画图", to: "/draw", product: "figures", group: "start" },
  ...DRAW_CATEGORIES.map((category): DrawPage => ({
    key: `cat:${category.id}`,
    title: category.name,
    to: categoryPath(category.id),
    product: category.products[0],
    products: category.products,
    group: "category",
    category: category.id,
  })),
  ...TOOL_PAGES.map((page): DrawPage => ({ ...page, group: "tool", category: TOOL_CATEGORY[page.to] })),
  { key: "files", title: "我的图", to: "/draw/files", product: "diagram", group: "mine" },
  { key: "templates", title: "模板", to: "/draw/templates", product: "diagram", group: "mine" },
];

export const DRAW_PAGE = Object.fromEntries(DRAW_PAGES.map((page) => [page.key, page])) as Record<DrawPageKey, DrawPage>;

/** 绘图工具里的地址 → 是哪一页（左栏亮哪一项、页标题写什么）。不是绘图工具里认识的地址返回 null。
 *  /draw?cat=<大类> 是那一类的图型网格；/draw?example=mech（以前左栏的「机械工程图」，现在是工程图机械组里的一项）算一键画图；
 *  旧地址 /draw/templates?for=structure（以前左栏的「流程与结构图」）算大类「流程与结构图」（那一页会转过去）。 */
export function drawPageAt(pathname: string, search: string | URLSearchParams = ""): DrawPage | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  if (path === "/draw") {
    const cat = params.get("cat");
    return isDrawCategory(cat) ? DRAW_PAGE[`cat:${cat}`] : DRAW_PAGE.figures;
  }
  if (path === "/draw/templates" && params.get("for") === "structure") return DRAW_PAGE["cat:flow"];
  if (path === "/draw/generate") return { ...DRAW_PAGE.generate, category: generateCategory(params) };
  return DRAW_PAGES.find((item) => (item.group === "tool" || item.group === "mine") && item.to === path) ?? null;
}

/** 左栏、胶囊里该亮哪一项：工具页亮它所属的大类 */
export function drawNavKey(page: DrawPage | null): DrawPageKey | null {
  if (!page) return null;
  return page.group === "tool" && page.category ? `cat:${page.category}` : page.key;
}
