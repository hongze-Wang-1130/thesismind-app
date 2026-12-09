import { Fragment, useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Copy } from "lucide-react";

import { cn } from "@/lib/utils";
import { Collapse } from "@/components/ui/collapse";
import { Segmented } from "@/components/ui/segmented";
import { TextButton } from "@/components/ui/text-button";
import { copyText } from "@/features/tools/clipboard";

/** 文献清单里的一条：著录项分开给（题名、作者、出处、年份、类型、语种），citation 是按当前格式排好的整串（带不带编号都行）。 */
export type ReferenceEntry = {
  id: string;
  title: string;
  authors: string[];
  year: string | number;
  source: string;
  /** GB/T 7714 的文献类型标识：J 期刊、D 学位论文、M 专著…… */
  kind: string;
  language: "zh" | "en";
  doi?: string;
  citation: string;
  /** 刚接进来的（首批没凑够、稍后补上的那几条）：淡入，并在次要信息里说一句「刚补上」 */
  fresh?: boolean;
};

type LanguageFilter = "all" | "zh" | "en";

const KIND_LABELS: Record<string, string> = {
  J: "期刊",
  D: "学位论文",
  M: "专著",
  C: "会议论文",
  N: "报纸",
  R: "报告",
  S: "标准",
  P: "专利",
  EB: "网络资源",
};

/** 作者最多写三位，多的写“等”（外文写 et al.） */
function authorLine(authors: string[], language: "zh" | "en"): string {
  const names = authors.map((name) => name.trim()).filter(Boolean);
  if (!names.length) return "";
  const shown = names.slice(0, 3);
  if (language === "en") return shown.join("; ") + (names.length > 3 ? " et al." : "");
  return shown.join("、") + (names.length > 3 ? " 等" : "");
}

/** 文献清单（文献检索的结果）：一行一条，没有卡片边框，靠留白和发丝线分开。
 *
 *  2026-11-10 以前每条是一个带边框的卡片，里面一整串著录文字、下面一行「复制这一条」，十条紧挨着堆下来——用户：“每次都特别的挤
 *  特别的乱”。现在：
 *  - 题名是主角（一行、正文色、中等字重，长的截两行）；作者 · 出处 · 年份 · 类型是第二行灰色小字；
 *  - 序号单独一列、右对齐，十位数和个位数对得齐；
 *  - 整串著录文字收在这一条下面（点题名或行尾的箭头展开），要整张表都摊开点顶上的「展开著录」；
 *  - 单条复制是行尾的小图标，复制的是当前格式的整串著录；
 *  - 顶上一条工具栏：几条、中文 / 外文筛选（两种都有才出现）、右边是调用方放的格式切换 / 导出，再加「复制全部」。
 *  筛选只影响显示和「复制全部」的范围，序号还是整张表里的序号（和复制出去的 [n] 对得上）。 */
