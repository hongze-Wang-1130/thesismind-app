import {
  BookSearch,
  Building,
  Check,
  ChevronRight,
  ClipboardList,
  FilePenLine,
  Headset,
  LayoutGrid,
  LibraryBig,
  Lightbulb,
  ListOrdered,
  ListTree,
  MicVocal,
  PenLine,
  Presentation,
  Replace,
  ScanSearch,
  Sigma,
  SquareCode,
  SwatchBook,
  type LucideIcon,
} from "lucide-react";
import { Fragment } from "react";
import { Link } from "react-router-dom";

import { DRAW_CATEGORIES } from "@/lib/drawCatalog";
import { DRAW_CATEGORY_ICONS, DRAW_ICONS } from "@/lib/drawIcons";
import { DRAW_PAGE, DRAW_PAGES } from "@/lib/toolMeta";
import { TONE_TEXT, TOOL_GROUP_TONE, productTone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { IconChip } from "@/components/ui/icon-chip";
import { productEntry, type MenuLink, type Product } from "@/types";

/** 顶栏下拉、「全部功能」下拉和整页共用的那几样：功能图标、一行功能（图标 + 名字 + 下面一行灰色短说明）、组名、
 *  “即将上线”那一行、最底下的站内入口。摆法见 lib/catalogMenu.ts。
 *
 *  图标是 lucide 的细线条，放在浅底圆角小方块里，按工具分类上点缀色（写蓝、查青、算绿、画紫、改橙，lib/tones.ts；用户 12-06
 *  “小图标也可以加一点颜色有点区分度”），同一个功能在顶栏下拉、全部功能、工具页都是同一个色；绘图工具那几项和 /draw 左栏同一个图标（drawIcons.ts）。
 *  层次只靠字号、字重和灰度分（用户 10-10：“系统的风格是仿苹果的不要破坏了那种感觉和UI的完整性”）：不套卡片、不加粗边框。 */

const ICONS: Record<string, LucideIcon> = {
  "thesis-project": FilePenLine,
  "topic-generator": Lightbulb,
  "outline-generator": ListTree,
  "reference-search": BookSearch,
  "reference-format": ListOrdered,
  "format-templates": SwatchBook,
  "defense-speech": MicVocal,
  ppt: Presentation,
  "paragraph-rewrite": PenLine,
  "capstone-dev": SquareCode,
  "similarity-check": ScanSearch,
  deduplicate: Replace,
  questionnaire: ClipboardList,
  stats: Sigma,
  "company-data": Building,
  "sample-search": LibraryBig,
  support: Headset,
};
// 绘图工具（2026-11-13 起和 /draw 左栏、首页新建区同一份图标，lib/drawIcons.ts）：一键画图；「新建图」组里的
// 全部图型与六个大类（lib/catalogMenu.ts 拼出来的行，id 是 draw:<大类>）；各工具功能（全部工具页、页脚用到）按它所属的大类；
// 最底下的我的图、模板按地址认
ICONS.figures = DRAW_ICONS.figures;
ICONS["draw:new"] = DRAW_ICONS.new;
for (const category of DRAW_CATEGORIES) ICONS[`draw:${category.id}`] = DRAW_CATEGORY_ICONS[category.id];
for (const page of DRAW_PAGES) {
  if (page.group === "tool" && page.category && !ICONS[page.product]) ICONS[page.product] = page.key === "er" ? DRAW_ICONS.er : DRAW_CATEGORY_ICONS[page.category];
}
ICONS.diagram = DRAW_CATEGORY_ICONS.flow;
const LINK_ICONS: Record<string, LucideIcon> = { [DRAW_PAGE.files.to]: DRAW_ICONS.files, [DRAW_PAGE.templates.to]: DRAW_ICONS.templates };

export function productIcon(id: string): LucideIcon {
  return ICONS[id] ?? LayoutGrid;
}

const rowBase =
  "group/row flex w-full items-center gap-3 text-left outline-none transition-colors duration-150 motion-reduce:transition-none";
// 悬停、键盘移到这一行：整行一层极淡的底（前景色 4%–7%，浅色深色各自够看得出），说明跟着深一点（对比度在浅底上也够 4.5:1）
const rowInteractive =
  "hover:bg-foreground/[0.045] focus-visible:bg-foreground/[0.045] dark:hover:bg-foreground/[0.07] dark:focus-visible:bg-foreground/[0.07]";

export type RowVariant = "menu" | "lead" | "page";

/** 一行功能。menu：下拉里的一行；lead：绘图工具的「一键画图」，单独一行、大一号；page：手机整页里的一行（右边带 ›）。
 *  没开放的不做成链接（点得动却什么都不发生，比点不动更让人以为系统坏了），说明那一行写“即将上线”。 */
export function ProductRow({
  product,
  current = false,
  variant = "menu",
  menuItem = false,
  onNavigate,
}: {
  product: Product;
  current?: boolean;
  variant?: RowVariant;
  /** 在 role=menu 里：带 role=menuitem，键盘上下键在这些项之间走 */
  menuItem?: boolean;
  onNavigate?: () => void;
}) {
  const Icon = productIcon(product.id);
  const lead = variant === "lead";
  const page = variant === "page";
  const open = product.status !== "planned";
  // 整页里一行占满圆角列表的宽（悬停的底到边），下拉里一行自己是圆角
  const padding = lead ? "rounded-xl px-3 py-3" : page ? "px-4 py-3" : "rounded-xl px-3 py-2";
  // 没开放的那一行图标淡一档（颜色照旧是它那一类的色）
  const icon = (
    <IconChip icon={Icon} tone={productTone(product.id, product.category)} size={lead ? "lg" : "md"} strokeWidth={1.6} className={cn(!open && "opacity-55")} />
  );
  const text = (
    <span className="min-w-0 flex-1">
      <span
        className={cn(
          "block truncate",
          lead ? "text-body-lg font-semibold leading-6" : page ? "text-body-lg leading-6" : "text-sm leading-5",
          !lead && (current ? "font-semibold" : "font-medium"),
          open ? "text-foreground" : "text-foreground/75",
        )}
      >
        {product.name}
      </span>
      {open ? (
        <span
          className={cn(
            "mt-0.5 block truncate text-muted-foreground transition-colors duration-150",
            lead ? "text-body-sm leading-5" : "text-xs leading-4",
            "group-hover/row:text-foreground/70 group-focus-visible/row:text-foreground/70",
          )}
        >
          {product.blurb || product.summary}
        </span>
      ) : (
        // 没开放的：名字照常（略淡一档），下面一枚小小的“即将上线”标签，不是两行灰字。说明不给（目录里没开放的功能不带说明，代理防爬 10-06）
        <span className="mt-1 inline-flex rounded-full bg-foreground/[0.06] px-1.5 text-2xs leading-[18px] text-muted-foreground">
          即将上线
        </span>
      )}
    </span>
  );
  const trailing = current ? (
    <Check aria-hidden className="size-4 shrink-0 text-foreground" strokeWidth={2} />
  ) : page && open ? (
    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/60" />
  ) : lead ? (
    <ChevronRight
      aria-hidden
      className="size-4 shrink-0 text-muted-foreground/50 transition-transform duration-200 group-hover/row:translate-x-0.5 motion-reduce:transition-none"
    />
  ) : null;

  if (!open) {
    return (
      <div role={menuItem ? "menuitem" : undefined} aria-disabled className={cn(rowBase, padding, "cursor-default")}>
        {icon}
        {text}
      </div>
    );
  }
  return (
    <Link
      to={productEntry(product)}
      role={menuItem ? "menuitem" : undefined}
      aria-current={current ? "page" : undefined}
      onClick={onNavigate}
      // 当前页那一项：右边一个勾、名字加粗（macOS 菜单的做法），不另垫底——底色只留给悬停，两者分得开
      className={cn(rowBase, padding, rowInteractive)}
    >
      {icon}
      {text}
      {trailing}
    </Link>
  );
}

/** 组名：小号灰字，和下面那几行左边对齐 */
export function GroupLabel({ children, id, className }: { children: React.ReactNode; id?: string; className?: string }) {
  return (
    <p id={id} className={cn("px-3 pb-1 text-2xs font-medium tracking-wide text-muted-foreground", className)}>
      {children}
    </p>
  );
}

/** 没开放的收成一行小字：“即将上线：段落改写 · 毕设开发”。名字各自是一个点不动的菜单项（读屏照样读得到） */
export function SoonLine({ items, menuItem = false, className }: { items: Product[]; menuItem?: boolean; className?: string }) {
  if (!items.length) return null;
  return (
    <p className={cn("text-xs leading-5 text-muted-foreground", className)}>
      <span>即将上线</span>
      <span aria-hidden>：</span>
      {items.map((item, index) => (
        <Fragment key={item.id}>
          {index > 0 && <span aria-hidden className="px-1">·</span>}
          <span role={menuItem ? "menuitem" : undefined} aria-disabled={menuItem ? true : undefined} title="即将上线">
            {item.name}
          </span>
        </Fragment>
      ))}
    </p>
  );
}

/** 最底下一行的站内入口（绘图工具的「我的图」「模板」）：小一号、带图标，当前页那一个字重加一档 */
export function MenuLinks({
  links,
  currentKey = "",
  menuItem = false,
  onNavigate,
  className,
}: {
  links: MenuLink[];
  currentKey?: string;
  menuItem?: boolean;
  onNavigate?: () => void;
  className?: string;
}) {
  if (!links.length) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      {links.map((link) => {
        const Icon = LINK_ICONS[link.to] ?? LayoutGrid;
        // 我的图、模板都是绘图工具的入口：图标用绘图那一类的色
        const tone = LINK_ICONS[link.to] ? TONE_TEXT[TOOL_GROUP_TONE.draw] : "";
        const current = currentKey === `link:${link.to}`;
        return (
          <Link
            key={link.to}
            to={link.to}
            role={menuItem ? "menuitem" : undefined}
            aria-current={current ? "page" : undefined}
            onClick={onNavigate}
            className={cn(
              "group/link inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-body-sm outline-none transition-colors duration-150",
              "hover:bg-foreground/[0.045] focus-visible:bg-foreground/[0.045] dark:hover:bg-foreground/[0.07] dark:focus-visible:bg-foreground/[0.07]",
              current ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground focus-visible:text-foreground",
            )}
          >
            <Icon aria-hidden strokeWidth={1.6} className={cn("size-[15px] shrink-0", tone)} />
            {link.name}
          </Link>
        );
      })}
    </div>
  );
}
