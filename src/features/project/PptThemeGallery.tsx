import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { api, notifyUnauthorized, readSession } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/infotip";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { TextButton } from "@/components/ui/text-button";
import { cn } from "@/lib/utils";
import { CheckDot, choiceClass } from "@/components/ui/choice";

/** 答辩 PPT 的模板库：更多设置里"模板 · 换一个"点开的抽屉。
 *
 *  顶上一组"推荐"（第一格是不选时自动用的那套，有校徽就是学校主题），下面"全部"按版式、颜色两个下拉筛，网格里是封面缩略图，
 *  滚到哪儿才取到哪儿（带令牌取图，<img src> 带不上 Authorization）。点一格就选中打勾、马上生效，点第一格（自动）回到自动。
 *  接口（backend/ppt_theme_routes.py）：
 *  - GET /projects/{id}/ppt-themes：auto、recommended、chosen（上次选的）、teacherTemplate、total；
 *  - GET /ppt/themes?family=&palette=&offset=&limit=：目录一页 + 筛选项；
 *  - GET /ppt/themes/{id}/preview.png?v=…：480×270 的封面预览，同一版画法浏览器缓存一周。 */

export type PptThemeEntry = {
  id: string;
  name: string;
  family: string;
  familyName: string;
  palette: string;
  paletteName: string;
  font: string;
  fontName: string;
  variant: number;
  colors: string[];
  darkCover: boolean;
  preview: string;
  /** 内容页样张（这套主题里卡片、页眉页脚、章节标记的样子）：preview.png?page=layout */
  layoutPreview?: string;
  school?: string;
};

export type ProjectPptThemes = {
  auto: PptThemeEntry & { reason: "school" | "major"; reasonText: string };
  recommended: PptThemeEntry[];
  discipline: { key: string; name: string };
  school: string;
  schoolTheme: boolean;
  chosen: PptThemeEntry | null;
  used: PptThemeEntry | { id: "template" } | null;
  teacherTemplate: { name: string } | null;
  total: number;
  version: string;
};

type GalleryPage = {
  total: number;
  offset: number;
  limit: number;
  items: PptThemeEntry[];
  families: { key: string; name: string }[];
  palettes: { key: string; name: string; colors: string[] }[];
  version: string;
};

const PAGE_SIZE = 36;

export function useProjectPptThemes(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["ppt-themes", projectId],
    queryFn: () => api.get<ProjectPptThemes>(`/projects/${projectId}/ppt-themes`),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

/** 一格上写的名字：学校主题用"校名 · 版式"，系统主题"版式 · 配色"（字体另在旁边小字标）。 */
export function themeLabel(entry: Pick<PptThemeEntry, "name" | "familyName" | "paletteName" | "school">): string {
  return entry.school ? entry.name : `${entry.familyName} · ${entry.paletteName}`;
}

function fontLabel(entry: PptThemeEntry): string {
  const font = entry.fontName.replace("标题", "");
  return entry.variant === 2 ? `${font} · 版式二` : font;
}

// ───────────────────────── 缩略图：滚到才取、带令牌、全页共用一份缓存 ─────────────────────────

const resolved = new Map<string, string>();
const pending = new Map<string, Promise<string>>();
const MAX_CACHED = 400;
const MAX_PARALLEL = 4;
let running = 0;
const waiting: (() => void)[] = [];

function throttled<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      running += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          running -= 1;
          waiting.shift()?.();
        });
    };
    if (running < MAX_PARALLEL) run();
    else waiting.push(run);
  });
}

function remember(url: string, objectUrl: string) {
  resolved.set(url, objectUrl);
  if (resolved.size <= MAX_CACHED) return;
  const oldest = resolved.keys().next().value;
  if (oldest !== undefined && oldest !== url) {
    URL.revokeObjectURL(resolved.get(oldest) ?? "");
    resolved.delete(oldest);
  }
}

