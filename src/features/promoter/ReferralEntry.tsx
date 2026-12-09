import { ChevronRight, Gift, ImageIcon, X } from "lucide-react";
import { useState } from "react";
import { Link, NavLink } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { CopyInviteButton, PosterDialog } from "@/features/promoter/ShareKit";
import { inviteCodeOf, inviteLink, referralVisible, useProgram } from "@/features/promoter/promoterApi";
import { navButtonClass } from "@/lib/segmented";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";

/** 推广在门户各处的入口（用户 2026-10-01：“做的这么不明显怎么推广啊”）：顶栏「邀请有礼」、论文列表上的横幅、
 *  论文写完后的一句推荐。都只读 /promoter/program（便宜）；白标嵌入、代理名下的账号、管理员一律不摆（referralVisible）。
 *  比例从接口来，不写死。 */

/** 顶栏的「邀请有礼」：sm 到 md 只有礼物图标 + 角标，md 到 xl、1800 以上带字（1280–1799 只留图标和比例）。手机（< 640px）的顶栏本来就挤满了，
 *  入口放在「全部功能」菜单最上面（ReferralMenuLink），不再往顶栏里塞。 */
export function ReferralNavLink() {
  const { signedIn } = useSession();
  const program = useProgram(signedIn);
  if (!referralVisible(program.data)) return null;
  const rate = program.data?.rate_percent;
  return (
    <NavLink
      to="/invite"
      title={`邀请有礼：好友下单，你得 ${rate}%`}
      aria-label="邀请有礼"
      // 顶栏右边那一排的样子（lib/segmented.ts navButtonClass，用户 10-10 “一起改”）：没有白底和阴影，悬停一抹灰；在邀请页时同左边当前项
      className={({ isActive }) => navButtonClass({ active: isActive, className: "relative hidden px-2.5 sm:flex md:px-3" })}
    >
      <Gift className="size-4" strokeWidth={1.75} />
      {/* 1280–1799 宽九个分类全展开最挤：只留礼物图标和比例。以前 1536 起就带字，顶栏加了「我的论文」以后
          （2026-10-03 后台审计 P2-12），1536 宽、长昵称、Windows 滚动条时会把整页撑出横向滚动（实测；不加也已经超出 10px）。
          768–1023 也只留图标和比例：那一档让给「我的论文」带字（C 端评审 P0-3，老客户最常用的入口，见 AppShell） */}
      <span className="hidden lg:inline xl:hidden min-[112.5rem]:inline">邀请有礼</span>
      {/* 比例小标：站内唯一的强调色，收小、降饱和——绿色淡底 + 掺了前景色的绿字（浅色深一点、深色浅一点，对比度都够），不加阴影 */}
      <span className="pointer-events-none absolute -right-1 -top-1 rounded-full bg-success/12 px-1 text-micro font-medium leading-[14px] tabular-nums text-success md:static">
        {`${rate}%`}
      </span>
    </NavLink>
  );
}

