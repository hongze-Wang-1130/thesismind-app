import { Wallet } from "lucide-react";

import { ProviderIcon } from "@/components/SocialLogin";
import { cn } from "@/lib/utils";

/** 付款方式的标识（2026-11-08 门户走查）：微信支付用微信绿的标志、支付宝用支付宝蓝的“支”字方块。
 *
 *  以前两家都是一枚灰色线条图标（手机、钱包），客户要读字才分得清；国内收银台一律是品牌色标志，扫一眼就认得
 *  （用户 10-16：品牌 logo 这类该用颜色区分的要用颜色）。微信的标志和登录页「其他登录方式」同一枚（components/SocialLogin.tsx）。
 *  纯装饰（aria-hidden），可读的名字由旁边的文字给。 */
const ALIPAY_BLUE = "#1677FF";

function AlipayMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" data-mark="alipay">
      <rect width="24" height="24" rx="6" fill={ALIPAY_BLUE} />
      <text x="12" y="17.2" textAnchor="middle" fontSize="14" fontWeight="700" fill="#fff" fontFamily="'PingFang SC','Microsoft YaHei','Noto Sans SC',sans-serif">
        支
      </text>
    </svg>
  );
}

export function PayMethodMark({ id, className }: { id: string; className?: string }) {
  if (id === "wechat") return <ProviderIcon provider="wechat" className={className} />;
  if (id === "alipay") return <AlipayMark className={cn("size-5 shrink-0", className)} />;
  return <Wallet aria-hidden className={cn("size-5 shrink-0 text-muted-foreground", className)} />;
}