function loadPreview(url: string): Promise<string> {
  const done = resolved.get(url);
  if (done) return Promise.resolve(done);
  const inflight = pending.get(url);
  if (inflight) return inflight;
  const promise = throttled(async () => {
    const { token } = readSession();
    const response = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (response.status === 401 && token) notifyUnauthorized();
    if (!response.ok) throw new Error(String(response.status));
    const objectUrl = URL.createObjectURL(await response.blob());
    remember(url, objectUrl);
    return objectUrl;
  }).finally(() => pending.delete(url));
  pending.set(url, promise);
  return promise;
}

// 一个观察器管所有格子：格子进到可视区（提前 240px）才去取图
const watchers = new Map<Element, () => void>();
let observer: IntersectionObserver | null = null;

function whenVisible(element: Element, callback: () => void): () => void {
  if (typeof IntersectionObserver === "undefined") {
    callback();
    return () => {};
  }
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const fire = watchers.get(entry.target);
        watchers.delete(entry.target);
        observer?.unobserve(entry.target);
        fire?.();
      }
    },
    { rootMargin: "240px 0px" },
  );
  watchers.set(element, callback);
  observer.observe(element);
  return () => {
    watchers.delete(element);
    observer?.unobserve(element);
  };
}

const HEX = /^[0-9a-fA-F]{6}$/;

/** 一张封面缩略图（16:9）：没取到之前是一块安静的灰底，取到了渐显；取不到就摆这套的三种颜色，照样能选。 */
export function ThemeCover({ entry, className }: { entry: Pick<PptThemeEntry, "preview" | "colors">; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState<{ url: string; src: string; instant: boolean } | null>(() => {
    const hit = resolved.get(entry.preview);
    return hit ? { url: entry.preview, src: hit, instant: true } : null;
  });
  const [failed, setFailed] = useState("");
  const current = shown?.url === entry.preview ? shown : null;

  useEffect(() => {
    const element = ref.current;
    if (!element || resolved.has(entry.preview)) {
      const hit = resolved.get(entry.preview);
      if (hit) setShown({ url: entry.preview, src: hit, instant: true });
      return;
    }
    let live = true;
    const stop = whenVisible(element, () => {
      loadPreview(entry.preview).then(
        (src) => live && setShown({ url: entry.preview, src, instant: false }),
        () => live && setFailed(entry.preview),
      );
    });
    return () => {
      live = false;
      stop();
    };
  }, [entry.preview]);

  const swatches = entry.colors.filter((color) => HEX.test(color)).slice(0, 3);
  return (
    <span ref={ref} className={cn("relative block aspect-video overflow-hidden bg-muted", className)}>
      {!current && failed === entry.preview ? (
        <span aria-hidden className="absolute inset-0 flex items-center justify-center gap-1.5">
          {swatches.map((color) => (
            <span key={color} className="size-3 rounded-full ring-1 ring-black/5" style={{ background: `#${color}` }} />
          ))}
        </span>
      ) : (
        !current && <span aria-hidden className="skeleton absolute inset-0 rounded-none" />
      )}
      {current && <FadeImage key={current.src} src={current.src} instant={current.instant} />}
    </span>
  );
}

/** 设置行里的两张小图：封面 + 内容页样张（同一套主题里内容页的卡片、页眉页脚长什么样，版式和配色是一家人）；
 *  接口没给样张（老缓存）就只摆封面。 */
export function ThemeThumbs({ entry }: { entry: Pick<PptThemeEntry, "preview" | "colors" | "layoutPreview"> }) {
  return (
    <span className="flex shrink-0 items-center gap-1">
      <ThemeCover entry={entry} className="w-12 shrink-0 rounded-xs ring-1 ring-border" />
      {entry.layoutPreview && (
        <ThemeCover entry={{ preview: entry.layoutPreview, colors: entry.colors }} className="w-12 shrink-0 rounded-xs ring-1 ring-border" />
      )}
    </span>
  );
}

/** 取到的图渐显（300ms）；这一页里已经取过的直接显示，重开抽屉不闪。系统关了动效就直接显示。 */
function FadeImage({ src, instant }: { src: string; instant: boolean }) {
  const [loaded, setLoaded] = useState(instant);
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      onLoad={() => setLoaded(true)}
      className={cn(
        "absolute inset-0 size-full object-cover",
        !instant && "transition-opacity duration-300 ease-[var(--ease-apple)] motion-reduce:transition-none",
        loaded ? "opacity-100" : "opacity-0",
      )}
    />
  );
}