/** 手机上「全部功能」菜单最上面的一行「邀请有礼」（顶栏放不下的那一档）。 */
export function ReferralMenuLink({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  const { signedIn } = useSession();
  const program = useProgram(signedIn);
  if (!referralVisible(program.data)) return null;
  return (
    <Link
      to="/invite"
      onClick={onNavigate}
      className={cn("press mb-5 flex items-center gap-3 rounded-xl bg-success/8 px-3 py-2.5 ring-1 ring-success/25", className)}
    >
      <Gift className="size-4 shrink-0 text-success" />
      <span className="min-w-0 flex-1 text-sm">
        <span className="font-medium">邀请有礼</span>
        <span className="text-muted-foreground">{` · 好友下单，你得 ${program.data?.rate_percent}%`}</span>
      </span>
      <span aria-hidden className="text-muted-foreground">
        ›
      </span>
    </Link>
  );
}

const BANNER_KEY = "thesis-referral-banner-hidden-until";
const BANNER_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;

function bannerSnoozed(): boolean {
  try {
    return Number(localStorage.getItem(BANNER_KEY) || 0) > Date.now();
  } catch {
    return false;
  }
}

/** 论文列表（登录后的首页）上的一条横幅；点 × 30 天不再出现。 */
export function ReferralBanner({ className }: { className?: string }) {
  const { signedIn } = useSession();
  const program = useProgram(signedIn);
  const [snoozed, setSnoozed] = useState(bannerSnoozed);
  if (snoozed || !referralVisible(program.data) || !program.data) return null;
  const { rate_percent: rate, viewer } = program.data;
  const action = viewer.joined ? "去分享" : "去看看";
  // 手机上一行放不下“邀请有礼 · 好友每次付款，你得 12.5%”+“去分享 →”：以前说明被挤成两行、最后一行只剩“12.5%”（10-16 折行体检）。
  // 手机上改成两行字（标题 / 说明）、整条可点、行尾一个小箭头；电脑上照旧一行
  return (
    <div className={cn("view-enter relative flex items-center gap-3 overflow-hidden rounded-2xl border bg-card px-4 py-3", className)}>
      <Link to="/invite" aria-label={`邀请有礼：${action}`} className="absolute inset-0 z-[1] rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:hidden" />
      <span aria-hidden className="hero-glow pointer-events-none absolute inset-0 opacity-70" />
      <span className="relative flex size-9 shrink-0 items-center justify-center rounded-xl bg-success/12 text-success">
        <Gift className="size-4" />
      </span>
      <p className="relative min-w-0 flex-1 text-sm leading-5">
        <span className="font-medium">邀请有礼</span>
        <span className="hidden text-muted-foreground sm:inline"> · </span>
        <span className="block text-body-sm text-muted-foreground sm:inline sm:text-sm">{`好友每次付款，你得 ${rate}%`}</span>
      </p>
      <Link to="/invite" className="relative hidden shrink-0 text-sm font-medium text-link underline-offset-4 hover:underline sm:inline">
        {`${action} →`}
      </Link>
      <ChevronRight aria-hidden className="relative size-4 shrink-0 text-muted-foreground sm:hidden" />
      <button
        type="button"
        aria-label="先不看（30 天内不再显示）"
        title="30 天内不再显示"
        className="relative z-[2] -mr-1 shrink-0 rounded-full p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        onClick={() => {
          try {
            localStorage.setItem(BANNER_KEY, String(Date.now() + BANNER_SNOOZE_MS));
          } catch {
            /* 存不了就只在这一页隐藏 */
          }
          setSnoozed(true);
        }}
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

/** 论文写完之后的一句：“把它推荐给好友：他们下单你得 X%”。开通了的直接复制邀请文案（带链接和邀请码，2026-10-03）/ 出海报，
 *  没开通的去「邀请有礼」开通。 */
export function ReferralNudge({ className }: { className?: string }) {
  const { signedIn } = useSession();
  const program = useProgram(signedIn);
  const [poster, setPoster] = useState(false);
  if (!referralVisible(program.data) || !program.data) return null;
  const { rate_percent: rate, viewer } = program.data;
  const active = viewer.joined && viewer.status === "active" && Boolean(viewer.invite_path);
  if (viewer.joined && !active) return null;     // 推广暂停中：链接是失效的，不推
  const link = inviteLink(viewer.invite_path || undefined);
  const code = inviteCodeOf(viewer.invite_path);
  return (
    <div className={cn("view-enter flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-success/8 px-4 py-3 ring-1 ring-success/25", className)} data-testid="referral-nudge">
      <Gift className="size-4 shrink-0 text-success" />
      <p className="min-w-0 flex-1 text-sm leading-5">
        <span className="font-medium">全文写好了？把我们推荐给好友</span>
        <span className="text-muted-foreground">{`：他们下单，你得 ${rate}%。`}</span>
      </p>
      {active ? (
        <span className="flex shrink-0 gap-2">
          <CopyInviteButton link={link} code={code} size="sm" variant="outline" />
          <Button size="sm" variant="outline" className="press" onClick={() => setPoster(true)}>
            <ImageIcon />
            分享海报
          </Button>
          <PosterDialog open={poster} onOpenChange={setPoster} link={link} code={code} />
        </span>
      ) : (
        <Link to="/invite" className="shrink-0 text-sm font-medium text-link underline-offset-4 hover:underline">
          开通推广 →
        </Link>
      )}
    </div>
  );
}
