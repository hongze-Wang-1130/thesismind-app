import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";

/** 普通版论文“按意见修改”的次数提示（统一收费第一期，GET /api/v1/projects/{id}/revisions/quota）。
 *  放在「开始修改」旁边：这一轮免费 / 免费轮已用完、这一轮多少钱（点开始时统一报价确认卡再确认一次）。高级版不限次不显示。 */
export type RevisionQuota = {
  edition: "standard" | "advanced";
  unlimited: boolean;
  free_rounds: number;
  used: number;
  free_left: number | null;
  next_free: boolean;
  price_yuan: string;
  charge: boolean;
  list_price_yuan?: string;
  discount_pct?: number;
};

export function revisionQuotaText(quota: RevisionQuota): string | null {
  if (quota.unlimited) return null;
  if (quota.next_free) {
    if (quota.free_left && quota.free_left > 0) {
      return quota.free_rounds > 1 ? `这一轮免费（每篇含 ${quota.free_rounds} 轮免费修改，还剩 ${quota.free_left} 轮）` : "这一轮免费（每篇含 1 轮免费修改）";
    }
    return null;
  }
  const off = quota.discount_pct && quota.list_price_yuan ? `（原价 ¥${quota.list_price_yuan}，会员价）` : "";
  return `免费修改已用完，这一轮 ¥${quota.price_yuan}${off}，没改完自动退回`;
}

export function RevisionQuotaNote({ projectId }: { projectId: string }) {
  const { data } = useQuery({
    queryKey: ["revision-quota", projectId],
    queryFn: () => api.get<RevisionQuota>(`/projects/${projectId}/revisions/quota`),
    staleTime: 30_000,
  });
  const text = data ? revisionQuotaText(data) : null;
  if (!text) return null;
  return (
    <span className="text-body-sm text-muted-foreground" data-testid="revision-quota">
      {text}
    </span>
  );
}
