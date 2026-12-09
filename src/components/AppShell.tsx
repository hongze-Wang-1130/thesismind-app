import { Suspense } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";

import { BRAND_NAME, BrandMark } from "@/brand";
import { AccountMenu } from "@/components/AccountMenu";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { AnnouncementBar } from "@/components/AnnouncementBar";
import { EmbedFooter, PartnerBrand } from "@/components/EmbedViews";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LocaleBanner } from "@/components/LocaleBanner";
import { CatalogMenu } from "@/components/CatalogMenu";
import { CategoryNav } from "@/components/CategoryNav";
import { GlassNav } from "@/components/GlassNav";
import { MobileTabBar, useMobileTabBar } from "@/components/MobileTabBar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SiteFooter } from "@/components/SiteFooter";
import { SupportFab } from "@/components/SupportFab";
import { ReferralNavLink } from "@/features/promoter/ReferralEntry";
import { EMBED_MODE, PARTNER_MODE } from "@/lib/embedMode";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/session";

// 顶栏一级就是目录里的一级分类（2026-10-09 用户定、10-10 照原话改名：论文生成、论文工具、绘图工具、毕业设计、检测与降重、数据与实证（10-16 调序改名）；
// 名字在 backend/product_catalog.py 的 CATEGORIES），二级在下拉里，见 CategoryNav。窄屏放不下时退回「全部功能」一个按钮（CatalogMenu）。
// 社区（论坛）10-09 去掉；客服不算一级目录，也不再挂在顶栏上——照京东、淘宝的放法：右下角悬浮按钮（SupportFab）、
// 头像菜单「帮助与客服」（AccountMenu）、页脚、出问题的地方就地一个“联系客服”。
// 顶栏不摆「首页」：点左上角的标识和名字回首页（用户 10-16，大厂顶栏的放法）；手机底栏一级页面照旧有「首页」一格。

const plainLink = "rounded-full px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground";

/* 白标嵌入（/embed/…）：页头是代理的标识和名字；没有平台首页、客服工单与悬浮客服按钮、公告条、退出和登录注册
   （会话由代理换票换来），页脚只留代理名与代理自己的服务条款。直营站一切照旧。 */

/* 顶栏以前在头像左边摆过一枚「我的论文」（10-03 起）；用户 2026-12-06 让删掉——回自己的论文走头像菜单里的「我的论文」。 */

export function AppShell() {
  const { signedIn } = useSession();
  const location = useLocation();
  // 顶栏的「登录」「注册」带上眼下这一页（成品详情、客服、全部功能这些不用登录也能看的页）：登录 / 注册完回到这里，
  // 不一律落到「我的论文」（2026-10-29 体检 B6）。首页和登录注册页本身不带
  const here = `${location.pathname}${location.search}`;
  const nextQuery = location.pathname !== "/" && !/^\/(login|register|reset-password)/.test(location.pathname)
    ? `?next=${encodeURIComponent(here)}` : "";
  // 手机底栏（<768px、一级页面，components/MobileTabBar.tsx）：有它的页面整页往上垫一个底栏的高度，页脚不被盖住
  const tabBar = useMobileTabBar();
  return (
    <div className={cn("flex min-h-screen flex-col bg-background", tabBar && "with-tab-bar")}>
      <header className="sticky top-0 z-20 border-b border-border/60">
        {/* 顶栏的磨砂垫在这一层上，不放在 header 自己身上：header 带了 backdrop-filter，里面的下拉（磨砂 .glass-menu）
            就只能模糊到 header 为止，页面上的字会原样透过下拉（index.css .glass-menu 的注）。看起来和以前一样：滚动后背后内容透出来、被模糊 */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-background/60 backdrop-blur-xl backdrop-saturate-150" />
        {/* data-topbar：触屏上这一排按钮的竖向热区补满顶栏高度（index.css） */}
        <div data-topbar className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 2xl:gap-3">
          <NavLink
            to={EMBED_MODE ? "/projects" : "/"}
            aria-label={PARTNER_MODE ? undefined : `${BRAND_NAME} 首页`}
            className={cn("flex items-center gap-2 font-semibold tracking-tight", PARTNER_MODE && "min-w-0")}
          >
            {PARTNER_MODE ? (
              <PartnerBrand />
            ) : (
              <>
                <BrandMark className="size-7 text-primary" />
                {/* 窄屏只留标识：带上字顶栏比 360–459px 的手机屏还宽，整页横向撑开，弹窗也跟着偏出屏幕
                    （标识本身带 aria-label，读屏照样读得到名字） */}
                <span className="max-[459px]:hidden">{BRAND_NAME}</span>
              </>
            )}
          </NavLink>
          <nav className="flex items-center" aria-label="主导航">
            <CategoryNav className="hidden xl:flex" />
            <GlassNav items={[]} className="xl:hidden">
              <CatalogMenu />
            </GlassNav>
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm sm:gap-2">
            {/* 邀请有礼：代理名下的账号、管理员、白标嵌入与托管分站不显示（组件里判断） */}
            {!PARTNER_MODE && <ReferralNavLink />}
            <ThemeToggle variant="bar" />
            {signedIn ? (
              <>
                {/* 头像是一个下拉菜单（2026-10-03，components/AccountMenu.tsx）：个人中心各处的入口和「退出登录」都在里面。
                    原来顶栏上单独的「退出」只在 lg（1024）起才摆得下，收进菜单后每一档宽度都点得到退出 */}
                <AccountMenu />
              </>
            ) : EMBED_MODE ? null : (
              <>
                <NavLink to={`/login${nextQuery}`} className={plainLink}>
                  登录
                </NavLink>
                <NavLink to={`/register${nextQuery}`} className="rounded-full bg-primary px-3.5 py-1.5 text-sm text-primary-foreground transition-colors hover:bg-primary/90">
                  注册
                </NavLink>
              </>
            )}
          </div>
        </div>
      </header>
      <LocaleBanner />
      {!PARTNER_MODE && <AnnouncementBar />}
      {/* 页面自己决定宽度：首页要通栏的大区块，其余页面走 App.tsx 里的 Contained 布局 */}
      <main className="flex-1">
        {/* 正文出错只换掉正文（2026-10-03 后台审计 P1-1）：顶栏、页脚还在，点别的页（路径一变）就恢复 */}
        <ErrorBoundary scope="page" resetKey={location.pathname}>
          {/* 页面按需加载：取脚本块的那一小会儿正文区出页面骨架（200ms 后才出，快网不闪），顶栏和页脚不动 */}
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      {PARTNER_MODE ? <EmbedFooter /> : <SiteFooter />}
      <MobileTabBar />
      {/* 右下角「联系客服」：平台直营站、1280 起（正文两边有空白）、右下角没有别的东西的页面才有（规矩写在组件里） */}
      <SupportFab />
    </div>
  );
}
