import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { GroupLabel, MenuLinks, ProductRow, SoonLine } from "@/components/CatalogMenuItems";
import { api } from "@/lib/api";
import { useVisibleProducts } from "@/lib/partnerHidden";
import { categoryMenuLayout, currentMenuKey, ownedByMyTheses, splitColumns, type MenuSection } from "@/lib/catalogMenu";
import { SEGMENT_HOLDER, SEGMENT_TRACK, findSegment, segmentItemClass, segmentThumbClass } from "@/lib/segmented";
import { usePillDrag } from "@/lib/usePillDrag";
import { cn } from "@/lib/utils";
import { productEntry, type Catalog, type Category, type Product } from "@/types";

/** 顶栏：每个一级分类一个下拉。没有「首页」这一项——点左上角的标识和名字回首页（用户 10-16：“点左边的名字就是到首页，
 *  一般的大厂也是这样的”，苹果、京东、淘宝的顶栏都这么放）；在首页时没有哪个分类是当前项，胶囊不出现。
 *
 * 以前一级分类全收在「全部功能」一个按钮里，客户要点两层才看得到"答辩""查重"这些
 * 词。现在一级分类直接摆在顶栏上，鼠标放上去（或点一下）就展开二级功能——和苹果
 * 官网的顶栏一样：一级是产品线，二级才是具体的东西。目录仍来自服务端，这里只画：
 * 一级有哪几个、叫什么都在 backend/product_catalog.py 的 CATEGORIES（2026-10-10 起是论文生成、论文工具、绘图工具、
 * 毕业设计、检测与降重、数据与实证），这里不写死任何一个分类名。
 *
 * 当前页属于哪个分类，那个分类上就是一块浮起的胶囊（iOS 分段控件，样子在 lib/segmented.ts）；切换时滑过去。
 * 下拉（2026-10-10 用户：“这个里面我怎么看着就感觉好乱呢”“绘图工具里面也是”）照 Notion / 飞书 / Vercel / Stripe 的
 * 分组式下拉、macOS 菜单的质感：分组、组名、每项的短说明都来自目录（摆法在 lib/catalogMenu.ts），每项左边细线图标、
 * 右边功能名和一行灰字；项多的排两栏，没开放的收到最底下一行“即将上线”。
 */

// 1280 宽时右边的登录/注册会被挤成两行，所以 xl 档药丸收窄一点，2xl 再放宽。
const pillPadding = "px-2 2xl:px-2.5";

/** 下拉里的一组：组名（小号灰字）+ 一行一行的功能 */
function Section({ section, currentKey, onNavigate }: { section: MenuSection; currentKey: string; onNavigate: () => void }) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={section.group?.name ? labelId : undefined} className="pt-2 first:pt-0">
      {section.group?.name && (
        <GroupLabel id={labelId} className="pt-1.5">
          {section.group.name}
        </GroupLabel>
      )}
      {section.items.map((product) => (
        <ProductRow key={product.id} product={product} menuItem current={currentKey === `product:${product.id}`} onNavigate={onNavigate} />
      ))}
    </div>
  );
}

