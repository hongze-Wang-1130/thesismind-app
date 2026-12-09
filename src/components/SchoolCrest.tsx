import { useState } from "react";

import { apiUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

/** 校徽。文件名就是教育部名单里的学校全名（public/school-logos/<校名>.png，两千五百多所，逐张来源见 SOURCES.csv），
 * 没有图的学校退回校名首字——这条兜底在老门户里曾经因为 this.remove() 之后再取
 * parentNode 而失效，满屏空圈；这里用状态切换，图挂了就换字，不碰 DOM。 */
export function SchoolCrest({
  school,
  className,
  fallback = "letter",
}: {
  school: string;
  /** 尺寸和圆角交给调用方，默认 28px */
  className?: string;
  /** 没有校徽图时：``letter`` 显示校名首字的圆盘；``none`` 什么都不画（占位仍保留尺寸，行内对齐不乱） */
  fallback?: "letter" | "none";
}) {
  const [broken, setBroken] = useState(false);
  const name = (school || "").trim();
  const letter = name.slice(0, 1) || "校";
  if ((broken || !name) && fallback === "none") {
    return <span className={cn("inline-block size-7 shrink-0", className)} aria-hidden />;
  }
  return (
    <span
      className={cn(
        // 校徽本身多是圆形：直接铺满会和外圈裁切圆同径，边缘看着像"顶"出去了。
        // 留一圈内边距把它缩进来，外圈只作很轻的分隔。内边距必须是固定像素：百分比
        // 是按所在行的宽度算的，放进一千像素宽的下拉行里会把圈撑到一百多像素。
        "inline-flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border/60 p-0.75 text-xs font-medium",
        // 校徽是照白纸设计的：深色模式下也垫白底，不然深蓝、深红的校徽糊进卡片里
        // 校徽照白纸设计，底子保持白；深色下压暗一点（2026-10-14：深灰页面上一颗颗亮白圆点太扎眼）
        broken || !name ? "bg-secondary text-muted-foreground" : "bg-white dark:border-white/10 dark:brightness-[0.85]",
        className,
      )}
      title={name || undefined}
      aria-hidden={!name}
    >
      {name && !broken ? (
        <img
          src={apiUrl(`/school-logos/${encodeURIComponent(name)}.png`)}
          alt=""
          loading="lazy"
          className="size-full rounded-full object-contain"
          onError={() => setBroken(true)}
        />
      ) : (
        letter
      )}
    </span>
  );
}
