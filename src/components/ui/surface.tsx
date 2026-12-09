import { Children } from "react";
import { FileText } from "lucide-react";

import { InfoTip } from "@/components/ui/infotip";
import { cn } from "@/lib/utils";

/** 一屏一件事的那张主卡：圆角 16px、很淡的阴影、内边距 20—24px，分组靠留白不靠描边。 */
export function Surface({ className, ...props }: React.ComponentProps<"section">) {
  return (
    <section
      data-slot="surface"
      className={cn(
        "rounded-2xl border border-border/70 bg-card text-card-foreground surface-shadow",
        "p-5 sm:p-6",
        className,
      )}
      {...props}
    />
  );
}

/** 卡片标题行：区块标题 17px + ⓘ 说明 + 右边的「⋯」等。
 *  2026-10-14 从 20px 收到 17px，和 Card 的标题同一档（以前论文页的卡写 20px、小工具的卡写 16px，一键全出的「修改」区还是
 *  20px 的区块标题下面再套一个 20px 的卡片标题）。 */
export function SurfaceHeader({
  title,
  info,
  badge,
  actions,
  className,
}: {
  title: React.ReactNode;
  info?: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3", className)}>
      <h2 className="flex min-w-0 flex-wrap items-center gap-2 text-title font-semibold leading-6 tracking-tight">
        <span className="min-w-0">{title}</span>
        {info && <InfoTip text={info} />}
        {badge}
      </h2>
      {actions && <div className="-mr-1.5 -mt-1 flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
  );
}

/** 主按钮那一排：主按钮在前，后面跟文字动作。
 *
 *  手机上主按钮拉满一行、44px 高，跟着内容走、排在卡片最后（2026-10-14 起不再吸在屏幕底部：吸住的那一排压在表单、结果上，
 *  还会落在底部标签栏后面；没有主按钮时只剩一个孤零零的“清空”浮着）。
 *
 *  分步的流程（初稿向导）给 back：「上一步」是描边的次要按钮，摆在主按钮左边（2026-10-06，用户：“没有返回的上一步的地方”）；
 *  手机上两个按钮同一行、一样高，主按钮占满剩下的宽度。 */
export function ActionBar({
  primary,
  back,
  className,
  children,
}: {
  /** 唯一的实心主按钮 */
  primary?: React.ReactNode;
  /** 「上一步」：描边按钮，在主按钮左边 */
  back?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  // 这一刻没有可点的（比如正在检索），整排不占地方；有「上一步」就照样摆着，检索中也能回去看前一步
  if (!primary && !back && Children.toArray(children).length === 0) return null;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-3",
        className,
      )}
    >
      {back ? (
        <div className="flex items-center gap-3 max-sm:w-full max-sm:[&_[data-slot=button]]:h-11">
          {back}
          {primary && <div className="max-sm:min-w-0 max-sm:flex-1 max-sm:[&_[data-slot=button]]:w-full">{primary}</div>}
        </div>
      ) : (
        primary && (
          <div className="max-sm:w-full max-sm:[&_[data-slot=button]]:h-11 max-sm:[&_[data-slot=button]]:w-full">{primary}</div>
        )
      )}
      {children}
    </div>
  );
}

/** 当前版的文件：一张卡（文件名、这是第几版、什么时候、多少字），右边放下载。 */
export function FileCard({
  name,
  meta,
  icon,
  actions,
  className,
}: {
  name: React.ReactNode;
  meta?: React.ReactNode;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-3 rounded-xl bg-muted/60 px-4 py-3", className)}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground shadow-xs">
        {icon ?? <FileText className="size-5" strokeWidth={1.75} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-body-lg font-medium leading-6">{name}</p>
        {meta && <p className="truncate text-body-sm leading-5 text-muted-foreground">{meta}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2 max-sm:w-full max-sm:justify-end">{actions}</div>}
    </div>
  );
}
