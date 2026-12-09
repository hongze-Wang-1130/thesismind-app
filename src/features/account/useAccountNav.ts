import {
  BadgeCheck,
  BriefcaseBusiness,
  FileText,
  Gift,
  Headphones,
  LayoutDashboard,
  type LucideIcon,
  PencilRuler,
  ShieldCheck,
  ShoppingBag,
  SquareCode,
  UserRound,
  Wallet,
} from "lucide-react";

import { useProfile } from "@/features/account/accountApi";
import type { Tone } from "@/lib/tones";
import { usePartnerEntry } from "@/features/agent-console/partnerEntry";
import { useOrders as useCapstoneOrders } from "@/features/capstone/capstoneApi";
import { useMyHandoffs } from "@/features/capstone/handoffApi";
import { useMembershipSummary } from "@/features/billing/MembershipCard";
import { useMyDocuments } from "@/features/project/documents";
import { referralVisible, useProgram } from "@/features/promoter/promoterApi";
import { useWalletHistory, yuanText } from "@/features/wallet/walletApi";
import { useMyPurchases } from "@/features/works/worksApi";
import { useEmbed } from "@/lib/embed";
import { EMBED_MODE, PARTNER_MODE } from "@/lib/embedMode";
import { usePartnerFeatures } from "@/lib/partnerFeatures";
import { useSession } from "@/lib/session";

/** 个人中心的导航（电脑上是左边的分组导航，手机上是概览页里那张列表菜单），两处同一份。
 *
 *  照常见的个人中心分组：我的（概览、我的论文）→ 余额与会员 → 账号设置 → 客服与合作入口。哪一项出不出现跟着形态走：
 *  - 白标嵌入：没有会员与套餐、账号与安全（账号由代理开、不能改绑）、邀请好友、成为代理；客服是代理（/account/service）；
 *  - 托管分站：没有邀请好友、成为代理；客服是代理；
 *  - 平台直营：都有；会员与套餐（后台没开、也没买过时）、邀请好友（不能开通时）、
 *    合作入口（管理员、代理开的号）按接口说的藏起来。 */

export type NavTone = "warning" | "success" | "active";

export type AccountNavItem = {
  key: string;
  /** 站内路由路径 */
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  /** 离开个人中心的入口（平台客服工单、代理后台、成为代理）：不高亮，箭头画成 ↗ */
  leaves?: boolean;
  /** 手机列表右边的小字（余额、生成中几篇、未绑定手机……） */
  hint?: string;
  /** warning 要处理（橙）、success 推广比例（绿色小签）、active 有论文在生成（绿点） */
  tone?: NavTone;
  /** hint 是专名（代理名），不进翻译 */
  hintIsName?: boolean;
  /** 图标的点缀色：按分组（我的蓝、余额与会员橙、账号设置灰、客服与合作青，lib/tones.ts），同组同色 */
  accent?: Tone;
};

export type AccountNavGroup = { key: string; title?: string; items: AccountNavItem[] };

