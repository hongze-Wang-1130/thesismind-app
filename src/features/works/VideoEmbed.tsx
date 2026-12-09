import { Clapperboard, ExternalLink, Film, MonitorPlay, Music2, Play, Tv, Video, WifiOff, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Skeleton } from "@/components/ui/skeleton";
import type { EmbedVideo, VideoPlatform } from "@/features/works/worksApi";
import { cn } from "@/lib/utils";

/** 毕设成品里的平台视频（B 站、抖音、YouTube、西瓜、腾讯视频、优酷）：卡片和媒体区上的平台小徽标、带呼吸光的播放按钮、
 *  点开以后的全屏灯箱（缩放淡入、背后磨砂），灯箱里直接内嵌平台自己的播放器。
 *
 *  - 平台徽标不用各家的商标图形：一枚通用的小图标 + 平台名文字（不做成仿冒品牌）；
 *  - 懒加载：不点开就不放 iframe、不连第三方；点开才加载，加载中是同形的骨架；
 *  - 打不开（YouTube 在国内多半打不开、平台超时）：8 秒还没加载完就浮出“到平台观看 ↗”，底栏也一直有这个外链兜底；
 *  - iframe 只给播放器要的最小权限：脚本 + 自己域名的存储（播放器要）、全屏、画中画、新标签打开平台页；不许导航我们的页面。
 *    门户整站发的是 Referrer-Policy: no-referrer，这里单独按 strict-origin-when-cross-origin 发（只带站点地址，不带路径）：
 *    YouTube 的播放器拿不到来源会直接报“播放器配置错误”（错误 153）；
 *  - 手机上灯箱占满屏、横屏也按视频比例缩放；系统“减少动效”时不缩放、不呼吸。 */

const GLYPHS: Record<string, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  bilibili: Tv,
  douyin: Music2,
  youtube: MonitorPlay,
  ixigua: Clapperboard,
  tencent: Film,
  youku: Video,
};

export function PlatformGlyph({ platform, className }: { platform: VideoPlatform | string; className?: string }) {
  const Icon = GLYPHS[platform] ?? Play;
  return <Icon className={className} strokeWidth={1.9} aria-hidden />;
}

/** 平台小徽标：磨砂底 + 通用图标 + 平台名 */
export function PlatformBadge({ platform, name, className, label }: { platform: VideoPlatform | string; name: string; className?: string; label?: string }) {
  return (
    <span className={cn("glass-menu inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-medium leading-5", className)}>
      <PlatformGlyph platform={platform} className="size-3" />
      <span>{name}</span>
      {label && <span className="text-muted-foreground">{label}</span>}
    </span>
  );
}

/** 播放按钮：磨砂圆 + 实心三角；外面一圈很淡的光慢慢呼吸，悬停时整枚轻轻放大（父元素带 group） */
export function PlayOrb({ size = "md", className }: { size?: "sm" | "md" | "lg"; className?: string }) {
  const box = size === "lg" ? "size-[72px]" : size === "sm" ? "size-10" : "size-14";
  const icon = size === "lg" ? "size-7" : size === "sm" ? "size-4" : "size-5";
  return (
    <span aria-hidden className={cn("works-orb relative inline-flex items-center justify-center rounded-full", box, className)}>
      <span className="works-orb-ring absolute inset-0 rounded-full" />
      <span className="relative flex size-full items-center justify-center rounded-full bg-white/80 text-black shadow-float backdrop-blur-xl transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.08] motion-reduce:transition-none motion-reduce:group-hover:scale-100 dark:bg-white/85">
        <Play className={cn(icon, "translate-x-[1px]")} fill="currentColor" strokeWidth={0} />
      </span>
    </span>
  );
}

/** 打开时把内嵌地址换成自动播放（客户已经点了播放，不用再点一次） */
export function withAutoplay(url: string): string {
  if (/autoplay=(0|false)/.test(url)) return url.replace(/autoplay=0/, "autoplay=1").replace(/autoplay=false/, "autoplay=true");
  return url + (url.includes("?") ? "&" : "?") + "autoplay=1";
}

