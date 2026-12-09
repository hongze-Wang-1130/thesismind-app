import { ChevronRight, Plus, SearchX, WandSparkles, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { SearchBox } from "@/components/ui/search-box";
import { Skeleton } from "@/components/ui/skeleton";
import { API_BASE, readSession } from "@/lib/api";
import { chipClass } from "@/lib/segmented";
import { cn } from "@/lib/utils";
import { KIND_BY_ID, KindGlyph } from "@/features/diagrams/DiagramKinds";
import {
  DRAW_CATEGORIES,
  DRAW_CATEGORY,
  NEW_AREA_ID,
  categoryOpen,
  categoryPath,
  generatePath,
  readRecentKinds,
  rememberKind,
  sampleItems,
  searchDrawItems,
  useDrawCatalog,
  type CanvasCategoryId,
  type DrawCatalogData,
  type DrawCategory,
  type DrawCategoryId,
  type DrawItem,
} from "@/lib/drawCatalog";
import { DRAW_CATEGORY_ICONS } from "@/lib/drawIcons";
import { useClosedDrawProducts } from "@/pages/draw/DrawShell";

/** 绘图工具的「新建图」（2026-11-13）：照 draw.io 新建对话框、亿图 / ProcessOn 新建页——左边大类（就是 /draw 左栏，手机上是
 *  标题下那一行胶囊）、右边这一类的具体图型（缩略图 + 名字，二级小类做分段标题），顶上一个搜索框跨类搜到具体图型。
 *  点一种直接进能画它的地方并预选好（统计图工具选好图型、画布按图型打开、工程图选好种类……），不再落到一个大类页让人重新找。
 *
 *  - 首页（/draw）一键画图下面：NewArea——搜索、最近用过、每一类挑几种（每个小类 / 专业轮一种，看得出这一类有多宽）+「全部 ›」；
 *  - 大类页（/draw?cat=<id>）：CategoryBrowser——这一类的全部图型，按小类分段；工程图上面再按专业筛。
 *  缩略图：各工具的示例图（滚到眼前才取、同时最多取四张；画布图型是服务端按缺省彩色风格画的示例图，取不到退回手绘小图标）；
 *  都没有的用大类图标，不留空。 */

// ---------- 缩略图：滚到眼前才取，同时最多四张，取过的这一页里记着 ----------

const THUMB_CACHE = new Map<string, string>();
const THUMB_FAILED = new Set<string>();
const THUMB_QUEUE: Array<() => void> = [];
const THUMB_MAX = 4;
let thumbRunning = 0;

function pumpThumbs() {
  while (thumbRunning < THUMB_MAX && THUMB_QUEUE.length) {
    const task = THUMB_QUEUE.shift()!;
    thumbRunning += 1;
    task();
  }
}

function loadThumb(path: string): Promise<string> {
  const cached = THUMB_CACHE.get(path);
  if (cached) return Promise.resolve(cached);
  return new Promise((resolve, reject) => {
    THUMB_QUEUE.push(() => {
      const { token } = readSession();
      fetch(`${API_BASE}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
        .then(async (response) => {
          if (!response.ok) throw new Error(String(response.status));
          const url = URL.createObjectURL(await response.blob());
          THUMB_CACHE.set(path, url);
          resolve(url);
        })
        .catch((error) => {
          THUMB_FAILED.add(path);
          reject(error);
        })
        .finally(() => {
          thumbRunning -= 1;
          pumpThumbs();
        });
    });
    pumpThumbs();
  });
}

function useLazyThumb(path: string) {
  const ref = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState(() => (path ? THUMB_CACHE.get(path) ?? "" : ""));
  const [failed, setFailed] = useState(() => THUMB_FAILED.has(path));
  useEffect(() => {
    if (!path || url || failed) return;
    const node = ref.current;
    if (!node) return;
    let cancelled = false;
    const start = () => {
      loadThumb(path).then(
        (value) => !cancelled && setUrl(value),
        () => !cancelled && setFailed(true),
      );
    };
    if (typeof IntersectionObserver === "undefined") {
      start();
      return () => {
        cancelled = true;
      };
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        start();
      }
    }, { rootMargin: "240px 0px" });
    observer.observe(node);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [path, url, failed]);
  return { ref, url, failed };
}

// ---------- 一格图型 ----------

function TileArt({ item }: { item: DrawItem }) {
  const { ref, url, failed } = useLazyThumb(item.thumb);
  const Icon: LucideIcon = DRAW_CATEGORY_ICONS[item.category];
  // 画布图型也有示例图了（缺省彩色风格）；示例图取不到时退回手绘小图标
  if (item.glyph && (!item.thumb || failed)) {
    return (
      <span className="grid h-full w-full place-items-center bg-muted/50">
        <KindGlyph id={item.glyph} hue={KIND_BY_ID[item.glyph]?.hue ?? 220} className="kind-glyph-lg" />
      </span>
    );
  }
  if (!item.thumb || failed) {
    return (
      <span className="grid h-full w-full place-items-center bg-muted/50 text-muted-foreground">
        <Icon aria-hidden className="size-8" strokeWidth={1.4} />
      </span>
    );
  }
  return (
    <span ref={ref} className="block h-full w-full bg-white">
      {url ? <img src={url} alt="" className="h-full w-full object-contain dark:brightness-[0.9]" /> : <Skeleton className="h-full w-full rounded-none" />}
    </span>
  );
}

/** 一格：图 + 名字（最多两行）；where 是搜索结果里它在哪一类 */
export function DrawTile({ item, where, className }: { item: DrawItem; where?: string; className?: string }) {
  return (
    <li className={cn("min-w-0", className)}>
      <Link
        to={item.to}
        title={item.desc ? `${item.name}：${item.desc}` : item.name}
        onClick={() => rememberKind(item.id)}
        className="draw-tile press group block rounded-xl p-1.5 outline-none transition-colors duration-150 hover:bg-foreground/[0.045] focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:hover:bg-foreground/[0.07]"
      >
        <span className="block aspect-[4/3] overflow-hidden rounded-lg ring-1 ring-black/[0.06] dark:ring-white/10">
          <TileArt item={item} />
        </span>
        <span className="mt-1.5 line-clamp-2 px-0.5 text-caption leading-[1.35] text-foreground/90 group-hover:text-foreground sm:text-body-sm">
          {item.name}
        </span>
        {where && <span className="mt-0.5 block truncate px-0.5 text-caption leading-4 text-muted-foreground">{where}</span>}
      </Link>
    </li>
  );
}

const GRID = "grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2 lg:grid-cols-6 xl:grid-cols-7";

function GridSkeleton({ count = 7 }: { count?: number }) {
  return (
    <div className={GRID}>
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="p-1.5">
          <Skeleton className="aspect-[4/3] rounded-lg" />
          <Skeleton className="mt-2 h-3.5 w-3/4" />
        </div>
      ))}
    </div>
  );
}

// ---------- 共用：开着的图型、搜索结果 ----------

/** 总目录里这会儿能用的：归没开放功能的图型、关着的大类都去掉 */
function useOpenCatalog() {
  const catalog = useDrawCatalog();
  const closed = useClosedDrawProducts();
  const categories = DRAW_CATEGORIES.filter((category) => categoryOpen(category, closed));
  const items = useMemo(
    () => (catalog.data?.items ?? []).filter((item) => !closed.has(item.product) && categories.some((category) => category.id === item.category)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- categories 由 closed 决定
    [catalog.data, closed],
  );
  return { catalog, categories, items };
}

function majorNameOf(data: DrawCatalogData | undefined) {
  const majors = data?.categories.find((category) => category.id === "engineering")?.majors ?? [];
  return (id: string) => majors.find((major) => major.id === id)?.name ?? "";
}

const SEARCH_LIMIT = 42;

function SearchResults({ items, query, data }: { items: DrawItem[]; query: string; data?: DrawCatalogData }) {
  const majorName = majorNameOf(data);
  const found = useMemo(() => searchDrawItems(items, query, majorName), [items, query, majorName]);
  if (!found.length) {
    return (
      <EmptyState icon={SearchX} size="sm" title={`没有找到「${query}」`}>
        换个说法试试（比如图名里的两三个字、英文名），或者在左边按类别看看都有哪些；实在没有，可以在上面的一键画图里说一句要画什么。
      </EmptyState>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-caption text-muted-foreground">
        {`找到 ${found.length} 种${found.length > SEARCH_LIMIT ? `，先看前 ${SEARCH_LIMIT} 种，再多打几个字缩小范围` : ""}`}
      </p>
      <ul className={GRID}>
        {found.slice(0, SEARCH_LIMIT).map((item) => (
          <DrawTile
            key={item.id}
            item={item}
            // 在哪：工程图写专业（专业就说明了大类），别的写大类；后面跟小类
            where={[item.major ? majorName(item.major) : DRAW_CATEGORY[item.category].name, item.sub].filter(Boolean).join(" · ")}
          />
        ))}
      </ul>
    </div>
  );
}

/** 搜索词放在地址里（?q=）：从工具页退回来，搜到的那一屏还在 */
function useQueryParam(): [string, (value: string) => void] {
  const [params, setParams] = useSearchParams();
  const value = params.get("q") ?? "";
  const set = (next: string) => {
    const copy = new URLSearchParams(params);
    if (next) copy.set("q", next);
    else copy.delete("q");
    setParams(copy, { replace: true, preventScrollReset: true });
  };
  return [value, set];
}

const SEARCH_PLACEHOLDER = "搜图型，如 配筋、时序、SWOT";

/** 画布类只有两种说法（2026-11-28）：「自动生成」（先到「描述 → 生成」一步，在那里从这一类的图型里选）和「空白画布」。
 *  大类页（流程与结构图、UML 与软件图）两个都放；首页只放空白画布（上面就是一键画图）。以前第二个按钮是另一种说法，
 *  直接进画布左栏的自动出图面板、不带图型 */
function CanvasActions({ category }: { category?: CanvasCategoryId }) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <Link to="/diagrams/new" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-full")}>
        <Plus />
        空白画布
      </Link>
      {category && (
        <Link to={generatePath(category)} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "rounded-full")}>
          <WandSparkles />
          自动生成
        </Link>
      )}
    </div>
  );
}

// ---------- 首页的新建区 ----------

const PREVIEW_COUNT = 8;

/** 一行预览摆几格：手机一排三格摆两排（六种）、平板四格两排（八种）、电脑六格一排、大屏七格一排 */
function previewClass(index: number): string | undefined {
  if (index === 6) return "max-sm:hidden lg:max-xl:hidden";
  if (index >= 7) return "max-sm:hidden lg:hidden";
  return undefined;
}

function CategoryRow({ category, items }: { category: DrawCategory; items: DrawItem[] }) {
  const Icon = DRAW_CATEGORY_ICONS[category.id];
  const shown = sampleItems(items, PREVIEW_COUNT);
  return (
    <section aria-labelledby={`draw-cat-${category.id}`} className="space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <Link
          id={`draw-cat-${category.id}`}
          to={categoryPath(category.id)}
          className="group inline-flex min-w-0 items-center gap-2 rounded-md text-body-lg font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <Icon aria-hidden className="size-[18px] shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" strokeWidth={1.75} />
          <span className="truncate">{category.name}</span>
          <span className="shrink-0 text-caption font-normal tabular-nums text-muted-foreground">{`${items.length} 种`}</span>
        </Link>
        <Link
          to={categoryPath(category.id)}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-md text-body-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          全部
          <ChevronRight className="size-4" />
        </Link>
      </div>
      <ul className={GRID}>
        {shown.map((item, index) => (
          <DrawTile key={item.id} item={item} className={previewClass(index)} />
        ))}
      </ul>
    </section>
  );
}

export function NewArea() {
  const { catalog, categories, items } = useOpenCatalog();
  const [query, setQuery] = useQueryParam();
  const [recent] = useState(readRecentKinds);
  const recentItems = recent.map((id) => items.find((item) => item.id === id)).filter((item): item is DrawItem => Boolean(item)).slice(0, PREVIEW_COUNT);
  const canvasOpen = categories.some((category) => category.products.includes("diagram"));
  const section = useRef<HTMLElement>(null);

  // 从顶栏下拉「新建图 → 全部图型」（/draw#new）过来：滚到这一块
  useEffect(() => {
    if (window.location.hash === `#${NEW_AREA_ID}`) section.current?.scrollIntoView({ block: "start" });
  }, []);

  return (
    <section ref={section} id={NEW_AREA_ID} aria-labelledby="draw-new-title" className="scroll-mt-20 space-y-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id="draw-new-title" className="mr-auto text-base font-medium">新建图</h2>
        <SearchBox value={query} onChange={setQuery} placeholder={SEARCH_PLACEHOLDER} ariaLabel="搜图型" className="order-last w-full sm:order-none sm:w-72" />
        {canvasOpen && <CanvasActions />}
      </div>
      {catalog.isLoading ? (
        <GridSkeleton />
      ) : catalog.isError && !catalog.data ? (
        <LoadError compact title="图型目录没读到" error={catalog.error} retrying={catalog.isFetching} onRetry={() => void catalog.refetch()} />
      ) : query ? (
        <SearchResults items={items} query={query} data={catalog.data} />
      ) : (
        <div className="space-y-6">
          {recentItems.length > 0 && (
            <section aria-labelledby="draw-recent-kinds" className="space-y-1.5">
              <h3 id="draw-recent-kinds" className="text-body-sm text-muted-foreground">最近用过</h3>
              <ul className={GRID}>
                {recentItems.map((item, index) => (
                  <DrawTile key={item.id} item={item} className={previewClass(index)} />
                ))}
              </ul>
            </section>
          )}
          {categories.map((category) => (
            <CategoryRow key={category.id} category={category} items={items.filter((item) => item.category === category.id)} />
          ))}
        </div>
      )}
    </section>
  );
}

// ---------- 大类页：这一类的全部图型 ----------

type Section = { title: string; items: DrawItem[] };

function sectionsOf(items: DrawItem[]): Section[] {
  const out: Section[] = [];
  for (const item of items) {
    const hit = out.find((section) => section.title === item.sub);
    if (hit) hit.items.push(item);
    else out.push({ title: item.sub || "其他", items: [item] });
  }
  return out;
}

function Sections({ items }: { items: DrawItem[] }) {
  return (
    <div className="space-y-4">
      {sectionsOf(items).map((section) => (
        <div key={section.title} className="grid gap-x-4 gap-y-1 md:grid-cols-[6.5rem_minmax(0,1fr)]">
          <h3 className="px-1.5 text-caption leading-5 text-muted-foreground md:px-0 md:pt-2">{section.title}</h3>
          <ul className={GRID}>
            {section.items.map((item) => <DrawTile key={item.id} item={item} />)}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function CategoryBrowser({ categoryId }: { categoryId: DrawCategoryId }) {
  const { catalog, categories, items } = useOpenCatalog();
  const [query, setQuery] = useQueryParam();
  const [params, setParams] = useSearchParams();
  const open = categories.some((category) => category.id === categoryId);
  const own = items.filter((item) => item.category === categoryId);
  const majors = (catalog.data?.categories.find((category) => category.id === categoryId)?.majors ?? [])
    .map((major) => ({ ...major, count: own.filter((item) => item.major === major.id).length }))
    .filter((major) => major.count > 0);
  const major = majors.some((item) => item.id === params.get("major")) ? params.get("major")! : "";
  const setMajor = (next: string) => {
    const copy = new URLSearchParams(params);
    if (next) copy.set("major", next);
    else copy.delete("major");
    copy.delete("q");
    setParams(copy, { replace: true, preventScrollReset: true });
  };
  const canvas: CanvasCategoryId | null = categoryId === "flow" || categoryId === "software" ? categoryId : null;

  if (!open) {
    return (
      <EmptyState icon={DRAW_CATEGORY_ICONS[categoryId]} title={`「${DRAW_CATEGORY[categoryId].name}」还没开放`} actions={
        <Link to="/draw" className={cn(buttonVariants({ variant: "outline" }), "rounded-full px-5")}>回一键画图</Link>
      }>
        还在准备中，开放以后就能直接用；现在可以先在一键画图里说一句要画什么。
      </EmptyState>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <SearchBox value={query} onChange={setQuery} placeholder={SEARCH_PLACEHOLDER} ariaLabel="搜图型" className="w-full sm:w-80" />
        {canvas && <div className="sm:ml-auto"><CanvasActions category={canvas} /></div>}
      </div>
      {majors.length > 1 && !query && (
        <div className="-mx-4 min-w-0 sm:mx-0">
          <ul
            aria-label="按专业"
            className="flex items-center gap-1 overflow-x-auto px-4 [mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%-16px),transparent)] [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:px-0 sm:[mask-image:none] [&::-webkit-scrollbar]:hidden"
          >
            {[{ id: "", name: "全部专业", count: own.length }, ...majors].map((item) => {
              const active = item.id === major;
              return (
                <li key={item.id || "all"} className="shrink-0">
                  <button type="button" aria-pressed={active} onClick={() => setMajor(item.id)} className={chipClass({ active })}>
                    {item.name}
                    <span className="text-caption tabular-nums text-muted-foreground">{item.count}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {catalog.isLoading ? (
        <GridSkeleton count={14} />
      ) : catalog.isError && !catalog.data ? (
        <LoadError compact title="图型目录没读到" error={catalog.error} retrying={catalog.isFetching} onRetry={() => void catalog.refetch()} />
      ) : query ? (
        <SearchResults items={items} query={query} data={catalog.data} />
      ) : majors.length > 1 && !major ? (
        // 工程图「全部专业」：一个专业一大段（专业名 + 种数），段里按小类
        <div className="space-y-8">
          {majors.map((item) => (
            <section key={item.id} aria-labelledby={`draw-major-${item.id}`} className="space-y-2">
              <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-1.5">
                <h2 id={`draw-major-${item.id}`} className="text-body-lg font-medium">
                  {item.name}
                  <span className="ml-2 text-caption font-normal tabular-nums text-muted-foreground">{`${item.count} 种`}</span>
                </h2>
                <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setMajor(item.id)}>只看这个专业</Button>
              </div>
              {/* 全部专业时每个专业摊成一片（按小类的先后排），不再按小类分段——小类多、每类一两种，分段会稀稀拉拉拉得很长；
                  点「只看这个专业」再按小类分段 */}
              <ul className={GRID}>
                {own.filter((entry) => entry.major === item.id).map((entry) => <DrawTile key={entry.id} item={entry} />)}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <Sections items={major ? own.filter((item) => item.major === major) : own} />
      )}
    </div>
  );
}
