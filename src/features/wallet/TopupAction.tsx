import { Link, useLocation } from "react-router-dom";

import { withTopupReturn } from "@/features/wallet/walletApi";
import { cn } from "@/lib/utils";

/** “余额不够去哪”的那个链接：去处和字都听服务端的（billing.topup_hint / walletApi.useTopupPath）——预存代理的客户找代理、
 *  在线支付开通了去充值、还没开通时是“在线支付开通中，请联系客服”。充值只有在线支付，不给别的付款办法（用户 10-02）。
 *  去充值的带上这一页（withTopupReturn：钱包里直接打开充值面板，到账后能回到这一页；2026-10-29 体检 B7）。 */
export function TopupAction({
  href,
  label,
  className,
  onLeave,
}: {
  href: string;
  label: string;
  className?: string;
  /** 点了要离开当前弹窗时先关掉它（确认框里用） */
  onLeave?: () => void;
}) {
  const here = useLocation();
  return (
    <Link to={withTopupReturn(href || "/account", here)} onClick={onLeave} className={cn("font-medium underline underline-offset-4", className)}>
      {label || "去充值"}
    </Link>
  );
}