const SANDBOX = "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox";
const ALLOW = "autoplay; fullscreen; picture-in-picture; encrypted-media";
const SLOW_MS = 8000;

/** 平台视频的全屏灯箱：点了才挂 iframe；加载中骨架；8 秒没好浮出外链兜底；Esc / 点背后关 */
export function VideoLightbox({ video, onClose }: { video: EmbedVideo | null; onClose: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [slow, setSlow] = useState(false);
  const key = video?.embed_url ?? "";
  // 关的回调放进 ref：调用方每次渲染传一个新函数也不会让下面的计时、键盘监听重来（不然加载完一重渲染就又回到“加载中”）
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    setLoaded(false);
    setSlow(false);
    if (!key) return;
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [key]);
  if (!video) return null;
  const portrait = video.aspect === "portrait";
  const frame: React.CSSProperties = portrait
    ? { height: "min(82dvh, calc((100vw - 2rem) * 16 / 9))", aspectRatio: "9 / 16" }
    : { width: "min(calc(100vw - 2rem), calc((100dvh - 9rem) * 16 / 9), 1200px)", aspectRatio: "16 / 9" };
  const outside = (
    <a href={video.page_url} target="_blank" rel="noopener noreferrer"
      className="press inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3.5 py-1.5 text-body-sm text-white transition-colors hover:bg-white/20">
      {`到${video.platform_name}观看`}
      <ExternalLink className="size-3.5" />
    </a>
  );
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={video.title || "视频"} className="works-lightbox fixed inset-0 z-50 flex flex-col items-center justify-center px-4 py-4">
      <button type="button" aria-label="关闭" onClick={onClose} className="works-lightbox-scrim absolute inset-0 cursor-default bg-black/70 backdrop-blur-xl" />
      <div className="works-lightbox-panel relative flex max-h-full flex-col items-center gap-3">
        <div className="flex w-full items-center justify-between gap-3 text-white">
          <span className="flex min-w-0 items-center gap-2">
            <PlatformBadge platform={video.platform} name={video.platform_name} className="text-foreground" />
            <span className="truncate text-body font-medium">{video.title}</span>
          </span>
          <button type="button" onClick={onClose} aria-label="关闭" className="shrink-0 rounded-full bg-white/10 p-2 transition-colors hover:bg-white/20">
            <X className="size-4" />
          </button>
        </div>
        <div className="relative overflow-hidden rounded-panel bg-black shadow-hero" style={frame}>
          {!loaded && (
            <div className="absolute inset-0">
              {video.poster ? (
                <img src={video.poster} alt="" className="size-full scale-105 object-cover opacity-40 blur-md" />
              ) : (
                <Skeleton className="size-full rounded-none bg-white/5" />
              )}
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white/85">
                <span className="relative flex size-12 items-center justify-center">
                  <span className="works-orb-ring absolute inset-0 rounded-full" />
                  <PlatformGlyph platform={video.platform} className="relative size-6" />
                </span>
                <span className="text-body-sm">{`正在打开${video.platform_name}播放器…`}</span>
              </div>
            </div>
          )}
          <iframe
            key={key}
            src={withAutoplay(video.embed_url)}
            title={video.title || `${video.platform_name}视频`}
            className={cn("absolute inset-0 size-full border-0 transition-opacity duration-500", loaded ? "opacity-100" : "opacity-0")}
            sandbox={SANDBOX}
            allow={ALLOW}
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => setLoaded(true)}
          />
          {slow && !loaded && (
            <div className="bubble-in absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 bg-gradient-to-t from-black/80 to-transparent px-4 pb-5 pt-10 text-center text-white">
              <WifiOff className="size-5 opacity-80" strokeWidth={1.75} aria-hidden />
              <p className="text-body-sm">{`${video.platform_name}播放器打开得有点慢（也可能当前网络打不开）`}</p>
              {outside}
            </div>
          )}
        </div>
        <div className="flex w-full flex-wrap items-center justify-between gap-2 text-caption text-white/60">
          <span>播放器由{video.platform_name}提供</span>
          {outside}
        </div>
      </div>
    </div>,
    document.body,
  );
}
