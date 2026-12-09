import {
  ArrowRight, BadgeCheck, Check, CircleSlash, Clock, FileArchive, Flag, Globe, HardDriveDownload, Heart, MessageCircle, Minus, PlayCircle,
  ShieldCheck, Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { NotFoundPanel, PanelLink } from "@/components/NotFound";
import { TechChip } from "@/components/TechLogo";
import { Button, buttonVariants } from "@/components/ui/button";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { FileTree } from "@/features/works/FileTree";
import { supportHref } from "@/features/support/contacts";
import { MediaGallery } from "@/features/works/MediaGallery";
import { NoReturnConfirm, PurchaseDialog } from "@/features/works/PurchaseDialog";
import { ReportDialog } from "@/features/works/ReportDialog";
import { PlatformGlyph } from "@/features/works/VideoEmbed";
import { BadgeIcons, WorkCard } from "@/features/works/WorkCard";
import { useFavorite, useWork, type WorkDetail, yuan } from "@/features/works/worksApi";
import { ApiError, notOpenYet } from "@/lib/api";
import { useSession } from "@/lib/session";
import { fmtBJDate } from "@/lib/time";
import { cn } from "@/lib/utils";

/** 毕设成品详情（/works/<编号>）。首屏左边媒体区（演示视频 → 截图轮播，预览带水印，可全屏），右边价格卡（现价 / 原价、
 *  “购买包含”、授权说明、不预先勾选的“数字内容不适用七日无理由退货”确认框、购买 / 收藏 / 咨询客服），价格卡下面一行转「毕设开发」。
 *  往下：亮点与适合谁 → 功能或设计内容 → 文件目录树 → 运行环境 → 讲解目录 → 售后包含 / 不包含 → 退款与使用规则 → 更新日志 →
 *  相关推荐 → 报错入口。手机上价格卡跟在媒体区后面，底部另有一条吸底的价格 + 购买。各段滚到眼前时依次浮现。 */

function Section({ id, title, children, className }: { id?: string; title: string; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={cn("view-enter scroll-mt-24 space-y-4", className)} aria-label={title}>
      <h2 className="text-title font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

function PriceBlock({ work, size = "lg" }: { work: WorkDetail; size?: "lg" | "sm" }) {
  const saved = work.list_price_yuan ? Number(work.list_price_yuan) - Number(work.price_yuan) : 0;
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1" data-no-convert>
      <span className={cn("font-semibold tabular-nums tracking-tight", size === "lg" ? "text-display leading-none" : "text-heading leading-none")}>
        {yuan(work.price_yuan)}
      </span>
      {work.list_price_yuan && (
        <>
          <span className="text-body text-muted-foreground line-through">{yuan(work.list_price_yuan)}</span>
          {size === "lg" && saved > 0 && (
            <span className="rounded-full bg-foreground/[0.06] px-2 py-0.5 text-caption text-foreground/80">{`省 ${yuan(saved.toFixed(2))}`}</span>
          )}
        </>
      )}
    </div>
  );
}

function PriceCard({
  work,
  accepted,
  onAccept,
  invalid,
  onBuy,
}: {
  work: WorkDetail;
  accepted: boolean;
  onAccept: (checked: boolean) => void;
  invalid: boolean;
  onBuy: () => void;
}) {
  const { signedIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const favorite = useFavorite(work.id);
  const favored = favorite.isPending ? Boolean(favorite.variables) : work.favorited;
  const owned = work.owned;
  const login = () => navigate(`/login?next=${encodeURIComponent(location.pathname)}`);
  return (
    <Surface className="space-y-5 p-5 sm:p-6">
      <div className="space-y-2">
        <PriceBlock work={work} />
        <p className="text-caption text-muted-foreground">{`${work.source_label} · 编号 ${work.code}`}</p>
      </div>
      <div className="space-y-2">
        <p className="text-body-sm font-medium">你会拿到</p>
        {/* 发货方式两种同一等级（站内文件 / 网盘链接，用户 10-21）：有几种并列几行，不分主次 */}
        {(work.delivery_methods ?? []).length > 0 && (
          <ul className="space-y-1.5" aria-label="发货方式">
            {(work.delivery_methods ?? []).map((item, index) => {
              const Icon = item.key === "file" ? FileArchive : HardDriveDownload;
              return (
                <li key={item.key} className="bubble-in flex items-start gap-2.5 rounded-xl bg-foreground/[0.035] px-3 py-2 text-body-sm leading-5" style={{ animationDelay: `${100 + index * 50}ms` }}>
                  <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.6} aria-hidden />
                  <span><b className="font-medium">{item.title}</b><span className="block text-caption text-muted-foreground">{item.text}</span></span>
                </li>
              );
            })}
          </ul>
        )}
        <ul className="space-y-1.5">
          {work.purchase_includes.filter((item) => !(work.delivery_methods && (item.key === "package" || item.key === "netdisk"))).map((item, index) => (
            <li key={item.key} className="bubble-in flex items-start gap-2 text-body-sm leading-5" style={{ animationDelay: `${120 + index * 50}ms` }}>
              <Check className="mt-0.5 size-3.5 shrink-0" strokeWidth={2.5} aria-hidden />
              <span>{item.text}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="flex items-start gap-2 text-caption leading-5 text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
        {work.notices.license}
      </p>
      {owned ? (
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-body font-medium">
            <BadgeCheck className="size-4" strokeWidth={1.75} aria-hidden />
            你已经买过这件
          </p>
          <Link to={`/works/purchases?open=${owned.purchase_id}`} className={cn(buttonVariants(), "h-11 w-full rounded-full text-body-lg")}>
            去下载
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="rounded-xl border border-border/80 px-3 py-2 text-caption leading-5 text-foreground/80">
            <b className="font-semibold">退货说明：</b>
            {work.notices.no_return}
          </p>
          <NoReturnConfirm id="works-no-return-card" checked={accepted} onChange={onAccept} text={work.notices.no_return_confirm} invalid={invalid && !accepted} />
          <Button
            className="press h-11 w-full rounded-full text-body-lg"
            disabled={!work.available}
            onClick={() => (signedIn ? onBuy() : login())}
          >
            {work.available ? (signedIn ? "立即购买" : "登录后购买") : "已下架"}
          </Button>
        </div>
      )}
      <div className="flex items-center justify-center gap-6 border-t border-border/60 pt-4 text-body-sm">
        {/* 收藏是红心（用户 10-16：“收藏也可以是红色的……颜色区分影响视觉这个很重要”）：没收藏是描边心，收藏了实心红、轻弹一下，
            “已收藏”字也跟着变红；点下去立刻亮，不等接口 */}
        <button
          type="button"
          onClick={() => (signedIn ? favorite.mutate(!favored) : login())}
          aria-pressed={favored}
          disabled={favorite.isPending}
          className={cn(
            "press group inline-flex items-center gap-1.5 transition-colors disabled:cursor-default",
            favored ? "text-favorite" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Heart
            key={String(favored)}
            className={cn("size-4 transition-colors", favored ? "heart-pop fill-current" : "group-hover:text-favorite")}
            strokeWidth={1.75}
          />
          {favored ? "已收藏" : "收藏"}
        </button>
        <Link to={supportHref("works_aftersale")} className="inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
          <MessageCircle className="size-4" strokeWidth={1.75} />
          咨询客服
        </Link>
      </div>
    </Surface>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-4 w-24" />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="aspect-video w-full rounded-panel" />
        </div>
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    </div>
  );
}

function MetaGrid({ work }: { work: WorkDetail }) {
  const rows = [
    { label: "专业", value: [work.category, work.major].filter(Boolean).join(" · ") },
    { label: "作品类型", value: work.deliverable_name },
    { label: "难度", value: work.difficulty_label },
  ].filter((row) => row.value);
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
      {rows.map((row) => (
        <div key={row.label} className="min-w-0">
          <dt className="text-caption text-muted-foreground">{row.label}</dt>
          <dd className="mt-0.5 text-body">{row.value}</dd>
        </div>
      ))}
      {work.tools.length > 0 && (
        // 工具 / 软件：logo + 名字（详情页地方够，名字照写；列表卡片上只摆 logo）
        <div className="col-span-2 min-w-0 sm:col-span-4">
          <dt className="text-caption text-muted-foreground">工具 / 软件</dt>
          <dd className="mt-1.5 flex flex-wrap gap-1.5">
            {work.tools.map((tool) => (
              <TechChip key={tool} name={tool} className="h-7 rounded-full bg-foreground/[0.05] px-2.5 text-caption" />
            ))}
          </dd>
        </div>
      )}
    </dl>
  );
}

function RuleList({ items, icon: Icon, tone = "default" }: { items: string[]; icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; tone?: "default" | "muted" }) {
  return (
    <ul className="space-y-1.5">
      {items.map((item) => (
        <li key={item} className={cn("flex items-start gap-2 text-body-sm leading-6", tone === "muted" && "text-muted-foreground")}>
          <Icon className="mt-1 size-3.5 shrink-0" strokeWidth={2.25} aria-hidden />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function WorkDetailPage() {
  const { workId } = useParams();
  const id = Number(workId);
  const work = useWork(id);
  const [accepted, setAccepted] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [buying, setBuying] = useState(false);
  const [reporting, setReporting] = useState(false);
  const { signedIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const card = useRef<HTMLDivElement>(null);
  // 手机上价格卡露在眼前时不再叠一条吸底的价格条（同一个价、同一个按钮摆两遍），滚过去了再浮上来
  const [cardInView, setCardInView] = useState(false);
  const loaded = Boolean(work.data);
  useEffect(() => {
    const node = card.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => setCardInView(entries.some((entry) => entry.isIntersecting)), { threshold: 0.25 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [loaded]);

  if (work.isLoading) return <DetailSkeleton />;
  const closed = notOpenYet(work.error);
  if (closed) {
    return (
      <div>
        <BackLink />
        <NotFoundPanel title="「毕设成品」还没开放" actions={<PanelLink to="/" primary>回首页</PanelLink>}>
          <p>还在准备中，开放以后就能直接看、直接下单。</p>
        </NotFoundPanel>
      </div>
    );
  }
  if (work.isError || !work.data) {
    const missing = work.error instanceof ApiError && work.error.status === 404;
    return (
      <div>
        <BackLink />
        {missing ? (
          <NotFoundPanel title="这件成品不在了" actions={<PanelLink to="/works" primary>看看别的成品</PanelLink>}>
            <p>可能已经下架，或者地址输错了。买过的成品在「已购成品」里照样能下载。</p>
          </NotFoundPanel>
        ) : (
          <LoadError title="成品详情加载失败" error={work.error} retrying={work.isFetching} onRetry={() => void work.refetch()} />
        )}
      </div>
    );
  }
  const data = work.data;
  const buy = () => {
    if (!signedIn) {
      navigate(`/login?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    if (!accepted) setInvalid(true);
    setBuying(true);
  };
  const sections = [
    { id: "intro", title: "介绍", show: true },
    { id: "files", title: "文件", show: data.files.length > 0 },
    { id: "env", title: "运行环境", show: data.environment.length > 0 },
    { id: "lectures", title: "讲解", show: data.lectures.length > 0 },
    { id: "service", title: "售后", show: true },
    { id: "log", title: "更新", show: data.changelog.length > 0 },
  ].filter((item) => item.show);

  return (
    <div className="pb-24 lg:pb-0">
      <BackLink title={data.title} />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <header className="view-enter space-y-2">
            <p className="flex flex-wrap items-center gap-x-1.5 text-caption text-muted-foreground">
              {[data.category, data.major, data.deliverable_name].filter(Boolean).map((part, index) => (
                <span key={part} className="inline-flex items-center gap-1.5">
                  {index > 0 && <span aria-hidden className="text-muted-foreground/50">›</span>}
                  {part}
                </span>
              ))}
            </p>
            <h1 className="text-heading-lg font-semibold leading-tight tracking-tight sm:text-display-sm">{data.title}</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-caption text-muted-foreground" data-no-convert>
              <span>{`编号 ${data.code}`}</span>
              {data.updated_at && (
                <span className="inline-flex items-center gap-1"><Clock className="size-3" aria-hidden />{`更新于 ${fmtBJDate(data.updated_at)}`}</span>
              )}
              <BadgeIcons badges={data.badges} withLabels />
            </div>
          </header>
          <div className="view-enter" style={{ animationDelay: "80ms" }}>
            <MediaGallery detail={data} />
          </div>
          {data.demo_url && (
            <a href={data.demo_url} target="_blank" rel="noopener noreferrer"
              className="press inline-flex items-center gap-2 rounded-full border border-border/80 px-4 py-2 text-body-sm transition-colors hover:bg-foreground/[0.04]">
              <Globe className="size-4" strokeWidth={1.75} />
              打开在线演示
              <ArrowRight className="size-3.5" />
            </a>
          )}
        </div>

        <aside className="view-enter lg:row-span-2" style={{ animationDelay: "140ms" }}>
          <div ref={card} className="space-y-3 lg:sticky lg:top-24">
            <PriceCard work={data} accepted={accepted} onAccept={(checked) => { setAccepted(checked); if (checked) setInvalid(false); }} invalid={invalid} onBuy={buy} />
            <Link
              to={`/capstone/new?from_work=${data.id}`}
              className="group flex items-center gap-3 rounded-2xl px-4 py-3 text-body-sm transition-colors hover:bg-foreground/[0.04]"
            >
              <Sparkles className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">想按自己的题目做？</span>
                <span className="block text-muted-foreground">照这件起步，转「毕设开发」定制</span>
              </span>
              <ArrowRight className="size-4 shrink-0 transition-transform duration-300 group-hover:translate-x-0.5 motion-reduce:transition-none" />
            </Link>
          </div>
        </aside>

        <div className="min-w-0 space-y-10">
          {sections.length > 2 && (
            <nav className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto border-b border-border/60 px-4 sm:mx-0 sm:px-0" aria-label="本页目录">
              {sections.map((item) => (
                <a key={item.id} href={`#${item.id}`} onClick={(event) => {
                  event.preventDefault();
                  document.getElementById(item.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                  className="shrink-0 px-3 py-2.5 text-body-sm text-muted-foreground transition-colors hover:text-foreground">
                  {item.title}
                </a>
              ))}
            </nav>
          )}

          <Section id="intro" title="亮点与适合谁">
            {data.highlight && <p className="text-title leading-relaxed tracking-tight">{data.highlight}</p>}
            <MetaGrid work={data} />
            {data.audience.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {data.audience.map((item) => (
                  <li key={item} className="rounded-full bg-foreground/[0.05] px-3 py-1 text-caption">{item}</li>
                ))}
              </ul>
            )}
          </Section>

          {data.features.length > 0 && (
            <Section title="功能与设计内容">
              <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
                {data.features.map((group, index) => (
                  <div key={`${group.group}-${index}`} className="space-y-2">
                    {group.group && <h3 className="text-body font-medium">{group.group}</h3>}
                    <RuleList items={group.items} icon={Check} />
                  </div>
                ))}
              </div>
            </Section>
          )}

          {data.files.length > 0 && (
            <Section id="files" title="文件目录">
              <FileTree rows={data.files} />
            </Section>
          )}

          {data.environment.length > 0 && (
            <Section id="env" title="运行 / 打开环境">
              <dl className="divide-y divide-border/60 rounded-2xl border border-border/70">
                {data.environment.map((row, index) => (
                  <div key={`${row.name}-${index}`} className="flex gap-4 px-4 py-2.5 text-body-sm">
                    <dt className="w-32 shrink-0 text-muted-foreground">{row.name}</dt>
                    <dd className="min-w-0 flex-1">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </Section>
          )}

          {data.lectures.length > 0 && (
            <Section id="lectures" title="讲解目录">
              <ol className="space-y-1">
                {data.lectures.map((item, index) => (
                  <li key={`${item.title}-${index}`} className="flex items-center gap-3 rounded-xl px-2 py-2 text-body">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-caption tabular-nums text-muted-foreground">{index + 1}</span>
                    <span className="min-w-0 flex-1">{item.title}</span>
                    {item.platform_name && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-foreground/[0.05] px-2 py-0.5 text-2xs text-muted-foreground">
                        <PlatformGlyph platform={item.platform ?? ""} className="size-3" />
                        {item.platform_name}
                      </span>
                    )}
                    {item.video && <PlayCircle className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.6} aria-label="视频" />}
                    {item.duration && <span className="shrink-0 text-caption tabular-nums text-muted-foreground" data-no-convert>{item.duration}</span>}
                  </li>
                ))}
              </ol>
              <p className="text-caption text-muted-foreground">讲解视频买了以后在「已购成品」里在线看。</p>
            </Section>
          )}

          <Section id="service" title="售后">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 rounded-2xl border border-border/70 p-4">
                <h3 className="text-body-sm font-medium">包含</h3>
                <RuleList items={data.includes} icon={Check} />
              </div>
              <div className="space-y-2 rounded-2xl border border-border/70 p-4">
                <h3 className="text-body-sm font-medium">不包含</h3>
                <RuleList items={data.excludes} icon={Minus} tone="muted" />
              </div>
            </div>
          </Section>

          <Section title="退款与使用规则">
            <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-body-sm font-medium">可以退款</h3>
                <RuleList items={data.rules.refund_yes} icon={Check} />
              </div>
              <div className="space-y-2">
                <h3 className="text-body-sm font-medium">不退款</h3>
                <RuleList items={data.rules.refund_no} icon={CircleSlash} tone="muted" />
              </div>
              <div className="space-y-2">
                <h3 className="text-body-sm font-medium">怎么处理</h3>
                <RuleList items={data.rules.process} icon={ArrowRight} tone="muted" />
              </div>
              <div className="space-y-2">
                <h3 className="text-body-sm font-medium">使用规则</h3>
                <RuleList items={data.rules.usage} icon={ShieldCheck} tone="muted" />
              </div>
            </div>
            <p className="rounded-xl bg-foreground/[0.035] px-4 py-3 text-body-sm leading-6">{data.notices.no_return}</p>
          </Section>

          {data.changelog.length > 0 && (
            <Section id="log" title="更新日志">
              <ol className="relative space-y-4 border-l border-border pl-5">
                {data.changelog.map((item, index) => (
                  <li key={`${item.date}-${index}`} className="relative">
                    <span aria-hidden className="absolute -left-[25px] top-1.5 size-2 rounded-full bg-foreground" />
                    {item.date && <p className="text-caption tabular-nums text-muted-foreground" data-no-convert>{item.date}</p>}
                    <p className="text-body leading-6">{item.text}</p>
                  </li>
                ))}
              </ol>
            </Section>
          )}

          {data.related.length > 0 && (
            <Section title="相关推荐">
              <ul className="grid gap-4 sm:grid-cols-2">
                {data.related.map((item, index) => (
                  <li key={item.id}><WorkCard work={item} index={index} /></li>
                ))}
              </ul>
            </Section>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-5 text-body-sm text-muted-foreground">
            <Flag className="size-3.5" strokeWidth={1.75} aria-hidden />
            <span>介绍有误、文件有问题？</span>
            <TextButton tone="default" onClick={() => (signedIn ? setReporting(true) : navigate(`/login?next=${encodeURIComponent(location.pathname)}`))}>
              {data.owned ? "申请售后" : "报错"}
            </TextButton>
            <Link to={supportHref("works_aftersale")} className="text-foreground underline-offset-4 hover:underline">找客服</Link>
          </div>
        </div>
      </div>

      {/* 手机：价格与购买吸底 */}
      {!data.owned && (
        <div
          aria-hidden={cardInView || undefined}
          inert={cardInView}
          className={cn(
            "fixed inset-x-0 bottom-0 z-30 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:hidden",
            cardInView ? "pointer-events-none translate-y-4 opacity-0" : "translate-y-0 opacity-100",
          )}
        >
          <div className="glass-menu mx-auto flex max-w-xl items-center gap-3 rounded-2xl px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <PriceBlock work={data} size="sm" />
            </div>
            <Button className="press h-10 rounded-full px-6" disabled={!data.available} onClick={buy}>
              {data.available ? "立即购买" : "已下架"}
            </Button>
          </div>
        </div>
      )}

      <PurchaseDialog
        work={data}
        open={buying}
        onOpenChange={setBuying}
        accepted={accepted}
        onAccept={(checked) => {
          setAccepted(checked);
          if (checked) setInvalid(false);
        }}
      />
      <ReportDialog open={reporting} onOpenChange={setReporting} workId={data.id} title={data.title} kinds={data.report_kinds}
        purchaseId={data.owned?.purchase_id ?? null} />
    </div>
  );
}
