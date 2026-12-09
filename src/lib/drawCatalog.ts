import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";

/** 绘图工具的大类与图型总目录（2026-11-13）。
 *
 *  用户：“现在的整个绘图工具模块真的很混乱”。以前同一批东西在三处——绘图首页的「按类别找图」大卡片、顶栏「绘图工具」下拉、
 *  /draw 左栏——分组、顺序、叫法、图标各不一样（E-R 图一会儿独立一项、一会儿挂在 UML 下；UML 在左栏没有；「机械工程图」
 *  「机械传动方案」单独冒出来……）。现在照 draw.io 新建对话框、ProcessOn / 亿图新建页的做法：
 *
 *  - **大类只在这里写一次**（DRAW_CATEGORIES）：名字、顺序、一句话说明、归哪些功能；图标在 drawIcons.ts 按同一个 id 取。
 *    首页新建区、顶栏下拉的「新建图」一组（lib/catalogMenu.ts）、/draw 左栏和手机胶囊（DrawShell.tsx）、页标题与「返回」
 *    （lib/pageMap.ts）、后台绘图模板的分组都读它。后端 backend/draw_catalog.py 的 CATEGORIES 是同一份 id 与名字
 *    （test_draw_catalog 逐项对齐）。
 *  - **每一种具体的图**（柱状图、类图、时序图、SWOT、梁配筋图……）在后端总目录里（GET /tools/draw-catalog，useDrawCatalog）：
 *    归哪个大类、哪个小类、一句话说明、搜索词、点了去哪（直接落到能画它的工具并预选好）、缩略图。 */

export type DrawCategoryId = "charts" | "flow" | "frameworks" | "software" | "engineering" | "design";

export type DrawCategory = {
  id: DrawCategoryId;
  name: string;
  /** 下拉、左栏悬停时那一行短说明（≤14 字） */
  blurb: string;
  /** 归目录里哪些功能（backend/product_catalog.py 的 id）：全都没开放时这一类不摆 */
  products: string[];
  /** 这一类的页面标题旁 ⓘ 里的话 */
  intro: string;
};

export const DRAW_CATEGORIES: DrawCategory[] = [
  {
    id: "charts",
    name: "统计图",
    blurb: "贴数据出柱状、折线等图",
    products: ["science-charts"],
    intro: "有调查、实验、财务数据要画图就从这里挑：比较、趋势、构成、关系、分布、实证、医学诊断、理工曲线……点一种就进统计图工具并选好它，贴上数据（Excel 表格、一段带数字的话都行）就出图。每一个数都来自你给的数据，不编。",
  },
  {
    id: "flow",
    name: "流程与结构图",
    blurb: "流程、组织结构、技术路线",
    products: ["diagram"],
    intro: "流程图、泳道图、组织结构图、思维导图，以及技术路线图、研究假设图、AHP 层次结构、时间轴这类研究思路图。点一种，写一句要画什么（或贴一段说明、提纲），系统先自动出结构、排好版，再进画布接着改；也可以从空白画布或模板开始。",
  },
  {
    id: "frameworks",
    name: "分析框架图",
    blurb: "SWOT、PEST、鱼骨图等",
    products: ["frameworks"],
    intro: "写战略、环境、组织、问题与风险分析时用的规范框架：SWOT、TOWS、PEST、波特五力、BCG 矩阵、价值链、7S、PDCA、鱼骨图、风险矩阵。点一种就进框架图工具并选好它，粘一段正文就能先起草条目，数字（份额、概率等）要你自己填。",
  },
  {
    id: "software",
    name: "UML 与软件图",
    blurb: "UML、E-R 图、架构图",
    products: ["diagram", "er-designer"],
    intro: "做系统设计要的图：UML 2.5 的十四种（类图、用例图、时序图、活动图、状态机图……按标准记号画）、系统架构图、功能结构图、数据流图，以及 E-R 图。点一种，写一句要画什么（或贴一段需求、代码、表结构），系统先自动出结构、排好版，再进画布接着改；也可以从空白画布或模板开始。",
  },
  {
    id: "engineering",
    name: "工程与仿真图",
    blurb: "机械、电气、土木等按专业",
    products: ["engineering-figures", "figures"],
    intro: "工科各专业的参数化工程图，按专业分好：机械、电气与电子、自动化与控制、土木与建筑、交通与测绘、化工与环境、材料与能源、通用工程。填参数（或点示例）就按国标和行业画法真算、真画，参数没给够会说缺什么，不编结果。",
  },
  {
    id: "design",
    name: "设计类图版",
    blurb: "旅程图、画像卡、KANO",
    products: ["design-boards"],
    intro: "设计类课题的方法图版：用户旅程图、用户画像卡、调研图版、KANO 矩阵、竞品定位矩阵、双钻流程、服务蓝图。填你的调研内容出排版规范的图版，还没调研也能先出标着「待调研」的设计稿。",
  },
];

