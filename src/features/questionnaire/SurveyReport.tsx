import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { api } from "@/lib/api";
import { BUSY } from "@/lib/busyCopy";
import { downloadFigure } from "@/lib/download";
import { useDownload } from "@/components/ui/use-download";
import { Spinner } from "@/components/ui/spinner";
import { copyTable } from "@/features/tools/clipboard";
import { cn } from "@/lib/utils";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";

/** 逐题统计：每道题一块——题头、“选项 | 小计 | 比例”表（比例带一根横条）、本题有效填写人次、可切换的图。
 *
 *  数和问卷平台后台的默认报告同一个算法（比例 = 小计 ÷ 本题有效填写人次，两位小数；量表题有本题平均分），客户拿两边对得上。
 *  图是服务端画的（backend/survey_charts.py），页面只摆预览；每道题用哪种图、哪套配色、看全部答卷还是有效答卷都记在
 *  这份数据上（刷新不丢，论文里取图也用它）。形状以 backend/survey_report.py 为准。 */

export type ReportRow = { option: string; count: number; pct: string; score?: number | string };
export type ReportItem = { key: string; label: string; base: number; mean: string | null; rows: ReportRow[] };
export type ReportBlock = {
  key: string; no: string; title: string; kind: string; kind_label: string; base: number; rows: ReportRow[];
  mean: string | null; chart_types: string[]; default_chart: string; items?: ReportItem[]; points?: string[];
  stats?: { min?: string; max?: string };
};
export type Report = { title?: string; n: number; questions: ReportBlock[] };
export type ChartPrefs = { palette: string; scope: "all" | "valid"; types: Record<string, string> };
export type Palette = { id: string; label: string; colors: string[] };
type Preview = { key: string; type: string; preview_png: string };

const CHART_LABEL: Record<string, string> = {
  table: "表格", pie: "饼状", donut: "圆环", bar: "柱状", barh: "条形", line: "折线", radar: "雷达", stacked: "堆叠条形",
};
const BATCH = 6;

export function questionHeading(block: ReportBlock): string {
  return block.kind === "dimension" ? `维度：${block.title}` : `第${block.no}题：${block.title}`;
}

/** 一道题的表：表头与行（复制、导出用同一份）。 */
function blockTable(block: ReportBlock): { columns: string[]; rows: string[][] } {
  if (block.items?.length) {
    const points = block.points ?? [];
    const hasMean = block.items.some((item) => item.mean);
    return {
      columns: ["题目\\选项", ...points, ...(hasMean ? ["平均分"] : [])],
      rows: block.items.map((item) => [item.label, ...item.rows.map((row) => `${row.count}(${row.pct}%)`), ...(hasMean ? [item.mean ?? "—"] : [])]),
    };
  }
  if (block.kind === "rank") {
    return { columns: ["选项", "平均综合得分"], rows: block.rows.map((row) => [row.option, String(row.score ?? "")]) };
  }
  return {
    columns: ["选项", "小计", "比例"],
    rows: [...block.rows.map((row) => [row.option, String(row.count), `${row.pct}%`]), ["本题有效填写人次", String(block.base), ""]],
  };
}

