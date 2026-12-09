import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { useEmbed } from "@/lib/embed";
import { EMBED_MODE } from "@/lib/embedMode";
import { cn } from "@/lib/utils";
import { TOPUP_ROUTE, type EmbedBrand } from "@/lib/embedBrand";
import { PartnerContact } from "@/components/EmbedViews";
import { Sheet } from "@/components/ui/sheet";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { BalanceCard } from "@/features/wallet/BalanceCard";
import { RechargeOrderCard } from "@/features/wallet/RechargeOrderCard";
import { type RechargeResumeInput, RechargeSheet } from "@/features/wallet/RechargeSheet";
import { takeResume } from "@/features/wallet/payEnv";
import {
  exchangeWechatCode, safeTopupReturn, useOpenRecharges, usePayMethods, useRefreshWallet,
} from "@/features/wallet/walletApi";

/** 钱包的上半截：余额卡、还没结果的充值单（一直摆着，直到到账、关闭或取消）、充值抽屉。
 *  个人中心概览用 variant="tile"（一张数字卡，充值单只提示张数）；钱包页用整张卡。
 *  充值只有在线支付；没开通时余额卡上的充值按钮是灰的，抽屉也打不开。
 *  预存代理的客户：没有平台充值，“联系代理充值”——嵌入版与这家分站的预存客户去个人中心「联系客服」（/account#topup 会转过去），
 *  直营站上的代理客户弹出联系方式。 */
export function WalletSection({
  variant = "card",
  className,
}: {
  variant?: "card" | "tile";
  className?: string;
}) {
  const navigate = useNavigate();
  // 充值找代理的联系卡片：嵌入一律是；托管分站只有这家的预存客户才是（lib/embed.tsx 的 partnerTopUp）
  const { name: partnerName, partnerTopUp } = useEmbed();
  const methods = usePayMethods(!EMBED_MODE);
  const open = useOpenRecharges(!EMBED_MODE);
  const refresh = useRefreshWallet();
  const [recharging, setRecharging] = useState(false);
  const [resume, setResume] = useState<RechargeResumeInput | null>(null);
  const [contact, setContact] = useState(false);
  const queryClient = useQueryClient();
  const agent = methods.data?.recharge_via_agent ?? null;
  const orders = open.data?.items ?? [];

  // 从别的页面“余额不够，去充值”来的（walletApi.withTopupReturn）：?recharge=1 打开充值面板（只开一次，开了就从地址里去掉，
  // 刷新不再自己弹）；?return= 是刚才那一页（只认站内路径），到账后、或者随时都能回去（2026-10-29 体检 B7）
  const [params, setParams] = useSearchParams();
  const returnTo = variant === "card" ? safeTopupReturn(params.get("return")) : "";
  const wantsRecharge = variant === "card" && params.get("recharge") === "1";
  useEffect(() => {
    if (!wantsRecharge || (!methods.data && !methods.isError && !EMBED_MODE)) return;
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("recharge");
      return next;
    }, { replace: true });
    if (!EMBED_MODE && methods.data?.available && !methods.data.recharge_via_agent) setRecharging(true);
  }, [wantsRecharge, methods.data, methods.isError, setParams]);

  // 手机浏览器付完从微信回来（?pay_return=单号）：打开付款面板看这一单的结果；微信里确认身份回来（?wxauth=1&code=&state=）：
  // 交给服务端换身份，再接着下刚才那一单（金额、付款方式在 sessionStorage 里）；微信里在别的页面点了充值（?resume=1）：
  // 到这里接着下那一单。处理完从地址里去掉，刷新不再重来
  const payReturn = variant === "card" ? params.get("pay_return") : null;
  const authCode = variant === "card" && params.get("wxauth") === "1" ? params.get("code") : null;
  const authState = authCode ? params.get("state") : null;
  const resumeHere = variant === "card" && params.get("resume") === "1";
  const returned = useRef(false);
  useEffect(() => {
    if (returned.current || EMBED_MODE || (!payReturn && !authCode && !resumeHere)) return;
    if (resumeHere && !payReturn && !authCode && !methods.data) return;   // 等付款方式取回来再接着下单
    returned.current = true;
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const name of ["pay_return", "wxauth", "code", "state", "resume"]) next.delete(name);
      return next;
    }, { replace: true });
    if (payReturn && /^R[0-9A-Z]{8,31}$/.test(payReturn)) {
      setResume({ orderNo: payReturn });
      setRecharging(true);
      return;
    }
    if (resumeHere && !authCode) {
      const saved = takeResume();
      if (saved) {
        setResume({ amount: saved.amount, channel: saved.channel });
        setRecharging(true);
      }
      return;
    }
    if (!authCode || !authState) return;
    const saved = takeResume();
    exchangeWechatCode(authCode, authState)
      .then(async () => {
        await queryClient.invalidateQueries({ queryKey: ["payment-methods"] });
        if (saved) {
          setResume({ amount: saved.amount, channel: saved.channel, afterAuth: true });
          setRecharging(true);
        }
      })
      .catch((failure: unknown) => toast.error("微信里确认身份没成功", failure instanceof Error ? failure.message : undefined));
  }, [payReturn, authCode, authState, resumeHere, methods.data, setParams, queryClient]);

  // 摆着的单有了结果（付款通知到了、被关闭了）：余额和明细跟着刷新
  const shown = useRef<string[]>([]);
  useEffect(() => {
    const now = (open.data?.items ?? []).map((item) => item.order_no);
    if (shown.current.some((orderNo) => !now.includes(orderNo))) void refresh();
    shown.current = now;
  }, [open.data, refresh]);

  const onContact = () => {
    if (partnerTopUp) {
      navigate(TOPUP_ROUTE);
      return;
    }
    setContact(true);
  };

  return (
    <div className={variant === "tile" ? className : cn("space-y-4", className)}>
      {returnTo && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-muted/60 px-4 py-3 text-body-sm leading-6" role="status">
          <span className="min-w-0 flex-1">充好值，回到刚才的页面接着下单。</span>
          <TextButton tone="default" onClick={() => navigate(returnTo)}>回到刚才的页面</TextButton>
        </div>
      )}
      <BalanceCard methods={methods.data} methodsError={methods.isError} onRecharge={() => { setResume(null); setRecharging(true); }}
        onContact={onContact} partnerName={partnerTopUp ? partnerName : ""} variant={variant} pendingCount={orders.length} />
      {variant === "card" && orders.map((order) => <RechargeOrderCard key={order.order_no} order={order} />)}
      {!EMBED_MODE && !agent && (
        <RechargeSheet open={recharging} onOpenChange={setRecharging} methods={methods.data} returnTo={returnTo} resume={resume} />
      )}
      {agent && (
        <Sheet open={contact} onOpenChange={setContact} title={`联系${agent.name}充值`}
          description={`你的账号由${agent.name}开通，余额由${agent.name}充值，平台这里不收款。`}>
          <PartnerContact brand={{ name: agent.name, contact: agent.contact } as unknown as EmbedBrand} />
        </Sheet>
      )}
    </div>
  );
}
