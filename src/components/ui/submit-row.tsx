import { cn } from "@/lib/utils";

/** 主按钮 + 旁边一句“还差什么”（2026-11-08 门户走查）。
 *
 *  以前一部分页面的主按钮没填完时只是变灰：客户不知道差哪一项，以为坏了、反复点（飞书、WPS 的表单都会就近说一句）。
 *  答辩稿 / PPT、新建参数模板早就在按钮右边写一句，题目生成、大纲生成、文献检索没写——现在统一用这一个：
 *  按钮不能点时 hint 写还差什么（“先填论文题目”）；能点时可以写一句定心的话（“没生成成功不收费”），不写就空着。
 *  放不下就整句换到按钮下面；字号、灰度跟按钮旁其他说明一样（13px、muted）。
 *
 *  ``sticky``（2026-12-04 系统整理第②期“四个页面的主按钮提到第一屏”）：表单长过一屏的（答辩稿、答辩 PPT），这一行吸在屏幕底部
 *  的一条磨砂条里（和 CapstoneNewPage、一键全出的吸底价格条同一个样子：sticky bottom-3 + .glass-menu），一打开就看得到主按钮；
 *  翻到表单最底下时回到原位，不盖住后面的内容。放在表单卡片里面，卡片翻出屏幕它也跟着走。 */
export function SubmitRow({ hint, children, className, sticky }: {
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  sticky?: boolean;
}) {
  const row = (
    <div data-slot="submit-row" className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5", className)}>
      {children}
      {hint ? <span className="text-body-sm leading-5 text-muted-foreground">{hint}</span> : null}
    </div>
  );
  if (!sticky) return row;
  return (
    <div data-slot="submit-bar" className="sticky bottom-3 z-10 -mx-2 sm:-mx-3">
      <div className="glass-menu rounded-2xl px-4 py-3">{row}</div>
    </div>
  );
}
