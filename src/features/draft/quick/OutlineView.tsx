import { ChevronDown } from "lucide-react";

import { Collapse } from "@/components/ui/collapse";
import type { QuickOutline } from "@/features/project/quickApi";
import { cn } from "@/lib/utils";

/** 一键全出第 2 步的大纲展示。 */

/** 大纲里已经有“写什么”的说明了（章或节有一句话）：后台补上第一批时据此把整份摊开收成只点开第一章 */
export function hasSummaries(outline: QuickOutline): boolean {
  return outline.chapters.some((chapter) => chapter.summary?.trim() || (chapter.sections || []).some((section) => section.summary?.trim()));
}

/** 大纲上面的一小块：研究对象、方法、图表数。研究对象就是题目原文时不重复摆 */
export function OutlineFacts({ outline, title }: { outline: QuickOutline; title: string }) {
  const object = (outline.research_object || "").trim();
  const methods = (outline.research_methods || []).map((item) => item.trim()).filter(Boolean).slice(0, 5);
  const plan = outline.visual_plan || {};
  const figures = plan.figures ?? plan.suggested_figures ?? 0;
  const tables = plan.tables ?? plan.suggested_tables ?? 0;
  const rows: [string, string][] = [];
  if (object && object !== title.trim() && object !== outline.title?.trim()) rows.push(["研究对象", object]);
  if (methods.length) rows.push(["研究方法", methods.join("、")]);
  if (figures || tables) rows.push(["图表", [figures ? `约 ${figures} 幅图` : "", tables ? `${tables} 张表` : ""].filter(Boolean).join("、")]);
  if (!rows.length) return null;
  return (
    <dl className="bubble-in grid gap-x-5 gap-y-1 rounded-xl bg-[oklch(0_0_0/0.03)] px-4 py-3 text-body-sm leading-6 dark:bg-[oklch(1_0_0/0.05)] sm:grid-cols-[auto_minmax(0,1fr)]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="whitespace-nowrap text-muted-foreground">{label}</dt>
          <dd className="mb-1.5 min-w-0 sm:mb-0">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 大纲：一章一行，依次浮现；章号是一枚小圆，右边是这一章几节、约多少字。点开一章才摆每节“写什么”和第三级小节（左边一道细线）。
 *  10-16 用户先嫌“免费大纲太草率”（以前只有两级标题），又嫌“一下子铺开来展示太乱了……尽量减少文字阅读感”：
 *  收着时只有章标题和一句话，内容都在，点开才读。
 *  章节先回、每节写什么在后台补（enriching）：还没补上的章在标题下有一行很轻的“正在补每节写什么”，补上的说明、小节淡入出现 */
export function OutlineView({ outline, open, onToggle, enriching = false }: {
  outline: QuickOutline; open: number[]; onToggle: (index: number) => void; enriching?: boolean;
}) {
  return (
    <ol className="-mx-2 space-y-1" aria-label="大纲">
      {outline.chapters.map((chapter, index) => {
        const sections = chapter.sections || [];
        const words = sections.reduce((sum, section) => sum + (section.words || 0), 0);
        const expandable = sections.length > 0;
        const expanded = expandable && open.includes(index);
        const panel = `outline-chapter-${index}`;
        return (
          <li key={`${index}-${chapter.title}`} className="bubble-in" style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}>
            <button
              type="button"
              disabled={!expandable}
              onClick={() => onToggle(index)}
              aria-expanded={expandable ? expanded : undefined}
              aria-controls={expandable ? panel : undefined}
              className="press flex w-full items-start gap-3.5 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-[oklch(0_0_0/0.03)] disabled:pointer-events-none dark:hover:bg-[oklch(1_0_0/0.05)]"
            >
              <span className={cn(
                "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-caption font-medium tabular-nums transition-colors",
                expanded ? "bg-foreground text-background" : "bg-muted text-muted-foreground",
              )}>
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-body-lg font-medium leading-6">{chapter.title}</span>
                {chapter.summary?.trim() ? (
                  <span key="summary" className={cn("bubble-in block text-body-sm leading-6 text-muted-foreground", !expanded && "line-clamp-1")}>{chapter.summary.trim()}</span>
                ) : enriching && expandable ? (
                  <span key="filling" className="text-shimmer block text-caption leading-6" data-testid="outline-filling">正在补每节写什么</span>
                ) : null}
              </span>
              <span className="mt-0.5 flex shrink-0 items-center gap-2 text-caption leading-6 tabular-nums text-muted-foreground">
                <span className="hidden sm:inline">{[sections.length ? `${sections.length} 节` : "", words > 0 ? `约 ${words.toLocaleString("zh-CN")} 字` : ""].filter(Boolean).join(" · ")}</span>
                {expandable && <ChevronDown className={cn("size-4 transition-transform duration-300", expanded && "rotate-180")} strokeWidth={1.75} />}
              </span>
            </button>
            {expandable && (
              <Collapse open={expanded}>
                <ul id={panel} className="space-y-3 pb-3 pl-11.5 pr-2 pt-0.5">
                  {sections.map((section, sectionIndex) => {
                    const subsections = (section.subsections || []).map((item) => item.trim()).filter(Boolean);
                    return (
                      <li key={`${sectionIndex}-${section.title}`} className="min-w-0">
                        <p className="text-body leading-6">{section.title}</p>
                        {section.summary?.trim() && <p className="bubble-in text-caption leading-[1.65] text-muted-foreground">{section.summary.trim()}</p>}
                        {subsections.length > 0 && (
                          <ul className="bubble-in mt-1.5 space-y-0.5 border-l border-border/80 pl-3">
                            {subsections.map((item, itemIndex) => (
                              <li key={`${itemIndex}-${item}`} className="text-body-sm leading-6 text-muted-foreground">{item}</li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Collapse>
            )}
          </li>
        );
      })}
    </ol>
  );
}