export const DRAW_CATEGORY = Object.fromEntries(DRAW_CATEGORIES.map((item) => [item.id, item])) as Record<DrawCategoryId, DrawCategory>;

export function isDrawCategory(value: string | null | undefined): value is DrawCategoryId {
  return Boolean(value) && DRAW_CATEGORIES.some((item) => item.id === value);
}

/** 一个大类的页面：首页的新建区按这一类摆 */
export function categoryPath(id: DrawCategoryId): string {
  return `/draw?cat=${id}`;
}

/** 首页新建区（全部图型、最近用过、搜索）的锚点 */
export const NEW_AREA_ID = "new";
export const NEW_AREA_PATH = `/draw#${NEW_AREA_ID}`;

/** 各工具页归哪个大类：左栏亮它、「返回」回到这一类的图型网格 */
export const TOOL_CATEGORY: Record<string, DrawCategoryId> = {
  "/draw/charts": "charts",
  "/draw/frameworks": "frameworks",
  "/draw/er": "software",
  "/draw/engineering": "engineering",
  "/draw/design-boards": "design",
};

/** 画布图型里归「流程与结构图」的那 18 种（id 同 DiagramKinds.tsx；后端 backend/diagram_kinds.py 的 KIND_PLACES 是同一份，
 *  test_draw_catalog 对齐）。「描述 → 生成」一步（/draw/generate）按它认图型在哪一类：别的画布图型都在「UML 与软件图」。 */
export const FLOW_KINDS: ReadonlySet<string> = new Set([
  "流程图", "泳道流程图", "BPMN图", "阶段流程图", "筛选流程图", "工艺流程图", "组织结构图", "思维导图", "AHP层次结构图",
  "金字塔图", "技术路线图", "研究假设图", "决策树", "时间轴", "循环图", "因果回路图", "矩阵图", "维恩图",
]);

/** 画布类的两个大类：图型卡、右上角「自动生成」都先到「描述 → 生成」一步 */
export type CanvasCategoryId = "flow" | "software";

/** /draw/generate 这一页算哪一类（左栏亮它、「返回」回它）：带了图型按图型，没带图型（从大类页右上角「自动生成」来）按 ?cat= */
export function generateCategory(params: URLSearchParams): CanvasCategoryId {
  const kind = params.get("kind");
  if (kind) return FLOW_KINDS.has(kind) ? "flow" : "software";
  return params.get("cat") === "flow" ? "flow" : "software";
}

/** 大类页右上角「自动生成」的去处：不带图型，在那一步里从这一类的图型里选 */
export function generatePath(category: CanvasCategoryId): string {
  return `/draw/generate?cat=${category}`;
}

/** 这一类开着没有：归它的功能全都没开放（后台设成未开放）才算关着 */
export function categoryOpen(category: DrawCategory, closed: Set<string>): boolean {
  return category.products.some((product) => !closed.has(product));
}

// ---------- 图型总目录（后端汇总） ----------