export function SurveyReport({
  basePath,
  report,
  reportValid,
  prefs: initialPrefs,
  palettes,
  nRaw,
  nValid,
  onPalette,
}: {
  /** 这份数据的接口前缀，如 /tools/questionnaire/{set_id}（下面接 /report/preview、/report/chart.png、/report/charts.zip） */
  basePath: string;
  /** 全部回收答卷的逐题统计 */
  report: Report;
  /** 剔除无效答卷后的（没有剔除时没有这一份） */
  reportValid?: Report | null;
  prefs?: ChartPrefs;
  palettes: Palette[];
  nRaw: number;
  nValid: number;
  /** 配色换了（统计分析里的图跟着用同一套） */
  onPalette?: (palette: string) => void;
}) {
  const [prefs, setPrefs] = useState<ChartPrefs>(() => initialPrefs ?? { palette: "fresh", scope: "all", types: {} });
  const scope = reportValid ? prefs.scope : "all";
  const current = scope === "valid" && reportValid ? reportValid : report;
  const blocks = current.questions;
  const color = palettes.find((item) => item.id === prefs.palette)?.colors[0] ?? "#409EFF";

  const typeOf = useCallback(
    (block: ReportBlock) => {
      const picked = prefs.types[block.key];
      if (picked === "table") return "table";
      return picked && block.chart_types.includes(picked) ? picked : block.default_chart;
    },
    [prefs.types],
  );

  // 预览图：key → 图。配色或口径一换就全部重取；每批几张，题多时不让一次请求等太久
  const [previews, setPreviews] = useState<Record<string, Preview>>({});
  const generation = useRef(0);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const request = useCallback(
    async (items: { key: string; type: string }[], palette: string, scopeNow: string, token: number) => {
      for (let start = 0; start < items.length; start += BATCH) {
        if (generation.current !== token) return;
        try {
          const reply = await api.post<{ charts: Preview[] }>(`${basePath}/report/preview`, {
            items: items.slice(start, start + BATCH), palette, scope: scopeNow,
          });
          if (generation.current !== token) return;
          setPreviews((old) => ({ ...old, ...Object.fromEntries(reply.charts.map((chart) => [chart.key, chart])) }));
        } catch {
          if (generation.current !== token) return;
          setPreviews((old) => ({ ...old, ...Object.fromEntries(items.slice(start, start + BATCH).map((item) => [item.key, { ...item, preview_png: "" }])) }));
        }
      }
    },
    [basePath],
  );
  useEffect(() => {
    const token = ++generation.current;
    setPreviews({});
    const items = blocks.filter((block) => block.chart_types.length > 0)
      .map((block) => ({ key: block.key, type: typeOf(block) }))
      .filter((item) => item.type && item.type !== "table");
    void request(items, prefs.palette, scope, token);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在配色、口径、这份数据变了时整批重取；单题换图型走 pick
  }, [basePath, prefs.palette, scope, current]);

  const pick = (block: ReportBlock, type: string) => {
    setPrefs((old) => ({ ...old, types: { ...old.types, [block.key]: type } }));
    if (type !== "table") {
      setPreviews((old) => {
        const next = { ...old };
        delete next[block.key];
        return next;
      });
    }
    // 表格也发一次：服务端要记住“这道题只看表”
    void request([{ key: block.key, type }], prefs.palette, scope, generation.current);
  };

  // 打包、单图下载：按钮转圈、防重复点、下完提示文件名（components/ui/use-download.ts）
  const downloads = useDownload();
  const zipping = downloads.busy("zip");
  const downloadAll = () =>
    downloads.run("zip", () => downloadFigure(`${basePath}/report/charts.zip?palette=${prefs.palette}&scope=${scope}`, "问卷图.zip"));
  const downloadOne = (block: ReportBlock) =>
    void downloads.run(block.key, () =>
      downloadFigure(
        `${basePath}/report/chart.png?key=${encodeURIComponent(block.key)}&type=${typeOf(block)}&palette=${prefs.palette}&scope=${scope}`,
        `${questionHeading(block)}.png`,
      ));

  const toc = useMemo(() => blocks.map((block) => ({
    value: block.key,
    label: block.kind === "dimension" ? `维度 · ${block.title}` : `${block.no}. ${block.title}`,
  })), [blocks]);
  const jump = (key: string) => document.getElementById(`sq-${key}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {reportValid && (
          <Segmented<"all" | "valid">
            ariaLabel="统计哪些答卷"
            optionClassName="min-h-7 text-xs"
            value={scope}
            onChange={(value) => setPrefs((old) => ({ ...old, scope: value }))}
            options={[{ value: "all", label: `全部答卷 ${nRaw}` }, { value: "valid", label: `有效答卷 ${nValid}` }]}
          />
        )}
        <div className="flex items-center gap-1.5" role="radiogroup" aria-label="图的配色">
          <span className="text-xs text-muted-foreground">配色</span>
          {palettes.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={prefs.palette === item.id}
              title={item.label}
              onClick={() => { setPrefs((old) => ({ ...old, palette: item.id })); onPalette?.(item.id); }}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2 py-1 text-xs transition-colors duration-200",
                prefs.palette === item.id ? "bg-foreground/[0.07] text-foreground dark:bg-white/10" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="flex overflow-hidden rounded-full">
                {item.colors.slice(0, 4).map((c) => <span key={c} className="h-3 w-2" style={{ background: c }} />)}
              </span>
              {item.label}
            </button>
          ))}
        </div>
        <button type="button" disabled={zipping} aria-busy={zipping || undefined} className="ml-auto inline-flex items-center gap-1 text-xs underline underline-offset-4" onClick={() => void downloadAll()}>
          {zipping && <Spinner size="xs" />}
          {zipping ? BUSY.packing : "下载全部图片"}
        </button>
      </div>
      {reportValid && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {scope === "all"
            ? `按全部回收的 ${nRaw} 份答卷统计，和问卷平台后台看到的数一致；信度、效度、相关这些统计分析用的是剔除无效答卷后的 ${nValid} 份。`
            : `按剔除无效答卷后的 ${nValid} 份统计（写进论文的是这一份）；问卷平台后台是全部 ${nRaw} 份，数会略有不同。`}
        </p>
      )}

      {/* 题多时跳到某一题：窄屏是一个下拉，宽屏是左边一列目录 */}
      {toc.length > 6 && (
        <div className="lg:hidden">
          <Select size="sm" className="w-full" value="" placeholder="跳到某一题…" options={toc} onValueChange={jump} />
        </div>
      )}
      <div className={cn(toc.length > 6 && "lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8")}>
        {toc.length > 6 && (
          <nav aria-label="题目目录" className="sticky top-20 hidden max-h-[calc(100vh-7rem)] self-start overflow-y-auto pr-1 lg:block">
            <ul className="space-y-0.5 text-xs">
              {toc.map((item) => (
                <li key={item.value}>
                  <button type="button" onClick={() => jump(item.value)} title={item.label}
                    className="block w-full truncate rounded-md px-2 py-1.5 text-left text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground dark:hover:bg-white/10">
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="min-w-0">
          {current.title && <h3 className="pb-4 text-center text-base font-medium">{current.title}</h3>}
          <div className="divide-y divide-border/70">
            {blocks.map((block) => (
              <QuestionBlock key={block.key} block={block} type={typeOf(block)} preview={previews[block.key]} color={color}
                onPick={(type) => pick(block, type)} onDownload={() => downloadOne(block)} downloading={downloads.busy(block.key)} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function QuestionBlock({ block, type, preview, color, onPick, onDownload, downloading = false }: {
  block: ReportBlock; type: string; preview?: Preview; color: string; onPick: (type: string) => void; onDownload: () => void; downloading?: boolean;
}) {
  const table = useMemo(() => blockTable(block), [block]);
  const heading = questionHeading(block);
  const matrix = Boolean(block.items?.length);
  const hasChart = block.chart_types.length > 0 && block.base > 0;
  const showChart = hasChart && type !== "table";
  const copy = () => void copyTable({ title: heading, columns: table.columns, rows: table.rows });
  return (
    <section id={`sq-${block.key}`} className="scroll-mt-24 py-6 first:pt-0">
      <header className="space-y-1">
        <h4 className="text-sm leading-relaxed font-medium">
          {heading}
          <span className="ml-2 font-normal whitespace-nowrap text-muted-foreground">[{block.kind_label}]</span>
        </h4>
        {block.mean && (
          <p className="text-xs text-muted-foreground">
            {matrix ? "本题平均分" : block.kind === "numeric" ? "平均值" : "本题平均分"}：<span className="text-foreground tabular-nums">{block.mean}</span>
            {block.stats?.min !== undefined && <span className="ml-3">最小 {block.stats.min} · 最大 {block.stats.max}</span>}
          </p>
        )}
      </header>

      <div className="mt-3 grid gap-5">
        <div className="min-w-0 overflow-x-auto">
          {matrix ? <MatrixTable block={block} /> : block.kind === "rank" ? <RankTable block={block} color={color} />
            : block.rows.length > 0 ? <ChoiceTable block={block} color={color} />
              : <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm">本题有效填写人次 <span className="ml-2 font-medium tabular-nums">{block.base}</span></p>}
        </div>
        {showChart && (
          <figure className="mx-auto w-full max-w-[46rem] min-w-0 overflow-x-auto rounded-2xl bg-white p-3 ring-1 ring-black/[0.06] dark:ring-white/10 sm:p-5">
            {preview?.preview_png ? (
              <img src={`data:image/png;base64,${preview.preview_png}`} alt={`${heading}（${CHART_LABEL[preview.type] ?? "图"}）`}
                className="mx-auto block h-auto w-full min-w-[30rem] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300 sm:min-w-0" />
            ) : preview ? (
              <p className="py-10 text-center text-xs text-neutral-500">这道题画不了这种图，换一种试试</p>
            ) : (
              <div className="h-48 animate-pulse rounded-xl bg-neutral-100 motion-reduce:animate-none" aria-label="正在画图" />
            )}
          </figure>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-end gap-x-1 gap-y-1 text-xs">
        {block.rows.length + (block.items?.length ?? 0) > 0 && (
          <button type="button" className="mr-auto text-muted-foreground underline underline-offset-4" onClick={copy}>复制表格</button>
        )}
        {hasChart && (
          <div role="radiogroup" aria-label="这道题用什么图" className="flex flex-wrap items-center gap-0.5">
            {["table", ...block.chart_types].map((item) => (
              <button key={item} type="button" role="radio" aria-checked={type === item} onClick={() => type !== item && onPick(item)}
                className={cn("rounded-md px-2 py-1 transition-colors duration-200",
                  type === item ? "bg-foreground/[0.07] text-foreground dark:bg-white/10" : "text-muted-foreground hover:text-foreground")}>
                {CHART_LABEL[item] ?? item}
              </button>
            ))}
          </div>
        )}
        {showChart && preview?.preview_png && (
          <button type="button" disabled={downloading} aria-busy={downloading || undefined} className="ml-2 inline-flex items-center gap-1 underline underline-offset-4" onClick={onDownload}>
            {downloading && <Spinner size="xs" />}
            下载图片
          </button>
        )}
      </div>
    </section>
  );
}

const TH = "px-3 py-2 text-left text-xs font-medium text-muted-foreground";

function Bar({ pct, color }: { pct: string; color: string }) {
  const width = Math.max(0, Math.min(100, Number(pct) || 0));
  return (
    <div className="flex items-center gap-3">
      <div className="h-2.5 min-w-16 flex-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${width}%`, background: color }} />
      </div>
      <span className="w-16 shrink-0 text-right tabular-nums">{pct}%</span>
    </div>
  );
}

