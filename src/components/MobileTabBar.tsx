import { FileText, House, LayoutGrid, UserRound, type LucideIcon } from "lucide-react";
import { Link, useLocation } from "react-router-dom";

import { EMBED_MODE } from "@/lib/embedMode";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";

/** 手机底部导航（宽度 < 768px；2026-10-03 C 端第二批，照美团、京东、拼多多、小红书、抖音的底栏）：
 *  首页 / 我的论文 / 全部功能 / 我的。客户说前端像给企业用的：手机上翻到底找顶栏的菜单不是个人应用的用法。
 *
 *  - 只在一级页面出现：首页、我的论文（/projects 列表）、全部功能（/features）、个人中心首页（/account）。向导、对话、
 *    论文详情这些页面底部有自己的操作（吸底的主按钮条、对话输入框），再叠一条底栏就挡住了——所以按白名单、不按黑名单：
 *    以后新加的页面默认没有底栏。
 *  - 直营站和托管分站都有；白标嵌入没有（嵌在代理的网站里，外面那一层导航是代理的事）。
 *  - 「我的」没登录时直接去登录页、带上 next=/account：登录完回到个人中心（不先进 /account 再被送去登录，少跳一下）。
 *  - 当前页用前景色，其余用 muted；毛玻璃底，和顶栏同一套（细边、半透明、模糊）。高 56px，再垫上 iPhone 底部的安全区
 *    （index.css 的 tab-bar）。页面底部要留出它的高度、页脚不能被盖住：AppShell 按 useMobileTabBar() 给整页垫底（with-tab-bar）。
 *  - 顶栏一点不动（AppShell 那段注释里量过的布局）。层级在顶栏之上、弹窗遮罩之下：开着弹窗、抽屉时被一起罩住。 */

type Tab = { key: string; path: string; label: string; icon: LucideIcon };

const TABS: Tab[] = [
  { key: "home", path: "/", label: "首页", icon: House },
  { key: "projects", path: "/projects", label: "我的论文", icon: FileText },
  { key: "features", path: "/features", label: "全部功能", icon: LayoutGrid },
  { key: "me", path: "/account", label: "我的", icon: UserRound },
];

/** /projects/ 这种带斜杠的也认 */
function here(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
}

/** 这一页有没有底栏（一级页面、不在白标嵌入里）。在 <md 才真的显示，宽屏上 MobileTabBar 自己藏起来 */
export function useMobileTabBar(): boolean {
  const { pathname } = useLocation();
  const current = here(pathname);
  return !EMBED_MODE && TABS.some((tab) => tab.path === current);
}

export function MobileTabBar() {
  const { pathname } = useLocation();
  const { signedIn } = useSession();
  const shown = useMobileTabBar();
  if (!shown) return null;
  const current = here(pathname);
  return (
    <nav
      aria-label="底部导航"
      data-testid="mobile-tab-bar"
      className="tab-bar fixed inset-x-0 bottom-0 z-[25] border-t border-border/60 bg-background/60 backdrop-blur-xl md:hidden"
    >
      <ul className="mx-auto flex h-14 max-w-lg items-stretch">
        {TABS.map(({ key, path, label, icon: Icon }) => {
          const active = current === path;
          // 「我的」没登录：直接去登录，登录完回个人中心
          const to = key === "me" && !signedIn ? `/login?next=${encodeURIComponent(path)}` : path;
          return (
            <li key={key} className="min-w-0 flex-1">
              <Link
                to={to}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "press flex h-full flex-col items-center justify-center gap-1 text-2xs leading-none transition-colors outline-none focus-visible:bg-accent/60",
                  active ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon aria-hidden className="size-[22px]" strokeWidth={active ? 2.1 : 1.75} />
                <span className="max-w-full truncate px-1">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