export type DrawItem = {
  /** 全目录唯一：chart:bar、kind:类图、fw:swot、eng:rc_beam、board:kano、er、mech:scheme */
  id: string;
  category: DrawCategoryId;
  /** 工程图的专业（mechanical / electrical……），别的类是空串 */
  major: string;
  /** 二级小类（比较、UML 行为图、混凝土结构配筋……） */
  sub: string;
  name: string;
  desc: string;
  /** 搜索用：英文名、别名、说明里提到的图名 */
  keywords: string;
  /** 点了去哪（站内地址，已带预选参数） */
  to: string;
  product: string;
  /** 示例图接口（统计图 / 框架图 / 工程图 / 设计图版 / 画布图型） */
  thumb: string;
  /** 画布图型的手绘小图标 id（DiagramKinds.tsx 的 KindGlyph）：示例图取不到时用 */
  glyph: string;
};

export type DrawCatalogCategory = {
  id: DrawCategoryId;
  name: string;
  products: string[];
  count: number;
  subs: string[];
  majors?: { id: string; name: string; count: number }[];
};

export type DrawCatalogData = {
  categories: DrawCatalogCategory[];
  items: DrawItem[];
  /** 画布图型 → 大类 / 小类 / 名字（模板按它归类） */
  kinds: Record<string, { category: DrawCategoryId; sub: string; name: string }>;
};

export const DRAW_CATALOG_QUERY = {
  queryKey: ["draw-catalog"],
  queryFn: () => api.get<DrawCatalogData>("/tools/draw-catalog"),
  staleTime: 30 * 60 * 1000,
} as const;

export function useDrawCatalog() {
  return useQuery(DRAW_CATALOG_QUERY);
}

/** 搜索：名字里有的排前面，其次小类 / 专业，再次搜索词和说明。不分大小写，空格隔开的几个词都要命中 */
export function searchDrawItems(items: DrawItem[], query: string, majorName: (id: string) => string = () => ""): DrawItem[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: { item: DrawItem; score: number; index: number }[] = [];
  items.forEach((item, index) => {
    const name = item.name.toLowerCase();
    const place = `${item.sub} ${majorName(item.major)} ${DRAW_CATEGORY[item.category]?.name ?? ""}`.toLowerCase();
    const rest = `${item.keywords} ${item.desc}`.toLowerCase();
    let score = 0;
    for (const word of words) {
      if (name.includes(word)) score += name.startsWith(word) ? 4 : 3;
      else if (place.includes(word)) score += 2;
      else if (rest.includes(word)) score += 1;
      else return;
    }
    scored.push({ item, score, index });
  });
  return scored.sort((a, b) => b.score - a.score || a.index - b.index).map((entry) => entry.item);
}

/** 预览：每个小类（工程图按专业）轮流取一种，凑够 n 种——让一行里看得出这一类有多宽，不只是第一个小类 */
export function sampleItems(items: DrawItem[], n: number): DrawItem[] {
  const buckets: DrawItem[][] = [];
  const index = new Map<string, number>();
  for (const item of items) {
    const key = item.category === "engineering" ? item.major : item.sub;
    if (!index.has(key)) {
      index.set(key, buckets.length);
      buckets.push([]);
    }
    buckets[index.get(key)!].push(item);
  }
  const out: DrawItem[] = [];
  for (let round = 0; out.length < n && buckets.some((bucket) => bucket.length > round); round += 1) {
    for (const bucket of buckets) {
      if (bucket[round] && out.length < n) out.push(bucket[round]);
    }
  }
  return out;
}

// ---------- 最近用过（这台设备记着，只是个顺手的东西，读写失败当没有） ----------

const RECENT_KEY = "draw:recent-kinds:v1";
const RECENT_MAX = 12;

export function readRecentKinds(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

export function rememberKind(id: string) {
  try {
    const next = [id, ...readRecentKinds().filter((item) => item !== id)].slice(0, RECENT_MAX);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // 私密窗口、禁用站点数据：不记就是了
  }
}