function ThemeTile({
  entry,
  selected,
  badge,
  onSelect,
}: {
  entry: PptThemeEntry;
  selected: boolean;
  badge?: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={badge ? `${badge}：${entry.name}` : entry.name}
      title={entry.name}
      onClick={onSelect}
      className={choiceClass({ active: selected, className: "press group min-w-0 rounded-xl p-1.5" })}
    >
      <span className="relative block rounded-lg ring-1 ring-black/[0.06] dark:ring-white/[0.08]">
        <ThemeCover entry={entry} className="rounded-lg" />
        {badge && (
          <span className="absolute left-1.5 top-1.5 rounded-full bg-background/90 px-1.5 py-px text-2xs font-medium text-foreground shadow-xs backdrop-blur">
            {badge}
          </span>
        )}
        <CheckDot on={selected} corner className="right-1.5 top-1.5" />
      </span>
      <span className="mt-1.5 flex min-w-0 items-baseline gap-1.5 px-0.5 text-caption leading-4">
        <span className={cn("min-w-0 truncate", selected ? "font-medium text-foreground" : "text-foreground/80")}>{themeLabel(entry)}</span>
        {!entry.school && <span className="shrink-0 text-2xs text-muted-foreground">{fontLabel(entry)}</span>}
      </span>
    </button>
  );
}

function TileSkeletons({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <span key={index} aria-hidden className="block">
          <span className="skeleton block aspect-video rounded-lg" />
          <span className="skeleton mt-2 block h-3 w-2/3 rounded" />
        </span>
      ))}
    </>
  );
}

const GRID = "grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3";

