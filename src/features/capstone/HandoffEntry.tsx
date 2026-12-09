import { UserRound } from "lucide-react";
import { Link } from "react-router-dom";

import { type HandoffCarry, handoffHref, useCapstoneHome } from "@/features/capstone/capstoneApi";
import { useHandoffAllowed } from "@/lib/partnerFeatures";
import { cn } from "@/lib/utils";

/** “找专人做”的入口（用户 10-21：“不管是自动用户都有可能联系需要人来开发的，都要加上专人对接”）。
 *
 *  选技术栈页、开发单页上摆一颗细边的小胶囊：清楚，但不抢“开始解读 / 付款”这些主操作；宽屏左边带一句后台「文案」里的
 *  handoff_hint。点了进需求单：交付物、题目、专业放地址里，已经写过的要求（``note``）走路由 state、填进“还有什么想说的”，
 *  不用重填。字都从接口来（GET /capstone/home 的 copy），没读到之前不摆。 */
export function HandoffEntry({ ids, title = "", major = "", note = "", className }: {
  ids: string[];
  title?: string;
  major?: string;
  note?: string;
  className?: string;
}) {
  const copy = useCapstoneHome().data?.copy;
  // 代理分站 / 白标嵌入：专人对接一期不对代理开放（后台「代理可用的功能」），不摆入口
  const allowed = useHandoffAllowed();
  if (!allowed || !copy?.texts.handoff_cta) return null;
  const carry: HandoffCarry | undefined = note.trim() ? { note: note.trim().slice(0, 2000) } : undefined;
  return (
    <div className={cn("bubble-in flex items-center gap-3", className)}>
      {copy.texts.handoff_hint && (
        <span className="hidden max-w-[22rem] text-right text-caption leading-5 text-muted-foreground lg:block">{copy.texts.handoff_hint}</span>
      )}
      <Link
        to={handoffHref(major, ids, title)}
        state={carry}
        title={copy.texts.handoff_hint || undefined}
        data-testid="handoff-entry"
        className="press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-card px-3.5 text-body-sm font-medium ring-1 ring-inset ring-border transition-colors hover:bg-foreground/[0.04]"
      >
        <UserRound className="size-4" strokeWidth={1.75} />
        {copy.texts.handoff_cta}
      </Link>
    </div>
  );
}
