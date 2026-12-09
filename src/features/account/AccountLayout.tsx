import { ArrowUpRight } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";

import { Spinner } from "@/components/ui/spinner";
import { type AccountNavGroup, type AccountNavItem, useAccountNav } from "@/features/account/useAccountNav";
import { TONE_TEXT } from "@/lib/tones";
import { cn } from "@/lib/utils";

/** 个人中心的外框（/account/*）。
 *
 *  电脑上（≥1024px）左边是分组导航、右边是当前这一页，当前项下面有一块会滑动的玻璃底（和顶栏的导航一个质感）；
 *  手机上没有左栏：/account 本身就是“信息头 + 列表菜单”，点进去是子页面，左上角“‹ 个人中心”回来。
 *
 *  换页的动效（苹果式，系统关了动效就直接切）：手机上点进子页面从右边轻轻推进来、回到列表从左边回来；
 *  电脑上左栏不动，右边内容轻轻浮上来。换页时回到顶部。 */

const DESKTOP = "(min-width: 1024px)";

function depth(pathname: string): number {
  return /^\/account\/?$/.test(pathname) ? 0 : 1;
}

/** 这一次换页用哪种入场：手机上进子页面 step-forward、回列表 step-back，其余 view-enter。
 *  在渲染时就定下来（不等 effect），新页面第一帧就带着对的动画；StrictMode 渲染两遍也是同一个结果。 */
function useEnterMotion(pathname: string): string {
  const previous = useRef<string | null>(null);
  const decided = useRef<{ path: string; motion: string } | null>(null);
  if (!decided.current || decided.current.path !== pathname) {
    const from = previous.current;
    let motion = "view-enter";
    const desktop = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(DESKTOP).matches;
    if (from !== null && from !== pathname && !desktop) {
      const step = depth(pathname) - depth(from);
      if (step > 0) motion = "step-forward";
      else if (step < 0) motion = "step-back";
    }
    decided.current = { path: pathname, motion };
  }
  useEffect(() => {
    previous.current = pathname;
  }, [pathname]);
  return decided.current.motion;
}

/** 换页回到顶部（第一次进来不动：可能是浏览器在恢复滚动位置）。只滚自己这一页：嵌在代理网站里时不能带着外面一起滚。 */
function useScrollTopOnSwitch(pathname: string) {
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (window.scrollY > 0) window.scrollTo({ top: 0 });
  }, [pathname]);
}

function SidebarLink({ item }: { item: AccountNavItem }) {
  const Icon = item.icon;
  const body = (active: boolean) => (
    <>
      {/* 图标按分组上点缀色（useAccountNav 的 accent），选中与否只靠字和底色分 */}
      <Icon className={cn("size-[17px] shrink-0 transition-colors duration-200", item.accent ? TONE_TEXT[item.accent] : active ? "text-foreground" : "text-muted-foreground/80")} strokeWidth={1.75} />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.tone === "warning" && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-warning" title={item.hint} />}
      {/* 生成中：一枚小活动指示器（2026-10-14 以前是绿色呼吸点，绿色只留给“做成了”） */}
      {item.tone === "active" && <Spinner size="xs" className="text-muted-foreground" />}
      {item.leaves && <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground/60" />}
    </>
  );
  const base = "relative z-[1] flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm outline-none transition-colors duration-200 focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none";
  if (item.leaves) {
    return (
      <Link to={item.to} className={cn(base, "text-muted-foreground hover:bg-accent/50 hover:text-foreground")}>
        {body(false)}
      </Link>
    );
  }
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) => cn(base, isActive ? "font-medium text-foreground" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground")}
    >
      {({ isActive }) => body(isActive)}
    </NavLink>
  );
}

/** 电脑上的左栏：分组导航 + 跟着当前项滑动的玻璃底。 */
function AccountSidebar({ groups }: { groups: AccountNavGroup[] }) {
  const { pathname } = useLocation();
  const nav = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ top: number; height: number } | null>(null);
  const [glide, setGlide] = useState(false);
  // 导航项是读完接口才出现的（会员、邀请、合作入口……）：项一变就重量一次位置
  const layout = groups.map((group) => group.items.map((item) => item.key).join(",")).join("|");

  useLayoutEffect(() => {
    const root = nav.current;
    if (!root) return;
    const measure = () => {
      const link = root.querySelector<HTMLElement>('a[aria-current="page"]');
      if (!link) {
        setPill(null);
        return;
      }
      const top = link.getBoundingClientRect().top - root.getBoundingClientRect().top;
      const height = link.offsetHeight;
      setPill((current) => (current && current.top === top && current.height === height ? current : { top, height }));
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(root);
    return () => observer?.disconnect();
  }, [pathname, layout]);

  // 第一次量好之后才开过渡：刚进来时玻璃底直接在当前项上，不从顶上滑下来
  useEffect(() => {
    if (!pill || glide) return;
    const frame = window.requestAnimationFrame(() => setGlide(true));
    return () => window.cancelAnimationFrame(frame);
  }, [pill, glide]);

  return (
    <aside className="hidden lg:sticky lg:top-20 lg:block lg:self-start">
      <p className="px-3 pb-4 text-lg font-semibold tracking-tight">个人中心</p>
      <nav ref={nav} aria-label="个人中心" className="relative">
        <span
          aria-hidden
          className={cn(
            "glass pointer-events-none absolute inset-x-0 top-0 rounded-xl",
            glide && "transition-[transform,height,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
            pill ? "opacity-100" : "opacity-0",
          )}
          style={pill ? { transform: `translateY(${pill.top}px)`, height: pill.height } : undefined}
        />
        {groups.map((group, index) =>
          group.items.length ? (
            <div key={group.key} className={cn(index > 0 && (group.title ? "mt-5" : "mt-4 border-t border-border/60 pt-4"))}>
              {group.title && <p className="px-3 pb-1.5 text-xs font-medium text-muted-foreground/80">{group.title}</p>}
              <ul className="space-y-0.5">
                {group.items.map((item) => (
                  <li key={item.key}>
                    <SidebarLink item={item} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null,
        )}
      </nav>
    </aside>
  );
}

export function AccountLayout() {
  const { pathname } = useLocation();
  const groups = useAccountNav();
  const motion = useEnterMotion(pathname);
  useScrollTopOnSwitch(pathname);

  return (
    <div className="lg:grid lg:grid-cols-[12.5rem_minmax(0,1fr)] lg:gap-10 xl:gap-14">
      <AccountSidebar groups={groups} />
      {/* 各页里用到的 Card（账号与安全、会员与套餐、邀请好友）和这里自己的卡片统一成一种：16px 圆角、细边、不投影。
          没有左栏的宽度（平板竖屏）居中收窄，像手机上那样一列，不把列表拉成一长条 */}
      <div
        key={pathname}
        className={cn("min-w-0 max-lg:mx-auto max-lg:max-w-2xl [&_[data-slot=card]]:rounded-2xl [&_[data-slot=card]]:shadow-none", motion)}
      >
        <Outlet />
      </div>
    </div>
  );
}
