import { categoryMenuLayout, type CategoryMenuLayout } from "@/lib/catalogMenu";
import { TOOL_GROUP_FALLBACK, TOOL_GROUP_PRODUCTS, type ToolGroupId } from "@/lib/tones";
import type { Category, Product } from "@/types";

/** 工具总页（/tools）的展示分组：按客户要做的事分成“写 / 查 / 算 / 画 / 改”五类（2026-12-04 系统整理第②期“收拢”，用户定的
 *  “方案 2：只改工具页、不动一级菜单”）。
 *
 *  只是这一页怎么摆：顶栏一级目录、「全部功能」、页脚、代理接口里的分类照旧是产品目录（backend/commerce/product_catalog.py）的
 *  论文生成 / 论文工具 / 绘图工具 / 毕业设计 / 检测与降重 / 数据与实证，这里一个字都不改它们。
 *
 *  - products：功能 id → 归哪一类、类里的顺序；
 *  - 兜底：目录里新加的功能没写进这张表时，按它在目录里的分类落到一类（FALLBACK），不会从工具总页上消失；
 *    论文生成、毕业设计、客服这几类不是小工具，不进工具总页。
 *  - 绘图一类直接用目录里「绘图工具」那个分类的分组与底部入口（一键画图 + 新建图六大类、我的图、模板），和顶栏下拉一样。
 *  - 每类的点缀色和“功能归哪一类”的表在 lib/tones.ts（顶栏下拉、全部功能里的图标颜色也按它，同一个功能在哪儿都是同一个色）。 */
type ToolGroupDef = { id: ToolGroupId; name: string; verb: string; summary: string; products: string[] };

const TOOL_GROUPS: ToolGroupDef[] = [
  { id: "write", name: "写作", verb: "写", summary: "题目、大纲、答辩稿与答辩 PPT", products: TOOL_GROUP_PRODUCTS.write },
  { id: "find", name: "查询", verb: "查", summary: "查文献、查企业数据、查重复率", products: TOOL_GROUP_PRODUCTS.find },
  { id: "compute", name: "数据分析", verb: "算", summary: "问卷和数据表，算成规范的表和图", products: TOOL_GROUP_PRODUCTS.compute },
  { id: "draw", name: "绘图", verb: "画", summary: "论文里的图，画得规范", products: TOOL_GROUP_PRODUCTS.draw },
  { id: "revise", name: "修改", verb: "改", summary: "改写段落、降重，统一格式", products: TOOL_GROUP_PRODUCTS.revise },
];

/** 目录分类 → 没写进上表的新功能落到哪一类 */
const FALLBACK: Record<string, ToolGroupId> = TOOL_GROUP_FALLBACK;

/** 绘图那一类借用的目录分类（它的 menu_groups / menu_links，以及 lib/catalogMenu.ts 里按大类成行的那一组） */
const DRAW_CATEGORY = "diagram";

type ToolGroup = { key: ToolGroupId; category: Category; items: Product[]; layout: CategoryMenuLayout };

/** 把目录（已按代理开关去掉不能用的）排成五类；一项都没有的类不出现 */
export function toolGroups(categories: Category[], products: Product[]): ToolGroup[] {
  const placed = new Map<ToolGroupId, Product[]>(TOOL_GROUPS.map((group) => [group.id, []]));
  const known = new Map<string, ToolGroupId>();
  for (const group of TOOL_GROUPS) for (const id of group.products) known.set(id, group.id);
  const rank = (product: Product) => {
    const group = TOOL_GROUPS.find((item) => item.id === known.get(product.id));
    return group ? group.products.indexOf(product.id) : Number.MAX_SAFE_INTEGER;
  };
  for (const product of products) {
    const id = known.get(product.id) ?? FALLBACK[product.category];
    if (id) placed.get(id)!.push(product);
  }
  const drawCategory = categories.find((item) => item.id === DRAW_CATEGORY);
  return TOOL_GROUPS.flatMap((group) => {
    const items = [...placed.get(group.id)!].sort((a, b) => rank(a) - rank(b));
    if (!items.length) return [];
    // 绘图：借目录分类的 id 与分组（一键画图 + 新建图大类）；其余几类不分小组，一类一张列表，没开放的收成一行“即将上线”
    const base = group.id === "draw" && drawCategory ? drawCategory : { id: `tools:${group.id}`, in_menu: false };
    const category: Category = { ...base, name: group.name, summary: group.summary, verb: group.verb };
    // 借来的绘图分类：功能的 category 要对得上它，layout 才收得进来
    const members = items.map((product) => ({ ...product, category: category.id }));
    return [{ key: group.id, category, items: members, layout: categoryMenuLayout(category, members) }];
  });
}