/** 模板库抽屉。selectedId 是当前生效的那套（没选就是自动那套的 ID）；onSelect(null) = 回到自动。 */
export function PptThemeGallery({
  open,
  onOpenChange,
  themes,
  loading,
  failed,
  onRetry,
  selected,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  themes: ProjectPptThemes | undefined;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  /** 客户选的那套；null = 自动 */
  selected: PptThemeEntry | null;
  onSelect: (entry: PptThemeEntry | null) => void;
}) {
  const [family, setFamily] = useState("");
  const [palette, setPalette] = useState("");
  const sentinel = useRef<HTMLDivElement>(null);
  const auto = themes?.auto;
  const selectedId = selected?.id ?? auto?.id ?? "";

  const gallery = useInfiniteQuery({
    queryKey: ["ppt-theme-gallery", family, palette],
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams({ offset: String(pageParam), limit: String(PAGE_SIZE) });
      if (family) query.set("family", family);
      if (palette) query.set("palette", palette);
      return api.get<GalleryPage>(`/ppt/themes?${query}`);
    },
    initialPageParam: 0,
    getNextPageParam: (last) => (last.offset + last.items.length < last.total ? last.offset + last.items.length : undefined),
    enabled: open,
    staleTime: 10 * 60 * 1000,
  });
  const first = gallery.data?.pages[0];
  const items = gallery.data?.pages.flatMap((page) => page.items) ?? [];
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = gallery;

  // 滚到底自动接着取下一页
  useEffect(() => {
    const element = sentinel.current;
    if (!open || !element || !hasNextPage || typeof IntersectionObserver === "undefined") return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: "400px 0px" },
    );
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [open, hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  const pick = (entry: PptThemeEntry) => onSelect(auto && entry.id === auto.id ? null : entry);
  const current = selected ?? auto ?? null;

  const familyOptions = [{ value: "all", label: "全部版式" }, ...(first?.families ?? []).map((item) => ({ value: item.key, label: item.name }))];
  const paletteOptions = [
    { value: "all", label: "全部颜色" },
    ...(first?.palettes ?? []).map((item) => ({
      value: item.key,
      label: (
        <span className="flex items-center gap-2">
          <span aria-hidden className="size-3 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: HEX.test(item.colors[0] ?? "") ? `#${item.colors[0]}` : undefined }} />
          {item.name}
        </span>
      ),
    })),
  ];

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      className="sm:w-[min(640px,calc(100vw-1.5rem))]"
      title={
        <span className="inline-flex items-center gap-1.5">
          模板库
          <InfoTip text="模板都是本站自己设计的，一套管整份 PPT：封面、目录、过渡页和内容页用同一套版式、配色与字体。缩略图是封面，题目是示例文字，生成时换成你的。不选就自动用推荐的第一套；传了老师的模板则按老师的排。" />
        </span>
      }
      description={themes ? `${themes.total} 套可选，点一下就换` : "点一下就换"}
      footer={
        <>
          <span className="mr-auto min-w-0 truncate text-body-sm text-muted-foreground">
            {current ? `${selected ? "已选" : "自动"} · ${themeLabel(current)}` : null}
          </span>
          {selected && <TextButton onClick={() => onSelect(null)}>回到自动</TextButton>}
          <Button size="sm" onClick={() => onOpenChange(false)}>
            完成
          </Button>
        </>
      }
    >
      <section aria-label="推荐">
        <div className="mb-2.5 flex items-baseline justify-between gap-3">
          <h3 className="text-body-sm font-medium">推荐</h3>
          {auto && <span className="min-w-0 truncate text-caption text-muted-foreground">{auto.reasonText}</span>}
        </div>
        {failed ? (
          <p className="text-body-sm text-muted-foreground">
            模板库没打开。 <TextButton onClick={onRetry}>再试一次</TextButton>
          </p>
        ) : (
          <div className={GRID}>
            {loading || !themes ? (
              <TileSkeletons count={6} />
            ) : (
              themes.recommended.map((entry, index) => (
                <ThemeTile
                  key={entry.id}
                  entry={entry}
                  badge={index === 0 ? "自动" : undefined}
                  selected={entry.id === selectedId}
                  onSelect={() => pick(entry)}
                />
              ))
            )}
          </div>
        )}
      </section>

      <section aria-label="全部模板" className="mt-8">
        <div className="mb-2.5 flex flex-wrap items-center gap-2">
          <h3 className="mr-auto text-body-sm font-medium">
            全部
            {first && <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">{`${first.total} 套`}</span>}
          </h3>
          <Select size="sm" className="w-[7.25rem] rounded-full" value={family || "all"} onValueChange={(value) => setFamily(value === "all" ? "" : value)} options={familyOptions} disabled={!first} />
          <Select size="sm" className="w-[7.25rem] rounded-full" value={palette || "all"} onValueChange={(value) => setPalette(value === "all" ? "" : value)} options={paletteOptions} disabled={!first} />
        </div>
        {gallery.isError ? (
          <p className="text-body-sm text-muted-foreground">
            没取到模板列表。 <TextButton onClick={() => void gallery.refetch()}>再试一次</TextButton>
          </p>
        ) : (
          // 换了筛选，网格整个轻轻上浮淡入一次（master 的 view-enter；关了动效就直接换）
          <div key={`${family}|${palette}`} className="view-enter relative">
            <div className={GRID}>
              {items.map((entry) => (
                <ThemeTile key={entry.id} entry={entry} selected={entry.id === selectedId} onSelect={() => pick(entry)} />
              ))}
              {(gallery.isPending || isFetchingNextPage) && <TileSkeletons count={gallery.isPending ? 9 : 3} />}
            </div>
            {/* 离底还有几行时就去取下一页：哨兵放在列表底部往上一段 */}
            <div ref={sentinel} aria-hidden className="pointer-events-none absolute bottom-[min(480px,100%)] left-0 h-px w-px" />
          </div>
        )}
        {first && !first.total && <p className="text-body-sm text-muted-foreground">没有这样的模板，换个颜色或版式试试。</p>}
      </section>
    </Sheet>
  );
}
