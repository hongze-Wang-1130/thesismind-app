import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { Announcement } from "@/types";

/** 顶栏下面那一条公告，照苹果官网的来：一行居中的话，末尾「了解更多 ›」，多条时左右箭头切换，也会每 6 秒自己翻一条
 * （鼠标放上去或焦点在上面就停；系统开了“减少动态效果”不自己翻）。
 *
 * 公告的「‹」别和“返回”混了（2026-10-06 客户把顶在左边的「‹」当成返回；10-07 用户定：公告照原来的样子，只是两样不能混）：
 * · 两个箭头紧贴着这句话，和话一起居中，是“这条公告的上一条 / 下一条”，不再顶在页面最左边——最左上角留给返回；
 * · 手机屏窄，话一撑满，左箭头又会落到最左边、正好在“‹ 返回”上面：手机上只留右边的「›」（下一条），反正会自己翻；
 * · 返回一律带字（电脑“← 返回 上一页”，手机“‹ 上一页的名字”），在内容区左上角（components/BackLink.tsx），不进这一条。
 *
 * 内容来自后台的公告管理（/api/v1/announcements 只给当前生效的）。没有生效的公告时整条不渲染，不占位——空着一条灰带
 * 比没有公告更显得没人管。
 */
export function AnnouncementBar() {
  const { data } = useQuery({
    queryKey: ["announcements"],
    queryFn: () => api.get<{ announcements: Announcement[] }>("/announcements"),
    staleTime: 5 * 60 * 1000,
  });
  const items = data?.announcements ?? [];
  const count = items.length;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  // 往哪边滑：点右箭头 / 自动翻是从右边进来，点左箭头从左边进来
  const [direction, setDirection] = useState<"forward" | "back">("forward");

  useEffect(() => {
    if (index >= count) setIndex(0);
  }, [count, index]);

  useEffect(() => {
    if (count < 2 || paused) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setDirection("forward");
      setIndex((value) => (value + 1) % count);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [count, paused]);

  if (!count) return null;
  const current = items[Math.min(index, count - 1)];
  const step = (delta: number) => {
    setDirection(delta > 0 ? "forward" : "back");
    setIndex((value) => (value + delta + count) % count);
  };
  const internal = current.link_url.startsWith("/");
  const label = current.link_label || "了解更多";
  const linkClass = "ml-1 inline-flex items-center gap-0.5 whitespace-nowrap text-link hover:underline underline-offset-4";
  // 小圆钮，悬停才有底色：一看就是这条公告的翻页键，不像页面级的按钮
  const arrowClass =
    "flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

  return (
    <div
      role="region"
      aria-label="公告"
      className="border-b bg-secondary text-sm"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="mx-auto flex h-11 max-w-6xl items-center justify-center gap-1 overflow-hidden px-2 sm:px-4">
        {count > 1 && (
          <button type="button" aria-label="上一条公告" title="上一条公告" onClick={() => step(-1)} className={cn(arrowClass, "hidden sm:flex")}>
            <ChevronLeft className="size-4" aria-hidden />
          </button>
        )}
        {/* key 一换整段重新入场，切换就有了动画 */}
        <p
          key={current.id}
          title={current.text}
          className={cn("min-w-0 truncate text-center", direction === "forward" ? "step-forward" : "step-back")}
        >
          {current.text}
          {current.link_url &&
            (internal ? (
              <Link to={current.link_url} className={linkClass}>
                {label}
                <span aria-hidden>›</span>
              </Link>
            ) : (
              <a href={current.link_url} target="_blank" rel="noreferrer" className={linkClass}>
                {label}
                <span aria-hidden>›</span>
              </a>
            ))}
        </p>
        {count > 1 && (
          <button type="button" aria-label="下一条公告" title="下一条公告" onClick={() => step(1)} className={arrowClass}>
            <ChevronRight className="size-4" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
