import { useState } from "react";
import { ClipboardCheck, FileSearch, Layers, ScanText, Tag as TagIcon, type LucideIcon } from "lucide-react";

import { audienceOf, DETECT_KIND_TONE, detectBrand, detectKind, type DetectKind } from "@/lib/detectBrands";
import { useDetectMarkImage, type DetectMarkImage } from "@/lib/detectMarks";
import { TONE_SOLID, TONE_TEXT } from "@/lib/tones";
import { cn } from "@/lib/utils";

/** 检测系统的标识和版本卡上的小标签（对照表 lib/detectBrands.ts）。
 *
 *  - ``DetectMark``：一家检测系统的标识。后台「资料库 → 检测系统标识」给这家传了图就显示图：等比放进一块固定高度的浅底圆角
 *    小牌里（深色界面也是浅底，标识多半是按白底画的）；没传、或者图取不到，就是我们自己画的字标——圆角色块 + 首字 / 简称，
 *    没登记的系统画灰色首字。旁边已经写了系统名的地方传 ``decorative``（读屏不重复）。
 *    尺寸四档（牌高）：xs 20（胶囊里）· sm 24（筛选条、分组标题）· md 32（卡片）· lg 40；横向的图牌子会宽一些，各档有上限。
 *    ``image``：不传 = 按系统名去清单里找；传了就用它（null = 只画字标）。后台预览用，免得受清单缓存影响。
 *  - ``KindTag``：类别小标签（查重 / AIGC / 论文智评：上了类别色的小图标 + 接口给的类别名）。
 *  - ``AudienceTag``：适用人群小标签（从版本名认，认不出不画）。 */

const SIZES = {
  xs: { box: "size-5 rounded-sm", plate: "h-5 min-w-5 max-w-12 rounded-sm p-0.5", cjk: "text-2xs", latin: "text-micro", icon: "size-3" },
  sm: { box: "size-6 rounded-md", plate: "h-6 min-w-6 max-w-16 rounded-md p-0.5", cjk: "text-caption", latin: "text-2xs", icon: "size-3.5" },
  md: { box: "size-8 rounded-lg", plate: "h-8 min-w-8 max-w-16 rounded-lg p-1", cjk: "text-body-lg", latin: "text-body-sm", icon: "size-[18px]" },
  lg: { box: "size-10 rounded-xl", plate: "h-10 min-w-10 max-w-24 rounded-xl p-1", cjk: "text-title", latin: "text-body-lg", icon: "size-5" },
} as const;

/** 标识牌的底：亮色、深色界面都是浅底 + 一圈发丝线 */
const PLATE = "bg-white ring-1 ring-inset ring-black/[0.08] dark:bg-white/[0.92] dark:ring-white/20";

export function DetectMark({ name, size = "md", decorative = false, className, image }: {
  /** 系统名或编号（接口给的） */
  name: string;
  size?: keyof typeof SIZES;
  decorative?: boolean;
  className?: string;
  image?: DetectMarkImage | null;
}) {
  const brand = detectBrand(name);
  const listed = useDetectMarkImage(name);
  const picture = image === undefined ? listed : image;
  // 图取不到（刚被删、网络断了）就回到字标，不留一个裂图
  const [broken, setBroken] = useState("");
  const s = SIZES[size];
  const latin = /^[A-Za-z0-9?]+$/.test(brand.mark);
  const label = decorative ? { "aria-hidden": true } : { role: "img", "aria-label": name };
  if (picture && broken !== picture.src) {
    return (
      <span data-slot="detect-mark" data-brand={brand.id} data-image="1" {...label}
        className={cn("inline-flex shrink-0 select-none items-center justify-center overflow-hidden", s.plate, PLATE, className)}>
        <img src={picture.src} alt="" draggable={false} decoding="async" className="block h-full w-auto max-w-full object-contain"
          onError={() => setBroken(picture.src)} />
      </span>
    );
  }
  return (
    <span
      data-slot="detect-mark"
      data-brand={brand.id}
      {...label}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center font-semibold leading-none",
        s.box, TONE_SOLID[brand.tone], latin ? cn(s.latin, "tracking-tight") : s.cjk, className,
      )}
    >
      {brand.generic ? <Layers className={s.icon} strokeWidth={2} aria-hidden /> : brand.mark}
    </span>
  );
}

const KIND_ICON: Record<DetectKind, LucideIcon> = { plagiarism: FileSearch, aigc: ScanText, review: ClipboardCheck, other: TagIcon };

const TAG = "inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-full px-1.5 text-2xs leading-none";

/** 类别：图标上类别色，字是接口给的类别名 */
export function KindTag({ category, className }: { category: string; className?: string }) {
  if (!category) return null;
  const kind = detectKind(category);
  const Icon = KIND_ICON[kind];
  return (
    <span data-slot="kind-tag" data-kind={kind} className={cn(TAG, "bg-black/[0.04] text-muted-foreground dark:bg-white/[0.07]", className)}>
      <Icon className={cn("size-3", TONE_TEXT[DETECT_KIND_TONE[kind]])} strokeWidth={2} aria-hidden />
      {category}
    </span>
  );
}

/** 适用人群：一圈发丝线的小标签 */
export function AudienceTag({ versionName, className }: { versionName: string; className?: string }) {
  const label = audienceOf(versionName);
  if (!label) return null;
  return <span data-slot="audience-tag" className={cn(TAG, "text-muted-foreground ring-1 ring-inset ring-border", className)}>{label}</span>;
}
