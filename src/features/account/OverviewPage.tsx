import { ChevronRight, FileText, Gift, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";

import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import { AccountMenuList } from "@/features/account/AccountChrome";
import { initialOf, maskedAccount, type Profile, useProfile } from "@/features/account/accountApi";
import { useAccountNav } from "@/features/account/useAccountNav";
import { MembershipCard, useMembershipSummary } from "@/features/billing/MembershipCard";
import { MemberBadge, MemberRing } from "@/features/billing/MemberBadge";
import { DocumentRow } from "@/features/project/DocumentList";
import { useMyDocuments } from "@/features/project/documents";
import { referralVisible, useProgram } from "@/features/promoter/promoterApi";
import { WalletSection } from "@/features/wallet/WalletSection";
import { apiUrl } from "@/lib/api";
import { EMBED_MODE, PARTNER_MODE } from "@/lib/embedMode";
import { useSession, useSignOutToHome } from "@/lib/session";
import { cn } from "@/lib/utils";

/** 个人中心概览（/account）。
 *
 *  照常见的个人中心（京东 / 淘宝的“我的”、阿里云账号中心）：最上面一个信息头（头像、昵称、打码的账号、会员徽标），
 *  下面三个关键数（余额带“充值”、会员与套餐、我的论文）；电脑上再往下是最近 3 篇论文和一条不抢眼的邀请入口，
 *  手机上往下是分组的列表菜单（电脑上它在左栏）和“退出登录”。
 *
 *  老链接 /account#topup（“联系某某充值”、代理分站的“客服”）：代理的客户转到「联系客服」，平台直营转到钱包。 */
export function OverviewRoute() {
  const { hash } = useLocation();
  if (hash === "#topup") return <Navigate to={PARTNER_MODE ? "/account/service" : "/account/wallet"} replace />;
  return <AccountOverview />;
}

function Avatar({ profile, className }: { profile?: Profile; className?: string }) {
  const name = profile?.display_name || "";
  if (profile?.avatar) {
    return <img src={apiUrl(profile.avatar)} alt="" className={cn("shrink-0 rounded-full object-cover ring-1 ring-foreground/10", className)} />;
  }
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-secondary font-semibold text-muted-foreground ring-1 ring-foreground/5", className)}>
      {initialOf(name)}
    </span>
  );
}

/** 信息头：手机上是一张能点进「个人资料」的卡，电脑上是不带框的一行（右边“编辑资料”）。 */
function ProfileHeader({ member }: { member: boolean }) {
  const profile = useProfile();
  const data = profile.data;
  const account = maskedAccount(data);
  const identity = data?.identity;
  const details = [data?.major, data?.degree_level].filter(Boolean) as string[];
  // 手机号没绑 / 没验证：短信提醒收不到，登录、找回也少一条路——在信息头上轻轻提一句（嵌入的账号由代理管，不提）
  const phoneTip = EMBED_MODE || !identity ? null
    : identity.phone_bound === false ? { label: "未绑定手机", action: "去绑定" }
      : identity.phone_bound && !identity.phone_verified ? { label: "手机未验证", action: "去验证" } : null;

  return (
    <section className="max-lg:rounded-2xl max-lg:border max-lg:bg-card max-lg:p-4">
      <div className="flex items-center gap-4 lg:gap-5">
        <Link to="/account/profile" className="group flex min-w-0 flex-1 items-center gap-4 rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:gap-5">
          {profile.isLoading ? (
            <Skeleton className="size-14 shrink-0 rounded-full lg:size-[4.5rem]" />
          ) : (
            <MemberRing on={Boolean(member)} thick><Avatar profile={data} className="size-14 text-xl lg:size-[4.5rem] lg:text-2xl" /></MemberRing>
          )}
          <span className="min-w-0 flex-1">
            {profile.isLoading ? (
              <>
                <Skeleton className="h-6 w-32" />
                <Skeleton className="mt-2 h-4 w-44" />
              </>
            ) : (
              <>
                {/* 没设昵称就拿打码的账号当名字（像多数 App 那样），下面一行提一句去设 */}
                <span className="flex min-w-0 items-center gap-2">
                  {data?.display_name || account ? (
                    <span className={cn("truncate text-lg font-semibold tracking-tight lg:text-2xl", !data?.display_name && "tabular-nums")} data-no-convert>
                      {data?.display_name || account}
                    </span>
                  ) : (
                    <span className="truncate text-lg font-semibold tracking-tight lg:text-2xl">我的账号</span>
                  )}
                  {member && <MemberBadge />}
                </span>
                <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-body-sm text-muted-foreground">
                  {data?.display_name ? (
                    account && (
                      <span className="shrink-0 tabular-nums" data-no-convert>
                        {account}
                      </span>
                    )
                  ) : (
                    <span className="shrink-0">还没有设置昵称</span>
                  )}
                  {/* 放不下时只收专业（最长的那段），账号和学历层次不截 */}
                  {details.map((part, index) => (
                    <span key={part} className={cn("flex items-center gap-1.5", part === data?.major ? "min-w-0" : "shrink-0")}>
                      {(index > 0 || !data?.display_name || account) && <span aria-hidden className="text-muted-foreground/50">·</span>}
                      <span className={part === data?.major ? "truncate" : undefined}>{part}</span>
                    </span>
                  ))}
                </span>
              </>
            )}
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground/60 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none lg:hidden" />
        </Link>
        <Link to="/account/profile" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "hidden shrink-0 rounded-full px-4 lg:inline-flex")}>
          编辑资料
        </Link>
      </div>
      {phoneTip && (
        <Link
          to="/account/security"
          className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-warning/10 px-3 py-1 text-xs text-warning-foreground transition-colors hover:bg-warning/15 dark:text-warning lg:ml-23 lg:mt-2"
        >
          <TriangleAlert className="size-3.5" />
          <span>{phoneTip.label}</span>
          <span aria-hidden className="opacity-50">·</span>
          <span className="font-medium">{phoneTip.action}</span>
          <ChevronRight className="size-3.5" />
        </Link>
      )}
    </section>
  );
}