/** 菜单里能用键盘走到的项：没开放的（aria-disabled）跳过 */
function menuItems(panel: HTMLElement | null): HTMLElement[] {
  return panel ? Array.from(panel.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')) : [];
}

function CategoryMenu({
  category,
  products,
  active,
  open,
  onOpen,
  onClose,
  onCloseNow,
}: {
  category: Category;
  products: Product[];
  active: boolean;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onCloseNow: () => void;
}) {
  const location = useLocation();
  const holder = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const focusFirst = useRef(false);
  // 鼠标移上来就展开了，紧跟着的那一下点击（多数人移过去顺手就点）不能把它又关上：展开后半秒内的点击不算“收起”
  const hoverOpenedAt = useRef(0);
  const menuId = useId();
  // 面板默认在按钮正下方居中；伸出屏幕（左右各留 16px）就往里挪
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    if (!open) {
      setShift(0);
      return;
    }
    const node = panel.current;
    if (!node) return;
    const box = node.getBoundingClientRect();
    const viewport = document.documentElement.clientWidth;
    let dx = 0;
    if (box.right > viewport - 16) dx = viewport - 16 - box.right;
    if (box.left + dx < 16) dx = 16 - box.left;
    if (dx) setShift((value) => value + dx);
  }, [open]);
  // 键盘（↓ / 回车）打开的：打开后焦点落到第一项
  useEffect(() => {
    if (open && focusFirst.current) {
      focusFirst.current = false;
      menuItems(panel.current)[0]?.focus();
    }
  }, [open]);

  // 「论文生成」这种一级只有一个功能：顶栏直接链过去，弹一个只有一项的下拉是多余的一步（用户 2026-10-09）。
  // 链到那一项的菜单入口（productEntry）：「论文生成」是新建（/projects?new=1），列表在右上角「我的论文」（用户 2026-10-10）。
  // 还没开放的也链过去：那一页说清楚“还没开放”（ToolsPage 的 ToolUnavailable），不是点了没反应。
  // 亮不亮只看 active（不用 NavLink 自己按路径判）：「论文生成」的入口和右上角「我的论文」同在 /projects 下，按路径判两边会一起亮
  if (products.length === 1) {
    const only = products[0];
    return (
      <Link
        to={productEntry(only)}
        data-active={active ? "true" : undefined}
        aria-current={active ? "page" : undefined}
        title={only.status === "planned" ? "即将上线" : undefined}
        className={segmentItemClass({ active, className: pillPadding })}
      >
        {category.name}
      </Link>
    );
  }

  const layout = categoryMenuLayout(category, products);
  const currentKey = open ? currentMenuKey(layout.rows, layout.links, location.pathname, location.search) : "";
  const [left, right] = layout.wide ? splitColumns(layout.sections) : [layout.sections, []];
  const footer = layout.soon.length > 0 || layout.links.length > 0;

  const closeAndReturn = () => {
    onCloseNow();
    trigger.current?.focus();
  };

  const onTriggerKey = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || ((event.key === "Enter" || event.key === " ") && !open)) {
      event.preventDefault();
      focusFirst.current = true;
      if (open) menuItems(panel.current)[0]?.focus();
      else onOpen();
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      onCloseNow();
    }
  };

  const onPanelKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = menuItems(panel.current);
    const index = items.indexOf(document.activeElement as HTMLElement);
    const go = (next: number) => {
      event.preventDefault();
      items[(next + items.length) % items.length]?.focus();
    };
    if (event.key === "ArrowDown") go(index + 1);
    else if (event.key === "ArrowUp") go(index < 0 ? items.length - 1 : index - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(items.length - 1);
    else if (event.key === "Escape") {
      event.preventDefault();
      closeAndReturn();
    } else if (event.key === "Tab") onCloseNow();
  };

  return (
    <div
      ref={holder}
      className="relative"
      onMouseEnter={() => {
        if (!open) hoverOpenedAt.current = Date.now();
        onOpen();
      }}
      onMouseLeave={onClose}
      // 键盘 Tab 出了这个分类（按钮和面板都不在焦点上）就收起
      onBlur={(event) => {
        if (open && !holder.current?.contains(event.relatedTarget as Node | null)) onClose();
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={open ? menuId : undefined}
        data-active={active ? "true" : undefined}
        data-open={open ? "true" : undefined}
        onClick={() => {
          if (!open) onOpen();
          else if (Date.now() - hoverOpenedAt.current > 500) onCloseNow();
        }}
        onKeyDown={onTriggerKey}
        className={segmentItemClass({ active, open, className: pillPadding })}
      >
        {category.name}
      </button>
      {open && (
        <div data-menu-panel className="absolute left-1/2 top-full z-30 -translate-x-1/2 pt-3" style={shift ? { marginLeft: shift } : undefined}>
          <div
            ref={panel}
            id={menuId}
            role="menu"
            aria-label={category.name}
            onKeyDown={onPanelKey}
            className="glass-menu announce-in w-max max-w-[calc(100vw-2rem)] rounded-2xl p-2"
          >
            {layout.lead.map((product) => (
              <ProductRow
                key={product.id}
                product={product}
                variant="lead"
                menuItem
                current={currentKey === `product:${product.id}`}
                onNavigate={onCloseNow}
              />
            ))}
            {layout.wide ? (
              <div className={cn("grid grid-cols-2 gap-x-2", layout.lead.length > 0 && "mt-1")}>
                {[left, right].map((column, index) => (
                  <div key={index} className="min-w-[15rem] space-y-1">
                    {column.map((section, sectionIndex) => (
                      <Section key={section.group?.id ?? `loose-${sectionIndex}`} section={section} currentKey={currentKey} onNavigate={onCloseNow} />
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <div className={cn("min-w-[15rem] space-y-1", layout.lead.length > 0 && "mt-1")}>
                {layout.sections.map((section, sectionIndex) => (
                  <Section key={section.group?.id ?? `loose-${sectionIndex}`} section={section} currentKey={currentKey} onNavigate={onCloseNow} />
                ))}
              </div>
            )}
            {footer && (
              <div className="mx-1 mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-border/70 px-2 pb-0.5 pt-2">
                <SoonLine items={layout.soon} menuItem />
                <MenuLinks links={layout.links} currentKey={currentKey} menuItem onNavigate={onCloseNow} className="-mx-2" />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function CategoryNav({ className }: { className?: string }) {
  const location = useLocation();
  const holder = useRef<HTMLDivElement>(null);
  const [openId, setOpenId] = useState("");
  const closeTimer = useRef<number>(0);

  const { data } = useQuery({
    queryKey: ["catalog"],
    queryFn: () => api.get<Catalog>("/catalog"),
    staleTime: 5 * 60 * 1000,
  });
  const products = useVisibleProducts(data?.products ?? []);
  // 一项都没有的分类不摆（和窄屏「全部功能」、页脚同一个规矩）：代理分站、白标嵌入里按「代理可用的功能」开关藏掉的
  // （lib/partnerHidden.ts），以前顶栏照样摆着「毕业设计」，点开是一张空下拉
  const categories = (data?.categories ?? []).filter(
    (item) => item.in_menu !== false && products.some((product) => product.category === item.id),
  );

  /** 当前路径属于哪个分类：按该分类下最长匹配的功能路由判 */
  function categoryOf(pathname: string): string {
    let best = "";
    let bestLength = 0;
    for (const product of products) {
      for (const route of [product.route, ...(product.routes ?? [])]) {
        if (route && route !== "/" && (pathname === route || pathname.startsWith(route + "/")) && route.length > bestLength) {
          best = product.category;
          bestLength = route.length;
        }
      }
    }
    return best;
  }
  // 「我的论文」的那几页（右上角那颗亮着）左边不再亮「论文生成」，见 lib/catalogMenu.ts 的 ownedByMyTheses
  const activeId = ownedByMyTheses(products, location.pathname, location.search) ? "" : categoryOf(location.pathname);

  // 位置测量与按住拖动：拖到哪个分类就展开哪个分类的下拉，松手停在那里。
  // 胶囊只认当前页所在的分类（10-10 起）：下拉打开着的分类是一层极淡的底、比当前项弱一档，两者分得开
  const { pill, dragging, handlers } = usePillDrag(
    holder,
    (node) => findSegment(node, ['[data-active="true"]', 'a[aria-current="page"]']),
    [location.pathname, location.search, categories.length, products.length],
  );

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  // 换了页（点了下拉里的一项）就收起
  useEffect(() => setOpenId(""), [location.pathname, location.search]);

  const open = (id: string) => {
    window.clearTimeout(closeTimer.current);
    setOpenId(id);
  };
  const close = () => {
    // 鼠标从按钮移到面板中间有一小段空隙，立刻关会让面板一闪而过
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpenId(""), 120);
  };
  const closeNow = () => {
    window.clearTimeout(closeTimer.current);
    setOpenId("");
  };

  // 目录还没到（或没读到）时整条不画：没有「首页」垫底以后，空轨道会是标识旁边一个孤零零的小圆点
  if (categories.length === 0) return null;

  return (
    <div
      ref={holder}
      {...handlers}
      className={cn(SEGMENT_HOLDER, className)}
    >
      <span aria-hidden className={SEGMENT_TRACK} />
      <span aria-hidden className={segmentThumbClass(dragging, Boolean(pill))} style={pill ? { left: pill.left, width: pill.width } : { left: 4, width: 0 }} />
      {categories.map((category) => (
        <CategoryMenu
          key={category.id}
          category={category}
          products={products.filter((item) => item.category === category.id)}
          active={activeId === category.id}
          open={openId === category.id}
          onOpen={() => open(category.id)}
          onClose={close}
          onCloseNow={closeNow}
        />
      ))}
    </div>
  );
}
