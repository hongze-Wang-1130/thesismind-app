import { ChevronLeft, ChevronRight, ImageIcon, Maximize2, Play, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { BRAND_NAME } from "@/brand";
import { useEmbed } from "@/lib/embed";
import { PARTNER_MODE } from "@/lib/embedMode";
import { PlatformBadge, PlatformGlyph, PlayOrb, VideoLightbox } from "@/features/works/VideoEmbed";
import { type EmbedVideo, mediaSrc, type WorkDetail } from "@/features/works/worksApi";
import { cn } from "@/lib/utils";

/** 详情页首屏左边的媒体区：演示视频在最前，然后是截图（没有截图就放封面），下面一排缩略图；可以左右切、全屏看。
 *  截图服务端已经合成了预览水印；站内上传的视频没法在服务端盖（不转码），播放器上叠一层同样的斜排水印。
 *  演示视频是平台链接（B 站 / 抖音 / YouTube……）时：这一张是封面 + 呼吸的播放按钮 + 平台徽标，点了才在灯箱里挂平台播放器（VideoEmbed）。
 *  手机上左右滑切换；全屏层里方向键切、Esc 关。系统关掉动效时换图不淡入。 */

type Slide =
  | { kind: "video"; url: string; poster: string; title: string }
  | { kind: "link"; video: EmbedVideo; poster: string; title: string }
  | { kind: "image"; url: string; thumb: string; title: string };

export function slidesOf(detail: WorkDetail): Slide[] {
  const slides: Slide[] = [];
  const media = detail.media;
  const demo = media.demo_video;
  if (demo && demo.source === "link") {
    const poster = mediaSrc(demo.poster);
    slides.push({ kind: "link", poster, title: demo.title, video: { embed_url: demo.embed_url, page_url: demo.page_url, platform: demo.platform,
      platform_name: demo.platform_name, title: demo.title, aspect: demo.aspect, poster } });
  } else if (demo) {
    slides.push({ kind: "video", url: mediaSrc(demo.url), poster: mediaSrc(demo.poster), title: demo.title });
  }
  for (const shot of media.screenshots) slides.push({ kind: "image", url: mediaSrc(shot.url), thumb: mediaSrc(shot.thumb_url), title: shot.title });
  if (!media.screenshots.length && media.cover) slides.push({ kind: "image", url: mediaSrc(media.cover.url), thumb: mediaSrc(media.cover.url), title: "" });
  return slides;
}

/** 视频上叠的预览水印：斜排、很淡、点不到（不挡播放器的控件） */
export function PreviewWatermark({ className }: { className?: string }) {
  // 代理的页面写代理的名字（没有就是中性的“样图”），绝不写平台名；直营站写这套包的品牌名
  const { name } = useEmbed();
  const owner = PARTNER_MODE ? name.trim() : BRAND_NAME;
  const text = `${owner || "样图"} · 预览`;
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 select-none overflow-hidden", className)} data-no-convert>
      <div className="absolute -inset-1/2 flex rotate-[-24deg] flex-col justify-center gap-28">
        {Array.from({ length: 6 }, (_, row) => (
          <div key={row} className={cn("flex gap-40 whitespace-nowrap text-caption font-medium tracking-wide text-white/[0.13] [text-shadow:0_0_1px_rgb(0_0_0/0.18)]", row % 2 && "translate-x-32")}>
            {Array.from({ length: 6 }, (_, col) => (
              <span key={col}>{text}</span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** 平台视频那一张：封面（没有就是一片带平台图标的深色）+ 呼吸的播放按钮 + 平台徽标；点了打开灯箱，这时才连平台 */
function LinkSlide({ slide, onPlay }: { slide: Extract<Slide, { kind: "link" }>; onPlay: () => void }) {
  return (
    <button type="button" onClick={onPlay} aria-label={`播放：${slide.title}（${slide.video.platform_name}）`}
      className="group relative block size-full cursor-pointer overflow-hidden bg-neutral-900 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      {slide.poster ? (
        <img src={slide.poster} alt="" draggable={false}
          className="size-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
      ) : (
        <span className="flex size-full items-center justify-center bg-[radial-gradient(80%_80%_at_50%_30%,rgb(255_255_255/0.10),transparent)]">
          <PlatformGlyph platform={slide.video.platform} className="size-16 text-white/25" />
        </span>
      )}
      <span className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-black/10 transition-colors duration-300 group-hover:from-black/65" />
      <span className="absolute inset-0 flex items-center justify-center">
        <PlayOrb size="lg" />
      </span>
      <span className="absolute bottom-3 left-3 flex max-w-[calc(100%-1.5rem)] items-center gap-2">
        <PlatformBadge platform={slide.video.platform} name={slide.video.platform_name} label="演示视频" />
        <span className="truncate text-caption font-medium text-white/90 [text-shadow:0_1px_2px_rgb(0_0_0/0.5)]">点击直接观看</span>
      </span>
    </button>
  );
}

function SlideView({ slide, fit = "cover", autoPlay = false, onPlay }: { slide: Slide; fit?: "cover" | "contain"; autoPlay?: boolean; onPlay?: () => void }) {
  if (slide.kind === "link") return <LinkSlide slide={slide} onPlay={() => onPlay?.()} />;
  if (slide.kind === "video") {
    return (
      <div className="relative size-full bg-black">
        <video
          src={slide.url}
          poster={slide.poster || undefined}
          controls
          playsInline
          preload="metadata"
          autoPlay={autoPlay}
          controlsList="nodownload"
          onContextMenu={(event) => event.preventDefault()}
          className="size-full object-contain"
        />
        <PreviewWatermark className="bottom-12" />
      </div>
    );
  }
  return (
    <img
      src={slide.url}
      alt={slide.title || ""}
      decoding="async"
      draggable={false}
      onContextMenu={(event) => event.preventDefault()}
      className={cn("size-full select-none", fit === "cover" ? "object-cover" : "object-contain")}
    />
  );
}

function useSwipe(onPrev: () => void, onNext: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (event: React.TouchEvent) => {
      const touch = event.touches[0];
      start.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
    },
    onTouchEnd: (event: React.TouchEvent) => {
      const from = start.current;
      const touch = event.changedTouches[0];
      start.current = null;
      if (!from || !touch) return;
      const dx = touch.clientX - from.x;
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(touch.clientY - from.y) * 1.4) {
        if (dx > 0) onPrev();
        else onNext();
      }
    },
  };
}

function Lightbox({ slides, index, onIndex, onClose, onPlay }: { slides: Slide[]; index: number; onIndex: (next: number) => void; onClose: () => void; onPlay: (video: EmbedVideo) => void }) {
  const count = slides.length;
  const prev = useCallback(() => onIndex((index - 1 + count) % count), [index, count, onIndex]);
  const next = useCallback(() => onIndex((index + 1) % count), [index, count, onIndex]);
  const swipe = useSwipe(prev, next);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      else if (event.key === "ArrowLeft") prev();
      else if (event.key === "ArrowRight") next();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose, prev, next]);
  const slide = slides[index];
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="全屏查看" className="view-enter fixed inset-0 z-50 flex flex-col bg-black/92 backdrop-blur-sm" {...swipe}>
      <div className="flex items-center justify-between px-4 py-3 text-white/80">
        <span className="text-body-sm tabular-nums" data-no-convert>{`${index + 1} / ${count}`}</span>
        <button type="button" onClick={onClose} aria-label="关闭" className="rounded-full p-2 transition-colors hover:bg-white/10 hover:text-white">
          <X className="size-5" />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-6 sm:px-16">
        <div key={index} className="works-slide relative h-full w-full max-w-6xl">
          <SlideView slide={slide} fit="contain" autoPlay={slide.kind === "video"} onPlay={() => slide.kind === "link" && onPlay(slide.video)} />
        </div>
        {count > 1 && (
          <>
            <button type="button" onClick={prev} aria-label="上一张" className="absolute left-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/10 p-2.5 text-white transition-colors hover:bg-white/20 sm:block">
              <ChevronLeft className="size-5" />
            </button>
            <button type="button" onClick={next} aria-label="下一张" className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/10 p-2.5 text-white transition-colors hover:bg-white/20 sm:block">
              <ChevronRight className="size-5" />
            </button>
          </>
        )}
      </div>
      {slide.title && <p className="pb-5 text-center text-body-sm text-white/70">{slide.title}</p>}
    </div>,
    document.body,
  );
}

export function MediaGallery({ detail }: { detail: WorkDetail }) {
  const slides = slidesOf(detail);
  const [index, setIndex] = useState(0);
  const [full, setFull] = useState(false);
  const [playing, setPlaying] = useState<EmbedVideo | null>(null);
  const closePlayer = useCallback(() => setPlaying(null), []);
  const strip = useRef<HTMLUListElement>(null);
  const count = slides.length;
  const prev = useCallback(() => setIndex((value) => (value - 1 + count) % Math.max(1, count)), [count]);
  const next = useCallback(() => setIndex((value) => (value + 1) % Math.max(1, count)), [count]);
  const swipe = useSwipe(prev, next);
  // 选中的缩略图滚进缩略图条里（只横着滚这一条；以前用 scrollIntoView，缩略图条不在屏幕里时会把整页也拽过去）
  useEffect(() => {
    const list = strip.current;
    const active = list?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    if (!list || !active) return;
    const behavior: ScrollBehavior = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    const gap = 12;
    const left = active.offsetLeft - gap;
    const right = active.offsetLeft + active.offsetWidth + gap - list.clientWidth;
    if (left < list.scrollLeft) list.scrollTo({ left, behavior });
    else if (right > list.scrollLeft) list.scrollTo({ left: right, behavior });
  }, [index]);
  // 缩略图条上用左右键 / Home / End 换图，焦点跟着走（只有选中那张能 Tab 进来）
  const onStripKey = (event: React.KeyboardEvent<HTMLUListElement>) => {
    const keys: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: count - 1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    const target = Math.min(count - 1, Math.max(0, keys[event.key]));
    setIndex(target);
    strip.current?.querySelector<HTMLButtonElement>(`[data-index="${target}"] button`)?.focus({ preventScroll: true });
  };

  if (!count) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-panel bg-muted text-muted-foreground">
        <ImageIcon className="size-8" strokeWidth={1.25} aria-hidden />
      </div>
    );
  }
  const slide = slides[Math.min(index, count - 1)];
  return (
    <div className="space-y-3">
      <div className="group relative aspect-video overflow-hidden rounded-panel bg-muted shadow-card dark:shadow-none" {...swipe}>
        <div key={index} className="works-slide size-full">
          <SlideView slide={slide} onPlay={() => slide.kind === "link" && setPlaying(slide.video)} />
        </div>
        {count > 1 && (
          <>
            <button type="button" onClick={prev} aria-label="上一张"
              className="glass-menu absolute left-3 top-1/2 hidden -translate-y-1/2 rounded-full p-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-visible:opacity-100 sm:block">
              <ChevronLeft className="size-4" />
            </button>
            <button type="button" onClick={next} aria-label="下一张"
              className="glass-menu absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-full p-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-visible:opacity-100 sm:block">
              <ChevronRight className="size-4" />
            </button>
          </>
        )}
        <div className={cn("absolute right-3 flex items-center gap-1.5", slide.kind === "image" ? "bottom-3" : "top-3")}>
          {count > 1 && <span className="glass-menu rounded-full px-2 py-0.5 text-2xs tabular-nums" data-no-convert>{`${index + 1} / ${count}`}</span>}
          <button type="button" onClick={() => (slide.kind === "link" ? setPlaying(slide.video) : setFull(true))} aria-label="全屏查看" title="全屏查看"
            className="glass-menu rounded-full p-1.5 transition-transform hover:scale-105 motion-reduce:hover:scale-100">
            <Maximize2 className="size-3.5" />
          </button>
        </div>
      </div>
      {count > 1 && (
        // 缩略图条（用户 10-16：“没处理好有点遮挡了”）：选中那张的描边画在外面（2px 描边 + 2px 留白），滚动容器四周留 6px，
        // 描边不再被裁；缩略图之间 10px，不挤。手机上横着滑，桌面上左右键切换
        <ul ref={strip} onKeyDown={onStripKey} className="no-scrollbar relative -mx-1.5 flex snap-x gap-2.5 overflow-x-auto scroll-px-1.5 p-1.5" aria-label="缩略图">
          {slides.map((item, at) => (
            <li key={at} data-index={at} className="shrink-0 snap-start">
              <button
                type="button"
                onClick={() => setIndex(at)}
                tabIndex={at === index ? 0 : -1}
                aria-label={item.kind === "image" ? `截图 ${at + 1}` : "演示视频"}
                aria-current={at === index}
                className={cn(
                  "relative block h-14 w-24 overflow-hidden rounded-xl bg-muted outline-none ring-offset-2 ring-offset-background transition-[opacity,box-shadow] duration-200",
                  "focus-visible:ring-2 focus-visible:ring-ring",
                  at === index ? "ring-2 ring-foreground" : "opacity-70 hover:opacity-100",
                )}
              >
                {item.kind !== "image" ? (
                  <>
                    {item.poster ? <img src={item.poster} alt="" className="size-full object-cover" /> : <span className="block size-full bg-neutral-800" />}
                    <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-white">
                      {item.kind === "link" ? <PlatformGlyph platform={item.video.platform} className="size-4" /> : <Play className="size-4" fill="currentColor" strokeWidth={0} />}
                    </span>
                  </>
                ) : (
                  <img src={item.thumb} alt="" loading="lazy" className="size-full object-cover" />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {full && <Lightbox slides={slides} index={Math.min(index, count - 1)} onIndex={setIndex} onClose={() => setFull(false)}
        onPlay={(video) => { setFull(false); setPlaying(video); }} />}
      <VideoLightbox video={playing} onClose={closePlayer} />
    </div>
  );
}
