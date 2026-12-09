import { cn } from "@/lib/utils";

/** 顶栏的分段导航（components/CategoryNav.tsx 宽屏的一级目录、GlassNav.tsx 窄屏的「首页 / 全部功能」）共用的样子。
 *
 *  2026-10-10 用户反馈“这个底下切换到时候感觉不明显看不清楚切换了”，同日又叮嘱“系统的风格是仿苹果的不要破坏了那种感觉
 *  和UI的完整性”；看了白底胶囊又说“你这个按钮改的是真的丑，塑料质感”。照 Apple Music / App Store 顶部的分段、
 *  macOS Sonoma 侧栏的选中项：
 *  - 轨道（SEGMENT_TRACK，.glass-menu.glass-flat，index.css）：一层很淡的磨砂底，没有描边、没有阴影。磨砂垫在一层兄弟元素上、
 *    不放在容器自己身上——容器要是带 backdrop-filter，里面的下拉就模糊不到页面（见 index.css .glass-menu 的注）；
 *  - 当前项：一抹半透明的灰（浅色 oklch(0 0 0 / 0.06)，深色 oklch(1 0 0 / 0.10)），没有白底、描边、投影——不是“一块板”。
 *    文字 foreground；别的项是 muted 的灰。只靠字色和这抹灰区分，不加粗：字体、字号、字重和改版前一样
 *    （用户看了加粗的版本：“这个一级目录的字体也改丑了变粗了好丑”）。
 *    换目录时这抹灰滑过去（250ms，项目里一直用的 cubic-bezier(0.22,1,0.36,1)），系统关了动效就直接跳；
 *  - 悬停、下拉打开着：只把字加深到 foreground，不出现底色（不和当前项那抹灰混）；键盘聚焦：一圈 ring。
 *  不引入新颜色：只用主题的 foreground / muted-foreground 和黑白的透明度（用户定的黑白主题）。 */
/** 轨道容器（自己不带模糊）和垫在底下的磨砂层：<div className={SEGMENT_HOLDER}><span aria-hidden className={SEGMENT_TRACK} />…</div> */
export const SEGMENT_HOLDER = "relative isolate flex select-none touch-none items-center gap-0.5 rounded-full p-1";
export const SEGMENT_TRACK = "glass-menu glass-flat pointer-events-none absolute inset-0 -z-10 rounded-full";

/** 轨道上哪一项是当前项：按顺序试这几个选择器，跳过展开着的下拉面板里的东西（面板里当前页那一行也带 aria-current） */
export function findSegment(holder: HTMLElement, selectors: string[]): HTMLElement | null {
  for (const selector of selectors) {
    const hit = Array.from(holder.querySelectorAll<HTMLElement>(selector)).find((element) => !element.closest("[data-menu-panel]"));
    if (hit) return hit;
  }
  return null;
}

export function segmentThumbClass(dragging: boolean, visible: boolean): string {
  return cn(
    "pointer-events-none absolute bottom-1 top-1 rounded-full",
    TINT,
    "transition-[left,width,opacity] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
    dragging ? "duration-150" : "duration-[250ms]",
    visible ? "opacity-100" : "opacity-0",
  );
}

/** 选中 / 悬停那一抹灰（浅色 oklch(0 0 0/0.06)、深色 oklch(1 0 0/0.10)）：左边一级目录的当前项、右边按钮的悬停与当前页共用 */
export const TINT = "bg-black/[0.06] dark:bg-white/[0.10]";

/** 顶栏右边那几个（「邀请有礼」、主题切换、「我的论文」、头像）：用户 10-10 看了左边一抹灰的选中态，说右边“一起改”。
 *  默认只有字和图标（muted），没有白底、阴影、描边；悬停出同一抹灰、字加深；当前就在那一页（「我的论文」）时和左边
 *  当前项一个样子（一抹灰 + foreground，不加粗，字重照原来）。按下轻轻缩一下。 */
export function navButtonClass({ active = false, className }: { active?: boolean; className?: string } = {}): string {
  return cn(
    "flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full text-sm outline-none",
    "transition-[color,background-color,transform] duration-200 active:scale-[0.97] motion-reduce:transition-none",
    "focus-visible:ring-2 focus-visible:ring-ring/60",
    active
      ? cn(TINT, "text-foreground")
      : "text-muted-foreground hover:bg-black/[0.06] hover:text-foreground focus-visible:text-foreground dark:hover:bg-white/[0.10]",
    className,
  );
}

export function segmentItemClass({ active, open = false, className }: { active: boolean; open?: boolean; className?: string }): string {
  return cn(
    "relative z-10 whitespace-nowrap rounded-full py-1.5 text-sm outline-none transition-colors duration-300",
    "focus-visible:ring-2 focus-visible:ring-ring/60 motion-reduce:transition-none",
    active
      ? "text-foreground"
      : open
        ? "text-foreground"
        : "text-muted-foreground hover:text-foreground focus-visible:text-foreground",
    className,
  );
}

/** 页面里的一排小胶囊（可多选的变量、手机上横着滑的导航、结果区的“表格 / 图”切换）：选中的和顶栏当前项一个样子——一抹灰 +
 *  正文色，没选中的灰字、悬停出同一抹灰。2026-10-14 收拢：以前各页自己写，选中是黑底白字的实心胶囊（用户 10-10 说过
 *  “深色实底块”“塑料质感”的那一类），有的还带描边。 */
export function chipClass({ active, outlined = false, className }: {
  active: boolean;
  /** 没选中时带一圈发丝线（筛选条件、可多选的栏目这类：一排灰字分不清哪些能点时用）；选中时发丝线隐去，只剩那抹灰。
   *  2026-10-20 收拢：毕设成品的筛选、举报原因、学校表单的栏目、代理申请的合作方式、代理后台的回调事件以前各写一份
   *  （着色 0.06 / 0.07、深色 0.10 / 0.12、描边 border-foreground/30 + bg-secondary 都有） */
  outlined?: boolean;
  className?: string;
}): string {
  return cn(
    "press inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-body-sm outline-none transition-colors duration-150",
    "focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
    active ? cn(TINT, "text-foreground") : "text-muted-foreground hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/[0.06]",
    outlined && (active ? "ring-1 ring-inset ring-transparent" : "ring-1 ring-inset ring-border/80"),
    className,
  );
}
