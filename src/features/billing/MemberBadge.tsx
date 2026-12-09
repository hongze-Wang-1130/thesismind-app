import { Crown } from "lucide-react";

import { useEntitlements } from "@/features/billing/billingApi";
import { useSession } from "@/lib/session";
import { EMBED_MODE } from "@/lib/embedMode";
import { cn } from "@/lib/utils";

/** 会员标识（2026-12-06 用户：“会员开了都没地方显示开了会员啊，别人怎么知道自己是会员了”）。
 *  以前只有个人中心资料卡上一枚黑白小标。现在三处都看得到：顶栏头像右上角的小皇冠（每一页都在）、头像菜单里名字旁的
 *  「会员」标和「会员与套餐」那一行的到期日、个人中心资料卡。会员用橙色（lib/tones.ts：会员月卡 = 橙）。 */

/** 是不是会员、到哪天：只问权益这一条（和会员页同一个查询键，买好后一起刷新）。白标嵌入里没有会员 */
export function useMemberState(): { member: boolean; until: string } {
  const { signedIn } = useSession();
  const summary = useEntitlements(signedIn && !EMBED_MODE);
  const data = summary.data;
  const subscriptions = [...(data?.subscriptions ?? []), ...(data?.history ?? [])]
    .filter((grant) => grant.kind === "subscription" && (grant.state === "active" || grant.state === "upcoming"));
  const member = Boolean(data?.member) || (data?.subscriptions ?? []).some((grant) => grant.state === "active");
  const last = subscriptions.map((grant) => String(grant.ends_at || "")).filter(Boolean).sort().at(-1) ?? "";
  return { member, until: member ? monthDay(last) : "" };
}

/** 到期日写成“12 月 31 日”（按北京时间；库里存的是 UTC） */
function monthDay(value: string): string {
  if (!value) return "";
  const date = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value.replace(" ", "T")}Z`);
  if (Number.isNaN(date.getTime())) return "";
  const beijing = new Date(date.getTime() + 8 * 3600 * 1000);
  return `${beijing.getUTCMonth() + 1} 月 ${beijing.getUTCDate()} 日`;
}

/** 名字旁边的「会员」小标 */
export function MemberBadge({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full bg-tint-orange-soft px-2 py-0.5 text-xs font-medium text-tint-orange", className)} data-testid="member-badge">
      <Crown className="size-3.5" strokeWidth={2} />
      会员
    </span>
  );
}

/** 会员头像外面的一圈金色光环（12-06 用户：小皇冠不好看，“做成一个很漂亮的圈在头像一圈”）。
 *  不是会员时原样出头像、不占地方；是会员时光环往外长（负外边距抵掉），顶栏宽度不变。样式在 index.css 的 .member-ring */
export function MemberRing({ on, children, className, thick }: { on: boolean; children: React.ReactNode; className?: string; thick?: boolean }) {
  if (!on) return <span className={cn("relative inline-flex shrink-0", className)}>{children}</span>;
  return (
    <span title="会员" data-testid="member-ring"
      className={cn("member-ring relative inline-flex shrink-0 rounded-full", thick ? "-m-[5px] p-[3px]" : "-m-[3.5px] p-[2px]", className)}>
      <span className={cn("relative inline-flex rounded-full bg-background", thick ? "p-[2px]" : "p-[1.5px]")}>{children}</span>
      <span className="sr-only">会员</span>
    </span>
  );
}
