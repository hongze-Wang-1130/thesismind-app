import { ArrowUpRight, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { IntroTitle } from "@/components/ui/page-intro";
import { Spinner } from "@/components/ui/spinner";
import type { AccountNavGroup, AccountNavItem } from "@/features/account/useAccountNav";
import { TONE_CHIP } from "@/lib/tones";
import { cn } from "@/lib/utils";

/** 个人中心各页共用的外框小件：子页面的标题行（左上角是全站同一个「返回」）、手机上的列表菜单、导航右边的提示。 */

/** 子页面的标题行：标题（要给小白解释的就带 ⓘ）、一句说明、右边的按钮。 */
export function AccountHeader({
  title,
  description,
  intro,
  pageKey,
  actions,
}: {
  title: string;
  description?: React.ReactNode;
  /** ⓘ 里的说明（这是干什么的、怎么用）；给了就要给 pageKey */
  intro?: React.ReactNode;
  pageKey?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-6 sm:mb-8">
      {/* 全站同一个「返回」（components/BackLink.tsx）：从个人中心点进来的退回个人中心（列表还在原来的位置），
          从别处来的（论文页的“去充值”）退回那一页，直接打开的回个人中心。以前这里单做了一个只在手机上出现的“‹ 个人中心” */}
      <BackLink title={title} />
      {/* 手机上按钮另起一行：标题旁边第一次来的提示气泡会往右伸，不能和按钮挤在一行 */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-x-4">
        <div className="min-w-0 space-y-1.5">
          {intro && pageKey ? (
            <IntroTitle pageKey={pageKey} title={title} intro={intro} />
          ) : (
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          )}
          {description && <p className="text-sm leading-6 text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

/** 导航项右边的提示：橙色小字（要处理）、绿色小签（推广比例）、指示器 + 小字（生成中）、灰字（余额、手机号）。
 *  2026-10-14：生成中的点以前是绿色，改成一枚活动指示器；推广比例的绿签是“邀请有礼”的强调色，改不改等用户定，先不动。 */
function NavHint({ item, className }: { item: AccountNavItem; className?: string }) {
  if (!item.hint) return null;
  if (item.tone === "success") {
    return (
      <span className={cn("shrink-0 rounded-full bg-success/12 px-2 py-0.5 text-xs font-medium tabular-nums text-success", className)}>
        {item.hint}
      </span>
    );
  }
  return (
    <span
      className={cn(
        "flex min-w-0 shrink items-center gap-1.5 truncate text-body-sm tabular-nums",
        item.tone === "warning" ? "text-warning-foreground dark:text-warning" : "text-muted-foreground",
        className,
      )}
      data-no-convert={item.hintIsName ? "" : undefined}
    >
      {item.tone === "active" && <Spinner size="xs" className="text-muted-foreground" />}
      <span className="truncate">{item.hint}</span>
    </span>
  );
}

function MenuRow({ item, divided }: { item: AccountNavItem; divided: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      className="group flex items-center gap-3 pl-4 transition-colors duration-150 hover:bg-accent/40 active:bg-accent/70 motion-reduce:transition-none"
    >
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", item.accent ? TONE_CHIP[item.accent] : "bg-secondary text-foreground/75")}>
        <Icon className="size-[17px]" strokeWidth={1.75} />
      </span>
      {/* 分隔线从文字开始画（图标那一截不画），和系统设置的列表一样 */}
      <span className={cn("flex min-h-[3.25rem] min-w-0 flex-1 items-center gap-2 py-3 pr-4", divided && "border-t border-border/60")}>
        <span className="min-w-0 flex-1 truncate text-body-lg">{item.label}</span>
        <NavHint item={item} className="max-w-[45%]" />
        {item.leaves ? (
          <ArrowUpRight className="size-4 shrink-0 text-muted-foreground/60" />
        ) : (
          <ChevronRight className="size-4 shrink-0 text-muted-foreground/60 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
        )}
      </span>
    </Link>
  );
}

/** 手机上的个人中心：分组的列表菜单，像系统设置那样一组一张卡、不写组名。
 *  上面三个数字卡已经是入口的（论文、钱包、会员与套餐）和概览本身不再列一遍，免得同一个入口出现两次。 */
export function AccountMenuList({ groups, skip, className }: { groups: AccountNavGroup[]; skip: string[]; className?: string }) {
  return (
    <nav aria-label="个人中心" className={cn("space-y-4", className)}>
      {groups.map((group) => {
        const items = group.items.filter((item) => item.key !== "overview" && !skip.includes(item.key));
        if (!items.length) return null;
        return (
          <ul key={group.key} aria-label={group.title} className="overflow-hidden rounded-2xl border bg-card">
            {items.map((item, index) => (
              <li key={item.key}>
                <MenuRow item={item} divided={index > 0} />
              </li>
            ))}
          </ul>
        );
      })}
    </nav>
  );
}
