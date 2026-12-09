import { ArrowLeft, ChevronLeft } from "lucide-react";
import { Fragment, useEffect } from "react";
import { Link, useLocation, useNavigate, useNavigationType } from "react-router-dom";

import { EMBED_MODE } from "@/lib/embedMode";
import { previousPage, recordNavigation, rememberTitle, type Previous } from "@/lib/navTrail";
import { ancestors, pageInfo } from "@/lib/pageMap";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";

/** 功能里往下走了一层的页面，左上角的「返回」（2026-10-06，用户：“好多客户反应没有返回的上一步的地方”）。全站只有这一个，
 *  位置、样子都一样：页面内容区左上角、标题上方——不进顶栏（顶栏是站点导航），也不和公告栏挤在一起。
 *
 *  - 往哪回：只在这个功能里往回走一层（lib/pageMap.ts 那张表），不按浏览器历史、不跨功能——10-07 用户：“为什么我开绘图
 *    工具返回的地方是写作……就是单纯比如进去的太多了返回上一步就行，或者返回当前功能的最初状态”。功能的入口页（画图、题目生成、
 *    格式模板库……）就是最初状态，不放返回；工具出了结果的（?job=…）回到这个工具的最初状态。
 *  - 上一层正好就是刚才那一页（从我的图点进一张图，再点返回）：退回历史记录，滚动位置还在；不是就直接跳到上一层。
 *  - 手机（<768px）：一行「‹ 我的论文」，写的是点了回到哪——和 iPhone 的返回键一样；
 *  - 电脑：「← 返回 我的论文」；更深的页（论文里的某一步、模板工作台……上面有两级以上）在它右边加面包屑
 *    「我的论文 › 论文题目 › 开题报告」，每一级都能点；
 *  - 一级页面（首页、我的论文、全部功能、个人中心首页，手机底栏那四格）不放。 */

export type Crumb = {
  label: string;
  /** 点了去哪（站内地址）；和 onSelect 都不给就是当前这一级，不能点 */
  to?: string;
  /** 不换地址、只在本页里切换的那一级（论文题目：回到这篇论文默认的样子） */
  onSelect?: () => void;
};

/** 记录器：放在路由里面、所有页面前面（App.tsx）。每换一次地址记一条，「返回」靠它知道上一页是谁。 */
export function NavTrailRecorder() {
  const location = useLocation();
  const action = useNavigationType();
  useEffect(() => {
    recordNavigation(location, action);
  }, [location, action]);
  return null;
}

type Target = {
  /** 链接上的地址：新标签页打开、读屏都按它 */
  href: string;
  /** 退回上一页：往回几条；没有就是普通跳转到 href */
  delta?: number;
  /** 退回去的那一页的地址（知道才有） */
  path?: string;
  /** 回到的那一页叫什么；不知道是空串 */
  label: string;
};

/** 点「返回」（或者面包屑上正好是上一页的那一级）：退回历史记录，不往前再叠一条。
 *  白标嵌入在代理网站的 iframe 里：history.go 走的是整个页面的历史，代理网站自己记过一条的话会退到代理那边去——
 *  知道上一页的地址就直接跳过去。按着 Ctrl / ⌘ / 中键点的照链接开新标签页。 */
function useGo() {
  const navigate = useNavigate();
  return (event: React.MouseEvent, target: Target) => {
    if (target.delta === undefined) return;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (EMBED_MODE && target.path) navigate(target.path);
    else navigate(target.delta);
  };
}

