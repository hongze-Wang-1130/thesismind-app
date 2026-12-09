import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { cn } from "@/lib/utils";
import { fmtBJMonthDayTime } from "@/lib/time";
import { Badge } from "@/components/ui/badge";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { type RechargeOrderView, useCancelRecharge, yuanText } from "@/features/wallet/walletApi";

/** 钱包上一直摆着的那张充值单（还没结果的）：金额、状态时间线（已下单 → 已到账 / 已关闭）、订单号、取消订单。
 *  充值只有在线支付：二维码只在下单那一下给，这里不再显示；付了款的，付款通知一到自己变“已到账”。
 *  线下付款停用前的老单（legacy）照原样显示：没付的可以取消，点过“我已付款”的等客服核对。 */

const STAGE_VARIANT: Record<RechargeOrderView["stage"], "warning" | "outline" | "success" | "muted"> = {
  awaiting_payment: "warning",
  expired: "muted",
  confirming: "outline",
  done: "success",
  void: "muted",
};

export function CopyOrderNo({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-body-sm tabular-nums tracking-wide text-foreground transition-colors hover:bg-accent"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          window.setTimeout(() => setDone(false), 1500);
        } catch {
          toast.error("没能复制", "请长按或手动选中订单号");
        }
      }}
      aria-label="复制订单号"
    >
      {value}
      {done ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5 text-muted-foreground" />}
    </button>
  );
}

function Timeline({ order }: { order: RechargeOrderView }) {
  const current = order.steps.findIndex((step) => !step.at);
  return (
    <ol className="relative space-y-3 pl-6">
      {order.steps.map((step, index) => {
        const reached = Boolean(step.at);
        const active = index === current;
        return (
          <li key={step.key} className="relative">
            {/* 竖线 */}
            {index < order.steps.length - 1 && (
              <span aria-hidden className={cn("absolute -left-[18px] top-4 h-[calc(100%+0.25rem)] w-px",
                reached ? "bg-primary/50" : "bg-border")} />
            )}
            <span aria-hidden className={cn(
              "absolute -left-6 top-1 size-3 rounded-full border-2 transition-colors duration-300",
              reached ? (step.key === "void" ? "border-muted-foreground bg-muted-foreground" : "border-primary bg-primary")
                : active ? "border-primary bg-background" : "border-border bg-background",
            )} />
            <p className={cn("text-sm", reached || active ? "text-foreground" : "text-muted-foreground")}>{step.label}</p>
            {step.at && <p className="text-xs text-muted-foreground">{fmtBJMonthDayTime(step.at)}</p>}
          </li>
        );
      })}
    </ol>
  );
}

function Hint({ order }: { order: RechargeOrderView }) {
  if (order.stage === "confirming") {
    return (
      <p className="rounded-xl bg-secondary/60 px-4 py-3 text-sm text-muted-foreground">
        你说已经付过款了，客服核对后会处理；有疑问可以
        <Link to="/support" className="mx-1 underline underline-offset-4">联系客服</Link>
        （报订单号）。
      </p>
    );
  }
  if (order.stage === "expired") {
    // 二维码过期了：付不了了。已经付过的到账会自动更新（付款通知晚到照样入账），没付的取消它再重新充值
    return (
      <p className="rounded-xl bg-secondary/60 px-4 py-3 text-sm text-muted-foreground">
        付款二维码已经过期，这张单付不了了。已经付过款的，到账会自动更新；还没付的话取消它，再重新充值。
      </p>
    );
  }
  if (order.stage !== "awaiting_payment") return null;
  if (order.legacy) {
    return (
      <p className="rounded-xl bg-secondary/60 px-4 py-3 text-sm text-muted-foreground">
        线下付款已经停用，这张单不会自动到账。还没付款的话取消它，再用微信支付或支付宝充值；已经转过账的请
        <Link to="/support" className="mx-1 underline underline-offset-4">联系客服</Link>
        （报订单号）。
      </p>
    );
  }
  return (
    <p className="rounded-xl bg-secondary/60 px-4 py-3 text-sm text-muted-foreground">
      已经扫码付了款的，到账会自动更新，不用做什么；还没付的话可以取消这张单，再重新充值。
    </p>
  );
}

export function RechargeOrderCard({ order, compact = false }: { order: RechargeOrderView; compact?: boolean }) {
  const cancel = useCancelRecharge();
  return (
    <div className="space-y-4 rounded-2xl border bg-card p-4 animate-in fade-in slide-in-from-bottom-1 duration-300 motion-reduce:animate-none sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">{`充值 · ${order.channel_label}`}</p>
          <p className="text-2xl font-semibold tabular-nums tracking-tight">{yuanText(order.amount_yuan)}</p>
          {order.received_yuan && order.received_yuan !== order.amount_yuan && (
            <p className="text-xs text-muted-foreground">实际到账 {yuanText(order.received_yuan)}</p>
          )}
        </div>
        <Badge variant={STAGE_VARIANT[order.stage]}>{order.stage_label}</Badge>
      </div>
      <p className="flex flex-wrap items-center gap-1 text-body-sm text-muted-foreground">
        订单号 <CopyOrderNo value={order.order_no} />
      </p>

      {!compact && <Timeline order={order} />}

      <Hint order={order} />

      {order.can_cancel && (
        // 文字动作、和上面的字对齐到同一条左边线（2026-10-14 以前是带内边距的 ghost 按钮，字比上面缩进一截）
        <div className="flex flex-wrap gap-2">
          <TextButton
            tone="danger"
            loading={cancel.isPending}
            onClick={() =>
              cancel.mutate(order.order_no, {
                onSuccess: () => toast.info("已取消这笔充值", "没有收你任何钱；记录还留在账单里。"),
                onError: (error) => toast.error("没能取消", (error as Error).message),
              })
            }
          >
            取消订单
          </TextButton>
        </div>
      )}
    </div>
  );
}
