import { cn } from "@/lib/utils";

/** 活动指示器：苹果那种 8 根辐条，一圈由深到浅，整枚一格一格地转（样式在 index.css 的 .spinner）。
 *
 *  替换以前的 Loader2 / LoaderCircle / RefreshCw + animate-spin（2026-10-13）：那几个是一个缺口的圆圈在平滑地转，
 *  关掉动效时就是一个不动的圆圈，看不出“在忙”；辐条停住了深浅还在，一眼还是指示器。
 *  颜色跟着文字走（currentColor）；默认对读屏隐藏——旁边的文字或按钮的 aria-busy 负责说“在忙”。单独摆着、旁边没字的，
 *  传 label 让读屏念出来。 */

/** 辐条的深浅：0 号在正上方最深，顺时针转过去的那一侧（1 号）最浅，逆时针一路由浅到深——转起来深色那根在前头领着走 */
const SPOKE_OPACITY = [1, 0.22, 0.3, 0.4, 0.5, 0.62, 0.75, 0.88];
/** xs（12px）放在一行小字前面、列表行首、导航项后面：替代以前那颗“生成中”的绿色呼吸点（2026-10-14：绿色只留给成功） */
const SIZE = { xs: 12, sm: 16, md: 20, lg: 32 } as const;

export type SpinnerSize = keyof typeof SIZE;

export function Spinner({ size = "sm", label, className }: { size?: SpinnerSize; label?: string; className?: string }) {
  const px = SIZE[size];
  return (
    <svg
      data-slot="spinner"
      viewBox="0 0 24 24"
      width={px}
      height={px}
      fill="none"
      stroke="currentColor"
      strokeWidth={size === "lg" ? 1.9 : size === "xs" ? 2.6 : 2.3}
      strokeLinecap="round"
      className={cn("spinner", size === "xs" ? "size-3" : size === "sm" ? "size-4" : size === "md" ? "size-5" : "size-8", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {SPOKE_OPACITY.map((opacity, index) => (
        <line key={index} x1="12" y1="2.75" x2="12" y2="7.25" strokeOpacity={opacity} transform={`rotate(${index * 45} 12 12)`} />
      ))}
    </svg>
  );
}