export function ReferenceList({
  entries,
  actions,
  className,
}: {
  entries: ReferenceEntry[];
  /** 工具栏右边、「复制全部」前面的东西：格式切换、导出 */
  actions?: React.ReactNode;
  className?: string;
}) {
  const [filter, setFilter] = useState<LanguageFilter>("all");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [copied, setCopied] = useState("");

  const zhCount = entries.filter((item) => item.language === "zh").length;
  const enCount = entries.length - zhCount;
  const mixed = zhCount > 0 && enCount > 0;
  // 换了一批之后只剩一种语言：筛选回到「全部」，不然会对着空表
  const active: LanguageFilter = mixed ? filter : "all";
  const numbered = useMemo(() => entries.map((entry, index) => ({ entry, number: index + 1, key: entry.id || `row-${index}` })), [entries]);
  const shown = active === "all" ? numbered : numbered.filter(({ entry }) => entry.language === active);
  const allOpen = shown.length > 0 && shown.every(({ key }) => open.has(key));

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(""), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const count = (value: number) => <span className="ml-1 text-muted-foreground">{value}</span>;

  return (
    <div className={cn("space-y-1", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pb-2">
        {mixed ? (
          <Segmented<LanguageFilter>
            ariaLabel="按语种筛选"
            variant="tint"
            className="-ml-1"
            value={active}
            onChange={setFilter}
            options={[
              { value: "all", label: <>全部{count(entries.length)}</> },
              { value: "zh", label: <>中文{count(zhCount)}</> },
              { value: "en", label: <>外文{count(enCount)}</> },
            ]}
          />
        ) : (
          <p className="text-body-sm text-muted-foreground">{`检索到 ${entries.length} 条`}</p>
        )}
        <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:ml-auto sm:w-auto sm:justify-end">
          {actions}
          <TextButton
            onClick={() =>
              setOpen(allOpen ? new Set() : new Set(shown.map(({ key }) => key)))
            }
          >
            {allOpen ? "收起著录" : "展开著录"}
          </TextButton>
          <TextButton
            tone="default"
            onClick={() =>
              copyText(
                shown.map(({ entry }) => entry.citation).join("\n"),
                `已复制全部 ${shown.length} 条`,
              )
            }
          >
            <Copy />
            复制全部
          </TextButton>
        </div>
      </div>

      <ol className="divide-y divide-border/60 border-y border-border/60">
        {shown.map(({ entry, number, key }) => {
          const expanded = open.has(key);
          const authors = authorLine(entry.authors, entry.language);
          const meta = [authors, entry.source, entry.year ? String(entry.year) : "", KIND_LABELS[entry.kind] ?? ""].filter(Boolean);
          const done = copied === key;
          return (
            <li key={key} className={cn("group flex gap-3 py-3.5 sm:gap-4", entry.fresh && "bubble-in")}>
              <span aria-hidden className="w-5 shrink-0 pt-px text-right text-body-sm leading-6 tabular-nums text-muted-foreground/70 sm:w-6">
                {number}
              </span>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  data-ref-toggle
                  aria-expanded={expanded}
                  onClick={() => toggle(key)}
                  className="block w-full rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <span
                    lang={entry.language === "en" ? "en" : undefined}
                    className={cn("block break-words text-body-lg font-medium leading-6 text-foreground [text-wrap-style:pretty]", !expanded && "line-clamp-2")}
                  >
                    {entry.title || entry.citation}
                  </span>
                </button>
                {(meta.length > 0 || entry.fresh) && (
                  // 一段普通的行内文字：分隔点跟在前一项后面（不换行空格），折行时不会孤零零掉到下一行开头
                  <p className="mt-1 break-words text-body-sm leading-5 text-muted-foreground [text-wrap-style:pretty]">
                    {meta.map((piece, index) => (
                      <Fragment key={index}>
                        {index > 0 && <span aria-hidden className="text-muted-foreground/50">{"\u00A0· "}</span>}
                        <span>{piece}</span>
                      </Fragment>
                    ))}
                    {entry.fresh && (
                      <>
                        {meta.length > 0 && <span aria-hidden className="text-muted-foreground/50">{"\u00A0· "}</span>}
                        <span className="text-foreground/80">刚补上</span>
                      </>
                    )}
                  </p>
                )}
                <Collapse open={expanded}>
                  <div className="pt-2.5">
                    <p className="select-text whitespace-pre-wrap break-words rounded-xl [text-wrap-style:pretty] bg-secondary/60 px-3.5 py-2.5 text-body-sm leading-6 text-foreground/85">
                      {entry.citation}
                    </p>
                    {entry.doi && (
                      <p className="mt-1.5 break-all px-3.5 text-xs text-muted-foreground" data-no-convert>
                        DOI {entry.doi}
                      </p>
                    )}
                  </div>
                </Collapse>
              </div>
              <div className="-mr-1.5 flex shrink-0 items-start gap-0.5">
                <button
                  type="button"
                  aria-label="复制这一条"
                  title="复制这一条"
                  onClick={async () => {
                    if (await copyText(entry.citation, "已复制这一条")) setCopied(key);
                  }}
                  className={cn(
                    "relative inline-flex size-8 items-center justify-center rounded-full outline-none transition-colors",
                    "after:absolute after:-inset-1.5 after:content-[''] hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    // 触屏上常显；有鼠标的设备上平时淡着，指到这一行才清楚
                    "text-muted-foreground [@media(hover:hover)]:text-muted-foreground/45 [@media(hover:hover)]:group-hover:text-muted-foreground [@media(hover:hover)]:hover:text-foreground",
                    done && "text-foreground [@media(hover:hover)]:text-foreground",
                  )}
                >
                  {done ? <Check className="size-4" /> : <Copy className="size-4" />}
                </button>
                <button
                  type="button"
                  aria-label={expanded ? "收起著录" : "展开著录"}
                  title={expanded ? "收起著录" : "展开著录"}
                  aria-expanded={expanded}
                  onClick={() => toggle(key)}
                  className={cn(
                    "relative hidden size-8 items-center justify-center rounded-full outline-none transition-colors sm:inline-flex",
                    "hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    "text-muted-foreground/45 group-hover:text-muted-foreground",
                  )}
                >
                  <ChevronDown className={cn("size-4 transition-transform duration-200 motion-reduce:transition-none", expanded && "rotate-180")} />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