export function useAccountNav(): AccountNavGroup[] {
  const { signedIn } = useSession();
  const { name: partnerName } = useEmbed();
  const documents = useMyDocuments();
  const profile = useProfile();
  const wallet = useWalletHistory("all", 5);
  const membership = useMembershipSummary();
  const program = useProgram(signedIn);
  const partner = usePartnerEntry();
  // 代理分站、白标嵌入、前端部署包：按后台「代理可用的功能」开关（2026-10-21 起毕设开发、成品对代理开放，专人对接一期不开）
  const { features } = usePartnerFeatures();
  // 毕设人工单（「毕业设计 → 转人工」的需求单）：提交过才出现在「我的」里，挨着我的论文
  const handoffs = useMyHandoffs(signedIn && features.capstone_handoff);
  // 毕设开发单（「毕业设计 → 毕设开发」）：建过才出现；点过“开放后通知我”的单开放下单后，小字提示“N 单可以下单”（站内通知）
  const capstone = useCapstoneOrders(signedIn && features.capstone_auto);
  // 已购成品（「毕业设计 → 毕设成品」，10-16 上线）：买过才出现；以前只有成品商城页右上角和付款成功弹窗能进，个人中心里找不到
  const purchases = useMyPurchases(signedIn && features.works);

  // 「我的论文」只有一份清单，在 /projects（2026-10-03，C 端评审 P0-3）：原来这一项是「我的全文」（全文订单列表，/account/theses），
  // 和 /projects 对不上。离开个人中心，箭头画成 ↗
  const counts = documents.counts;
  const documentsItem: AccountNavItem = { key: "documents", to: "/projects", label: "我的论文", icon: FileText, leaves: true };
  if (counts.attention) Object.assign(documentsItem, { hint: `${counts.attention} 份要处理`, tone: "warning" });
  else if (counts.running) Object.assign(documentsItem, { hint: `${counts.running} 份生成中`, tone: "active" });
  else if (counts.total) documentsItem.hint = `${counts.total} 份`;

  const mine: AccountNavItem[] = [{ key: "overview", to: "/account", label: "概览", icon: LayoutDashboard, end: true }, documentsItem];
  const capstoneCounts = capstone.data?.counts;
  if (features.capstone_auto && capstoneCounts?.total) {
    const capstoneItem: AccountNavItem = { key: "capstone", to: "/capstone", label: "毕设开发", icon: SquareCode, leaves: true, hint: `${capstoneCounts.total} 单` };
    if (capstoneCounts.ready) Object.assign(capstoneItem, { hint: `${capstoneCounts.ready} 单可以下单`, tone: "warning" });
    mine.push(capstoneItem);
  }
  const handoffCounts = handoffs.data?.counts;
  if (features.capstone_handoff && handoffCounts?.total) {
    const handoffItem: AccountNavItem = { key: "handoffs", to: "/capstone/handoff", label: "毕设需求单", icon: PencilRuler, leaves: true, hint: `${handoffCounts.total} 单` };
    if (handoffCounts.due) Object.assign(handoffItem, { hint: `${handoffCounts.due} 单待付`, tone: "warning" });
    mine.push(handoffItem);
  }
  const bought = purchases.data?.items.length ?? 0;
  if (features.works && bought) {
    mine.push({ key: "purchases", to: "/works/purchases", label: "已购成品", icon: ShoppingBag, leaves: true, hint: `${bought} 件` });
  }

  const balance = wallet.data?.pages[0]?.balance_yuan;
  const identity = profile.data?.identity;
  const securityItem: AccountNavItem = { key: "security", to: "/account/security", label: "账号与安全", icon: ShieldCheck };
  if (identity?.phone_bound === false) Object.assign(securityItem, { hint: "未绑定手机", tone: "warning" });
  else if (identity?.phone_bound && !identity.phone_verified) Object.assign(securityItem, { hint: "手机未验证", tone: "warning" });
  else if (identity?.phone) securityItem.hint = identity.phone;

  const assets: AccountNavItem[] = [
    { key: "wallet", to: "/account/wallet", label: "钱包", icon: Wallet, hint: balance !== undefined ? yuanText(balance) : undefined },
  ];
  if (membership.visible) {
    assets.push({ key: "membership", to: "/account/membership", label: "会员与套餐", icon: BadgeCheck, hint: membership.value });
  }
  if (referralVisible(program.data) && program.data) {
    assets.push({ key: "invite", to: "/account/invite", label: "邀请好友", icon: Gift, hint: `${program.data.rate_percent}%`, tone: "success" });
  }

  const settings: AccountNavItem[] = [{ key: "profile", to: "/account/profile", label: "个人资料", icon: UserRound }];
  if (!EMBED_MODE) settings.push(securityItem);
  // 「消息通知」一项 2026-10-03 撤了（用户：逐类的短信提醒开关“客户没有必要选择这个”）：只剩「账号与安全」里一个开关

  const more: AccountNavItem[] = PARTNER_MODE
    ? [{ key: "service", to: "/account/service", label: "联系客服", icon: Headphones, hint: partnerName || undefined, hintIsName: true }]
    : [{ key: "support", to: "/support", label: "联系客服", icon: Headphones, leaves: true }];
  if (partner) more.push({ key: "partner", to: partner.to, label: partner.label, icon: BriefcaseBusiness, hint: partner.hint || undefined, leaves: true });

  const groups: Array<AccountNavGroup & { accent: Tone }> = [
    { key: "mine", items: mine, accent: "blue" },
    { key: "assets", title: "余额与会员", items: assets, accent: "orange" },
    { key: "settings", title: "账号设置", items: settings, accent: "gray" },
    // 最后一组（客服、合作入口）不起标题，上面一道细线隔开
    { key: "more", items: more, accent: "teal" },
  ];
  return groups.map(({ accent, ...group }) => ({ ...group, items: group.items.map((item) => ({ ...item, accent })) }));
}
