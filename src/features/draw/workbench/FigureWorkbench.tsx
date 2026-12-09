import { useQuery } from "@tanstack/react-query";
import { ChevronDown, LayoutTemplate, Maximize2, PenTool, WandSparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { CheckDot, choiceClass } from "@/components/ui/choice";
import { Dialog } from "@/components/ui/dialog";
import { InfoTip } from "@/components/ui/infotip";
import { SearchBox } from "@/components/ui/search-box";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Surface } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { useTokenImage } from "@/features/diagrams/diagramApi";
import { api } from "@/lib/api";
import { chipClass } from "@/lib/segmented";
import { cn } from "@/lib/utils";

import { PayTag } from "@/features/billing/PayTag";
import { Lightbox } from "./Lightbox";

/** 「新建图」各页共用的骨架（2026-12-06）。
 *
 *  用户：“每一类图点进去都是各种各样的，能不能做到大一统啊”“虽然底层用到不同的工具或者插件，但是前端也要做到统一呀”。
 *  以前统计图是上中下三张卡、流程图是左卡右小图、工程图是选型条 + 表单 + 结果、图版又是另一套。现在六类图（统计图、流程与
 *  结构图、分析框架图、UML 与软件图、工程与仿真图、设计类图版）都是同一张版：
 *
 *    左栏一张卡，从上到下三段，位置固定：
 *      ①「要画什么」  WorkbenchAsk    —— 这类图的输入件（描述 / 数据 / 参数表单）；下面一行固定是「用示例试一试」+ 字数等
 *      ②「样式」      WorkbenchStyle  —— 一行一项，顺序固定：图型 → 配色（或风格）→ 出图软件；这类图没有的那一项不出现，
 *                                        有的都用同一种控件（图型是 KindField，其余是 OptionChips）
 *      ③  主按钮       WorkbenchAction —— 文案固定「生成」；下面固定两个次要入口「从空白画布开始」「用模板开始」
 *    右栏「预览」     PreviewStage    —— 固定 4:3 的大图框，还没出图时是这种图型、这套样式下的示例，出了图就是你的图；
 *                                        点一下看大图（Lightbox：缩放、拖动、Esc 关）。图框下面是下载等动作和这类图的结果明细。
 *
 *  底层引擎不同只体现在各段里塞什么（槽位），页面自己不再排版。手机上左栏在上、预览在下，都不横向滚动。 */
export function FigureWorkbench({ notice, ask, style, action, preview, className }: {
  /** 整版上面的一条提示（从一键画图带过来的原话、这种图型暂时关着……） */
  notice?: React.ReactNode;
  ask: React.ReactNode;
  /** 没有任何样式可选的图类不传 */
  style?: React.ReactNode;
  action: React.ReactNode;
  preview: React.ReactNode;
  className?: string;
}) {
  return (
    <div data-figure-workbench className={cn("space-y-4", className)}>
      {notice}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start lg:gap-6">
        <Surface className="min-w-0 divide-y divide-border/60 p-0 sm:p-0">
          {ask}
          {style}
          {action}
        </Surface>
        <div className="min-w-0 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:rounded-2xl">{preview}</div>
      </div>
    </div>
  );
}

const SECTION = "space-y-3 p-5 sm:p-6";
const SECTION_TITLE = "flex min-w-0 flex-wrap items-center gap-1.5 text-body-lg font-medium leading-6";

/** ①「要画什么」：标题 + 一句短语（解释收进 ⓘ）→ 输入件 → 固定的一行（用示例试一试、别的给法、右边的字数）。 */
export function WorkbenchAsk({ title = "要画什么", hint, tip, htmlFor, children, onSample, sampleLoading, sampleDisabled, sampled, tools, meta, footer }: {
  title?: string;
  /** 标题下面的一句短语 */
  hint?: React.ReactNode;
  /** ⓘ 里的解释 */
  tip?: string;
  htmlFor?: string;
  children: React.ReactNode;
  /** 「用示例试一试」；这类图这会儿没有示例就不传 */
  onSample?: () => void;
  sampleLoading?: boolean;
  sampleDisabled?: boolean;
  /** 现在摆着的是虚构示例：跟一句说明 */
  sampled?: boolean;
  /** 示例按钮后面的其他给法（上传文件、手工填表……），都用 TextButton */
  tools?: React.ReactNode;
  /** 这一行右边：字数、清空 */
  meta?: React.ReactNode;
  /** 输入件下面还要跟的东西（等待卡、读出的说明、报错） */
  footer?: React.ReactNode;
}) {
  return (
    <div data-workbench-ask className={SECTION}>
      <div className="space-y-1">
        <div className={SECTION_TITLE}>
          {htmlFor ? <label htmlFor={htmlFor}>{title}</label> : <h2>{title}</h2>}
          {tip && <InfoTip text={tip} />}
        </div>
        {hint && <p className="text-body-sm leading-5 text-muted-foreground">{hint}</p>}
      </div>
      {children}
      {(onSample || tools || meta) && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-caption text-muted-foreground">
          <span className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
            {onSample && (
              <TextButton onClick={onSample} loading={sampleLoading} disabled={sampleDisabled}>
                <WandSparkles aria-hidden />
                用示例试一试
              </TextButton>
            )}
            {tools}
          </span>
          {meta && <span className="flex shrink-0 items-center gap-3 tabular-nums">{meta}</span>}
        </div>
      )}
      {sampled && <p className="text-caption leading-5 text-muted-foreground">示例内容是虚构的，仅供体验。</p>}
      {footer}
    </div>
  );
}

