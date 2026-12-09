import { FileArchive, Globe, HardDriveDownload, Play, PlayCircle, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { TechLogos } from "@/components/TechLogo";
import { Skeleton } from "@/components/ui/skeleton";
import { PlatformBadge, PlayOrb } from "@/features/works/VideoEmbed";
import { type WorkBadges, type WorkCard as Card, mediaSrc, yuan } from "@/features/works/worksApi";
import { fmtBJMonthDay } from "@/lib/time";
import { cn } from "@/lib/utils";

/** 卡片上的交付物小图标：有哪几样就摆哪几样（站内文件 / 演示视频 / 讲解视频 / 在线演示 / 网盘链接；站内文件和网盘是同一等级的两种发货方式） */
const BADGE_ICONS: { key: keyof WorkBadges; icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; label: string }[] = [
  { key: "package", icon: FileArchive, label: "站内文件" },
  { key: "demo_video", icon: Play, label: "演示视频" },
  { key: "lecture_video", icon: PlayCircle, label: "讲解视频" },
  { key: "online_demo", icon: Globe, label: "在线演示" },
  { key: "netdisk", icon: HardDriveDownload, label: "网盘链接" },
];

export function BadgeIcons({ badges, className, withLabels = false }: { badges: WorkBadges; className?: string; withLabels?: boolean }) {
  const shown = BADGE_ICONS.filter((item) => badges[item.key]);
  if (!shown.length) return null;
  return (
    <ul className={cn("flex items-center gap-2 text-muted-foreground", className)} aria-label="包含">
      {shown.map(({ key, icon: Icon, label }) => (
        <li key={key} title={label} className="inline-flex items-center gap-1">
          <Icon className="size-3.5" strokeWidth={1.75} aria-hidden />
          {withLabels ? <span className="text-caption">{label}</span> : <span className="sr-only">{label}</span>}
        </li>
      ))}
    </ul>
  );
}

function hoverPreviewAllowed(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(hover: hover) and (pointer: fine)").matches && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 一张成品卡片：真实封面（有演示视频的悬停播放静音预览；关了动效 / 触屏就只摆播放徽标）、标题、专业 + 最多 3 个工具 logo、
 *  交付物小图标、现价 / 原价、更新时间。整张卡悬停浮起一点点。 */
export function WorkCard({ work, index = 0 }: { work: Card; index?: number }) {
  const [hover, setHover] = useState(false);
  const [canPreview, setCanPreview] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => setCanPreview(Boolean(work.preview_video_url) && hoverPreviewAllowed()), [work.preview_video_url]);
  useEffect(() => {
    const node = video.current;
    if (!node) return;
    if (hover) {
      void node.play().catch(() => undefined);
    } else {
      node.pause();
    }
  }, [hover]);
  return (
    <Link
      to={`/works/${work.id}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      className={cn(
        "bubble-in group flex h-full flex-col rounded-panel border border-border/70 bg-card p-2.5 outline-none",
        "shadow-xs transition-[transform,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        "hover:-translate-y-0.5 hover:border-border hover:shadow-card",
        "focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transform-none motion-reduce:transition-none dark:shadow-none",
      )}
      style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
    >
      <div className="relative aspect-[16/10] overflow-hidden rounded-xl bg-muted">
        {work.cover_url ? (
          <img
            src={mediaSrc(work.cover_url)}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.025] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground/50">
            <FileArchive className="size-8" strokeWidth={1.25} aria-hidden />
          </div>
        )}
        {canPreview && (
          <video
            ref={video}
            src={hover || videoReady ? mediaSrc(work.preview_video_url) : undefined}
            muted
            loop
            playsInline
            preload="none"
            aria-hidden
            onLoadedData={() => setVideoReady(true)}
            className={cn("pointer-events-none absolute inset-0 size-full object-cover transition-opacity duration-500", hover && videoReady ? "opacity-100" : "opacity-0")}
          />
        )}
        {work.preview_video_url && (
          <span className={cn("glass-menu absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-medium transition-opacity duration-300", hover && videoReady && "opacity-0")}>
            <Play className="size-3" fill="currentColor" strokeWidth={0} aria-hidden />
            演示
          </span>
        )}
        {/* 演示视频在平台上（B 站 / 抖音 / YouTube……）：卡片上不放第三方播放器，只是封面上的微动效——播放按钮浮出来、光圈呼吸，
            角上一枚平台徽标；点进详情再看 */}
        {work.video?.source === "link" && (
          <>
            <PlatformBadge platform={work.video.platform} name={work.video.platform_name} label="演示" className="absolute bottom-2 left-2" />
            <span className={cn(
              "pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 transition-[background-color,opacity] duration-300",
              hover ? "bg-black/10 opacity-100" : "opacity-0",
            )}>
              <span className={cn("transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none", hover ? "scale-100" : "scale-90")}>
                <PlayOrb size="sm" />
              </span>
            </span>
          </>
        )}
        {work.featured && (
          <span className="glass-menu absolute right-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-medium">
            <Sparkles className="size-3" strokeWidth={2} aria-hidden />
            精选
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 px-1.5 pb-1 pt-3">
        <p className="line-clamp-2 text-body-lg font-medium leading-snug tracking-tight">{work.title}</p>
        {/* 专业一枚小标签；工具 / 技术栈换成 logo 排（悬停有名字），不再是一串灰字标签 */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {work.major && <span className="rounded-full bg-foreground/[0.06] px-2 py-0.5 text-2xs text-foreground/80">{work.major}</span>}
          {work.tools.length > 0 && <TechLogos names={work.tools} max={work.tools.length} size={16} label="工具 / 技术栈" />}
          {work.tools_more > 0 && <span className="-ml-1 text-2xs tabular-nums text-muted-foreground" data-no-convert>{`+${work.tools_more}`}</span>}
        </div>
        <div className="mt-auto flex items-end justify-between gap-3 pt-1">
          <div className="min-w-0">
            <BadgeIcons badges={work.badges} />
            {work.updated_at && <p className="mt-1.5 text-2xs text-muted-foreground" data-no-convert>{`更新于 ${fmtBJMonthDay(work.updated_at)}`}</p>}
          </div>
          <p className="shrink-0 text-right leading-none" data-no-convert>
            {work.list_price_yuan && <span className="mr-1.5 text-caption text-muted-foreground line-through">{yuan(work.list_price_yuan)}</span>}
            <span className="text-heading font-semibold tabular-nums tracking-tight">{yuan(work.price_yuan)}</span>
          </p>
        </div>
      </div>
    </Link>
  );
}

/** 卡片的骨架：和卡片同形（封面 16:10、两行标题、标签、价格） */
export function WorkCardSkeleton() {
  return (
    <div className="rounded-panel border border-border/60 bg-card p-2.5">
      <Skeleton className="aspect-[16/10] w-full rounded-xl" />
      <div className="space-y-2 px-1.5 pb-1 pt-3">
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-2/3" />
        <div className="flex gap-1 pt-1">
          <Skeleton className="h-5 w-16 rounded-full" />
          <Skeleton className="h-5 w-12 rounded-full" />
        </div>
        <div className="flex items-end justify-between pt-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-5 w-14" />
        </div>
      </div>
    </div>
  );
}
