import { usePartnerStatus } from "@/features/agent-console/consoleApi";
import { PARTNER_MODE } from "@/lib/embedMode";

/** 个人中心导航最下面的合作入口（只在平台自己的站点上；代理的分站 / 嵌入里没有，不去读）：
 *  是代理所有者 → 「代理后台」；申请审核中 → 「成为代理」带“审核中”；其余 → 「成为代理」。管理员 / 代理开的号不显示（null）。 */
export type PartnerEntry = { label: string; hint: string; to: string };

export function usePartnerEntry(): PartnerEntry | null {
  const status = usePartnerStatus(!PARTNER_MODE);
  const data = status.data;
  if (PARTNER_MODE || !data) return null;
  if (!data.agent && !data.can_apply && ["admin_account", "partner_account", "account_unavailable"].includes(data.reason)) return null;
  if (data.agent) return { label: "代理后台", hint: data.agent.disabled ? "已停用" : "", to: "/agent" };
  const pending = data.application?.status === "pending";
  return { label: "成为代理", hint: pending ? "审核中" : "", to: "/partner" };
}
