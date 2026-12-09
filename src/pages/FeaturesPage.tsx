import { useCatalogGroups, type CatalogGroup } from "@/components/CatalogMenu";
import { MenuLinks, ProductRow, SoonLine } from "@/components/CatalogMenuItems";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { ReferralMenuLink } from "@/features/promoter/ReferralEntry";
import { TONE_CHIP, productTone, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import type { Product } from "@/types";

/** 「全部功能」整页（/features，2026-10-03 C 端第二批）：手机底栏第三格点进来的就是它。
 *
 *  内容和顶栏「全部功能」下拉是同一份目录、同样的分组（components/CatalogMenu.tsx 的 useCatalogGroups，摆法在
 *  lib/catalogMenu.ts）：照 iOS「设置」的分组列表——分类名做标题，每组一个圆角列表、组名是列表上面的小号灰字，
 *  一项一行（图标 + 名字 + 一行短说明 + ›），手指好点；没开放的收成一行“即将上线”，当前页那一项打勾。
 *  不要求登录：没注册的人也该先看到这里能做什么（和下拉一样）；点进具体功能时该登录的页面自己会带去登录。 */
export function FeaturesPage() {
  const catalog = useCatalogGroups();
  return (
    <div className="space-y-6" data-testid="features-page">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">全部功能</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">按用途分好了类，点一项直接开始。</p>
      </div>
      {/* 手机顶栏放不下「邀请有礼」：和下拉一样摆在最上面（嵌入、代理的客户、不能开通推广的账号不显示） */}
      <ReferralMenuLink className="sm:hidden" />
      {catalog.isLoading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-48 rounded-2xl" />
          ))}
        </div>
      ) : catalog.isError ? (
        <LoadError title="功能目录加载失败" error={catalog.error} retrying={catalog.isFetching} onRetry={() => void catalog.refetch()} />
      ) : (
        // 分栏按内容高度排（一类不拆开）：论文工具、绘图工具长，检测与降重、毕业设计短，排成格子会空出一大块。
        // 每行的名字和说明都是单行省略（truncate），不会把一栏撑宽、手机上也不会横向撑出屏幕
        <div className="-mb-8 gap-x-6 sm:columns-2 lg:columns-3">
          {catalog.groups.map((group) => (
            <CategorySection key={group.category.id} group={group} currentKey={catalog.currentKey} />
          ))}
        </div>
      )}
    </div>
  );
}

/** 小工具一类的那一个字（写 / 查 / 算 / 画 / 改）：浅底小圆角方块、字用这一类的点缀色（和下面每一行的图标同色，lib/tones.ts），
 *  和 iOS 设置里每组前面的图标块一个分量 */
function VerbMark({ verb, tone }: { verb: string; tone: Tone }) {
  return (
    <span aria-hidden data-tone={tone} className={cn("grid size-8 shrink-0 place-items-center rounded-lg text-body-lg font-semibold", TONE_CHIP[tone])}>
      {verb}
    </span>
  );
}

/** 一组圆角列表（iOS 设置里的 inset grouped list）：行与行之间一条细线 */
function RowList({ items, currentKey, label }: { items: Product[]; currentKey: string; label?: string }) {
  return (
    <div>
      {label && <p className="px-4 pb-1.5 text-xs text-muted-foreground">{label}</p>}
      <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
        {items.map((product) => (
          <li key={product.id}>
            <ProductRow product={product} variant="page" current={currentKey === `product:${product.id}`} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 一个分类：分类名 + 组名小灰字 + 圆角列表。「工具」总览（/tools）也用它，按“写 / 查 / 算 / 画 / 改”五类摆
 *  （features/tools/toolGroups.ts）：那五类带 verb，名字前面摆那一个字的小方块，下面一行写这一类管什么；目录里的分类不带 verb，
 *  「全部功能」照旧只有分类名 */
export function CategorySection({ group, currentKey }: { group: CatalogGroup; currentKey: string }) {
  const { category, layout } = group;
  return (
    <section aria-labelledby={`features-${category.id}`} className="min-w-0 break-inside-avoid space-y-3 pb-8">
      {category.verb ? (
        <div className="flex items-center gap-2.5 px-1">
          <VerbMark verb={category.verb} tone={layout.rows[0] ? productTone(layout.rows[0].id, layout.rows[0].category) : "gray"} />
          <div className="min-w-0">
            <h2 id={`features-${category.id}`} className="text-body-lg font-semibold leading-5 tracking-tight">
              {category.name}
            </h2>
            {category.summary && <p className="truncate text-xs leading-4 text-muted-foreground">{category.summary}</p>}
          </div>
        </div>
      ) : (
        <h2 id={`features-${category.id}`} className="px-1 text-body-lg font-semibold tracking-tight">
          {category.name}
        </h2>
      )}
      {layout.lead.length > 0 && <RowList items={layout.lead} currentKey={currentKey} />}
      {layout.sections.map((section, index) => (
        <RowList key={section.group?.id ?? `loose-${index}`} items={section.items} currentKey={currentKey} label={section.group?.name || undefined} />
      ))}
      {(layout.soon.length > 0 || layout.links.length > 0) && (
        <div className="space-y-1.5 px-4">
          <SoonLine items={layout.soon} />
          <MenuLinks links={layout.links} currentKey={currentKey} className="-mx-2" />
        </div>
      )}
    </section>
  );
}
