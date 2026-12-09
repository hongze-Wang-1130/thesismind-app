import type { LucideIcon } from "lucide-react";

import { fileIcon, fileTextClass } from "@/lib/fileIcons";
import { TONE_CHIP, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";

/** 图标放在浅底圆角小方块里（点缀色，对照表 lib/tones.ts）。尺寸三档：
 *  sm 24（侧栏、小标题旁）· md 32（菜单行、列表行、卡片角上）· lg 40（首页功能卡、套餐卡）。 */
const SIZES = {
  sm: { box: "size-6 rounded-md", icon: "size-[15px]" },
  md: { box: "size-8 rounded-lg", icon: "size-[18px]" },
  lg: { box: "size-10 rounded-xl", icon: "size-5" },
} as const;

export function IconChip({
  icon: Icon,
  tone,
  size = "md",
  className,
  iconClassName,
  strokeWidth = 1.75,
}: {
  icon: LucideIcon;
  tone: Tone;
  size?: keyof typeof SIZES;
  className?: string;
  iconClassName?: string;
  strokeWidth?: number;
}) {
  const s = SIZES[size];
  return (
    <span aria-hidden data-tone={tone} className={cn("inline-flex shrink-0 items-center justify-center", s.box, TONE_CHIP[tone], className)}>
      <Icon className={cn(s.icon, iconClassName)} strokeWidth={strokeWidth} />
    </span>
  );
}

/** 行内的小文件图标：按文件类型换图标、上类型色（Word 蓝、Excel 绿、PPT 橙、PDF 红、图片紫……） */
export function FileGlyph({ name, className }: { name?: string | null; className?: string }) {
  const Icon = fileIcon(name ?? "");
  return <Icon aria-hidden className={cn("size-3.5 shrink-0", fileTextClass(name ?? ""), className)} />;
}