export function BackLink({
  title,
  crumbs,
  parent,
  parentLabel,
  compact = false,
  breadcrumb = true,
  className,
}: {
  /** 这一页叫什么（论文题目、模板名……）：记下来，从这一页再点进别处时，那边写“返回 这个名字”。不给就用表里的名字 */
  title?: string;
  /** 电脑上的面包屑：接在上级链后面的几级，最后一级是本页（论文题目 › 开题报告）。不给就是本页一级 */
  crumbs?: Crumb[];
  /** 直接打开时回哪（不给按 lib/pageMap.ts 的表） */
  parent?: string;
  /** 回到上级那一页时怎么称呼它：上级其实是那一页上的某一块（客服页里的「我的留言」） */
  parentLabel?: string;
  /** 画布的工具条里：只要一个「← 我的图」，不带面包屑、不留下边距 */
  compact?: boolean;
  /** 电脑上够深时画不画面包屑。登录、找回密码那张窄卡片里不画：卡片里只要一个「返回」 */
  breadcrumb?: boolean;
  className?: string;
}) {
  const location = useLocation();
  const action = useNavigationType();
  const { signedIn } = useSession();
  const go = useGo();
  const here = location.pathname + location.search;
  const info = pageInfo(here, signedIn);
  const ownTitle = title || crumbs?.[crumbs.length - 1]?.label || info.name;

  useEffect(() => {
    if (ownTitle) rememberTitle(location, action, ownTitle);
  }, [ownTitle, location, action]);

  // 上一页：同一页里的几步（地址只差查询参数）、登录注册这类过路页都跳过
  const previous: Previous | null = previousPage(location, action, (path) => {
    const other = pageInfo(path, signedIn);
    return other.transient === true || (other.transient === "auth" && signedIn) || other.key === info.key;
  });
  // 这个功能里的上一层；功能的入口页没有（下面不渲染）。绘图工具里各页之间靠左栏切换（pages/draw/DrawShell.tsx），不靠返回
  const up = parent ?? info.parent;
  const upName = up ? parentLabel || pageInfo(up, signedIn).name : "";
  // 上一层正好是刚才那一页：退回历史（滚动位置还在）；不是就直接跳过去。名字一律是上一层的名字
  const backToPrevious = Boolean(up && previous?.path && pageInfo(previous.path, signedIn).key === pageInfo(up, signedIn).key);
  const target: Target = backToPrevious && previous
    ? { href: previous.path ?? up ?? "/", delta: previous.delta, path: previous.path, label: upName }
    : { href: up ?? "/", label: upName };
  // 功能的入口页（最初状态）：不放返回（上面的钩子都已经调过，这里可以直接不渲染）
  if (!up) return null;

  // 面包屑：上级链 + 本页（或页面给的几级），一共三级以上才画——两级的时候和「← 返回 上级」是一回事
  const chain = ancestors(here, signedIn).filter((item) => item.name);
  const tail: Crumb[] = crumbs?.length ? crumbs : [{ label: ownTitle }];
  const trail: Crumb[] | null = !compact && breadcrumb && chain.length + tail.length >= 3 ? [...chain.map((item): Crumb => ({ label: item.name, to: item.path })), ...tail] : null;
  // 面包屑上正好是上一页的那一级：和「返回」一样退回去（滚动位置还在），不往前再叠一条
  const crumbTarget = (to: string): Target => {
    if (previous?.path && pageInfo(previous.path, signedIn).key === pageInfo(to, signedIn).key) {
      return { href: previous.path, delta: previous.delta, path: previous.path, label: "" };
    }
    return { href: to, label: "" };
  };

  const backText = target.label ? `返回 ${target.label}` : "返回";
  const linkClass = "rounded-md outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50";

  if (compact) {
    return (
      <Link
        to={target.href}
        onClick={(event) => go(event, target)}
        title={backText}
        data-testid="back-link"
        className={cn("inline-flex min-w-0 shrink-0 items-center gap-1 text-sm text-muted-foreground", linkClass, className)}
      >
        <ArrowLeft aria-hidden className="size-4 shrink-0" />
        <span className="max-w-[10rem] truncate">{target.label || "返回"}</span>
      </Link>
    );
  }

  return (
    <div className={cn("mb-3 flex min-h-9 items-center", className)} data-testid="back-link">
      {/* 手机：‹ + 回到哪一页（像 iPhone 的返回键）；热区 36px 高，往左探一点和标题对齐 */}
      <Link
        to={target.href}
        onClick={(event) => go(event, target)}
        aria-label={backText}
        className={cn("press -ml-2 inline-flex h-9 min-w-0 max-w-full items-center gap-0.5 pl-1 pr-3 text-body-lg text-muted-foreground md:hidden", linkClass)}
      >
        <ChevronLeft aria-hidden className="size-5 shrink-0" strokeWidth={1.75} />
        <span className="truncate">{target.label || "返回"}</span>
      </Link>
      {/* 电脑：← 返回 上一页；更深的页右边接着面包屑 */}
      <div className="hidden min-w-0 items-center gap-3 text-sm text-muted-foreground md:flex">
        <Link to={target.href} onClick={(event) => go(event, target)} title={trail ? backText : undefined} className={cn("inline-flex shrink-0 items-center gap-1.5", linkClass)}>
          <ArrowLeft aria-hidden className="size-4 shrink-0" />
          <span className="max-w-[20rem] truncate">{trail ? "返回" : backText}</span>
        </Link>
        {trail && (
          <>
            <span aria-hidden className="h-4 w-px shrink-0 bg-border" />
            <nav aria-label="面包屑" className="min-w-0">
              <ol className="flex min-w-0 items-center gap-1.5">
                {trail.map((crumb, index) => {
                  const last = index === trail.length - 1;
                  const crumbClass = "block max-w-[16rem] truncate";
                  return (
                    <Fragment key={`${index}-${crumb.label}`}>
                      {index > 0 && (
                        <li aria-hidden className="shrink-0 text-muted-foreground/50">
                          ›
                        </li>
                      )}
                      <li className={cn("min-w-0", last ? "shrink" : "shrink-0")}>
                        {last ? (
                          <span aria-current="page" className={cn(crumbClass, "text-foreground")}>
                            {crumb.label}
                          </span>
                        ) : crumb.to ? (
                          <Link
                            to={crumb.to}
                            onClick={(event) => go(event, crumbTarget(crumb.to as string))}
                            className={cn(crumbClass, linkClass)}
                          >
                            {crumb.label}
                          </Link>
                        ) : crumb.onSelect ? (
                          <button type="button" onClick={crumb.onSelect} className={cn(crumbClass, linkClass)}>
                            {crumb.label}
                          </button>
                        ) : (
                          <span className={crumbClass}>{crumb.label}</span>
                        )}
                      </li>
                    </Fragment>
                  );
                })}
              </ol>
            </nav>
          </>
        )}
      </div>
    </div>
  );
}