function ChoiceTable({ block, color }: { block: ReportBlock; color: string }) {
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className="bg-muted/60">
          <th className={cn(TH, "rounded-l-lg")}>选项</th>
          <th className={cn(TH, "w-16 text-right")}>小计</th>
          <th className={cn(TH, "w-[46%] rounded-r-lg")}>比例</th>
        </tr>
      </thead>
      <tbody>
        {block.rows.map((row, index) => (
          <tr key={`${row.option}-${index}`} className="border-b border-border/60">
            <td className="px-3 py-2">{row.option}</td>
            <td className="px-3 py-2 text-right tabular-nums">{row.count}</td>
            <td className="px-3 py-2"><Bar pct={row.pct} color={color} /></td>
          </tr>
        ))}
        <tr className="font-medium">
          <td className="px-3 py-2">本题有效填写人次</td>
          <td className="px-3 py-2 text-right tabular-nums">{block.base}</td>
          <td />
        </tr>
      </tbody>
    </table>
  );
}

function RankTable({ block, color }: { block: ReportBlock; color: string }) {
  const top = Math.max(1, ...block.rows.map((row) => Number(row.score) || 0));
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className="bg-muted/60">
          <th className={cn(TH, "rounded-l-lg")}>选项</th>
          <th className={cn(TH, "w-[52%] rounded-r-lg")}>平均综合得分</th>
        </tr>
      </thead>
      <tbody>
        {block.rows.map((row, index) => (
          <tr key={`${row.option}-${index}`} className="border-b border-border/60">
            <td className="px-3 py-2">{row.option}</td>
            <td className="px-3 py-2">
              <div className="flex items-center gap-3">
                <div className="h-2.5 min-w-16 flex-1 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full" style={{ width: `${((Number(row.score) || 0) / top) * 100}%`, background: color }} />
                </div>
                <span className="w-12 shrink-0 text-right tabular-nums">{row.score}</span>
              </div>
            </td>
          </tr>
        ))}
        <tr className="font-medium"><td className="px-3 py-2">本题有效填写人次</td><td className="px-3 py-2 tabular-nums">{block.base}</td></tr>
      </tbody>
    </table>
  );
}

