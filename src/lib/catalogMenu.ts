import { DRAW_CATEGORIES, TOOL_CATEGORY, categoryPath, type DrawCategoryId } from "@/lib/drawCatalog";
import { productEntry, type Category, type MenuGroup, type MenuLink, type Product } from "@/types";

/** 一个分类的下拉怎么摆：顶栏下拉（components/CategoryNav.tsx）、窄屏「全部功能」下拉（CatalogMenu.tsx）和手机上的
 *  「全部功能」整页（pages/FeaturesPage.tsx）都按这一份排，分组、组名、顺序全来自目录（backend/product_catalog.py）。
 *
 *  2026-10-10 用户看着「论文工具」的下拉：“这个里面我怎么看着就感觉好乱呢”，又说“绘图工具里面也是”。照 Notion / 飞书 /
 *  Vercel / Stripe 的分组式下拉：
 *  - lead：lead 组里的功能（绘图工具的「一键画图」）单独一行、突出摆在最上面；
 *  - sections：其余各组按 menu_groups 的顺序，组内按目录顺序；没归组（或组名对不上）的开放功能排在最后一组、不带组名；
 *  - soon：没开放的不混在中间，收到最底下一行“即将上线：……”；
 *  - 一个分类里一项都没开放（检测与降重）时，没开放的照样一行一行列着（标“即将上线”、点不动），免得下拉里只剩一行小字；
 *  - links：最底下一行的站内入口（绘图工具的「我的图」「模板」），归属的功能关着时不摆。 */
export type MenuSection = { group: MenuGroup | null; items: Product[] };

export type CategoryMenuLayout = {
  lead: Product[];
  sections: MenuSection[];
  soon: Product[];
  links: MenuLink[];
  /** 项多（组多或开放的功能多）：顶栏下拉排两栏 */
  wide: boolean;
  /** 下拉里实际摆出来的每一行（lead + 各组；按大类成行的组是那几行）：认“当前页是哪一项”用 */
  rows: Product[];
};

export function isOpen(product: Product): boolean {
  return product.status !== "planned";
}

/** 菜单里的一行，不是一个功能（绘图工具「新建图」组里的全部图型、各个大类）：拼成功能的样子，ProductRow 照样画 */
function shortcutRow(category: Category, id: string, name: string, blurb: string, route: string, routes: string[] = []): Product {
  return {
    id, name, blurb, route, routes, category: category.id, featured: false, status: "live", billing: "none",
    summary: "", menu_group: "", daily_free_quota: null,
  };
}

/** 一组里不逐个列功能、按大类成行的（2026-11-13 用户嫌绘图工具三处入口各分各的组）：绘图工具的「新建图」——六个大类（12-05 去掉「全部图型」：和上面的一键画图点进去是同一页），
 *  名字、顺序、图标和 /draw 左栏、首页新建区同一份（lib/drawCatalog.ts）。归某一类的功能全都没开放，这一类不摆。
 *  工具页（/draw/charts……）算它所属的那一类，菜单里给那一类打勾。 */
const SHORTCUT_GROUPS: Record<string, Record<string, (category: Category, open: Product[]) => Product[]>> = {
  diagram: {
    new: (category, open) => {
      const openIds = new Set(open.map((product) => product.id));
      const toolsOf = (id: DrawCategoryId) => Object.entries(TOOL_CATEGORY).filter(([, value]) => value === id).map(([path]) => path);
      return [
        ...DRAW_CATEGORIES.filter((item) => item.products.some((product) => openIds.has(product))).map((item) =>
          shortcutRow(category, `draw:${item.id}`, item.name, item.blurb, categoryPath(item.id), toolsOf(item.id)),
        ),
      ];
    },
  },
};

export function categoryMenuLayout(category: Category, products: Product[]): CategoryMenuLayout {
  const layout = baseLayout(category, products);
  return { ...layout, rows: [...layout.lead, ...layout.sections.flatMap((section) => section.items)] };
}

