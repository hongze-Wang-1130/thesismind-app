import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import {
  dismissedToday,
  firstShowToday,
  FreeQuotaDialog,
  type FreeQuotaAsk,
  quotaKey,
  rememberDismissed,
} from "@/features/billing/FreeQuotaDialog";
import { QuoteConfirmCard } from "@/features/billing/QuoteConfirmCard";
import { fetchQuickReceipt } from "@/features/billing/quickPay";
import {
  isFreeQuotaOverage,
  setChargeConfirmHandler,
  setFreeQuotaHandler,
  setQuickPayNotifier,
  type ChargeConfirmDetail,
} from "@/lib/chargeConfirm";

/** 全站一个“这次要付费，确认吗”的框（框里是统一报价确认卡 features/billing/QuoteConfirmCard.tsx，2026-12-05）（lib/chargeConfirm.ts）：论文下单、环节文档的请求没带确认价（页面是收费打开之前加载的）、
 *  按次收费的工具（答辩稿、答辩 PPT）点生成时弹出来。价格、余额写清楚；余额不够直接给出路（预存代理的客户是“联系代理充值”，
 *  在线支付还没开通时点开客服微信二维码付款），不让客户点了确认再撞一次 402。
 *
 *  小工具今天的免费次数用完了（2026-10-15）：不弹这个，弹「今天的免费次数用完了」（features/billing/FreeQuotaDialog.tsx）——
 *  收费开着（402 带 daily_free_quota）时“这次按次付费继续”就在那个框里，确认了照样带确认价重发；收费关着（429）时只说明、
 *  给开会员的路。同一个工具一天只动一次画；收费关着的那种客户关掉以后，今天再用这个工具不再弹（照普通错误提示一句）。 */
export function ChargeConfirmHost() {
  const [detail, setDetail] = useState<ChargeConfirmDetail | null>(null);
  const [quota, setQuotaState] = useState<FreeQuotaAsk | null>(null);
  // 处理函数登记一次、一直用：读“现在开着的是哪个工具的框”要走 ref，闭包里的 state 是登记那一刻的
  const quotaRef = useRef<FreeQuotaAsk | null>(null);
  const setQuota = (next: FreeQuotaAsk | null) => {
    quotaRef.current = next;
    setQuotaState(next);
  };
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const client = useQueryClient();

  // 小额付款不再确认（2026-12-06）：没弹框就付了的那一次有结果了，轻提示一句——做成了“已付 ¥x，余额 ¥y”，没做成“已退回”。
  // 数字按请求号问服务端要（回执），前端不算；查不到这一笔（中途改走了确认框、这一次其实没收费）就不提示。
  useEffect(() => {
    setQuickPayNotifier((requestId, ok) => {
      fetchQuickReceipt(requestId)
        .then((receipt) => {
          if (!receipt.found) return;
          if (ok && !receipt.refunded) toast.success(`已付 ¥${receipt.paid_yuan}`, `余额 ¥${receipt.balance_yuan}`);
          else toast.info(`没做成，¥${receipt.paid_yuan} 已退回余额`);
          for (const key of ["wallet", "quick-pay", "session"]) void client.invalidateQueries({ queryKey: [key] });
        })
        .catch(() => undefined);
    });
    return () => setQuickPayNotifier(null);
  }, [client]);

  useEffect(() => {
    setChargeConfirmHandler(
      (next) =>
        new Promise<boolean>((resolve) => {
          // 上一个还没答就来了新的：上一个按取消算
          resolver.current?.(false);
          resolver.current = resolve;
          if (isFreeQuotaOverage(next)) {
            setDetail(null);
            setQuota({ kind: "charge", detail: next, animate: firstShowToday(quotaKey(next)) });
          } else {
            setQuota(null);
            setDetail(next);
          }
        }),
    );
    setFreeQuotaHandler((next) => {
      const key = quotaKey(next);
      // 有一笔付费还等着客户回答：不把它的框顶掉，这一次照普通错误提示
      if (resolver.current) return false;
      if (dismissedToday(key)) return false;
      // 同一个工具的框已经开着（同时发出去的几个请求一起撞上）：不另弹，算弹过了
      const current = quotaRef.current;
      if (current?.kind === "exhausted" && quotaKey(current.detail) === key) return true;
      setQuota({ kind: "exhausted", detail: next, animate: firstShowToday(key) });
      return true;
    });
    return () => {
      setChargeConfirmHandler(null);
      setFreeQuotaHandler(null);
      resolver.current?.(false);
      resolver.current = null;
    };
  }, []);

  const answer = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    // 收费关着的那种关掉了：今天再用这个工具不再弹
    const current = quotaRef.current;
    if (current?.kind === "exhausted") rememberDismissed(quotaKey(current.detail));
    setDetail(null);
    setQuota(null);
  };

  return (
    <>
      <FreeQuotaDialog ask={quota} onPay={() => answer(true)} onDismiss={() => answer(false)} onLeave={() => answer(false)} />
      <Dialog
        open={Boolean(detail)}
        onOpenChange={(open) => {
          if (!open) answer(false);
        }}
        title={detail?.name ? `「${detail.name}」这一次要付费` : "这一次要付费"}
        description={detail?.message}
      >
        {detail && <QuoteConfirmCard detail={detail} onConfirm={() => answer(true)} onCancel={() => answer(false)} />}
      </Dialog>
    </>
  );
}
