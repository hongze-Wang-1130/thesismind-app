import { Headphones } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { PARTNER_MODE } from "@/lib/embedMode";
import { cn } from "@/lib/utils";

/** 右下角常驻的「联系客服」（2026-10-09 用户：“客服需要，但是客服你看看大厂的都是放在哪里的，应该不算是一级目录吧”）。
 *
 *  京东、淘宝、美团、拼多多的客服都不在一级导航里，常见的是四处：右下角一个常驻的悬浮按钮、账户下拉里的「帮助与客服」、
 *  页脚的“联系客服”、订单出问题的地方就地一个“联系客服”。这里是第一处，其余三处在 AccountMenu、SiteFooter、
 *  「我的论文」（features/project/DocumentList.tsx、DraftResume.tsx）。都指客服页 /support（留言、联系方式、常见问题）。
 *
 *  什么时候不出现：
 *  - 托管分站、白标嵌入（PARTNER_MODE）：客服是这家代理，不放平台的客服；
 *  - 1280px 以下（手机、平板、窄窗口）：正文（max-w-6xl 的 Contained、首页的 max-w-5xl）贴着两边，悬浮按钮总要压住一块
 *    正文或卡片右下角的按钮，手机上还压在底栏上面，所以收起——这些宽度点头像有「帮助与客服」，翻到底有页脚。
 *    1280 起正文两边留得出空白（量过：1280 宽时卡片右边离窗口约 72px，按钮占 20–64px），按钮落在空白里、不压任何东西；
 *  - 右下角本来就有东西的页面：客服页本身；论文详情（写作助手对话的输入框和发送键、每一步底部的操作都在右下角）；
 *    绘图工具和画布（右边是出图结果、画布自己的控件）；格式模板编辑（底部吸着保存条）；
 *  - 翻到页脚时让开：页脚里本来就有客服入口，右下角是语言切换和联系方式图标，不叠在上面。
 *  平时只是一个圆形图标，鼠标放上去（或键盘移到它上面）往左展开“联系客服”几个字。 */

const HIDDEN_ON: RegExp[] = [
  /^\/support(\/|$)/,
  /^\/projects\/[^/]+/,
  /^\/draw(\/|$)/,
  /^\/diagrams(\/|$)/,
  /^\/templates\/[^/]+/,
];

/** 页脚在不在屏幕里：在的话按钮让开 */
function useFooterInView(): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const footer = document.querySelector("[data-site-footer]");
    if (!footer || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0 });
    observer.observe(footer);
    return () => observer.disconnect();
  }, []);
  return inView;
}

export function SupportFab() {
  const { pathname } = useLocation();
  const footerInView = useFooterInView();
  if (PARTNER_MODE) return null;
  if (HIDDEN_ON.some((pattern) => pattern.test(pathname))) return null;
  return (
    <Link
      to="/support"
      aria-label="联系客服"
      data-testid="support-fab"
      data-away={footerInView ? "true" : undefined}
      tabIndex={footerInView ? -1 : undefined}
      className={cn(
        // 层级：页面里吸顶 / 吸底的东西（z-10）之上，顶栏下拉的罩子（z-20）、弹窗（z-40）之下
        // 磨砂用 .glass-menu（index.css，苹果菜单那种：压在内容上透得出颜色明暗、字照样清楚）
        "group glass-menu press fixed bottom-6 right-5 z-[19] hidden h-11 items-center rounded-full pl-3 pr-3 text-sm text-foreground xl:flex",
        "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "transition-[opacity,translate] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        footerInView && "pointer-events-none translate-y-3 opacity-0",
      )}
    >
      <Headphones aria-hidden className="size-[18px] shrink-0" strokeWidth={1.75} />
      <span
        aria-hidden
        className="max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-[max-width,opacity,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:ml-1.5 group-hover:max-w-24 group-hover:opacity-100 group-focus-visible:ml-1.5 group-focus-visible:max-w-24 group-focus-visible:opacity-100 motion-reduce:transition-none"
      >
        联系客服
      </span>
    </Link>
  );
}
