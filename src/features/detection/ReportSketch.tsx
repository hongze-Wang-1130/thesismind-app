import { InfoTip } from "@/components/ui/infotip";
import { detectKind, type DetectKind } from "@/lib/detectBrands";
import { cn } from "@/lib/utils";

/** “报告长什么样”的示意（2026-12-06）：自己画的小图，不是任何一家的真实报告，也不带数字——只让人知道交上去会拿回什么。
 *  查重：总相似比的一圈 + 正文里标色的片段 + 相似来源；AIGC：综合 AIGC 率 + 分段疑似度。别的类别（论文智评）没有示意，不画。 */

type Seg = [width: string, tone: "plain" | "hot" | "warm" | "soft"];

const SEG_CLASS: Record<Seg[1], string> = {
  plain: "bg-foreground/10",
  hot: "bg-tint-red/80",
  warm: "bg-tint-orange/70",
  soft: "bg-tint-purple/45",
};

function Lines({ rows }: { rows: Seg[][] }) {
  return (
    <div className="min-w-0 flex-1 space-y-1.5">
      {rows.map((row, index) => (
        <div key={index} className="flex gap-1">
          {row.map(([width, tone], at) => (
            <span key={at} className={cn("h-1.5 rounded-full", SEG_CLASS[tone])} style={{ width }} />
          ))}
        </div>
      ))}
    </div>
  );
}

function Ring({ color, share }: { color: string; share: number }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 40 40" className="size-11 shrink-0 -rotate-90" focusable="false">
      <circle cx="20" cy="20" r={r} fill="none" strokeWidth="5" style={{ stroke: "var(--muted)" }} />
      <circle cx="20" cy="20" r={r} fill="none" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${c * share} ${c}`} style={{ stroke: color }} />
    </svg>
  );
}

function Legend({ items }: { items: [string, string][] }) {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-2xs text-muted-foreground">
      {items.map(([label, dot]) => (
        <li key={label} className="flex items-center gap-1"><span className={cn("size-1.5 rounded-full", dot)} />{label}</li>
      ))}
    </ul>
  );
}

const PLAG_ROWS: Seg[][] = [
  [["34%", "plain"], ["26%", "hot"], ["30%", "plain"]],
  [["58%", "plain"], ["34%", "warm"]],
  [["22%", "hot"], ["44%", "plain"], ["20%", "plain"]],
  [["70%", "plain"]],
];
const AIGC_ROWS: Seg[][] = [
  [["46%", "soft"], ["44%", "plain"]],
  [["28%", "plain"], ["62%", "soft"]],
  [["80%", "plain"]],
  [["36%", "soft"], ["30%", "plain"]],
];

function Sketch({ kind }: { kind: "plagiarism" | "aigc" }) {
  const plag = kind === "plagiarism";
  return (
    <figure data-slot="report-sketch" data-kind={kind} className="space-y-2 rounded-xl bg-black/[0.025] p-3 dark:bg-white/[0.04]">
      <div aria-hidden className="flex items-center gap-3 rounded-lg bg-card p-3 ring-1 ring-inset ring-border/70">
        <Ring color={plag ? "var(--tint-red)" : "var(--tint-purple)"} share={plag ? 0.22 : 0.3} />
        <Lines rows={plag ? PLAG_ROWS : AIGC_ROWS} />
      </div>
      <figcaption className="space-y-1.5">
        <p className="text-xs font-medium">{plag ? "查重报告" : "AIGC 检测报告"}</p>
        <Legend items={plag
          ? [["总相似比", "bg-tint-red"], ["相似片段", "bg-tint-red/80"], ["引用片段", "bg-tint-orange/70"]]
          : [["综合 AIGC 率", "bg-tint-purple"], ["疑似片段", "bg-tint-purple/45"]]} />
      </figcaption>
    </figure>
  );
}

/** 一块“报告长什么样”：不给类别就两种都画（选版本之前），给了类别只画那一种；这个类别没有示意就不出这一块 */
export function ReportSketch({ category, className }: { category?: string; className?: string }) {
  const kind: DetectKind | null = category === undefined ? null : detectKind(category);
  if (kind === "review" || kind === "other") return null;
  const kinds: Array<"plagiarism" | "aigc"> = kind ? [kind] : ["plagiarism", "aigc"];
  return (
    <section data-slot="report-sketches" className={cn("space-y-3", className)}>
      <h3 className="flex items-center gap-2 text-sm font-medium">
        报告长什么样
        <span className="rounded-full px-1.5 py-0.5 text-2xs font-normal text-muted-foreground ring-1 ring-inset ring-border">示意</span>
        <InfoTip text="这是示意图，不是真实报告。实际版式和指标以检测系统出具的报告为准。" />
      </h3>
      <div className={cn("grid gap-3", kinds.length > 1 && "sm:grid-cols-2")}>
        {kinds.map((item) => <Sketch key={item} kind={item} />)}
      </div>
    </section>
  );
}
