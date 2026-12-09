import { ArrowRight, Check, ChevronLeft, ChevronRight, Layers, PackageOpen, ShoppingBag, SlidersHorizontal, X } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { NotFoundPanel, PanelLink } from "@/components/NotFound";
import { EmptyState } from "@/components/ui/empty-state";
import { TechLogo } from "@/components/TechLogo";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadError } from "@/components/ui/load-error";
import { PageIntro } from "@/components/ui/page-intro";
import { SearchBox } from "@/components/ui/search-box";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { WorkCard, WorkCardSkeleton } from "@/features/works/WorkCard";
import { supportHref } from "@/features/support/contacts";
import {
  activeFilterCount, EMPTY_FILTERS, type Facet, filtersFrom, filtersToParams, SORTS, useWorks, type WorkFilters, type WorkListReply,
} from "@/features/works/worksApi";
import { notOpenYet } from "@/lib/api";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { chipClass } from "@/lib/segmented";

/** 毕设成品（/works，「毕业设计」一期）：平台自营的各专业毕设成品。
 *
 *  用户 10-16：“做成一个可以上传各种专业的毕业设计的成品展示……看看同行的是怎么做的很成熟的用户点进去就很喜欢用的感觉”。
 *  照 mtycode / CodeCanyon / itch.io 的列表：左边一栏筛选（门类 → 专业 → 作品类型 → 工具逐级跟着变、带件数，价格区间，
 *  有视频 / 能在线演示两个开关），上面搜索 + 排序分段，卡片是真实封面（有演示视频的悬停播放静音预览）。手机上筛选收进底部抽屉，
 *  已选的条件排成一行可以横滑的小标签。筛选全写在地址栏里：刷新、后退、发链接都停在同一组条件上。 */

// 各专业平等着说（10-20 门户体检：以前先列“系统源码、小程序”，像只卖计算机的）
const INTRO =
  "各专业的毕设成品：施工图、设计作品、机械图纸、电路与单片机、动画影视、程序与系统……点进去先看介绍、截图和演示视频，看清楚包含哪些文件、要什么软件，" +
  "满意了用余额下单，付款后立即可以下载，还能在线看讲解视频。买过的在右上角「已购成品」里，下载记录长期保存。想按自己的题目定制，在详情页里转「毕设开发」。";

const PRICE_PRESETS: { label: string; min: string; max: string }[] = [
  { label: "100 元以内", min: "", max: "100" },
  { label: "100–300 元", min: "100", max: "300" },
  { label: "300 元以上", min: "300", max: "" },
];

