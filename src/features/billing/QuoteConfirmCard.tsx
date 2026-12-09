import { useState } from "react";

import { Button } from "@/components/ui/button";
import { QuickPayRemember } from "@/features/billing/QuickPayRemember";
import { useSetQuickPay } from "@/features/billing/quickPay";
import { TopupAction } from "@/features/wallet/TopupAction";
import type { ChargeConfirmDetail } from "@/lib/chargeConfirm";

/** 统一报价确认卡（统一收费第一期，2026-12-05）：全站每一个要扣余额的动作都用这一张——论文下单、继续生成、环节文档、
 *  按意见修改（普通版超出免费轮数）、按次收费的工具、小工具超出免费次数（那一版套在「免费次数用完了」的框里）。
 *
 *  一张卡写清五件事：这一次多少钱；有会员折扣时原价划掉、写“会员折扣”；现在余额；余额不够还差多少、去哪充；
 *  没做成自动退回。字段全来自后端的 402 ``charge_confirm_required``（billing.confirm_required），前端不算价、不换算。 */
export function QuoteConfirmCard({
  detail,
  onConfirm,
  onCancel,
  confirmLabel,
  showBalance = true,
}: {
  detail: ChargeConfirmDetail;
  onConfirm: () => void;
  onCancel: () => void;
  confirmLabel?: string;
  showBalance?: boolean;
}) {
  const enough = detail.enough_balance !== false;
  const discounted = Boolean(detail.discount_pct && detail.list_price_yuan && detail.list_price_yuan !== detail.price_yuan);
  // 小额付款不再确认（2026-12-06）：客户自己关掉过、这一笔又在上限以内，给一个勾选“以后 ¥x 以内不再确认”（存在账号上）
  const quick = detail.quick_pay;
  const offerQuick = Boolean(quick && !quick.preference && Number(detail.price_yuan) <= Number(quick.limit_yuan));
  const [remember, setRemember] = useState(false);
  const setQuickPay = useSetQuickPay();
  const confirm = () => {
    if (offerQuick && remember) setQuickPay.mutate(true);
    onConfirm();
  };
  return (
    <div className="space-y-4" data-testid="quote-confirm-card">
      <div className="rounded-xl bg-secondary/60 px-4 py-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm text-muted-foreground">这一次</span>
          <span className="flex items-baseline gap-2">
            {discounted && <span className="text-sm text-muted-foreground line-through tabular-nums">¥{detail.list_price_yuan}</span>}
            <span className="text-2xl font-semibold tabular-nums">¥{detail.price_yuan}</span>
          </span>
        </div>
        {discounted && (
          <p className="mt-1 text-right text-xs text-success">
            {detail.discount_label || "会员折扣"} · 省 ¥{detail.discount_yuan}
          </p>
        )}
      </div>
      {showBalance && <p className="text-sm text-muted-foreground">现在余额 ¥{detail.balance_yuan}。</p>}
      {!enough && (
        <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning-foreground dark:text-warning">
          余额不够这一次{detail.shortfall_yuan ? `，还差 ¥${detail.shortfall_yuan}` : ""}。
          <TopupAction href={detail.topup?.href || "/account"} label={detail.topup?.label || "去充值"} className="ml-1" onLeave={onCancel} />
        </p>
      )}
      <p className="text-xs text-muted-foreground">{detail.refund_note || "没做成自动退回余额"}，可在个人中心的流水里查看。</p>
      {offerQuick && enough && (
        <QuickPayRemember limit={quick?.limit_yuan} checked={remember} onChange={setRemember} />
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          先不用了
        </Button>
        <Button disabled={!enough} onClick={confirm}>
          {confirmLabel || `确认支付 ¥${detail.price_yuan}`}
        </Button>
      </div>
    </div>
  );
}