function baseLayout(category: Category, products: Product[]): Omit<CategoryMenuLayout, "rows"> {
  const items = products.filter((product) => product.category === category.id);
  const open = items.filter(isOpen);
  const planned = items.filter((product) => !isOpen(product));
  const closedIds = new Set(planned.map((product) => product.id));
  const links = (category.menu_links ?? []).filter((link) => !link.product || !closedIds.has(link.product));
  if (!open.length) {
    return { lead: [], sections: planned.length ? [{ group: null, items: planned }] : [], soon: [], links, wide: false };
  }
  const groups = category.menu_groups ?? [];
  const known = new Set(groups.map((group) => group.id));
  const lead: Product[] = [];
  const sections: MenuSection[] = [];
  const shortcuts = SHORTCUT_GROUPS[category.id] ?? {};
  for (const group of groups) {
    const own = open.filter((product) => product.menu_group === group.id);
    const members = shortcuts[group.id] && own.length ? shortcuts[group.id](category, own) : own;
    if (!members.length) continue;
    if (group.lead) lead.push(...members);
    else sections.push({ group, items: members });
  }
  const loose = open.filter((product) => !product.menu_group || !known.has(product.menu_group));
  if (loose.length) sections.push({ group: null, items: loose });
  // 只有一组（绘图工具：一键画图 + 「新建图」一组）时排一栏：两栏是按组切的，一组切不开，右边会空着
  return { lead, sections, soon: planned, links, wide: sections.length >= 3 || (sections.length >= 2 && open.length >= 6) };
}

/** 两栏怎么分：按顺序切一刀（先读左栏再读右栏，顺序不乱），切在两栏一样高的地方；组名按大半行算 */
export function splitColumns(sections: MenuSection[]): [MenuSection[], MenuSection[]] {
  if (sections.length < 2) return [sections, []];
  const height = (list: MenuSection[]) => list.reduce((sum, section) => sum + section.items.length + (section.group?.name ? 0.6 : 0), 0);
  let best = 1;
  let bestGap = Number.POSITIVE_INFINITY;
  for (let cut = 1; cut < sections.length; cut += 1) {
    const gap = Math.abs(height(sections.slice(0, cut)) - height(sections.slice(cut)));
    if (gap < bestGap) {
      best = cut;
      bestGap = gap;
    }
  }
  return [sections.slice(0, best), sections.slice(best)];
}

/** 一个站内地址和当前页对得上几分：0 = 不是这里。带查询参数的地址（/draw/templates?for=structure）要参数也对上 */
function score(target: string, pathname: string, params: URLSearchParams, prefix: boolean): number {
  const [path, query = ""] = target.split("?");
  if (!path) return 0;
  const wanted = new URLSearchParams(query);
  const queryOk = Array.from(wanted.entries()).every(([key, value]) => params.get(key) === value);
  if (pathname === path && queryOk) return 3000 + target.length;
  if (!prefix) return 0;
  if (pathname === path) return 2000 + path.length;
  if (path !== "/" && pathname.startsWith(path + "/")) return 1000 + path.length;
  return 0;
}

/** 顶栏右边「我的论文」的地址（AppShell 的 MyThesesLink）。 */
export const MY_THESES = "/projects";

/** 当前页归不归右上角「我的论文」：/projects 和它下面的页（某一篇论文）都是；只有「论文生成」的菜单入口（entry，
 *  比如 /projects?new=1，或以后单独的新建页）那一页归「论文生成」。用户 10-10 把两者分开（“论文生成和我的文稿点进去内容是
 *  一样的”）以后，两边都会亮——顶栏左边的「论文生成」和右边的「我的论文」只亮一个。 */
export function ownedByMyTheses(products: Product[], pathname: string, search: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path !== MY_THESES && !path.startsWith(MY_THESES + "/")) return false;
  const params = new URLSearchParams(search);
  return !products.some((product) => product.entry && product.entry !== product.route && score(product.entry, path, params, false) > 0);
}

/** 当前页是菜单里的哪一项（「全部功能」和顶栏下拉里给它打个勾）：功能按 entry / route / routes 认，最底下的站内入口
 *  （我的图、模板）只认地址完全一样的。返回 "product:<id>" 或 "link:<地址>"，哪项都不是返回空串。 */
export function currentMenuKey(products: Product[], links: MenuLink[], pathname: string, search: string): string {
  const path = pathname.replace(/\/+$/, "") || "/";
  const params = new URLSearchParams(search);
  let best = "";
  let bestScore = 0;
  const consider = (key: string, value: number) => {
    if (value > bestScore) {
      best = key;
      bestScore = value;
    }
  };
  // 「我的论文」那几页不算目录里哪一项（不然「一键生成」会跟着打勾，见 ownedByMyTheses）
  if (ownedByMyTheses(products, path, search)) return "";
  for (const link of links) consider(`link:${link.to}`, score(link.to, path, params, false));
  for (const product of products) {
    if (!isOpen(product)) continue;
    for (const target of [productEntry(product), product.route, ...(product.routes ?? [])]) {
      consider(`product:${product.id}`, score(target, path, params, true));
    }
  }
  return best;
}
