import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

/** 小额付款不再确认（backend/commerce/quick_pay.py，2026-12-06）的客户侧接口。
 *
 *  按次收费的小工具、检测与降重：价写在主按钮上，金额不超过单笔上限时点了就做，不弹确认框；金额大、余额不够、
 *  价和页面显示的不一样、今天累计到上限，照旧弹确认框。偏好存在服务端（跟账号走），客户能在钱包页关掉。
 *  available=false：这位客户没有这个功能（代理的客户、后台总开关关着），页面不摆开关、每次照旧确认。 */
export type QuickPayStatus = {
  available: boolean;
  enabled: boolean;
  limit_yuan?: string;
  daily_limit_yuan?: string;
  used_today_yuan?: string;
  left_today_yuan?: string;
};

export type QuickPayReceipt = {
  found: boolean;
  paid_yuan?: string;
  state?: string;
  refunded?: boolean;
  title?: string;
  balance_yuan: string;
};

const KEY = ["quick-pay"];

export function useQuickPay(enabled = true) {
  const { user } = useSession();
  return useQuery({
    queryKey: [...KEY, user?.id ?? 0],
    queryFn: () => api.get<QuickPayStatus>("/wallet/quick-pay"),
    enabled: enabled && Boolean(user),
    staleTime: 60 * 1000,
  });
}

export function useSetQuickPay() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => api.put<QuickPayStatus>("/wallet/quick-pay", { enabled }),
    onSuccess: () => void client.invalidateQueries({ queryKey: KEY }),
  });
}

export function fetchQuickReceipt(requestId: string) {
  return api.get<QuickPayReceipt>(`/wallet/quick-pay/receipt?request_id=${encodeURIComponent(requestId)}`);
}

/** 这个金额现在能不能不弹确认框（页面自己判断用：检测与降重提交前就知道价）。服务端付款时还会再核对一遍。 */
export function withinQuickPay(status: QuickPayStatus | undefined, price: string | null | undefined): boolean {
  if (!status?.available || !status.enabled || !price) return false;
  const amount = Number(price);
  if (!Number.isFinite(amount) || amount <= 0) return false;
  return amount <= Number(status.limit_yuan ?? 0) && amount <= Number(status.left_today_yuan ?? 0);
}

/** "5.00" → "5"，"0.50" → "0.5"：上限写进一句话里时不带多余的零 */
export function limitShort(value: string | undefined): string {
  const number = Number(value);
  return Number.isFinite(number) ? String(Math.round(number * 100) / 100) : String(value ?? "");
}