/** 「我的论文」那个数（2026-10-03 起和 /projects 是同一份清单：论文 + 不在任何论文里的全文订单，C 端评审 P0-3）。
 *  点进去就是 /projects；有要处理的先说要处理的，再说在生成的。 */
function DocumentsTile({ className, wide = false }: { className?: string; wide?: boolean }) {
  const documents = useMyDocuments();
  const { counts, items } = documents;
  let hint: React.ReactNode = counts.total ? "最近的在最前面，点开接着做" : "还没有论文";
  if (counts.attention) hint = <span className="font-medium text-warning-foreground dark:text-warning">{`${counts.attention} 份要处理`}</span>;
  else if (counts.running) {
    hint = (
      <span className="inline-flex items-center gap-1.5">
        <Spinner size="xs" />
        <span>{`${counts.running} 份生成中`}</span>
      </span>
    );
  } else if (items[0]) hint = items[0].short;
  if (documents.isError) hint = "暂时读不到";
  return (
    <Link
      to="/projects"
      className={cn(
        "group flex h-full min-w-0 flex-col rounded-2xl border bg-card p-4 card-lift sm:p-5",
        "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        className,
      )}
    >
      <span className="flex min-w-0 items-center gap-1 text-body-sm text-muted-foreground">
        <span className="truncate">我的论文</span>
        <ChevronRight className="size-3.5 shrink-0 transition-transform duration-300 group-hover:translate-x-0.5 motion-reduce:transition-none" />
      </span>
      {documents.isLoading ? (
        <Skeleton className="mt-2 h-7 w-16" />
      ) : (
        // 手机上和「会员与套餐」并排（余额独占一行时它也跟着放大）
        <span className={cn("mt-1 font-semibold tracking-tight tabular-nums sm:text-2xl", wide ? "text-2xl" : "text-xl")}>{`${counts.total} 份`}</span>
      )}
      <span className="mt-auto line-clamp-2 pt-2 text-xs leading-5 text-muted-foreground">{hint}</span>
    </Link>
  );
}

/** 三个关键数：手机上余额占满一行（充值是这一页的主操作），另外两个并排；电脑上三个一排。 */
function KeyNumbers() {
  const membership = useMembershipSummary();
  const withMembership = membership.loading || membership.visible;
  return (
    <div className={cn("grid grid-cols-2 gap-3 sm:gap-4", withMembership ? "lg:grid-cols-3" : "lg:grid-cols-2")}>
      <WalletSection variant="tile" className="col-span-2 lg:col-span-1" />
      {withMembership && <MembershipCard summary={membership} />}
      <DocumentsTile wide={!withMembership} className={withMembership ? undefined : "col-span-2 lg:col-span-1"} />
    </div>
  );
}

