/** 海外站的标识：圆角方块里，右上一个实心圆点，左下两道横线。
 *
 * 圆点是"想法"，横线是"论文"，想法落到文字上。只用一个圆和两条线，缩到 16 像素的标签页里也认得出；上一版画了脑回路的
 * 曲线，缩小就成了一团毛线。颜色继承父元素，深浅色主题各自都对。index.html 冷启动页里的 boot-mark 是同一个图形。
 */
export function BrandMark({ className = "size-7", label = "" }: { className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      role="img"
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="32" height="32" rx="8" fill="currentColor" />
      <circle cx="21.5" cy="11.5" r="4.5" fill="var(--color-primary-foreground)" />
      <g stroke="var(--color-primary-foreground)" strokeWidth="2.6" strokeLinecap="round">
        <path d="M8 19.5h13.5" />
        <path d="M8 24.5h8.5" />
      </g>
    </svg>
  );
}
