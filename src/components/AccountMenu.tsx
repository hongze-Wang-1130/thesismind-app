import { Menu } from "@base-ui/react/menu";
import { useQuery } from "@tanstack/react-query";
import {
  BadgeCheck,
  ChevronDown,
  ChevronRight,
  FileText,
  Gift,
  Headphones,
  LayoutDashboard,
  LogOut,
  type LucideIcon,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { initialOf, maskedAccount, type Profile } from "@/features/account/accountApi";
import { useMembershipSummary } from "@/features/billing/MembershipCard";
import { MemberBadge, MemberRing, useMemberState } from "@/features/billing/MemberBadge";
import { referralVisible, useProgram } from "@/features/promoter/promoterApi";
import { useWalletBalance, yuanText } from "@/features/wallet/walletApi";
import { api, apiUrl } from "@/lib/api";
import { EMBED_MODE, PARTNER_MODE } from "@/lib/embedMode";
import { useSession, useSignOutToHome } from "@/lib/session";
import { cn } from "@/lib/utils";

/** 顶栏右上角的头像菜单（2026-10-03 用户：“这个是不是大公司也是有下拉选项的，有就加”）。
 *
 *  照 GitHub、Google、淘宝 / 京东、阿里云控制台：点头像（宽屏还带名字）弹出一张菜单——最上面是头像、昵称、打码的账号和余额
 *  （点了去钱包），下面是个人中心几处的快捷入口，隔一道线最下面是「退出登录」。顶栏上原来单独的「退出」收进这里：
 *  它只在 1024 宽以上摆得下，手机上要进个人中心翻到最底下才有。退出照旧走 useSignOutToHome（吊销令牌、整页回首页）。
 *
 *  用 Base UI 的 Menu（和卡片右上角「⋯」同一套，components/ui/more-menu.tsx）：回车 / 空格打开，上下键挪、Esc 关，
 *  焦点回到头像上；点菜单外面、跳到别的页都会关。手机上是一张几乎通栏的菜单。
 *  白标嵌入没有退出（会话是代理换来的）、没有账号与安全（账号由代理开）；嵌入和托管分站没有邀请好友，联系客服是这家代理。
 *  平台直营站里客服那一项叫「帮助与客服」（10-09 起顶栏上不再有「客服」，这里是登录后的入口之一）。 */

type Entry = { key: string; to: string; label: string; icon: LucideIcon; hint?: string };

const itemClass = cn(
  "flex cursor-default items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none transition-colors select-none",
  "data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground max-sm:py-2.5",
);
const separatorClass = "mx-2 my-1 h-px bg-border";

function Avatar({ src, name, className }: { src: string; name: string; className?: string }) {
  if (src) return <img src={apiUrl(src)} alt="" className={cn("shrink-0 rounded-full object-cover ring-1 ring-foreground/10", className)} />;
  return (
    <span aria-hidden className={cn("flex shrink-0 items-center justify-center rounded-full bg-secondary font-medium", className)}>
      {initialOf(name)}
    </span>
  );
}

export function AccountMenu() {
  const { user } = useSession();
  const signOutToHome = useSignOutToHome();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  // 跳到别的页就收起：点菜单项本身会关，后退 / 前进、页面自己的跳转也要关
  useEffect(() => setOpen(false), [pathname]);

  // 登录时存下的那份用户快照不一定带头像（老会话、别的设备上换过头像），以服务端资料为准；
  // 和个人中心共用同一个查询键，换头像、改昵称、绑手机之后两处一起刷新
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => api.get<Profile>("/profile"), staleTime: 60_000 });
  // 余额只在菜单打开时才取（一条，便宜）；取过的留在缓存里，下次打开先显示上次的数
  const balance = useWalletBalance(open);
  const program = useProgram(true);
  // 会员与套餐那一项：菜单打开时才问（每一页都挂着这个菜单，不为它多发两个请求）
  const membership = useMembershipSummary(open);
  // 是不是会员每一页都要知道（头像上的小皇冠）：只问权益这一条，和会员页共用缓存；会员页买好后会让它重取
  const member = useMemberState();

  const data = profile.data;
  const nickname = data?.display_name || user?.display_name || "";
  // 没设昵称就用打码的账号当名字：整串手机号、代理开的号带的代理编号都不摆到顶栏上
  const account = maskedAccount(data ?? (user ? { username: user.username } : null));
  const avatar = data?.avatar || user?.avatar || "";
  const shownName = nickname || account;

  const entries: Entry[] = [
    { key: "overview", to: "/account", label: "个人中心", icon: LayoutDashboard },
    // 「我的论文」只有一份清单（/projects，2026-10-03 C 端评审 P0-3）；原来这里是「我的全文」（/account/theses，已并进去）
    { key: "documents", to: "/projects", label: "我的论文", icon: FileText },
    { key: "wallet", to: "/account/wallet", label: "钱包", icon: Wallet },
  ];
  // 「会员与套餐」：和个人中心侧栏同一个条件（后台开了套餐、或者买过 / 送过），2026-10-20 补上——以前侧栏有、头像菜单没有
  if (membership.visible) entries.push({ key: "membership", to: "/account/membership", label: "会员与套餐", icon: BadgeCheck });
  if (referralVisible(program.data) && program.data) {
    entries.push({ key: "invite", to: "/account/invite", label: "邀请好友", icon: Gift, hint: `${program.data.rate_percent}%` });
  }
  if (!EMBED_MODE) entries.push({ key: "security", to: "/account/security", label: "账号与安全", icon: ShieldCheck });
  // 「帮助与客服」（2026-10-09，照京东、淘宝的账户下拉）：客服不再挂在顶栏上，这里是登录后最顺手的入口；进的是客服页
  // （联系方式、常见问题、给客服留言）。代理的客户：客服是这家代理，进个人中心里代理的联系卡片，名字照旧叫「联系客服」
  entries.push(PARTNER_MODE
    ? { key: "support", to: "/account/service", label: "联系客服", icon: Headphones }
    : { key: "support", to: "/support", label: "帮助与客服", icon: Headphones });

  return (
    <Menu.Root open={open} onOpenChange={setOpen}>
      <Menu.Trigger
        aria-label="账号菜单"
        className={cn(
          "group flex max-w-48 shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm text-muted-foreground outline-none transition-colors lg:gap-1.5 2xl:gap-2",
          // 头像和箭头不加框；悬停、菜单打开时是顶栏右边那一排同一抹灰（lib/segmented.ts 的 TINT，用户 10-10 “一起改”）
          "hover:bg-black/[0.06] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:hover:bg-white/[0.10]",
          "data-[popup-open]:bg-black/[0.06] data-[popup-open]:text-foreground dark:data-[popup-open]:bg-white/[0.10]",
        )}
      >
        <MemberRing on={member.member}>
          <Avatar src={avatar} name={nickname} className="size-6 text-2xs" />
        </MemberRing>
        {/* 只留头像，2xl 起才带名字：1280–1535 宽九个分类全展开，再带名字（尤其英文界面、邮箱账号）会把顶栏撑出横向滚动 */}
        <span className="hidden max-w-32 truncate 2xl:inline" data-no-convert={shownName ? "" : undefined}>
          {shownName || "个人中心"}
        </span>
        {/* 往下的小箭头只在 lg 起摆：那一档原来还摆着「退出」，收进菜单后空出来的地方够它用；更窄的顶栏一点都不能再宽 */}
        <ChevronDown className="hidden size-3.5 shrink-0 transition-transform duration-200 group-data-[popup-open]:rotate-180 motion-reduce:transition-none lg:block" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={8} collisionPadding={8} className="z-50 outline-none">
          <Menu.Popup
            className={cn(
              "glass-menu w-72 max-w-[calc(100vw-1rem)] max-h-[var(--available-height)] overflow-y-auto rounded-2xl p-1.5 shadow-lg outline-none max-sm:w-[calc(100vw-1rem)]",
              "origin-[var(--transform-origin)] transition-[opacity,transform] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:transition-none",
            )}
          >
            <div className="flex items-center gap-3 px-2.5 pb-2.5 pt-2">
              <MemberRing on={member.member} thick><Avatar src={avatar} name={nickname} className="size-10 text-sm" /></MemberRing>
              <div className="min-w-0 flex-1">
                <p className="flex min-w-0 items-center gap-1.5">
                  {shownName ? (
                    <span className={cn("truncate text-body-lg font-semibold", !nickname && "tabular-nums")} data-no-convert>
                      {shownName}
                    </span>
                  ) : (
                    <span className="truncate text-body-lg font-semibold">我的账号</span>
                  )}
                  {member.member && <MemberBadge />}
                </p>
                {nickname && account && (
                  <p className="truncate text-xs tabular-nums text-muted-foreground" data-no-convert>
                    {account}
                  </p>
                )}
              </div>
            </div>
            <Menu.LinkItem
              render={<Link to="/account/wallet" />}
              closeOnClick
              className="mx-1 mb-1 flex items-center gap-2 rounded-xl bg-muted/60 px-3 py-2.5 text-sm outline-none transition-colors select-none data-[highlighted]:bg-accent"
            >
              <span className="text-muted-foreground">余额</span>
              <span className="ml-auto font-semibold tabular-nums">
                {balance.data !== undefined ? (
                  yuanText(balance.data)
                ) : balance.isError ? (
                  "—"
                ) : (
                  <span aria-hidden className="skeleton inline-block h-4 w-14 rounded-md align-middle" />
                )}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" />
            </Menu.LinkItem>
            <Menu.Separator className={separatorClass} />
            {entries.map((entry) => (
              <Menu.LinkItem key={entry.key} render={<Link to={entry.to} />} closeOnClick className={itemClass}>
                <entry.icon className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                {entry.key === "membership" && (
                  <span className={cn("shrink-0 text-xs tabular-nums", member.member ? "text-tint-orange" : "text-muted-foreground")} data-testid="menu-member-state">
                    {member.member ? (member.until ? `${member.until} 到期` : "已开通") : "未开通"}
                  </span>
                )}
                {entry.hint && (
                  <span className="shrink-0 rounded-full bg-success/12 px-2 py-0.5 text-xs font-medium tabular-nums text-success">{entry.hint}</span>
                )}
              </Menu.LinkItem>
            ))}
            {!EMBED_MODE && (
              <>
                <Menu.Separator className={separatorClass} />
                <Menu.Item onClick={() => signOutToHome()} className={itemClass}>
                  <LogOut className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">退出登录</span>
                </Menu.Item>
              </>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
