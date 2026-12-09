import { useQuery } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

import { GroupLabel, MenuLinks, ProductRow, SoonLine } from "@/components/CatalogMenuItems";
import { ReferralMenuLink } from "@/features/promoter/ReferralEntry";
import { api } from "@/lib/api";
import { useVisibleProducts } from "@/lib/partnerHidden";
import { categoryMenuLayout, currentMenuKey, type CategoryMenuLayout } from "@/lib/catalogMenu";
import { segmentItemClass } from "@/lib/segmented";
import { cn } from "@/lib/utils";
import type { Catalog, Category, Product } from "@/types";

export type CatalogGroup = { category: Category; items: Product[]; layout: CategoryMenuLayout };

/** 目录按分类分好组：顶栏「全部功能」下拉和手机底栏的「全部功能」整页（pages/FeaturesPage.tsx）是同一份——
 *  只列进菜单的分类（客服是“找人”，不算功能：in_menu=false 的「帮助与客服」），一项都没有的分类不出现。
 *  每个分类里怎么分组、怎么摆（组名、短说明、没开放的收成一行）和宽屏顶栏的下拉同一套（lib/catalogMenu.ts）。
 *  currentKey：当前页是哪一项（菜单里给它打勾）。 */
export function useCatalogGroups() {
  const location = useLocation();
  const query = useQuery({
    queryKey: ["catalog"],
    queryFn: () => api.get<Catalog>("/catalog"),
    staleTime: 5 * 60 * 1000,
  });
  const products = useVisibleProducts(query.data?.products ?? []);
  const groups: CatalogGroup[] = (query.data?.categories ?? [])
    .filter((category) => category.in_menu !== false)
    .map((category) => {
      const items = products.filter((item) => item.category === category.id);
      return { category, items, layout: categoryMenuLayout(category, items) };
    })
    .filter((group) => group.items.length > 0);
  const currentKey = currentMenuKey(
    groups.flatMap((group) => group.layout.rows),
    groups.flatMap((group) => group.layout.links),
    location.pathname,
    location.search,
  );
  return { ...query, groups, currentKey };
}

/** 窄屏「全部功能」下拉里的一个分类：分类名（小一号、加粗）→ 组名（小号灰字）→ 一行一行的功能，排成一栏 */
function CategoryBlock({ group, currentKey, onNavigate }: { group: CatalogGroup; currentKey: string; onNavigate: () => void }) {
  const { category, layout } = group;
  const isCurrent = (product: Product) => currentKey === `product:${product.id}`;
  return (
    <section aria-label={category.name} className="min-w-0 break-inside-avoid pb-5">
      <p className="px-3 pb-1 text-body-sm font-semibold text-foreground">{category.name}</p>
      {layout.lead.map((product) => (
        <ProductRow key={product.id} product={product} current={isCurrent(product)} onNavigate={onNavigate} />
      ))}
      {layout.sections.map((section, index) => (
        <div key={section.group?.id ?? `loose-${index}`} className={cn(section.group?.name && "pt-1.5")}>
          {section.group?.name && <GroupLabel>{section.group.name}</GroupLabel>}
          {section.items.map((product) => (
            <ProductRow key={product.id} product={product} current={isCurrent(product)} onNavigate={onNavigate} />
          ))}
        </div>
      ))}
      <SoonLine items={layout.soon} className="px-3 pt-1.5" />
      <MenuLinks links={layout.links} currentKey={currentKey} onNavigate={onNavigate} className="px-1 pt-1" />
    </section>
  );
}

/** 顶栏里的「全部功能」：整份产品目录收在这里，首页不再堆功能卡片。窄屏（< 1280px，一级目录摆不下）用它。
 *
 * 目录来自服务端（backend/product_catalog.py），上线一个功能只要改那边的状态，
 * 这个菜单自己就多一项。当前页在目录里的某一项时，按钮上是当前项的胶囊（和宽屏一级目录一样），菜单里那一项打勾。
 */
export function CatalogMenu() {
  const [open, setOpen] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const location = useLocation();

  const { groups, currentKey } = useCatalogGroups();
  // 当前页是目录里的某一项、或者就是「全部功能」整页（/features）：按钮上是当前项的胶囊
  const here = Boolean(currentKey) || location.pathname === "/features";

  useEffect(() => setOpen(false), [location.pathname, location.search]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!holder.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // 面板摆在屏幕里：从按钮往右展开放不下就往左挪，手机上左右各留 16px（量一次按钮离屏幕左边多远）。
  // 量好之前先不显示：先按原位置画出来会伸出屏幕，手机浏览器就把整页缩小去装它，量出来的宽度也跟着错
  const [place, setPlace] = useState<React.CSSProperties | null>(null);
  useLayoutEffect(() => {
    if (!open) {
      setPlace(null);
      return;
    }
    const node = holder.current;
    if (!node) return;
    const viewport = document.documentElement.clientWidth;
    const width = Math.min(820, viewport - 32, viewport < 640 ? viewport - 32 : Math.round(viewport * 0.9));
    const left = node.getBoundingClientRect().left;
    const start = Math.max(16, Math.min(left, viewport - 16 - width));
    setPlace({ left: start - left, width });
  }, [open]);

  return (
    <div ref={holder} className="relative">
      <button
        type="button"
        aria-expanded={open}
        data-active={here ? "true" : undefined}
        onClick={() => setOpen((value) => !value)}
        className={segmentItemClass({ active: here, open, className: "px-3" })}
      >
        全部功能
      </button>

      {open && (
        <>
          {/* 罩住整页：后面的内容模糊掉，面板才看得清。点罩子就关（外面的 mousedown 监听会收到） */}
          <div aria-hidden className="glass-scrim fixed inset-0 top-14 z-20" />
          {/* 位置见上面的 place：按钮不在最左边，从按钮往右展开 88vw 会伸出屏幕、右半截看不见；手机上太长就在面板里滚 */}
          <div
            data-menu-panel
            className="glass-menu announce-in absolute left-0 top-full z-30 mt-3 w-[min(90vw,820px)] rounded-2xl p-3 max-sm:max-h-[calc(100vh-5rem)] max-sm:overflow-y-auto sm:p-4"
            style={place ?? { display: "none" }}
          >
            {/* 手机顶栏放不下「邀请有礼」：放在这里最上面（嵌入模式、不能开通推广的账号不显示） */}
            <ReferralMenuLink className="sm:hidden" onNavigate={() => setOpen(false)} />
            {/* 分栏按内容高度排（一类不拆开）：项少的分类不再在宽格子里空出一大块 */}
            <div className="-mb-5 gap-x-4 sm:columns-2 lg:columns-3">
              {groups.map((group) => (
                <CategoryBlock key={group.category.id} group={group} currentKey={currentKey} onNavigate={() => setOpen(false)} />
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
