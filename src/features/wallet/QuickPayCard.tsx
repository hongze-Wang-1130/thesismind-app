import { Zap } from "lucide-react";

import { InfoTip } from "@/components/ui/infotip";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { limitShort, useQuickPay, useSetQuickPay } from "@/features/billing/quickPay";
import { EMBED_MODE } from "@/lib/embedMode";
import { TONE_TEXT } from "@/lib/tones";
import { cn } from "@/lib/utils";

/** 钱包页的一行开关：「小额付款不再确认」（2026-12-06）。默认开；关掉后每一次付款都先确认。
 *  代理的客户、后台总开关关着（available=false）不摆这一行。偏好存在服务端，跟账号走。 */
export function QuickPayCard({ className }: { className?: string }) {
  const status = useQuickPay(!EMBED_MODE);
  const save = useSetQuickPay();
  const data = status.data;
  if (EMBED_MODE || !data?.available) return null;
  const limit = limitShort(data.limit_yuan);
  const daily = limitShort(data.daily_limit_yuan);
  const onChange = (next: boolean) => {
    save.mutate(next, {
      onSuccess: () => toast.success(next ? "已开启" : "已关闭", next ? `¥${limit} 以内直接付款` : "每次付款都会先确认"),
    });
  };
  return (
    <section className={cn("flex items-center gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3.5 surface-shadow", className)}
      data-testid="quick-pay-card">
      <Zap className={cn("size-5 shrink-0", TONE_TEXT.yellow)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <label htmlFor="quick-pay-switch">小额付款不再确认</label>
          <InfoTip text={`单次 ¥${limit} 以内的工具费用，点了按钮直接从余额付，价格写在按钮上。每天累计 ¥${daily} 以内；金额更大、余额不够或价格有变化时仍会先确认。没做成自动退回。`} />
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">¥{limit} 以内直接付，每天累计 ¥{daily} 以内</p>
      </div>
      <Switch id="quick-pay-switch" checked={save.isPending ? Boolean(save.variables) : data.enabled} disabled={save.isPending}
        onCheckedChange={onChange} />
    </section>
  );
}
