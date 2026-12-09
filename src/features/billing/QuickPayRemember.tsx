import { limitShort } from "@/features/billing/quickPay";
import { cn } from "@/lib/utils";

/** 确认框里的勾选「以后 ¥5 以内不再确认」（2026-12-06 小额付款不再确认）：客户自己关掉过这个偏好、这一笔又在上限以内时才摆。
 *  勾了再点确认，偏好重新打开（存在账号上）；上限的数字来自接口。统一报价确认卡、「免费次数用完了」、检测与降重的确认框共用。 */
export function QuickPayRemember({ limit, checked, onChange, className }: {
  limit: string | undefined;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}) {
  return (
    <label className={cn("flex cursor-pointer items-center gap-2 text-sm text-muted-foreground", className)} data-testid="quick-pay-remember">
      <input type="checkbox" className="size-4 accent-[var(--foreground)]" checked={checked}
        onChange={(event) => onChange(event.target.checked)} />
      以后 ¥{limitShort(limit)} 以内不再确认
    </label>
  );
}
