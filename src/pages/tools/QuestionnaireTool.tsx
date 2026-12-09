import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { api } from "@/lib/api";
import { downloadFigure } from "@/lib/download";
import { useUploadProgress } from "@/lib/useUpload";
import { copyTable } from "@/features/tools/clipboard";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PayTag } from "@/features/billing/PayTag";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FileDrop } from "@/components/ui/file-drop";
import { useDownload } from "@/components/ui/use-download";
import { Segmented } from "@/components/ui/segmented";
import { StepNumber } from "@/components/ui/step-number";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { InfoTip } from "@/components/ui/infotip";
import { CodebookTable, type CodebookItem } from "@/features/questionnaire/CodebookTable";
import { SendToThesis } from "@/features/questionnaire/SendToThesis";
import { LinkImport } from "@/features/questionnaire/AnalysisExtras";
import { AnalysisFigures, SurveyReport, type ChartPrefs, type Palette, type Report } from "@/features/questionnaire/SurveyReport";
import { SpssTables, type Spss } from "@/features/questionnaire/SpssTables";
import { SampleDataButton } from "@/features/tools/SampleDataButton";

/** 问卷数据分析：上传导出件 → 核对编码表 → 一键出论文第四章的表和图。
 *
 * 三步各占一张卡。编码表那一步是强制的质量闸：题型、量程方向、反向题、维度归属这四件事
 * 系统猜不准，猜错了信度和均值图全错，所以必须让客户过一眼。形状以
 * backend/survey_tool_routes.py 的 `_public` 为准。 */

type Column = { column: string; var_id: string; role: string; kept: boolean; samples: string[]; q_type?: string; note?: string };
type Survey = {
  platform: string; platform_label: string; n_raw: number; n_questions: number; n_likert_items: number; period_hint: string;
  export_variant: string; source?: string; title?: string; construct_note?: string;
};
type ResultTable = { id: string; title: string; columns: string[]; rows: string[][]; note?: string };
type ResultChart = { id: string; title: string; type: string; rendered: boolean };
type Result = {
  n_raw: number; n_valid: number; source_note: string;
  /** 分享链接读来的（只有汇总数）没有清洗 */
  cleaning: { method_sentence: string; flag_counts: Record<string, number>; dropped: number } | null;
  gates: { allow: Record<string, boolean>; notes: string[] };
  notes: string[]; warnings: string[]; tables: ResultTable[]; charts: ResultChart[];
  /** 逐题统计：all 全部回收答卷、valid 剔除无效答卷后（没有剔除时为空） */
  report?: { all: Report; valid: Report | null };
  spss?: Spss;
};
type ResultTab = "report" | "stats" | "figures";
type SetPayload = {
  demo?: boolean;
  set_id: string; survey: Survey; columns: Column[]; codebook: CodebookItem[];
  clean_params: Record<string, number | string[]>; period: string; result?: Result; expires_at?: string; analyzed_at?: string;
  chart_prefs?: ChartPrefs; palettes?: Palette[]; figures?: { key: string; title: string }[]; n_factors?: number | null;
};

const FLAG_TEXT: Record<string, string> = {
  too_fast: "作答过快", too_slow: "作答过久", high_missing: "缺失过多", periodic_pattern: "规律作答",
  straightlining: "直线作答（仅标记）", dup_ip: "同 IP 多次（仅标记）",
  same_answer: "整卷同一选项", attention_failed: "注意力检测未通过",
};

