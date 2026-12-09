import { Switch as Base } from "@base-ui/react/switch";

import { cn } from "@/lib/utils";

/** 开关。替掉原生复选框：开 / 关这种二元状态，一个会滑的开关比方框直观得多。 */
export function Switch({
  id,
  checked,
  onCheckedChange,
  disabled,
  className,
  "aria-label": ariaLabel,
}: {
  id?: string;
  /** 旁边没有 label 的开关（列表里一排）用它说清是什么 */
  "aria-label"?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Base.Root
      id={id}
      checked={checked}
      disabled={disabled}
      aria-label={ariaLabel}
      onCheckedChange={(next) => onCheckedChange(Boolean(next))}
      className={cn(
        "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border border-transparent bg-input transition-colors outline-none",
        // 开着：浅色是黑轨道，深色是中灰轨道；滑块一律白色（2026-10-14：以前深色下滑块跟着页面底色变成黑的、开着的轨道是浅灰，
        // 和浅色下黑白正好反过来，像两套开关）
        "focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[checked]:bg-primary dark:data-[checked]:bg-[oklch(0.6_0_0)] data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
        className,
      )}
    >
      <Base.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] data-[checked]:translate-x-[18px]" />
    </Base.Root>
  );
}
