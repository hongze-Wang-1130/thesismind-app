import { cn } from "@/lib/utils";

/** 一个候选题目：服务端（backend/standalone_tools.suggest_topics）给的字段。char_count 按"汉字 1、英文单词 / 一串数字 1、标点不算"数。 */
export type TopicCandidate = {
  title: string;
  angle?: string;
  feasibility?: string;
  /** 落在的应用领域或研究对象（几个字） */
  domain?: string;
  /** 为什么值得写（一句话） */
  why?: string;
  /** 难度：偏易 / 适中 / 偏难，带一句说明 */
  difficulty?: string;
  char_count?: number;
};

/** 一句话调整上一批（POST /tools/topics 的 adjust）。「围绕我写的方向」只在写了方向时出现。 */
export type TopicAdjust = "more" | "another_direction" | "simpler" | "newer" | "focus";

const ADJUSTS: { value: TopicAdjust; label: string; needsDirection?: boolean }[] = [
  { value: "more", label: "换一批" },
  { value: "another_direction", label: "换个方向" },
  { value: "simpler", label: "简单一点" },
  { value: "newer", label: "新一点" },
  { value: "focus", label: "围绕我写的方向", needsDirection: true },
];

/** 出了一批以后的一排小按钮：不满意就一句话调整，再出一批（避开这一批，按要求换）。 */
export function TopicAdjustBar({
  hasDirection,
  pending,
  onAdjust,
  skip = [],
  className,
}: {
  hasDirection: boolean;
  pending: boolean;
  onAdjust: (adjust: TopicAdjust) => void;
  /** 页面上已经有同样作用的按钮时不重复放（一键全出的「换一批」） */
  skip?: TopicAdjust[];
  className?: string;
}) {
  const items = ADJUSTS.filter((item) => (!item.needsDirection || hasDirection) && !skip.includes(item.value));
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} role="group" aria-label="调整这一批题目">
      <span className="mr-1 text-caption text-muted-foreground">不太满意？</span>
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          disabled={pending}
          onClick={() => onAdjust(item.value)}
          className={cn(
            "press rounded-full border border-border/70 px-3 py-1 text-caption leading-5 text-foreground/80 transition-colors",
            "hover:bg-[oklch(0_0_0/0.04)] dark:hover:bg-[oklch(1_0_0/0.07)] disabled:pointer-events-none disabled:opacity-50",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

/** 候选题目下面的几行说明：领域、难度标签，为什么值得写、材料从哪来。 */
export function TopicMeta({ topic, compact = false, extraTags = [] }: { topic: TopicCandidate; compact?: boolean; extraTags?: string[] }) {
  const level = (topic.difficulty || "").split(/[：:]/)[0]?.trim();
  const note = (topic.difficulty || "").includes("：") || (topic.difficulty || "").includes(":")
    ? (topic.difficulty || "").replace(/^[^：:]*[：:]/, "").trim()
    : "";
  const tags = [topic.domain, level, ...extraTags].filter(Boolean) as string[];
  // 说明几行排成“标签 | 内容”两列：标签列等宽对齐，内容折行时缩在内容列里，不再“值得写：……”一长串折到行首
  const rows = [
    topic.why ? ["值得写", topic.why] : null,
    !compact && topic.feasibility ? ["材料", topic.feasibility] : null,
    !compact && note ? ["难度", note] : null,
  ].filter(Boolean) as [string, string][];
  return (
    <div className="mt-1.5 space-y-1.5 text-caption leading-5 text-muted-foreground">
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tags.map((tag) => (
            <span key={tag} className="whitespace-nowrap rounded-full bg-[oklch(0_0_0/0.05)] px-2 py-px text-2xs text-foreground/70 dark:bg-[oklch(1_0_0/0.08)]">
              {tag}
            </span>
          ))}
        </div>
      )}
      {rows.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="whitespace-nowrap text-muted-foreground/70">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {!topic.why && topic.angle && <p>{topic.angle}</p>}
    </div>
  );
}
