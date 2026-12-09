import { useEffect, useId, useState } from "react";

import { InfoTip } from "@/components/ui/infotip";
import { cn } from "@/lib/utils";

/** 页面标题 + ⓘ 说明 + 第一次来的轻提示。
 *
 *  很多人不知道一个功能是干什么的，但页面上又不想摆一段说明。做法：标题旁一个安静的 ⓘ，
 *  悬停/点击才出一段小白能看懂的话；这个账号在这台设备上**第一次**打开这个页面时，ⓘ 外面
 *  有一圈很轻的呼吸光，旁边浮一句"第一次用？点这里看它能做什么"，点过 ⓘ、点过提示或 12 秒后
 *  自动收起，之后不再出现（localStorage 记一下）。不遮页面、不弹窗、不分步骤导览——克制。 */
export function IntroTitle({
  pageKey,
  title,
  intro,
  className,
}: {
  /** 记"看过了"的键，一个页面一个 */
  pageKey: string;
  title: React.ReactNode;
  /** 给小白看的说明：这是干什么的、怎么用、结果拿去干什么 */
  intro: React.ReactNode;
  className?: string;
}) {
  const tipId = useId();
  const [hint, setHint] = useState(false);

  const dismiss = () => {
    setHint(false);
    try {
      localStorage.setItem(`intro-seen:${pageKey}`, "1");
    } catch {
      /* 隐私模式存不了就每次都提示，无伤 */
    }
  };

  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem(`intro-seen:${pageKey}`) === "1";
    } catch {
      seen = true;
    }
    if (seen) return;
    setHint(true);
    const timer = window.setTimeout(() => dismiss(), 12000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在进页面时判断一次
  }, [pageKey]);

  const open = () => {
    dismiss();
    // 气泡这一帧就要卸掉，等它卸完再"点"一下 ⓘ 把说明展开（焦点会在按钮卸载时丢掉，click 稳）
    window.setTimeout(() => document.getElementById(tipId)?.click(), 30);
  };
  const pill = "glass-panel announce-in whitespace-nowrap rounded-full px-3 py-1 text-xs font-normal text-muted-foreground shadow-sm hover:text-foreground";

  return (
    // 电脑上那句“第一次用？”浮在 ⓘ 右边。手机上以前浮在标题下面（绝对定位），把副标题第一行盖住了（10-16 改版复查发现）：
    // 改成在标题里另起一行、占位置，副标题跟着往下让；12 秒后收起时这一行一起收掉
    <h1 className={cn("relative flex flex-wrap items-center gap-x-2 gap-y-1.5 text-2xl font-semibold tracking-tight", className)}>
      {title}
      <span className="inline-flex items-center sm:relative" onClickCapture={dismiss}>
        <span className="relative inline-flex items-center">
          {hint && <span aria-hidden className="absolute -inset-1.5 rounded-full border border-foreground/40 [animation:intro-breathe_2.2s_ease-in-out_infinite]" />}
          <InfoTip buttonId={tipId} text={intro} className={cn("relative", hint && "text-foreground")} />
        </span>
        {hint && (
          <button
            type="button"
            className={cn(pill, "absolute left-full top-1/2 z-10 ml-3 hidden -translate-y-1/2 sm:inline-flex")}
            onClick={(event) => {
              event.stopPropagation();
              open();
            }}
          >
            这是做什么的？
          </button>
        )}
      </span>
      {hint && (
        <span className="basis-full sm:hidden">
          <button type="button" className={pill} onClick={open}>
            这是做什么的？
          </button>
        </span>
      )}
    </h1>
  );
}

/** 标题行：左边 IntroTitle，右边按钮区 */
export function PageIntro({ children, className, ...title }: React.ComponentProps<typeof IntroTitle> & { children?: React.ReactNode }) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-4", className)}>
      <IntroTitle {...title} />
      {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
    </div>
  );
}