export function QuestionnaireTool() {
  const [set, setSet] = useState<SetPayload | null>(null);
  const [codebook, setCodebook] = useState<CodebookItem[]>([]);
  const [period, setPeriod] = useState("");
  const [showDropped, setShowDropped] = useState(false);
  const [tab, setTab] = useState<ResultTab>("report");
  const [palette, setPalette] = useState("fresh");
  const navigate = useNavigate();

  // 这一份数据的编号在地址里（?set=）：刷新、后退都回到这一份——编码表和分析结果（2026-10-29 体检 B9：以前一刷新就要重新上传）。
  // 作答数据服务端留 30 天；shown 是现在摆着的那一份，刚上传的不用再去取
  const [params, setParams] = useSearchParams();
  const setParam = params.get("set") || "";
  const shown = useRef("");
  const [gone, setGone] = useState("");
  const restore = useQuery({
    queryKey: ["questionnaire-set", setParam],
    queryFn: () => api.get<SetPayload>(`/tools/questionnaire/${encodeURIComponent(setParam)}`),
    enabled: Boolean(setParam) && setParam !== shown.current,
    staleTime: Infinity,
  });
  const putSetParam = (id: string, replace = false) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (id) next.set("set", id);
      else next.delete("set");
      return next;
    }, { replace });
  useEffect(() => {
    const payload = restore.data;
    if (!payload || payload.set_id !== setParam || shown.current === setParam) return;
    shown.current = payload.set_id;
    setSet(payload);
    setCodebook(payload.codebook);
    setPeriod(payload.period || payload.survey.period_hint || "");
    setGone("");
  }, [restore.data, setParam]);
  useEffect(() => {
    if (!restore.isError || !setParam) return;
    setGone("上次的问卷数据找不到了（作答数据保留 30 天），重新上传导出的数据就行");
    putSetParam("", true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在取回失败时
  }, [restore.isError]);
  // 后退到没有编号的地址：回到上传那一步
  useEffect(() => {
    if (setParam || !shown.current) return;
    shown.current = "";
    setSet(null);
    setCodebook([]);
    setPeriod("");
  }, [setParam]);

  // 上传进度（文件名 · 已上传 x% · 取消）：FileDrop 里画（2026-12 等待反馈补齐）
  const progress = useUploadProgress();
  const download = useDownload();
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return progress.track(file.name, (options) => api.upload<SetPayload>("/tools/questionnaire/upload", form, options));
    },
    onSuccess: (payload) => {
      setSet(payload);
      setCodebook(payload.codebook);
      setPeriod(payload.period || payload.survey.period_hint || "");
      shown.current = payload.set_id;
      setGone("");
      putSetParam(payload.set_id);
      toast.success(`识别为${payload.survey.platform_label}导出，共 ${payload.survey.n_raw} 份答卷`, "请核对下面的编码表，尤其是量表题的方向与维度。");
    },
  });

  const analyze = useMutation({
    mutationFn: () => api.post<SetPayload>(`/tools/questionnaire/${set!.set_id}/analyze`, { codebook, period }),
    onSuccess: (payload) => {
      setSet(payload);
      setTab("report");
      toast.success("分析完成", `有效问卷 ${payload.result?.n_valid ?? 0} 份，逐题统计和统计分析都出好了。`);
    },
  });

  // 把同一份作答矿阵接到「统计分析（SPSS 同款）」里继续做卡方、Logistic、中介调节等这里没有的分析
  const toStats = useMutation({
    mutationFn: () => api.post<{ set_id: string }>(`/tools/stats/from-questionnaire/${set!.set_id}`),
    onSuccess: (payload) => navigate(`/tools/stats?set=${payload.set_id}`),
  });

  const likertCount = useMemo(() => codebook.filter((c) => c.q_type === "likert").length, [codebook]);
  const constructs = useMemo(() => Array.from(new Set(codebook.filter((c) => c.q_type === "likert" && c.construct).map((c) => c.construct))), [codebook]);
  const dropped = set?.columns.filter((c) => !c.kept) ?? [];
  const result = set?.result;
  const linked = set?.survey.source === "link";
  const figures = useMemo(() => set?.figures ?? [], [set?.figures]);
  useEffect(() => {
    if (set?.chart_prefs?.palette) setPalette(set.chart_prefs.palette);
  }, [set?.set_id, set?.chart_prefs?.palette]);

  // 和统计分析同一套下载：错误读服务端的那句话、401 交给登录过期处理（以前只显示状态码）；按钮转圈、防重复点、下完提示文件名
  const downloadXlsx = () => {
    if (!set) return;
    void download.run("xlsx", () => downloadFigure(`/tools/questionnaire/${set.set_id}/export.xlsx`, "问卷统计结果.xlsx"));
  };

  return (
    <div className="space-y-6">
      <Card className="gap-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <StepNumber n={1} />
            上传问卷导出数据
            <InfoTip text="支持问卷星、问卷网、金数据、腾讯问卷、SurveyMonkey、Google 表单导出的 .xlsx / .csv，问卷星「按序号」或「按文本」两种导出都行。姓名、手机号、IP 等个人信息列会被自动丢弃，不会存进系统；作答数据保留 30 天后自动清理。" />
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          {/* 选文件那一块和别的工具一个样子（2026-10-14 以前是浏览器原生的“选择文件 未选择文件”） */}
          <FileDrop
            accept=".xlsx,.xls,.csv,.tsv"
            label={set ? "换一份导出数据" : "选择问卷导出的数据（Excel 或 CSV）"}
            hint="问卷星、问卷网、金数据、腾讯问卷等导出的都行"
            busy={upload.isPending}
            busyLabel="已上传，正在解析…"
            onFiles={([file]) => upload.mutate(file)}
            upload={progress}
            error={upload.error}
            className={set ? "py-4" : undefined}
          />
          {!set && (
            <SampleDataButton src="/samples/questionnaire-sample.csv" fileName="问卷示例数据（虚构，仅供体验）.csv" busy={upload.isPending} onFile={(file) => upload.mutate(file)} />
          )}
          {/* 只有平台的结果分享链接（2026-11-06）：读每题的汇总数、逐题核对，出频数表和图 */}
          <LinkImport<SetPayload> onDone={(payload) => {
            setSet(payload);
            setCodebook([]);
            setPeriod(payload.period || "");
            shown.current = payload.set_id;
            setGone("");
            setTab("report");
            putSetParam(payload.set_id);
            toast.success("每题的表和图出好了", "只有汇总数：信度、相关、回归要上传导出的原始数据。");
          }} />
          {gone && !upload.isPending && <span className="text-sm text-muted-foreground" role="status">{gone}</span>}
          {restore.isFetching && !set && <span className="text-sm text-muted-foreground" role="status">正在取回上次的问卷数据…</span>}
          {set && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant="secondary">{set.survey.platform_label}</Badge>
              {set.demo && <Badge variant="outline">示例数据 · 仅供体验，不能用于论文</Badge>}
              <span>{set.survey.source === "link" ? `分享报告链接 · ${set.survey.n_questions} 题的汇总数` : `${set.survey.n_raw} 份答卷 · ${set.survey.n_questions} 题 · 量表题 ${likertCount} 项`}</span>
              {dropped.length > 0 && (
                <button type="button" className="text-muted-foreground underline underline-offset-4" onClick={() => setShowDropped((v) => !v)}>
                  已丢弃 {dropped.length} 个个人信息/平台列
                </button>
              )}
            </div>
          )}
          {showDropped && dropped.length > 0 && (
            <ul className="w-full space-y-1 rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground">
              {dropped.map((col) => (
                <li key={col.column} className="flex gap-2">
                  <span className={cn("shrink-0", col.role === "pii" && "text-destructive")}>✕</span>
                  <span className="truncate">{col.column}</span>
                  <span className="ml-auto shrink-0">{col.note}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {set && set.survey.source !== "link" && (
        <Card className="gap-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <StepNumber n={2} />
              核对编码表
              <InfoTip text="系统按取值猜了题型和维度，但量表方向（数值越大是否越正向）、反向题和维度归属它猜不准，这几件事错了信度和均值图全错。量表题要填「维度」（如 感知有用性、购买意愿），想做回归的把自变量 / 因变量的角色分别标好。" />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="q-period">调查实施时间</Label>
                <Input id="q-period" className="w-56" value={period} placeholder="例如 2026年3月" onChange={(e) => setPeriod(e.target.value)} />
              </div>
              <Button size="sm" variant="outline" onClick={() => setCodebook((items) => items.map((c) => (c.q_type === "likert" ? { ...c, scale_min: 1, scale_max: 5 } : c)))}>
                量表题全部设为 1～5
              </Button>
              <Button size="sm" variant="outline" onClick={() => setCodebook((items) => items.map((c) => (c.q_type === "likert" ? { ...c, scale_min: 1, scale_max: 7 } : c)))}>
                量表题全部设为 1～7
              </Button>
              {constructs.length > 0 && <span className="text-xs text-muted-foreground">当前维度：{constructs.join("、")}</span>}
            </div>
            {set.survey.construct_note && <p className="text-xs leading-relaxed text-muted-foreground">{set.survey.construct_note}</p>}
            <CodebookTable codebook={codebook} onChange={setCodebook} />
            <div className="flex flex-wrap items-center gap-3">
              {/* 主按钮只写动作（2026-10-14 以前是“③ 开始分析（用 1 次免费次数）”，按钮里带编号和括号说明）；忙的时候按钮自己转。
                  旁边那句“用 1 次免费次数”10-15 也去掉了（用户：全系统不要加次数的提示词）：用完时全站自动弹「免费次数用完了」 */}
              <Button loading={analyze.isPending} onClick={() => analyze.mutate()}>开始分析<PayTag product="questionnaire" /></Button>
              <InfoTip text="样本量不够的分析会自动省略并说明原因，不会硬算。" />
              {analyze.isError && <span className="text-sm text-destructive">{(analyze.error as Error).message}</span>}
            </div>
          </CardContent>
        </Card>
      )}

      {result && (
        <Card className="gap-4">
          <CardHeader>
            <CardTitle>分析结果</CardTitle>
            <CardDescription>{result.source_note}。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* 三个数一条浅底、竖线分开（2026-10-14 以前是卡片里三个描边小框） */}
            <div className="grid divide-y divide-border/60 rounded-xl bg-muted/50 text-sm sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="p-3"><div className="text-xs text-muted-foreground">回收问卷</div><div className="text-xl font-semibold tabular-nums">{result.n_raw}</div></div>
              <div className="p-3"><div className="text-xs text-muted-foreground">{set?.survey.source === "link" ? "统计人次" : "有效问卷"}</div><div className="text-xl font-semibold tabular-nums">{result.n_valid}</div></div>
              <div className="p-3"><div className="text-xs text-muted-foreground">剔除</div>
                <div className="text-xl font-semibold tabular-nums">{result.cleaning ? result.cleaning.dropped : "—"}</div>
                <div className="text-xs text-muted-foreground">{result.cleaning ? Object.entries(result.cleaning.flag_counts).map(([k, v]) => `${FLAG_TEXT[k] ?? k} ${v}`).join(" · ") : "只有汇总数，没有逐份答卷"}</div>
              </div>
            </div>
            {result.cleaning && (
              <p className="rounded-lg bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground">可直接写进方法章：</span>{result.cleaning.method_sentence}
              </p>
            )}
            {result.notes.length > 0 && (
              <ul className="space-y-1 text-xs text-muted-foreground">{result.notes.map((n, i) => <li key={i}>· {n}</li>)}</ul>
            )}
            {result.warnings.length > 0 && (
              <ul className="space-y-1 text-xs text-warning-foreground dark:text-warning">{result.warnings.map((n, i) => <li key={i}>⚠ {n}</li>)}</ul>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {/* 逐题统计 / 统计分析 / 分析图：全站的分段选择。分享链接读来的只有汇总数，只有逐题统计 */}
              {!linked && (
                <Segmented<ResultTab>
                  ariaLabel="看哪一部分结果"
                  optionClassName="min-h-7 text-xs"
                  value={tab}
                  onChange={setTab}
                  options={[
                    { value: "report", label: "逐题统计" },
                    { value: "stats", label: "统计分析" },
                    ...(figures.length > 0 ? [{ value: "figures" as const, label: `分析图 ${figures.length}` }] : []),
                  ]}
                />
              )}
              {!linked && (
                <Button size="sm" variant="outline" className="ml-auto" loading={toStats.isPending} onClick={() => toStats.mutate()}>
                  拿这份数据做更多分析（SPSS 同款）
                </Button>
              )}
              <Button size="sm" variant="outline" className={linked ? "ml-auto" : undefined} loading={download.busy("xlsx")} onClick={downloadXlsx}>下载 Excel（全部表格）</Button>
              {/* 第九十九批：问卷是论文的一环——这份数据可以直接送进某一篇论文的“问卷与数据”这一步（汇总数在论文里贴同一条链接） */}
              {!linked && !set!.demo && <SendToThesis setId={set!.set_id} />}
            </div>
            {(tab === "report" || linked) && result.report && (
              <SurveyReport
                key={`${set!.set_id}-${set!.analyzed_at ?? ""}`}
                basePath={`/tools/questionnaire/${set!.set_id}`}
                report={result.report.all}
                reportValid={result.report.valid}
                prefs={set!.chart_prefs}
                palettes={set!.palettes ?? []}
                nRaw={result.n_raw}
                nValid={result.n_valid}
                onPalette={setPalette}
              />
            )}
            {tab === "stats" && !linked && (
              <div className="space-y-8">
                {result.spss && (result.spss.reliability.length > 0 || result.spss.validity) && (
                  <SpssTables
                    spss={result.spss}
                    basePath={`/tools/questionnaire/${set!.set_id}`}
                    chosen={set!.n_factors ?? null}
                    onValidity={(reply) => setSet((old) => (old && old.result?.spss ? {
                      ...old, n_factors: reply.chosen,
                      result: { ...old.result, spss: { ...old.result.spss, validity: reply.validity, n_factors: reply.n_factors, auto_n_factors: reply.auto_n_factors } },
                    } : old))}
                  />
                )}
                {result.tables.length > 0 && (
                  <section className="space-y-6">
                    <h3 className="text-sm font-medium">更多统计表</h3>
                    {result.tables.map((tbl) => <ResultTableView key={tbl.id} table={tbl} />)}
                  </section>
                )}
              </div>
            )}
            {tab === "figures" && !linked && (
              <AnalysisFigures basePath={`/tools/questionnaire/${set!.set_id}`} figures={figures} palette={palette} />
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ResultTableView({ table }: { table: ResultTable }) {
  const copy = async () => {
    // 带三线表格式的富文本 + 制表符文本一起放进剪贴板：贴进 Word / WPS 是排好的表，贴进 Excel 是分好列的格子
    await copyTable({ title: table.title, columns: table.columns, rows: table.rows, note: table.note });
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-medium">{table.title}</h3>
        <button type="button" className="ml-auto text-xs text-muted-foreground underline underline-offset-4" onClick={() => void copy()}>复制表格</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-y-2 border-foreground">
              {table.columns.map((c, i) => <th key={i} className="px-2 py-1.5 text-left font-medium">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, ri) => (
              <tr key={ri} className={cn(ri === table.rows.length - 1 && "border-b-2 border-foreground")}>
                {row.map((cell, ci) => <td key={ci} className="px-2 py-1 whitespace-nowrap">{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.note && <p className="text-xs text-muted-foreground">{table.note}</p>}
    </div>
  );
}
