import { useMutation, useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { SurveyReport } from "./SurveyReport";
import { SpssTables } from "./SpssTables";
import { questionnaireApi, type CleanPreview } from "@/features/questionnaire/questionnaireApi";
import { api, userCancelled } from "@/lib/api";
import { downloadFigure } from "@/lib/download";
import { useDownload } from "@/components/ui/use-download";

/** 分析结果里的图（2026-11-06）：每道单选 / 多选题一张（选项少的饼图、多的柱状图、多选题画选择比例），人口学、各维度均值、
 *  量表分布、检验结果也各一张。页面上是预览，下载 PNG 走导出（和问卷数据分析工具同一套）。 */
export function ChartsGrid({ projectId, version }: { projectId: string; version: string }) {
  const downloads = useDownload();
  const charts = useQuery({
    queryKey: ["questionnaire-charts", projectId, version],
    queryFn: () => questionnaireApi.charts(projectId),
    staleTime: 60 * 1000,
  });
  if (charts.isLoading) return <Skeleton className="h-40 rounded-xl" />;
  const items = (charts.data?.charts ?? []).filter((chart) => chart.rendered && chart.png_base64);
  if (!items.length) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map((chart) => (
        <figure key={`${chart.index}-${chart.id}`} className="space-y-2 rounded-xl bg-white p-3 ring-1 ring-inset ring-border/60">
          <img src={`data:image/png;base64,${chart.png_base64}`} alt={chart.title} className="w-full" loading="lazy" />
          <figcaption className="flex items-center justify-between gap-2 text-caption text-neutral-500">
            <span className="min-w-0 truncate">{chart.title}</span>
            <TextButton tone="muted" className="shrink-0" loading={downloads.busy(String(chart.index))}
              onClick={() => void downloads.run(String(chart.index), () => downloadFigure(questionnaireApi.chartPath(projectId, chart.index), `${chart.title}.png`))}>
              <Download />
              下载 PNG
            </TextButton>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

type LinkTable = {
  id: string; no: string; title: string; type: "single" | "multiple"; role: "basic" | "question";
  valid_n: number | null; options: { label: string; count: number | null; percent: number | null }[]; issues: string[];
};

/** 问卷数据分析工具里的“分享报告链接”（2026-11-06）：贴平台的公开结果分享链接 → 读出每题的汇总表 → 逐题核对 →
 *  出每题的频数表和图。只有汇总数：不做剔除、信度、效度、相关、回归（要这些请上传导出的原始数据）。系统不登录、不填密码。 */
export function LinkImport<T>({ onDone }: { onDone: (payload: T) => void }) {
  const [url, setUrl] = useState("");
  const [period, setPeriod] = useState("");
  const [read, setRead] = useState<{ tables: LinkTable[]; platform_label: string; url: string } | null>(null);
  const fetchLink = useMutation({
    mutationFn: () => api.post<{ tables: LinkTable[]; platform_label: string; url: string }>("/tools/questionnaire/link", { url: url.trim() }),
    onSuccess: (reply) => setRead(reply),
    onError: (error) => { if (!userCancelled(error)) toast.error("没有读到", (error as Error).message); },
    meta: { quiet: true },
  });
  const analyze = useMutation({
    mutationFn: () => api.post<T>("/tools/questionnaire/link/analyze", { tables: read?.tables, platform_label: read?.platform_label, url: read?.url, period }),
    onSuccess: (payload) => { onDone(payload); setRead(null); },
    onError: (error) => { if (!userCancelled(error)) toast.error("还有题对不上", (error as Error).message); },
    meta: { quiet: true },
  });
  const edit = (index: number, patch: Partial<LinkTable>) =>
    setRead((current) => current && { ...current, tables: current.tables.map((table, i) => (i === index ? { ...table, ...patch } : table)) });
  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="min-w-[16rem] flex-1" value={url} placeholder="只有结果分享链接？粘贴问卷星、腾讯问卷等的分享数据报告链接" aria-label="分享报告链接"
          onChange={(e) => setUrl(e.target.value)} />
        <TextButton loading={fetchLink.isPending} disabled={!url.trim()} onClick={() => fetchLink.mutate()}>读取链接</TextButton>
      </div>
      {read && (
        <div className="space-y-3 rounded-xl bg-muted/45 p-4">
          <p className="text-body-sm leading-6">
            {`从${read.platform_label}分享页读到 ${read.tables.length} 道题：请打开分享页逐题核对“小计”和“本题有效填写人次”。只有汇总数，只出每题的频数表和图；信度、相关、回归要上传导出的原始数据。`}
          </p>
          {read.tables.map((table, index) => (
            <div key={table.id} className="space-y-2 rounded-lg bg-background p-3">
              <p className="text-body font-medium">{`${table.no ? `第${table.no}题 ` : ""}${table.title}${table.type === "multiple" ? "（多选）" : ""}`}</p>
              <label className="flex items-center gap-2 text-body-sm text-muted-foreground">
                本题有效填写人次
                <Input className="h-8 w-20" inputMode="numeric" value={table.valid_n ?? ""}
                  onChange={(e) => edit(index, { valid_n: e.target.value === "" ? null : Number(e.target.value.replace(/[^\d]/g, "")) })} />
              </label>
              <ul className="grid gap-1 sm:grid-cols-2">
                {table.options.map((option, optionIndex) => (
                  <li key={`${option.label}-${optionIndex}`} className="flex items-center gap-2 text-body-sm">
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    <Input className="h-8 w-20" inputMode="numeric" value={option.count ?? ""} aria-label={`${option.label}的小计`}
                      onChange={(e) => edit(index, { options: table.options.map((item, i) => (i === optionIndex
                        ? { ...item, count: e.target.value === "" ? null : Number(e.target.value.replace(/[^\d]/g, "")) } : item)) })} />
                  </li>
                ))}
              </ul>
              {table.issues.length > 0 && <p className="text-body-sm text-warning-foreground dark:text-warning">{table.issues[0]}</p>}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <Input className="h-8 w-48" value={period} placeholder="调查时间，例如 2026年3月" aria-label="调查时间" onChange={(e) => setPeriod(e.target.value)} />
            <Button size="sm" loading={analyze.isPending} onClick={() => analyze.mutate()}>核对无误，出表和图</Button>
          </div>
        </div>
      )}
    </div>
  );
}

const RULES: { flag: string; label: string }[] = [
  { flag: "too_fast", label: "作答时间过短" },
  { flag: "too_slow", label: "作答时间过长" },
  { flag: "attention_failed", label: "注意力检测题没按要求作答" },
  { flag: "same_answer", label: "量表题全选同一项" },
  { flag: "periodic_pattern", label: "答案呈周期性规律" },
  { flag: "high_missing", label: "缺答过多" },
];

/** 清洗规则（2026-11-06）：分析之前先看每条规则会剔掉多少份、能改阈值和勾选；只是预览，不改答卷。
 *  点「分析」时按这里的设置算，剔除份数和判定标准如实写进论文。 */
export function CleanRules({ projectId, initial, onChange }: {
  projectId: string;
  initial: Record<string, unknown>;
  onChange: (params: Record<string, unknown>) => void;
}) {
  const [flags, setFlags] = useState<string[]>(() =>
    Array.isArray(initial.drop_flags) ? (initial.drop_flags as string[]) : RULES.map((rule) => rule.flag));
  const [perItem, setPerItem] = useState(String(initial.per_item_sec ?? 5));
  const [missing, setMissing] = useState(String(Math.round(Number(initial.missing_ratio ?? 0.1) * 100)));
  const params = { ...initial, drop_flags: flags, per_item_sec: Number(perItem) || 5, missing_ratio: (Number(missing) || 10) / 100 };
  const key = JSON.stringify(params);
  const preview = useMutation({
    mutationFn: () => questionnaireApi.cleanPreview(projectId, params),
    onError: (error) => { if (!userCancelled(error)) toast.error("没有算出来", (error as Error).message); },
    meta: { quiet: true },
  });
  useEffect(() => {
    onChange(params);
    const timer = window.setTimeout(() => preview.mutate(), 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const result: CleanPreview | undefined = preview.data;
  return (
    <div className="space-y-3 rounded-xl bg-muted/45 p-4 text-body-sm leading-6">
      <p className="text-body font-medium">
        {result ? `无效问卷剔除：回收 ${result.n_raw} 份，按下面的规则剔除 ${result.dropped} 份，有效 ${result.n_valid} 份` : "无效问卷剔除"}
      </p>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {RULES.map((rule) => {
          const on = flags.includes(rule.flag);
          return (
            <li key={rule.flag} className="flex items-center gap-2">
              <Switch checked={on} aria-label={rule.label}
                onCheckedChange={(next) => setFlags((current) => (next ? [...current, rule.flag] : current.filter((flag) => flag !== rule.flag)))} />
              <span className="min-w-0 flex-1">{rule.label}</span>
              <span className="tabular-nums text-muted-foreground" data-no-convert>{on && result ? `${result.dropped_by[rule.flag] ?? 0} 份` : ""}</span>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-muted-foreground">
        <label className="flex items-center gap-1.5">
          每题至少
          <Input className="h-7 w-14" inputMode="numeric" value={perItem} onChange={(e) => setPerItem(e.target.value.replace(/[^\d.]/g, ""))} />
          秒
        </label>
        <label className="flex items-center gap-1.5">
          缺答超过
          <Input className="h-7 w-14" inputMode="numeric" value={missing} onChange={(e) => setMissing(e.target.value.replace(/[^\d]/g, ""))} />
          % 算无效
        </label>
      </div>
      {result?.method_sentence && <p className="text-muted-foreground">{`论文里会这样写：${result.method_sentence}`}</p>}
    </div>
  );
}

/** 论文里的逐题统计（有逐份答卷时）：和问卷数据分析工具同一个组件、同一套数和图；每道题选的图型、配色记在这份数据上，
 *  确认用于论文时问卷章的图跟着用。 */
export function ProjectSurveyReport({ projectId, version }: { projectId: string; version?: string }) {
  const report = useQuery({
    queryKey: ["questionnaire-report", projectId, version],
    queryFn: () => questionnaireApi.report(projectId),
    staleTime: Infinity,
  });
  if (report.isLoading) return <Skeleton className="h-40 rounded-xl" />;
  const data = report.data;
  if (!data) return null;
  return (
    <div className="space-y-8">
      <SurveyReport
        key={version}
        basePath={questionnaireApi.reportBase(projectId)}
        report={data.report.all}
        reportValid={data.report.valid}
        prefs={data.chart_prefs}
        palettes={data.palettes}
        nRaw={data.n_raw}
        nValid={data.n_valid}
      />
      {data.spss && (data.spss.reliability.length > 0 || data.spss.validity) && <SpssTables spss={data.spss} />}
    </div>
  );
}