/** 最近的 3 份（电脑上概览的中间）：和 /projects 同一份清单、同一句人话、同一个主按钮 */
function RecentDocuments() {
  const documents = useMyDocuments();
  const rows = documents.items.slice(0, 3);
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-title font-semibold tracking-tight">最近的论文</h2>
        {documents.items.length > 0 && (
          <Link to="/projects" className="inline-flex items-center gap-0.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
            全部
            <ChevronRight className="size-4" />
          </Link>
        )}
      </div>
      {documents.isLoading ? (
        <div className="space-y-2 rounded-2xl border bg-card p-4">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : documents.isError ? (
        <LoadError title="论文加载失败" error={documents.error} compact retrying={documents.isFetching} onRetry={documents.refetch} />
      ) : rows.length === 0 ? (
        <EmptyState icon={FileText} size="sm" title="还没有论文"
          actions={<Link to="/projects/new" className={cn(buttonVariants({ variant: "outline" }), "press rounded-full px-5")}>新建论文</Link>}>
          新建一篇开始写。
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border bg-card">
          {rows.map((item) => (
            <DocumentRow key={item.key} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** 邀请入口：电脑上概览底部一条，不抢眼（手机上在列表菜单里）。白标嵌入、托管分站、不能开通的账号没有。 */
function InviteRow() {
  const { signedIn } = useSession();
  const program = useProgram(signedIn);
  if (!referralVisible(program.data) || !program.data) return null;
  const { rate_percent: rate, viewer } = program.data;
  return (
    <Link
      to="/account/invite"
      className="group flex items-center gap-3 rounded-2xl border bg-card px-4 py-3 card-lift"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-success/12 text-success">
        <Gift className="size-4" />
      </span>
      <p className="min-w-0 flex-1 truncate text-sm leading-5">
        <span className="font-medium">邀请好友</span>
        <span className="text-muted-foreground">{` · 好友每次付款，你得 ${rate}%`}</span>
      </p>
      <span className="inline-flex shrink-0 items-center gap-0.5 text-sm text-muted-foreground transition-colors group-hover:text-foreground">
        {viewer.joined ? "去分享" : "去开通"}
        <ChevronRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
      </span>
    </Link>
  );
}

/** 手机、平板上列表最下面的“退出登录”。顶栏头像菜单里也有（components/AccountMenu.tsx，2026-10-03）；这里照 App 里“我的”页的习惯，
 *  列表翻到底再给一个，带确认。白标嵌入没有退出：会话是代理换来的。 */
function SignOutButton() {
  const signOutToHome = useSignOutToHome();
  const [asking, setAsking] = useState(false);
  if (EMBED_MODE) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="w-full rounded-2xl border bg-card py-3.5 text-body-lg font-medium text-destructive transition-colors duration-150 hover:bg-accent/40 active:bg-accent/70"
      >
        退出登录
      </button>
      <Dialog open={asking} onOpenChange={setAsking} title="退出登录？" description="退出后，这台设备上要重新登录才能看到你的论文和余额。">
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" className="rounded-full" onClick={() => setAsking(false)}>
            先不退出
          </Button>
          <Button
            variant="destructive"
            className="rounded-full"
            onClick={() => {
              setAsking(false);
              // 和顶栏的“退出”一样回首页（2026-10-03 后台审计 P2-13）：以前留在个人中心、被送去 /login?next=/account，
              // 下一位在这台设备上登录的人会落在上一位待过的页面
              signOutToHome();
            }}
          >
            退出登录
          </Button>
        </div>
      </Dialog>
    </>
  );
}

export function AccountOverview() {
  const membership = useMembershipSummary();
  const groups = useAccountNav();
  return (
    <div className="space-y-5 lg:space-y-8">
      <h1 className="sr-only">个人中心</h1>
      <ProfileHeader member={membership.member} />
      <KeyNumbers />
      <div className="hidden space-y-8 lg:block">
        <RecentDocuments />
        <InviteRow />
      </div>
      <div className="space-y-4 pt-1 lg:hidden">
        {/* 论文、钱包、会员与套餐上面的数字卡就是入口，列表里不再重复 */}
        <AccountMenuList groups={groups} skip={["documents", "wallet", "membership"]} />
        <SignOutButton />
      </div>
    </div>
  );
}