function FacetList({
  label,
  facets,
  value,
  onPick,
  nameOf,
  limit = 6,
}: {
  label: string;
  facets: Facet[];
  value: string;
  onPick: (value: string) => void;
  nameOf?: (facet: Facet) => string;
  limit?: number;
}) {
  const [more, setMore] = useState(false);
  if (!facets.length && !value) return null;
  const rows = more ? facets : facets.slice(0, limit);
  return (
    <section className="space-y-2.5" aria-label={label}>
      <h3 className="px-2 text-body-sm font-semibold text-foreground">{label}</h3>
      <ul className="space-y-0.5">
        {rows.map((facet) => {
          const on = facet.value === value;
          return (
            <li key={facet.value}>
              <button
                type="button"
                onClick={() => onPick(on ? "" : facet.value)}
                aria-pressed={on}
                className={cn(
                  "press flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-body transition-colors",
                  on ? "bg-[oklch(0_0_0/0.06)] text-foreground dark:bg-[oklch(1_0_0/0.10)]" : "text-foreground/80 hover:bg-foreground/[0.04]",
                )}
              >
                <span className="min-w-0 flex-1 truncate">{nameOf ? nameOf(facet) : facet.value}</span>
                {on ? <Check className="check-pop size-3.5 shrink-0" strokeWidth={2.5} /> : <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">{facet.count}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {facets.length > limit && (
        <button type="button" onClick={() => setMore((open) => !open)} className="px-2 text-caption text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          {more ? "收起" : `更多（${facets.length - limit}）`}
        </button>
      )}
    </section>
  );
}

/** 技术栈标签默认露出几个 */
const TOOL_LIMIT = 8;

function ToolChips({ facets, value, onPick }: { facets: Facet[]; value: string; onPick: (value: string) => void }) {
  const [more, setMore] = useState(false);
  if (!facets.length && !value) return null;
  // 一屏只放最常用的几个，其余收进“更多”（以前二十来个标签堆成一墙，整列看着挤）；选中的那个始终露出来
  const head = facets.slice(0, TOOL_LIMIT);
  const picked = facets.find((facet) => facet.value.toLowerCase() === value.toLowerCase());
  const rows = more ? facets : picked && !head.includes(picked) ? [...head, picked] : head;
  return (
    <section className="space-y-3" aria-label="工具 / 技术栈">
      <h3 className="px-2 text-body-sm font-semibold text-foreground">工具 / 技术栈</h3>
      <div className="flex flex-wrap gap-2 px-1">
        {rows.map((facet) => {
          const on = facet.value.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={facet.value}
              type="button"
              onClick={() => onPick(on ? "" : facet.value)}
              aria-pressed={on}
              className={chipClass({ active: on, outlined: true, className: "min-h-8 pl-2 pr-3 text-body-sm" })}
            >
              <TechLogo name={facet.value} size={14} decorative />
              {facet.value}
            </button>
          );
        })}
      </div>
      {facets.length > TOOL_LIMIT && (
        <button type="button" onClick={() => setMore((open) => !open)} className="px-2 text-caption text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          {more ? "收起" : `更多（${facets.length - TOOL_LIMIT}）`}
        </button>
      )}
    </section>
  );
}

function PriceFilter({ filters, onChange }: { filters: WorkFilters; onChange: (patch: Partial<WorkFilters>) => void }) {
  const [min, setMin] = useState(filters.min);
  const [max, setMax] = useState(filters.max);
  const apply = () => onChange({ min: min.replace(/[^\d.]/g, ""), max: max.replace(/[^\d.]/g, "") });
  return (
    <section className="space-y-3" aria-label="价格">
      <h3 className="px-2 text-body-sm font-semibold text-foreground">价格</h3>
      <div className="flex flex-wrap gap-2 px-1">
        {PRICE_PRESETS.map((preset) => {
          const on = filters.min === preset.min && filters.max === preset.max;
          return (
            <button
              key={preset.label}
              type="button"
              aria-pressed={on}
              onClick={() => {
                const next = on ? { min: "", max: "" } : { min: preset.min, max: preset.max };
                setMin(next.min);
                setMax(next.max);
                onChange(next);
              }}
              className={chipClass({ active: on, outlined: true, className: "min-h-8 px-3 text-body-sm" })}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2 px-1">
        <Input aria-label="最低价" inputMode="decimal" placeholder="最低" value={min} onChange={(event) => setMin(event.target.value)} onBlur={apply}
          onKeyDown={(event) => { if (event.key === "Enter") apply(); }} className="h-8 rounded-full px-3 text-body-sm" />
        <span className="text-muted-foreground">–</span>
        <Input aria-label="最高价" inputMode="decimal" placeholder="最高" value={max} onChange={(event) => setMax(event.target.value)} onBlur={apply}
          onKeyDown={(event) => { if (event.key === "Enter") apply(); }} className="h-8 rounded-full px-3 text-body-sm" />
      </div>
    </section>
  );
}

function FilterPanel({ data, filters, onChange }: { data: WorkListReply | undefined; filters: WorkFilters; onChange: (patch: Partial<WorkFilters>) => void }) {
  const facets = data?.facets;
  return (
    <div className="divide-y divide-border/60 [&>*]:py-6 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
      <FacetList label="门类 / 专科大类" facets={facets?.categories ?? []} value={filters.category} onPick={(category) => onChange({ category, major: "", deliverable: "", tool: "" })} />
      {filters.category && (
        <FacetList label="专业" facets={facets?.majors ?? []} value={filters.major} onPick={(major) => onChange({ major, deliverable: "", tool: "" })} />
      )}
      <FacetList label="作品类型" facets={facets?.deliverables ?? []} value={filters.deliverable} nameOf={(facet) => facet.name || facet.value}
        onPick={(deliverable) => onChange({ deliverable, tool: "" })} />
      <ToolChips facets={facets?.tools ?? []} value={filters.tool} onPick={(tool) => onChange({ tool })} />
      <PriceFilter key={`${filters.min}-${filters.max}`} filters={filters} onChange={onChange} />
      <section className="space-y-3.5 px-2" aria-label="只看">
        <h3 className="text-body-sm font-semibold text-foreground">只看</h3>
        <label className="flex items-center justify-between gap-3 text-body">
          有演示 / 讲解视频
          <Switch checked={filters.video} onCheckedChange={(video) => onChange({ video })} />
        </label>
        <label className="flex items-center justify-between gap-3 text-body">
          能在线演示
          <Switch checked={filters.demo} onCheckedChange={(demo) => onChange({ demo })} />
        </label>
      </section>
    </div>
  );
}

/** 已选条件：一行可以横滑的小标签，点 × 去掉一项 */
function ActiveChips({ filters, data, onChange }: { filters: WorkFilters; data: WorkListReply | undefined; onChange: (patch: Partial<WorkFilters>) => void }) {
  const deliverableName = data?.facets.deliverables.find((item) => item.value === filters.deliverable)?.name || filters.deliverable;
  const chips: { key: string; label: string; clear: Partial<WorkFilters> }[] = [];
  if (filters.category) chips.push({ key: "category", label: filters.category, clear: { category: "", major: "" } });
  if (filters.major) chips.push({ key: "major", label: filters.major, clear: { major: "" } });
  if (filters.deliverable) chips.push({ key: "deliverable", label: deliverableName, clear: { deliverable: "" } });
  if (filters.tool) chips.push({ key: "tool", label: filters.tool, clear: { tool: "" } });
  if (filters.min || filters.max) chips.push({ key: "price", label: `¥${filters.min || 0}–${filters.max ? `¥${filters.max}` : "不限"}`, clear: { min: "", max: "" } });
  if (filters.video) chips.push({ key: "video", label: "有视频", clear: { video: false } });
  if (filters.demo) chips.push({ key: "demo", label: "能在线演示", clear: { demo: false } });
  if (!chips.length) return null;
  return (
    <ul className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" aria-label="已选条件">
      {chips.map((chip) => (
        <li key={chip.key} className="bubble-in shrink-0">
          <button
            type="button"
            onClick={() => onChange(chip.clear)}
            className="press inline-flex h-7 items-center gap-1 rounded-full bg-[oklch(0_0_0/0.06)] pl-3 pr-2 text-caption dark:bg-[oklch(1_0_0/0.10)]"
            aria-label={`去掉「${chip.label}」`}
          >
            {chip.key === "tool" && <TechLogo name={chip.label} size={13} decorative />}
            <span data-no-convert={chip.key === "price" || undefined}>{chip.label}</span>
            <X className="size-3 text-muted-foreground" />
          </button>
        </li>
      ))}
      <li className="shrink-0">
        <button type="button" onClick={() => onChange({ ...EMPTY_FILTERS, q: filters.q, sort: filters.sort })} className="h-7 px-2 text-caption text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          清除
        </button>
      </li>
    </ul>
  );
}

/** 一件都还没上架：说清楚在整理，给两条路（按自己的题目做、问客服），不放假商品 */
function ShelfEmpty() {
  return (
    <div className="view-enter relative overflow-hidden rounded-3xl border border-border/70 bg-card px-6 py-14 text-center sm:py-20">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(60%_100%_at_50%_0%,oklch(0_0_0/0.05),transparent)] dark:bg-[radial-gradient(60%_100%_at_50%_0%,oklch(1_0_0/0.06),transparent)]" />
      <div className="relative mx-auto mb-6 flex h-20 w-28 items-end justify-center">
        <span className="bubble-in absolute left-1 top-3 h-14 w-[4.5rem] -rotate-6 rounded-2xl border border-border/80 bg-muted" style={{ animationDelay: "60ms" }} />
        <span className="bubble-in absolute right-1 top-3 h-14 w-[4.5rem] rotate-6 rounded-2xl border border-border/80 bg-muted" style={{ animationDelay: "120ms" }} />
        <span className="bubble-in relative flex h-16 w-20 items-center justify-center rounded-2xl border border-border bg-card shadow-float" style={{ animationDelay: "200ms" }}>
          <PackageOpen className="size-7" strokeWidth={1.4} />
        </span>
      </div>
      <h2 className="relative text-xl font-semibold tracking-tight">第一批成品正在整理上架</h2>
      <p className="relative mx-auto mt-2 max-w-md text-body leading-6 text-muted-foreground">
        等不及可以按自己的题目定制。
      </p>
      <div className="relative mt-7 flex flex-wrap justify-center gap-2">
        <Link to="/capstone/new" className={cn(buttonVariants(), "rounded-full px-5")}>
          按自己的题目做
          <ArrowRight className="size-4" />
        </Link>
        <Link to={supportHref("works_aftersale")} className={cn(buttonVariants({ variant: "outline" }), "rounded-full px-5")}>
          问问客服
        </Link>
      </div>
    </div>
  );
}

function NoMatch({ onClear }: { onClear: () => void }) {
  return (
    <EmptyState icon={Layers} title="没有符合这些条件的成品"
      actions={
        <>
          <Button variant="outline" className="press rounded-full px-5" onClick={onClear}>清除筛选</Button>
          <Link to="/capstone/new" className={cn(buttonVariants({ variant: "ghost" }), "rounded-full px-5")}>按自己的题目做</Link>
        </>
      }>
      少选一两个条件试试，或者按自己的题目定制。
    </EmptyState>
  );
}

export function WorksPage() {
  const [params, setParams] = useSearchParams();
  const { signedIn } = useSession();
  const filters = filtersFrom(params);
  const works = useWorks(filters);
  const [sheet, setSheet] = useState(false);
  const data = works.data;
  const update = (patch: Partial<WorkFilters>) => {
    const next = { ...filters, ...patch, page: "page" in patch ? (patch.page ?? 1) : 1 };
    setParams(filtersToParams(next), { replace: !("page" in patch) });
    if ("page" in patch) window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const clear = () => setParams(filtersToParams({ ...EMPTY_FILTERS, sort: filters.sort }), { replace: true });
  const closed = notOpenYet(works.error);
  const active = activeFilterCount(filters);

  if (closed) {
    return (
      <NotFoundPanel title="「毕设成品」还没开放" actions={<PanelLink to="/" primary>回首页</PanelLink>}>
        <p>还在准备中，开放以后就能直接看、直接下单。</p>
      </NotFoundPanel>
    );
  }

  const emptyShelf = data && data.all_total === 0;
  return (
    <div className="space-y-6">
      <PageIntro pageKey="works" title="毕设成品" intro={INTRO}>
        {signedIn && (
          <Link to="/works/purchases" className={cn(buttonVariants({ variant: "outline" }), "rounded-full")}>
            <ShoppingBag className="size-4" strokeWidth={1.75} />
            已购成品
          </Link>
        )}
      </PageIntro>

      {emptyShelf ? (
        <ShelfEmpty />
      ) : (
        <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12">
          <aside className="hidden lg:block" aria-label="筛选">
            <div className="no-scrollbar sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pb-8 pr-1">
              <FilterPanel data={data} filters={filters} onChange={update} />
            </div>
          </aside>
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <SearchBox value={filters.q} onChange={(q) => update({ q })} placeholder="搜题目、专业、软件" ariaLabel="搜索成品" className="w-full sm:w-72" />
              <Button variant="outline" className="rounded-full lg:hidden" onClick={() => setSheet(true)}>
                <SlidersHorizontal />
                筛选
                {active > 0 && <span className="ml-0.5 rounded-full bg-foreground px-1.5 text-2xs leading-[18px] text-background tabular-nums">{active}</span>}
              </Button>
              <Segmented
                variant="tint"
                ariaLabel="排序"
                value={filters.sort}
                onChange={(sort) => update({ sort })}
                options={SORTS.map((item) => ({ value: item.value, label: item.label }))}
                className="glass-menu glass-flat max-w-full rounded-full sm:ml-auto"
              />
            </div>
            <ActiveChips filters={filters} data={data} onChange={update} />
            {data && !works.isPlaceholderData && (
              <p className="text-caption text-muted-foreground" data-no-convert>{`共 ${data.total} 件`}</p>
            )}
            {works.isLoading ? (
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="正在加载">
                {Array.from({ length: 6 }, (_, index) => (
                  <li key={index}><WorkCardSkeleton /></li>
                ))}
              </ul>
            ) : works.isError ? (
              <LoadError title="成品列表加载失败" error={works.error} retrying={works.isFetching} onRetry={() => void works.refetch()} />
            ) : data && data.items.length === 0 ? (
              <NoMatch onClear={clear} />
            ) : (
              <ul className={cn("grid gap-4 transition-opacity duration-200 sm:grid-cols-2 xl:grid-cols-3", works.isPlaceholderData && "opacity-60")}>
                {data?.items.map((work, index) => (
                  <li key={work.id}><WorkCard work={work} index={index} /></li>
                ))}
              </ul>
            )}
            {data && data.pages > 1 && (
              <nav className="flex items-center justify-center gap-3 pt-4" aria-label="翻页">
                <Button variant="outline" size="sm" disabled={data.page <= 1} onClick={() => update({ page: data.page - 1 })}>
                  <ChevronLeft />
                  上一页
                </Button>
                <span className="text-body-sm tabular-nums text-muted-foreground" data-no-convert>{`${data.page} / ${data.pages}`}</span>
                <Button variant="outline" size="sm" disabled={data.page >= data.pages} onClick={() => update({ page: data.page + 1 })}>
                  下一页
                  <ChevronRight />
                </Button>
              </nav>
            )}
          </div>
        </div>
      )}

      <Sheet
        open={sheet}
        onOpenChange={setSheet}
        title="筛选"
        footer={
          <>
            <Button variant="ghost" onClick={clear}>清除</Button>
            <Button onClick={() => setSheet(false)}>{data ? `看 ${data.total} 件` : "完成"}</Button>
          </>
        }
      >
        <FilterPanel data={data} filters={filters} onChange={update} />
      </Sheet>
    </div>
  );
}
