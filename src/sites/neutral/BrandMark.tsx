/** 中性包（前端部署包）的占位标识：一页纸。代理形态下页头用的是代理自己的 logo（PartnerBrand），这个只在取不到代理品牌的
 *  兜底处出现；不能用任何一个直营站点的图形（代理的客户认得出平台）。颜色继承父元素。 */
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
      <g stroke="var(--color-primary-foreground)" strokeWidth="2.4" strokeLinecap="round">
        <path d="M10 11h12" />
        <path d="M10 16h12" />
        <path d="M10 21h7" />
      </g>
    </svg>
  );
}