function MatrixTable({ block }: { block: ReportBlock }) {
  const items = block.items ?? [];
  const points = block.points ?? [];
  const hasMean = items.some((item) => item.mean);
  return (
    <table className="w-full min-w-[34rem] border-collapse text-sm">
      <thead>
        <tr className="bg-muted/60">
          <th className={cn(TH, "rounded-l-lg")}>题目＼选项</th>
          {points.map((point, index) => <th key={`${point}-${index}`} className={cn(TH, "text-center", !hasMean && index === points.length - 1 && "rounded-r-lg")}>{point}</th>)}
          {hasMean && <th className={cn(TH, "rounded-r-lg text-center")}>平均分</th>}
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.key} className="border-b border-border/60">
            <td className="max-w-[18rem] min-w-[9rem] px-3 py-2">{item.label}</td>
            {item.rows.map((row, index) => (
              <td key={index} className="px-2 py-2 text-center whitespace-nowrap tabular-nums">
                {row.count}<span className="text-muted-foreground">({row.pct}%)</span>
              </td>
            ))}
            {hasMean && <td className="px-3 py-2 text-center font-medium tabular-nums">{item.mean ?? "—"}</td>}
          </tr>
        ))}
        <tr className="font-medium">
          <td className="px-3 py-2">本题有效填写人次</td>
          <td className="px-3 py-2 tabular-nums" colSpan={points.length + (hasMean ? 1 : 0)}>{block.base}</td>
        </tr>
      </tbody>
    </table>
  );
}

