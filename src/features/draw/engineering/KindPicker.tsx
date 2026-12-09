import { useMemo, useState } from "react";

import { chipClass } from "@/lib/segmented";
import { SearchBox } from "@/components/ui/search-box";
import { PreviewKindCard } from "@/features/draw/PreviewKindCard";

import type { Catalog, Kind, KindItem } from "./types";

/** 选图型：专业组（一排胶囊，按服务端给的顺序）→ 组内按小类分段 → 每种一张按示例真算出来的小图。
 *
 *  图型有七八十种，不能一长串平铺：一次只摆一个专业组（十来种），别的组点胶囊切过去；记不清在哪个组就搜
 *  （名称、短名、小类、专业组都认），搜到的跨组列出来、每张下面带着它在哪个组。 */

const SEARCH_LIMIT = 24;

type Section = { category: string; items: KindItem[] };

function sectionsOf(items: KindItem[]): Section[] {
  const out: Section[] = [];
  for (const item of items) {
    const category = item.category || "其他";
    const hit = out.find((section) => section.category === category);
    if (hit) hit.items.push(item);
    else out.push({ category, items: [item] });
  }
  return out;
}

export function KindPicker({
  catalog,
  current,
  group,
  onGroup,
  onPick,
}: {
  catalog: Catalog;
  current: KindItem;
  /** 现在摆着哪个专业组 */
  group: string;
  onGroup: (id: string) => void;
  onPick: (id: Kind) => void;
}) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => {
    const listed = catalog.groups ?? [];
    const counts = new Map<string, number>();
    for (const item of catalog.items) counts.set(item.group ?? "", (counts.get(item.group ?? "") ?? 0) + 1);
    return listed.filter((item) => counts.get(item.id)).map((item) => ({ ...item, count: counts.get(item.id) ?? 0 }));
  }, [catalog]);
  const groupName = (id?: string) => groups.find((item) => item.id === id)?.name ?? "";
  const keyword = query.trim().toLowerCase();
  const found = useMemo(() => {
    if (!keyword) return [];
    return catalog.items.filter((item) =>
      [item.name, item.short, item.category ?? "", groupName(item.group), item.id].some((text) => text.toLowerCase().includes(keyword)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- groupName 只读 groups
  }, [catalog, keyword, groups]);
  const sections = useMemo(
    () => sectionsOf(groups.length ? catalog.items.filter((item) => item.group === group) : catalog.items),
    [catalog, group, groups.length],
  );
  const card = (item: KindItem, where?: string) => (
    <li key={item.id} className="min-w-0">
      <PreviewKindCard
        previewPath={`/tools/engineering-figures/preview/${encodeURIComponent(item.id)}`}
        version={item.preview_v}
        label={item.name}
        summary={item.summary}
        active={item.id === current.id}
        onPick={() => onPick(item.id)}
      />
      {where && <p className="mt-0.5 truncate px-2 text-caption leading-4 text-muted-foreground">{where}</p>}
    </li>
  );
  const grid = "grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7 xl:grid-cols-8";

  return (
    <section aria-label="选图型" className="space-y-4">
      <div className="space-y-3">
        <SearchBox value={query} onChange={setQuery} placeholder="搜图型，如 配筋、齿轮、潮流" ariaLabel="搜图型" className="w-full sm:max-w-xs" />
        {groups.length > 1 && (
          <div className="-mx-4 min-w-0 sm:mx-0">
            <ul
              aria-label="专业"
              className="flex items-center gap-1 overflow-x-auto px-4 [mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%-16px),transparent)] [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:px-0 sm:[mask-image:none] [&::-webkit-scrollbar]:hidden"
            >
              {groups.map((item) => {
                const active = !keyword && item.id === group;
                return (
                  <li key={item.id} className="shrink-0">
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setQuery("");
                        onGroup(item.id);
                      }}
                      className={chipClass({ active })}
                    >
                      {item.name}
                      <span className="text-caption tabular-nums text-muted-foreground">{item.count}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {keyword ? (
        found.length ? (
          <div className="space-y-2">
            <p className="text-caption text-muted-foreground">{`找到 ${found.length} 种${found.length > SEARCH_LIMIT ? `，先看前 ${SEARCH_LIMIT} 种，再多打几个字缩小范围` : ""}`}</p>
            <ul className={grid}>{found.slice(0, SEARCH_LIMIT).map((item) => card(item, [groupName(item.group), item.category].filter(Boolean).join(" · ")))}</ul>
          </div>
        ) : (
          <p className="rounded-xl bg-muted/50 px-4 py-6 text-center text-body-sm text-muted-foreground">没有找到这种图。换个说法试试，或者点上面的专业看看都有哪些。</p>
        )
      ) : (
        <div className="space-y-4">
          {sections.map((section) => (
            <div key={section.category} className="grid gap-x-4 gap-y-1.5 md:grid-cols-[6.5rem_minmax(0,1fr)]">
              <h3 className="text-caption leading-5 text-muted-foreground md:pt-2">{section.category}</h3>
              <ul className={grid}>{section.items.map((item) => card(item))}</ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