/** ②「样式」：里面放 StyleRow，一行一项。 */
export function WorkbenchStyle({ tip, children }: { tip?: string; children: React.ReactNode }) {
  return (
    <div data-workbench-style className={SECTION}>
      <div className={SECTION_TITLE}>
        <h2>样式</h2>
        {tip && <InfoTip text={tip} />}
      </div>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

/** 样式里的一行：左边固定宽的名字（图型 / 配色 / 风格 / 出图软件），右边是控件。手机上名字在控件上面。 */
export function StyleRow({ label, tip, note, children }: { label: string; tip?: string; note?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div data-style-row={label} className="grid min-w-0 gap-x-3 gap-y-1.5 sm:grid-cols-[4.75rem_minmax(0,1fr)]">
      <div className="flex h-8 items-center gap-1 self-start text-body-sm text-muted-foreground max-sm:h-auto">
        <span>{label}</span>
        {tip && <InfoTip text={tip} />}
      </div>
      <div className="min-w-0 space-y-1.5">
        {children}
        {note && <p className="text-caption leading-5 text-muted-foreground">{note}</p>}
      </div>
    </div>
  );
}

export type ChipOption = { id: string; label: string; colors?: string[]; hint?: string };

function Swatch({ colors }: { colors: string[] }) {
  return (
    <span aria-hidden className="flex h-3.5 w-8 shrink-0 overflow-hidden rounded-xs ring-1 ring-black/15 dark:ring-white/25">
      {colors.slice(0, 4).map((color, index) => (
        <span key={`${color}-${index}`} className="h-full flex-1" style={{ backgroundColor: color }} />
      ))}
    </span>
  );
}

/** 样式里所有「几选一」共用的一排选项：小色卡（有颜色的才有）+ 名字。配色、风格、出图软件都是它。
 *  选项多（统计图十几套配色）时先摆前几个，「全部 N 种」展开；选中的那一个始终摆在看得见的地方。 */
export function OptionChips({ label, options, value, onChange, disabled, limit = 6 }: {
  /** 读屏用的名字（和所在 StyleRow 的名字一样） */
  label: string;
  options: ChipOption[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  limit?: number;
}) {
  const [open, setOpen] = useState(false);
  const shown = useMemo(() => {
    if (open || options.length <= limit + 1) return options;
    const head = options.slice(0, limit);
    const current = options.find((item) => item.id === value);
    return current && !head.includes(current) ? [...head.slice(0, limit - 1), current] : head;
  }, [open, options, value, limit]);
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {shown.map((item) => {
        const on = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={on}
            title={item.hint}
            disabled={disabled}
            onClick={() => !on && onChange(item.id)}
            className={cn(
              "press inline-flex h-8 max-w-full items-center gap-2 rounded-lg px-2.5 text-body-sm leading-4 outline-none ring-1 ring-inset transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60",
              on ? "bg-foreground/[0.07] text-foreground ring-foreground/30" : "text-muted-foreground ring-border hover:bg-foreground/[0.03] hover:text-foreground",
            )}
          >
            {item.colors && item.colors.length > 0 && <Swatch colors={item.colors} />}
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
      {options.length > limit + 1 && (
        <TextButton className="ml-1" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? "收起" : `全部 ${options.length} 种`}
        </TextButton>
      )}
    </div>
  );
}

/** 「图型」那一项：现在选的是哪一种（小示例图 + 名字），点开在对话框里换。六类图换图型都从这一个位置、这一个样子进。 */
export function KindField({ name, thumb, version = "", glyph, note, dialogTitle = "换一种图型", disabled, open, onOpenChange, children }: {
  /** 现在选的图型的名字；还没选是空串 */
  name: string;
  /** 这种图型的示例图地址（带令牌取） */
  thumb?: string;
  version?: string;
  /** 没有示例图时的小图标 */
  glyph?: React.ReactNode;
  /** 名字后面的一小句（如「系统自动挑」「已选定」） */
  note?: React.ReactNode;
  dialogTitle?: string;
  disabled?: boolean;
  /** 要自己控制对话框开关（地址带了专业、要一进来就摆开）时给 */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** 对话框里的图型清单；close() 收起对话框（选完一种调它） */
  children: (close: () => void) => React.ReactNode;
}) {
  const [inner, setInner] = useState(false);
  const shown = open ?? inner;
  const setShown = (next: boolean) => {
    setInner(next);
    onOpenChange?.(next);
  };
  const url = useTokenImage(thumb ?? "", Boolean(thumb), version);
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <button
          type="button"
          data-kind-field
          disabled={disabled}
          aria-haspopup="dialog"
          onClick={() => setShown(true)}
          className="press inline-flex h-8 min-w-0 max-w-full items-center gap-2 rounded-lg pl-1 pr-2 text-body-sm outline-none ring-1 ring-inset ring-border transition-colors hover:bg-foreground/[0.03] focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60"
        >
          <span className="grid h-6 w-8 shrink-0 place-items-center overflow-hidden rounded-xs bg-white ring-1 ring-black/10">
            {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : glyph}
          </span>
          <span className={cn("truncate", name ? "text-foreground" : "text-muted-foreground")}>{name || "选一种图型"}</span>
          <ChevronDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
        {note && <span className="text-caption leading-5 text-muted-foreground">{note}</span>}
      </div>
      <Dialog open={shown} onOpenChange={setShown} title={dialogTitle} wide>
        <div className="mt-4">{shown && children(() => setShown(false))}</div>
      </Dialog>
    </>
  );
}

export type GalleryItem = { id: string; name: string; group?: string; thumb?: string; version?: string; summary?: string; glyph?: React.ReactNode; tag?: string };

function GalleryCard({ item, active, onPick }: { item: GalleryItem; active: boolean; onPick: () => void }) {
  const url = useTokenImage(item.thumb ?? "", Boolean(item.thumb), item.version ?? "");
  return (
    <button type="button" aria-pressed={active} title={item.summary} onClick={onPick} className={choiceClass({ active, className: "press min-w-0 rounded-xl p-1.5" })}>
      <CheckDot on={active} corner />
      <span className="grid aspect-[4/3] place-items-center overflow-hidden rounded-lg bg-white ring-1 ring-black/[0.04]">
        {url ? <img src={url} alt="" loading="lazy" className="h-full w-full object-contain" /> : item.thumb ? <Skeleton className="h-full w-full rounded-none" /> : item.glyph}
      </span>
      <span className={cn("mt-1.5 line-clamp-2 block px-0.5 text-caption leading-[1.35] sm:text-body-sm", active ? "font-medium text-foreground" : "text-foreground/85")}>{item.name}</span>
      {item.tag && <span className="block truncate px-0.5 text-caption leading-4 text-muted-foreground">{item.tag}</span>}
    </button>
  );
}

/** 换图型对话框里通用的图型清单：分组胶囊 + 搜索 + 一格一张示例图。各类图把自己的目录整理成 GalleryItem 传进来就行；
 *  工程与仿真图分专业 → 小类两层，用它自己的 KindPicker 放进同一个对话框。 */
export function KindGallery({ items, groups, value, onPick, loading, empty = "图型清单没读到，稍后再试。" }: {
  items: GalleryItem[];
  /** 分组的顺序；不给就不分组 */
  groups?: string[];
  value: string;
  onPick: (id: string) => void;
  loading?: boolean;
  empty?: string;
}) {
  const current = items.find((item) => item.id === value);
  const listed = (groups ?? []).filter((name) => items.some((item) => item.group === name));
  const [group, setGroup] = useState("");
  const [query, setQuery] = useState("");
  const shownGroup = group || current?.group || listed[0] || "";
  const keyword = query.trim().toLowerCase();
  const shown = keyword
    ? items.filter((item) => [item.name, item.group ?? "", item.id].some((text) => text.toLowerCase().includes(keyword)))
    : listed.length > 1 ? items.filter((item) => item.group === shownGroup) : items;
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-5" aria-hidden>
        {Array.from({ length: 10 }, (_, index) => <Skeleton key={index} className="aspect-[4/3] rounded-xl" />)}
      </div>
    );
  }
  if (!items.length) return <p className="py-6 text-center text-body-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="space-y-3">
      {items.length > 10 && <SearchBox value={query} onChange={setQuery} placeholder="搜图型" ariaLabel="搜图型" className="max-w-xs" />}
      {!keyword && listed.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {listed.map((name) => (
            <button key={name} type="button" aria-pressed={name === shownGroup} onClick={() => setGroup(name)} className={chipClass({ active: name === shownGroup, className: "min-h-8" })}>
              {name}
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="py-6 text-center text-body-sm text-muted-foreground">没有找到，换个词试试。</p>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
          {shown.map((item) => (
            <GalleryCard key={item.id} item={keyword && item.group ? { ...item, tag: item.group } : item} active={item.id === value} onPick={() => onPick(item.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

/** ③ 主按钮那一段：文案固定「生成」（各类图同一个位置、同一个说法）；旁边可以跟「停止」这类；
 *  下面固定是两个次要入口——从空白画布开始、用模板开始。 */
export function WorkbenchAction({ onClick, loading, disabled, label = "生成", product, tip, extra, error, status, startKind, startExtra }: {
  onClick: () => void;
  loading?: boolean;
  disabled?: boolean;
  /** 只有「没存上，再存一次」这类恢复动作才换文案 */
  label?: string;
  /** 这类图在价目里的产品 id：今天免费次数用完后，主按钮上写这一次的价 */
  product?: string;
  /** 主按钮旁 ⓘ：计不计次、点了会发生什么 */
  tip?: string;
  /** 主按钮同一排的次要按钮（停止、清空） */
  extra?: React.ReactNode;
  /** 没做成的原因：摆在按钮上方 */
  error?: React.ReactNode;
  /** 正在做什么（等待卡） */
  status?: React.ReactNode;
  /** 两个次要入口带哪种画布图型过去；不是画布图型的不传 */
  startKind?: string;
  /** 这类图另有的入口（E-R 图的「按建表 SQL 出图」），和上面两个同一个样子 */
  startExtra?: React.ReactNode;
}) {
  const query = startKind ? `?kind=${encodeURIComponent(startKind)}` : "";
  const link = "relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-md text-body-sm leading-5 text-muted-foreground underline-offset-4 outline-none transition-colors hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-3.5";
  return (
    <div data-workbench-action className={SECTION}>
      {error}
      {status}
      <div className="flex flex-wrap items-center gap-3">
        <Button data-workbench-primary className="press max-sm:h-11 max-sm:flex-1 sm:min-w-28" loading={loading} disabled={disabled} onClick={onClick}>
          {label}
          {product && <PayTag product={product} />}
        </Button>
        {extra}
        {tip && <InfoTip text={tip} />}
      </div>
      <nav aria-label="别的开始方式" className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-0.5">
        <Link to={`/diagrams/new${query}`} className={link}>
          <PenTool aria-hidden strokeWidth={1.75} />
          从空白画布开始
        </Link>
        <Link to={`/draw/templates${query}`} className={link}>
          <LayoutTemplate aria-hidden strokeWidth={1.75} />
          用模板开始
        </Link>
        {startExtra}
      </nav>
    </div>
  );
}

/** 没做成时摆在主按钮上方的那一句，各页一个样子。 */
export function WorkbenchError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-xl bg-destructive/[0.07] px-3.5 py-2.5 text-body-sm leading-6 text-destructive">
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

/** 右栏「预览」：固定 4:3 的大图框（白纸底，深色模式也是白底——放进论文就是白底）。
 *
 *  - 还没出图：摆这种图型、这套样式下的示例（sample）。换图型、配色、风格、出图软件，示例跟着换（地址变了就重新取，
 *    服务端渲染、磁盘长期缓存；页面内 useTokenImage 记着取过的）。新图到之前旧图留着、压暗一点，不闪白块；
 *  - 示例图的地址带 ?v=<内容指纹>（12-06）：示例随图型 / 配色 / 出图软件变，目录里没法事先给每种组合的指纹，先问
 *    /tools/preview-key（几十字节）再取图，图就能在浏览器里长期缓存，换来换去不再重新下载；问不到就不带 ?v= 照旧取；
 *  - 出了图：摆你的图（src，一般是 data URL）；
 *  - 点图框或右下角的放大镜看大图。
 *  tabs：一次出几张图的（工程图）在图框上面切；actions：下载、送进画布；children：这类图的结果明细。 */
export function PreviewStage({ title = "预览", src, sample, sampleVersion = "", alt, badge, updating, loading, fallback, caption, tabs, actions, notice, children }: {
  title?: string;
  /** 你的图（出了图才有） */
  src?: string;
  /** 示例图的接口地址（带令牌取）；src 有值时不用它 */
  sample?: string;
  sampleVersion?: string;
  alt: string;
  /** 标题右边的小标签（待调研设计稿、由谁绘制……） */
  badge?: React.ReactNode;
  /** 正在重画：旧图压暗、右上角转圈 */
  updating?: boolean;
  /** 第一张图还没回来（正在生成）：骨架 */
  loading?: boolean;
  /** 既没有你的图也没有示例图时摆的（图型的手绘小图标） */
  fallback?: React.ReactNode;
  /** 图框下面的一句 */
  caption?: React.ReactNode;
  tabs?: React.ReactNode;
  actions?: React.ReactNode;
  /** 图框上面的提醒（参数改过了、结果还是上次的） */
  notice?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const [zoomed, setZoomed] = useState(false);
  const wantKey = !src && Boolean(sample) && !sampleVersion;
  const key = useQuery({
    queryKey: ["preview-key", sample],
    queryFn: () => api.get<{ v?: string }>(`/tools/preview-key?thumb=${encodeURIComponent(sample ?? "")}`),
    enabled: wantKey,
    staleTime: Infinity,
    gcTime: 30 * 60 * 1000,
    retry: false,
  });
  const keyReady = !wantKey || key.isFetched;
  const sampleUrl = useTokenImage(src ? "" : sample ?? "", !src && Boolean(sample) && keyReady, sampleVersion || key.data?.v || "");
  // 换样式时新示例还没取到：先留着上一张
  const [lastSample, setLastSample] = useState("");
  if (sampleUrl && sampleUrl !== lastSample) setLastSample(sampleUrl);
  const isSample = !src;
  const shown = src || sampleUrl || (sample ? lastSample : "");
  const stale = Boolean(updating) || (isSample && Boolean(sample) && !sampleUrl && Boolean(lastSample));
  return (
    <Surface data-preview-stage className="min-w-0 space-y-3" aria-busy={updating || loading || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className={SECTION_TITLE}>
          <h2>{title}</h2>
          <span data-preview-state className="rounded-full bg-muted px-2 py-0.5 text-caption font-normal leading-4 text-muted-foreground">{isSample ? "示例" : "你的图"}</span>
        </div>
        {badge}
      </div>
      {notice}
      {tabs}
      <div className="group relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-white ring-1 ring-black/[0.06] dark:ring-white/10">
        {loading && !shown ? (
          <Skeleton className="h-full w-full rounded-none" />
        ) : shown ? (
          <button type="button" aria-label="看大图" data-preview-zoom className="block h-full w-full cursor-zoom-in outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50" onClick={() => setZoomed(true)}>
            <img src={shown} alt={alt} data-preview-image className={cn("h-full w-full object-contain p-2 transition-opacity duration-200 sm:p-3", stale && "opacity-50")} />
          </button>
        ) : sample ? (
          <Skeleton className="h-full w-full rounded-none" />
        ) : (
          <div className="grid h-full w-full place-items-center">{fallback}</div>
        )}
        {shown && (
          <span aria-hidden className="pointer-events-none absolute bottom-2.5 right-2.5 grid size-8 place-items-center rounded-full bg-neutral-900/70 text-white opacity-70 transition-opacity group-hover:opacity-100">
            <Maximize2 className="size-4" />
          </span>
        )}
        {stale && shown && <Spinner size="sm" label="正在更新" className="absolute right-3 top-3 text-neutral-400" />}
      </div>
      {caption && <p className="text-caption leading-5 text-muted-foreground">{caption}</p>}
      {actions && <div className="flex flex-wrap items-center gap-x-3 gap-y-2">{actions}</div>}
      {children}
      {zoomed && shown && <Lightbox src={shown} alt={alt} onClose={() => setZoomed(false)} />}
    </Surface>
  );
}

/** 手机上出完图滚到预览（预览在表单下面）。 */
export function scrollToPreview() {
  if (!window.matchMedia("(max-width: 1023px)").matches) return;
  window.setTimeout(() => document.querySelector("[data-preview-stage]")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
}