/** 统计分析里的图（各维度均值、量表作答分布、碎石图、差异比较、回归系数）：和逐题统计同一套画法、同一个预览接口。 */
export function AnalysisFigures({ basePath, figures, palette }: { basePath: string; figures: { key: string; title: string }[]; palette: string }) {
  const downloads = useDownload();
  const [previews, setPreviews] = useState<Record<string, Preview>>({});
  useEffect(() => {
    let alive = true;
    setPreviews({});
    void (async () => {
      for (let start = 0; start < figures.length; start += BATCH) {
        try {
          const reply = await api.post<{ charts: Preview[] }>(`${basePath}/report/preview`, {
            items: figures.slice(start, start + BATCH).map((figure) => ({ key: figure.key, type: "" })), palette,
          });
          if (!alive) return;
          setPreviews((old) => ({ ...old, ...Object.fromEntries(reply.charts.map((chart) => [chart.key, chart])) }));
        } catch {
          if (!alive) return;
        }
      }
    })();
    return () => { alive = false; };
  }, [basePath, figures, palette]);
  if (!figures.length) return null;
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {figures.map((figure) => {
        const preview = previews[figure.key];
        return (
          <figure key={figure.key} className="space-y-2">
            <div className="rounded-2xl bg-white p-3 ring-1 ring-black/[0.06] dark:ring-white/10 sm:p-4">
              {preview?.preview_png
                ? <img src={`data:image/png;base64,${preview.preview_png}`} alt={figure.title} className="mx-auto block max-h-[24rem] w-auto max-w-full" />
                : <div className={cn("h-48 rounded-xl bg-neutral-100", !preview && "animate-pulse motion-reduce:animate-none")} />}
            </div>
            <figcaption className="flex items-center justify-center gap-3 text-xs text-muted-foreground">
              <span>{figure.title}</span>
              <button type="button" disabled={downloads.busy(figure.key)} aria-busy={downloads.busy(figure.key) || undefined}
                className="inline-flex items-center gap-1 text-foreground underline underline-offset-4"
                onClick={() => void downloads.run(figure.key, () => downloadFigure(`${basePath}/report/chart.png?key=${encodeURIComponent(figure.key)}&palette=${palette}`, `${figure.title}.png`))}>
                {downloads.busy(figure.key) && <Spinner size="xs" />}
                下载图片
              </button>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}
