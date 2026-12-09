import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronRight } from "lucide-react";

import { api } from "@/lib/api";
import { downloadFigure } from "@/lib/download";
import { useUploadProgress } from "@/lib/useUpload";
import { headerRows, rowSpans, type HeaderCell } from "@/lib/clipboard";
import { copyTable, copyText } from "@/features/tools/clipboard";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PayTag } from "@/features/billing/PayTag";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FileDrop } from "@/components/ui/file-drop";
import { useDownload } from "@/components/ui/use-download";
import { SampleDataButton } from "@/features/tools/SampleDataButton";
import { Segmented } from "@/components/ui/segmented";
import { StepNumber } from "@/components/ui/step-number";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { InfoTip } from "@/components/ui/infotip";
import { TextButton } from "@/components/ui/text-button";
import { chipClass } from "@/lib/segmented";
import { CheckDot, choiceClass } from "@/components/ui/choice";

/** 统计分析（SPSS 同款）：上传任意数据表 → 核对变量表 → 挑一项分析、选变量 → 三线表 + 论文写法 + 图 + SPSS 语法。
 *
 * 四步各占一张卡。变量表是质量闸：一列是「数值」还是「分类」系统按取值猜，猜错了 t 检验和卡方会算在错的东西上，
 * 所以要让客户过一眼。分析目录、参数说明、结果形状都以 backend/stats_tool.py 与 stats_tool_routes.py 为准。 */

type Variable = { name: string; label: string; kind: "numeric" | "categorical" | "text"; measure: "scale" | "ordinal" | "nominal"; n_valid: number; n_distinct: number; levels: string[]; samples: string[] };
type AnalysisMeta = { id: string; title: string; group: string; hint: string; params: Record<string, string> };
/** 一张结果表。header 是多层表头（合并单元格）；rows 里的 null 是“和上一行同一格”（行标签纵向合并）；stub 是左边几列行标签。 */
type ResultTable = {
  id: string; title: string; columns: string[]; rows: (string | null)[][]; note?: string;
  header?: HeaderCell[][] | null; footnotes?: string[]; stub?: number; style?: "spss" | "paper";
};
type ResultChart = { id: string; title: string; type: string; rendered: boolean; png_base64: string };
/** spss 是 SPSS 的全套输出表，tables 是论文三线表——同一次计算印出来的两套（2026-11-11 以前只有 tables）。 */
type StatsResult = {
  id: string; analysis: string; title: string; n: number; spss?: ResultTable[]; tables: ResultTable[]; charts: ResultChart[];
  narrative: string; syntax: string; warnings: string[]; created_at: string;
};
type View = "spss" | "paper";
type SetPayload = {
  demo?: boolean;
  set_id: string; source: string; n_rows: number; variables: Variable[]; columns: string[]; preview: string[][];
  results: StatsResult[]; analyses: AnalysisMeta[]; groups: string[]; expires_at?: string; sav_available: boolean;
};
type Params = {
  variables: string[]; group: string; levels: string[]; dependent: string; independents: string[]; items: string[];
  x: string; m: string; y: string; z: string; row: string; col: string; method: string; nonparametric: boolean;
  pairs: string[][]; n_factors: string; boot: string; event: string; posthoc: string[]; test_value: string; independents2: string[];
};

const EMPTY_PARAMS: Params = {
  variables: [], group: "", levels: [], dependent: "", independents: [], items: [], x: "", m: "", y: "", z: "",
  row: "", col: "", method: "pearson", nonparametric: false, pairs: [["", ""]], n_factors: "", boot: "5000", event: "",
  posthoc: ["tukey"], test_value: "3", independents2: [],
};
// 事后多重比较：顺序同 SPSS 输出表里的排法
const POSTHOCS = [
  { value: "tukey", label: "图基 HSD" }, { value: "lsd", label: "LSD" }, { value: "bonferroni", label: "邦弗伦尼" },
  { value: "tamhane", label: "塔姆黑尼 T2" }, { value: "games_howell", label: "盖姆斯-豪厄尔" },
];
// 结果看哪一套表：缺省「SPSS 输出」（工具叫 SPSS 同款，客户先要和自己 / 导师在 SPSS 里跑的对上）；客户的选择记在本机
const VIEW_KEY = "stats-tool-view-v1";
function readView(): View {
  try {
    return window.localStorage.getItem(VIEW_KEY) === "paper" ? "paper" : "spss";
  } catch {
    return "spss";
  }
}
function saveView(view: View) {
  try {
    window.localStorage.setItem(VIEW_KEY, view);
  } catch {
    // 无痕模式等存不了就算了，下次还是缺省
  }
}
const KINDS = [{ value: "numeric", label: "数值" }, { value: "categorical", label: "分类" }, { value: "text", label: "文本（不分析）" }];
const MEASURES = [{ value: "scale", label: "定距/定比" }, { value: "ordinal", label: "定序" }, { value: "nominal", label: "定类" }];
const GROUP_MAX_LEVELS = 12;

export function StatsTool() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [set, setSet] = useState<SetPayload | null>(null);
  const [variables, setVariables] = useState<Variable[]>([]);
  const [group, setGroup] = useState<string>("");
  const [analysis, setAnalysis] = useState<string>("");
  const [params, setParams] = useState<Params>(EMPTY_PARAMS);
  const [showPreview, setShowPreview] = useState(false);
  const [view, setViewState] = useState<View>(readView);
  const setView = (next: View) => {
    setViewState(next);
    saveView(next);
  };

  const fromQuery = searchParams.get("set");
  const linked = useQuery({
    queryKey: ["stats-set", fromQuery],
    queryFn: () => api.get<SetPayload>(`/tools/stats/${fromQuery}`),
    enabled: !!fromQuery && !set,
  });
  useEffect(() => {
    if (linked.data && !set) {
      setSet(linked.data);
      setVariables(linked.data.variables);
      setGroup(linked.data.groups[0] ?? "");
    }
  }, [linked.data, set]);

  // 地址里的 ?set= 没了（点左上角「返回 统计分析」、从菜单再点进来）：回到传数据那一步，不留上一份数据。
  // 只认“有 → 没有”这一下：传完数据那一刻 set 先有、地址后到，不能当成“没了”
  const lastQuery = useRef(fromQuery);
  useEffect(() => {
    const was = lastQuery.current;
    lastQuery.current = fromQuery;
    if (!was || fromQuery || !set) return;
    setSet(null);
    setVariables([]);
    setGroup("");
    setAnalysis("");
    setParams({ ...EMPTY_PARAMS });
    setShowPreview(false);
  }, [fromQuery, set]);

  const adopt = (payload: SetPayload) => {
    setSet(payload);
    setVariables(payload.variables);
    if (!group) setGroup(payload.groups[0] ?? "");
  };

  // 上传进度（文件名 · 已上传 x% · 取消）：FileDrop 里画（2026-12 等待反馈补齐）
  const progress = useUploadProgress();
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return progress.track(file.name, (options) => api.upload<SetPayload>("/tools/stats/upload", form, options));
    },
    onSuccess: (payload) => {
      adopt(payload);
      setSearchParams({ set: payload.set_id }, { replace: true });
      toast.success(`读到 ${payload.n_rows} 行 × ${payload.variables.length} 列`, "请先核对每一列是数值还是分类，再挑要做的分析。");
    },
  });

  const saveVariables = useMutation({
    mutationFn: () => api.put<SetPayload>(`/tools/stats/${set!.set_id}/variables`, { variables }),
    onSuccess: (payload) => {
      adopt(payload);
      toast.success("变量表已保存");
    },
  });

  const run = useMutation({
    mutationFn: () => api.post<SetPayload>(`/tools/stats/${set!.set_id}/analyze`, { analysis, params: cleanParams(analysis, params), variables }),
    onSuccess: (payload) => {
      adopt(payload);
      const latest = payload.results[payload.results.length - 1];
      toast.success(`${latest?.title ?? "分析"}完成`, `有效样本 ${latest?.n ?? 0}，${latest?.tables.length ?? 0} 张表。结果在页面底部。`);
    },
  });

  const removeResult = useMutation({
    mutationFn: (id: string) => api.del<SetPayload>(`/tools/stats/${set!.set_id}/results/${id}`),
    onSuccess: adopt,
  });

  const numeric = useMemo(() => variables.filter((v) => v.kind === "numeric"), [variables]);
  const categorical = useMemo(() => variables.filter((v) => v.kind === "categorical"), [variables]);
  const groupable = useMemo(() => variables.filter((v) => v.kind !== "text" && v.n_distinct >= 2 && v.n_distinct <= GROUP_MAX_LEVELS), [variables]);
  const binary = useMemo(() => variables.filter((v) => v.kind !== "text" && v.n_distinct === 2), [variables]);
  const meta = set?.analyses.find((a) => a.id === analysis);
  const inGroup = set?.analyses.filter((a) => a.group === group) ?? [];

  // 下载走 lib/download 那一套：错误读 detail 里的那句话（detail 是对象时以前直接塞给 toast，整个页面进错误页，对账 P1-22）、
  // 401 带着令牌交给登录过期处理；文件名用服务端给的
  // 按钮转圈、防重复点、下完提示文件名（components/ui/use-download.ts）
  const downloads = useDownload();
  const download = (path: string, fallbackName: string) => {
    if (!set) return;
    void downloads.run(path, () => downloadFigure(`/tools/stats/${set.set_id}/${path}`, fallbackName));
  };

  const patchVar = (name: string, patch: Partial<Variable>) => setVariables((items) => items.map((v) => (v.name === name ? { ...v, ...patch } : v)));
  const set1 = (key: keyof Params, value: string | boolean) => setParams((p) => ({ ...p, [key]: value }));
  const toggle = (key: "variables" | "independents" | "independents2" | "items" | "posthoc", name: string) =>
    setParams((p) => ({ ...p, [key]: p[key].includes(name) ? p[key].filter((x) => x !== name) : [...p[key], name] }));
  const varOptions = (list: Variable[], placeholder = "请选择") => [{ value: "", label: placeholder }, ...list.map((v) => ({ value: v.name, label: v.label || v.name }))];
  const labelOf = (name: string) => variables.find((v) => v.name === name)?.label || name;
  const groupLevels = variables.find((v) => v.name === params.group)?.levels ?? [];

  return (
    <div className="space-y-6">
      <Card className="gap-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <StepNumber n={1} />
            上传数据表
            <InfoTip text="支持 Excel（.xlsx）和 CSV，第一行是列名、每行一个样本；问卷星等平台导出的表也可以直接传。想用问卷工具里已经上传过的数据，去问卷工具的结果页点「拿这份数据做更多分析」。数据只存 30 天、只用于这次分析、不给别人看。" />
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          {/* 选文件那一块和别的工具一个样子（2026-10-14 以前是浏览器原生的“选择文件 未选择文件”） */}
          <FileDrop
            accept=".xlsx,.xls,.csv,.tsv,.sav"
            label={set ? "换一份数据表" : "选择数据表（Excel 或 CSV）"}
            hint="第一行是列名、每行一个样本；问卷星导出的表可以直接传"
            busy={upload.isPending}
            busyLabel="已上传，正在解析…"
            onFiles={([file]) => upload.mutate(file)}
            upload={progress}
            error={upload.error}
            className={set ? "py-4" : undefined}
          />
          {linked.isError && <span className="text-sm text-destructive">{(linked.error as Error).message}</span>}
          {!set && (
            <SampleDataButton src="/samples/stats-sample.csv" fileName="统计分析示例数据（虚构，仅供体验）.csv" busy={upload.isPending} onFile={(file) => upload.mutate(file)} />
          )}
          {set && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant="secondary">{set.source}</Badge>
              {set.demo && <Badge variant="outline">示例数据 · 仅供体验，不能用于论文</Badge>}
              <span>{set.n_rows} 行 · {set.variables.length} 列 · 数值 {numeric.length} · 分类 {categorical.length}</span>
              <button type="button" className="text-muted-foreground underline underline-offset-4" onClick={() => setShowPreview((v) => !v)}>
                {showPreview ? "收起前几行" : "看前几行"}
              </button>
            </div>
          )}
          {set && showPreview && (
            <div className="w-full overflow-x-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 text-muted-foreground"><tr>{set.columns.map((c) => <th key={c} className="whitespace-nowrap px-2 py-1.5 text-left font-medium">{c}</th>)}</tr></thead>
                <tbody>{set.preview.map((row, ri) => <tr key={ri} className="border-t">{row.map((cell, ci) => <td key={ci} className="whitespace-nowrap px-2 py-1">{cell}</td>)}</tr>)}</tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {set && (
        <Card className="gap-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <StepNumber n={2} />
              核对变量表
              <InfoTip text="「数值」能算均值、做 t 检验和回归；「分类」只能数频数、做卡方或当分组变量。1～5 分的量表题按数值处理（定序）。列名太长可以改个短标签，表格和解读里都用标签。" />
            </CardTitle>
            <CardDescription>系统按取值猜了类型，猜错的改一下再保存。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="max-h-[26rem] overflow-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-2 py-2 text-left">列名</th>
                    <th className="px-2 py-2 text-left">标签</th>
                    <th className="px-2 py-2 text-left">类型</th>
                    <th className="px-2 py-2 text-left">尺度</th>
                    <th className="px-2 py-2 text-right">有效 N</th>
                    <th className="px-2 py-2 text-left">取值示例</th>
                  </tr>
                </thead>
                <tbody>
                  {variables.map((v) => (
                    <tr key={v.name} className="border-t align-middle">
                      <td className="max-w-[14rem] truncate px-2 py-1.5" title={v.name}>{v.name}</td>
                      <td className="px-2 py-1.5"><Input className="h-8 w-40 text-sm" value={v.label} onChange={(e) => patchVar(v.name, { label: e.target.value })} /></td>
                      <td className="px-2 py-1.5"><Select size="sm" className="w-32" value={v.kind} options={KINDS} onValueChange={(kind) => patchVar(v.name, { kind: kind as Variable["kind"] })} /></td>
                      <td className="px-2 py-1.5"><Select size="sm" className="w-28" value={v.measure} options={MEASURES} onValueChange={(measure) => patchVar(v.name, { measure: measure as Variable["measure"] })} /></td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{v.n_valid}</td>
                      <td className="max-w-[16rem] truncate px-2 py-1.5 text-xs text-muted-foreground">{v.kind === "categorical" ? `${v.n_distinct} 类：${v.levels.slice(0, 6).join(" / ")}` : v.samples.join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" variant="outline" loading={saveVariables.isPending} onClick={() => saveVariables.mutate()}>保存变量表</Button>
              {saveVariables.isError && <span className="text-sm text-destructive">{(saveVariables.error as Error).message}</span>}
              
            </div>
          </CardContent>
        </Card>
      )}

      {set && (
        <Card className="gap-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <StepNumber n={3} />
              选一项分析
              <InfoTip text="按研究问题挑：比较两组用 t 检验、三组以上用方差分析、两个分类变量用卡方、看关系用相关和回归、量表先做信度和因子分析、有中介或调节假设用最后一组。样本量或数据类型不满足条件时系统会直接说，不会硬算。每运行一项用 1 次免费次数。" />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* 分组用全站的分段选择（以前是自己画的黑底白字胶囊）；分析项是可选的小块（components/ui/choice.tsx：选中浅灰着色 + 小圆勾） */}
            <Segmented ariaLabel="分析类别" value={group} options={set.groups.map((g) => ({ value: g, label: g }))} onChange={setGroup} />
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {inGroup.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={analysis === a.id}
                  className={choiceClass({ active: analysis === a.id, className: "press rounded-xl p-3 pr-8" })}
                  onClick={() => { setAnalysis(a.id); setParams({ ...EMPTY_PARAMS }); }}
                >
                  <CheckDot on={analysis === a.id} corner />
                  <p className="text-sm font-medium">{a.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{a.hint}</p>
                </button>
              ))}
            </div>

            {meta && (
              <div className="space-y-4 rounded-xl bg-muted/50 p-4">
                <p className="text-sm font-medium">{meta.title} · 选变量</p>
                {"variables" in meta.params && (
                  <Chips
                    label={meta.params.variables.startsWith("categorical") ? "分类变量（可多选；1～5 这类编码的题也算）" : analysis === "friedman" ? "同一批人的几次测量（至少 2 个，可多选）" : "数值变量（可多选）"}
                    list={meta.params.variables.startsWith("categorical") ? groupable : numeric}
                    selected={params.variables}
                    onToggle={(n) => toggle("variables", n)}
                    setAll={(names) => setParams((p) => ({ ...p, variables: names }))}
                  />
                )}
                {"items" in meta.params && (
                  <Chips label="量表题项（可多选，同一维度的题放一起）" list={numeric} selected={params.items} onToggle={(n) => toggle("items", n)} setAll={(names) => setParams((p) => ({ ...p, items: names }))} />
                )}
                {"group" in meta.params && (
                  <div className="flex flex-wrap items-end gap-3">
                    <Field label="分组变量">
                      <Select size="sm" className="w-52" value={params.group} options={varOptions(groupable, "请选择（2～12 组）")} onValueChange={(v) => setParams((p) => ({ ...p, group: v, levels: [] }))} />
                    </Field>
                    {analysis === "ttest" && groupLevels.length > 2 && (
                      <>
                        <Field label="比较组 1"><Select size="sm" className="w-36" value={params.levels[0] ?? ""} options={[{ value: "", label: "请选择" }, ...groupLevels.map((l) => ({ value: l, label: l }))]} onValueChange={(v) => setParams((p) => ({ ...p, levels: [v, p.levels[1] ?? ""] }))} /></Field>
                        <Field label="比较组 2"><Select size="sm" className="w-36" value={params.levels[1] ?? ""} options={[{ value: "", label: "请选择" }, ...groupLevels.map((l) => ({ value: l, label: l }))]} onValueChange={(v) => setParams((p) => ({ ...p, levels: [p.levels[0] ?? "", v] }))} /></Field>
                      </>
                    )}
                    {"nonparametric" in meta.params && (
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={params.nonparametric} onChange={(e) => set1("nonparametric", e.target.checked)} />改用非参数检验（数据不正态时）</label>
                    )}
                  </div>
                )}
                {"posthoc" in meta.params && !params.nonparametric && (
                  <div className="space-y-1.5">
                    <Label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      事后多重比较（可多选）
                      <InfoTip text="组间差异显著后，看具体哪两组不同。方差齐（方差齐性检验 p≥0.05）常用图基 HSD 或 LSD，邦弗伦尼更保守；方差不齐用塔姆黑尼 T2 或盖姆斯-豪厄尔。选几种就出几种，和 SPSS 里勾的一样。" />
                    </Label>
                    <div className="flex flex-wrap gap-1.5">
                      {POSTHOCS.map((p) => (
                        <button key={p.value} type="button" aria-pressed={params.posthoc.includes(p.value)} onClick={() => toggle("posthoc", p.value)}
                          className={chipClass({ active: params.posthoc.includes(p.value), className: "min-h-7 px-2.5 text-xs" })}>
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {"test_value" in meta.params && (
                  <Field label="检验值（如量表中值 3）"><Input className="h-8 w-28 text-sm" type="number" step="any" value={params.test_value} onChange={(e) => set1("test_value", e.target.value)} /></Field>
                )}
                {"pairs" in meta.params && (
                  <div className="space-y-2">
                    <Label>配对变量</Label>
                    {params.pairs.map((pair, i) => (
                      <div key={i} className="flex flex-wrap items-center gap-2">
                        <Select size="sm" className="w-44" value={pair[0]} options={varOptions(numeric, "变量 1（如前测）")} onValueChange={(v) => setParams((p) => ({ ...p, pairs: p.pairs.map((pr, j) => (j === i ? [v, pr[1]] : pr)) }))} />
                        <span className="text-xs text-muted-foreground">与</span>
                        <Select size="sm" className="w-44" value={pair[1]} options={varOptions(numeric, "变量 2（如后测）")} onValueChange={(v) => setParams((p) => ({ ...p, pairs: p.pairs.map((pr, j) => (j === i ? [pr[0], v] : pr)) }))} />
                        {params.pairs.length > 1 && <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setParams((p) => ({ ...p, pairs: p.pairs.filter((_, j) => j !== i) }))}>去掉</button>}
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center gap-4">
                      <Button size="sm" variant="outline" onClick={() => setParams((p) => ({ ...p, pairs: [...p.pairs, ["", ""]] }))}>再加一对</Button>
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={params.nonparametric} onChange={(e) => set1("nonparametric", e.target.checked)} />改用 Wilcoxon 符号秩检验（差值不正态时）</label>
                    </div>
                  </div>
                )}
                {("row" in meta.params) && (
                  <div className="flex flex-wrap items-end gap-3">
                    <Field label="行变量（分类）"><Select size="sm" className="w-48" value={params.row} options={varOptions(groupable)} onValueChange={(v) => set1("row", v)} /></Field>
                    <Field label="列变量（分类）"><Select size="sm" className="w-48" value={params.col} options={varOptions(groupable)} onValueChange={(v) => set1("col", v)} /></Field>
                  </div>
                )}
                {"method" in meta.params && (
                  <div className="flex flex-wrap items-center gap-4 text-sm">
                    <label className="flex items-center gap-2"><input type="radio" checked={params.method === "pearson"} onChange={() => set1("method", "pearson")} />Pearson（连续、近似正态）</label>
                    <label className="flex items-center gap-2"><input type="radio" checked={params.method === "spearman"} onChange={() => set1("method", "spearman")} />Spearman（定序或非正态）</label>
                  </div>
                )}
                {"dependent" in meta.params && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-end gap-3">
                      <Field label={analysis === "logistic" ? "因变量（二分类）" : "因变量"}>
                        <Select size="sm" className="w-52" value={params.dependent} options={varOptions(analysis === "logistic" ? binary : numeric)} onValueChange={(v) => setParams((p) => ({ ...p, dependent: v, event: "" }))} />
                      </Field>
                      {analysis === "logistic" && params.dependent && (
                        <Field label="记为「发生」的取值">
                          <Select size="sm" className="w-40" value={params.event} options={[{ value: "", label: "默认取后一个" }, ...(variables.find((v) => v.name === params.dependent)?.levels ?? []).map((l) => ({ value: l, label: l }))]} onValueChange={(v) => set1("event", v)} />
                        </Field>
                      )}
                    </div>
                    <Chips label={"independents2" in meta.params ? "自变量（第一层，可多选）" : "自变量（可多选）"} list={numeric.filter((v) => v.name !== params.dependent)} selected={params.independents} onToggle={(n) => toggle("independents", n)} setAll={(names) => setParams((p) => ({ ...p, independents: names }))} />
                    {"independents2" in meta.params && (
                      <Chips
                        label="第二层自变量（可选：选了就做分层回归，看加进来后 R 方多了多少）"
                        list={numeric.filter((v) => v.name !== params.dependent && !params.independents.includes(v.name))}
                        selected={params.independents2}
                        onToggle={(n) => toggle("independents2", n)}
                        setAll={(names) => setParams((p) => ({ ...p, independents2: names }))}
                      />
                    )}
                  </div>
                )}
                {"x" in meta.params && (
                  <div className="flex flex-wrap items-end gap-3">
                    <Field label="自变量 X"><Select size="sm" className="w-44" value={params.x} options={varOptions(numeric)} onValueChange={(v) => set1("x", v)} /></Field>
                    {"m" in meta.params && <Field label="中介变量 M"><Select size="sm" className="w-44" value={params.m} options={varOptions(numeric)} onValueChange={(v) => set1("m", v)} /></Field>}
                    {"z" in meta.params && <Field label="调节变量 W"><Select size="sm" className="w-44" value={params.z} options={varOptions(numeric)} onValueChange={(v) => set1("z", v)} /></Field>}
                    <Field label="因变量 Y"><Select size="sm" className="w-44" value={params.y} options={varOptions(numeric)} onValueChange={(v) => set1("y", v)} /></Field>
                    {"boot" in meta.params && <Field label="Bootstrap 抽样次数（PROCESS 缺省 5000）"><Input className="h-8 w-28 text-sm" type="number" min={1000} max={10000} step={1000} value={params.boot} onChange={(e) => set1("boot", e.target.value)} /></Field>}
                  </div>
                )}
                {"n_factors" in meta.params && (
                  <Field label="因子个数（留空按特征根>1 自动定）"><Input className="h-8 w-28 text-sm" type="number" min={1} max={10} value={params.n_factors} onChange={(e) => set1("n_factors", e.target.value)} /></Field>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <Button loading={run.isPending} onClick={() => run.mutate()}>运行分析<PayTag product="stats" /></Button>
                  {run.isError && <span className="text-sm text-destructive">{(run.error as Error).message}</span>}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {set && set.results.length > 0 && (
        <Card className="gap-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><StepNumber n={4} />分析结果</CardTitle>
            <CardDescription>每张表都能复制进 Word / WPS。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              <Segmented<View>
                ariaLabel="表格看哪一套"
                value={view}
                onChange={setView}
                options={[{ value: "spss", label: "SPSS 输出" }, { value: "paper", label: "论文三线表" }]}
              />
              <span className="text-xs text-muted-foreground">{view === "spss" ? "和 SPSS 里的表一一对应。" : "可直接放进正文。"}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" loading={downloads.busy("export.xlsx")} onClick={() => download("export.xlsx", "统计分析结果.xlsx")}>下载 Excel（SPSS 输出 + 三线表 + 解读）</Button>
              <Button size="sm" variant="outline" loading={downloads.busy("export.sps")} onClick={() => download("export.sps", "SPSS语法.sps")}>下载 SPSS 语法（.sps）</Button>
              <Button size="sm" variant="outline" loading={downloads.busy("export-data")} onClick={() => download("export-data", set.sav_available ? "数据.sav" : "数据.csv")}>
                {set.sav_available ? "下载 SPSS 数据文件（.sav）" : "下载数据（CSV，SPSS 可直接打开）"}
              </Button>
            </div>
            {[...set.results].reverse().map((res, idx) => (
              <ResultCard key={res.id} setId={set.set_id} index={set.results.length - idx} result={res} view={view} onDelete={() => removeResult.mutate(res.id)} labelOf={labelOf} />
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function cleanParams(analysis: string, p: Params): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (p.variables.length) out.variables = p.variables;
  if (p.group) out.group = p.group;
  if (p.levels.filter(Boolean).length === 2) out.levels = p.levels;
  if (p.dependent) out.dependent = p.dependent;
  if (p.independents.length) out.independents = p.independents;
  if (p.items.length) out.items = p.items;
  for (const key of ["x", "m", "y", "z", "row", "col", "event"] as const) if (p[key]) out[key] = p[key];
  if (analysis === "correlation") out.method = p.method;
  if (p.nonparametric) out.nonparametric = true;
  if (analysis === "paired_ttest") out.pairs = p.pairs.filter((pr) => pr[0] && pr[1]);
  if (analysis === "efa" && p.n_factors) out.n_factors = Number(p.n_factors);
  if (analysis === "mediation" && p.boot) out.boot = Number(p.boot);
  if (analysis === "anova") out.posthoc = p.posthoc;
  if (analysis === "one_sample_ttest") out.test_value = p.test_value === "" ? 0 : Number(p.test_value);
  if (analysis === "regression" && p.independents2.length) out.independents2 = p.independents2.filter((n) => !p.independents.includes(n));
  return out;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function Chips({ label, list, selected, onToggle, setAll }: {
  label: string; list: Variable[]; selected: string[]; onToggle: (name: string) => void; setAll: (names: string[]) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-3">
        <Label className="text-xs text-muted-foreground">{label}</Label>
        {list.length > 1 && (
          <button type="button" className="text-xs text-muted-foreground underline underline-offset-4" onClick={() => setAll(selected.length === list.length ? [] : list.map((v) => v.name))}>
            {selected.length === list.length ? "全不选" : "全选"}
          </button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="text-xs text-muted-foreground">变量表里没有可用的变量，请回到第 ② 步改类型。</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {list.map((v) => (
            <button
              key={v.name}
              type="button"
              // 选中是一抹灰 + 正文色（全站的胶囊样子，lib/segmented.ts chipClass）；以前是黑底白字的实心胶囊
              className={chipClass({ active: selected.includes(v.name), className: "min-h-7 px-2.5 text-xs" })}
              aria-pressed={selected.includes(v.name)}
              onClick={() => onToggle(v.name)}
              title={v.name}
            >
              {v.label || v.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ResultCard({ setId, index, result, view, onDelete, labelOf }: { setId: string; index: number; result: StatsResult; view: View; onDelete: () => void; labelOf: (name: string) => string }) {
  const chartDownload = useDownload();
  const [tab, setTab] = useState<"tables" | "charts" | "text" | "syntax">("tables");
  const charts = result.charts.filter((c) => c.rendered);
  void labelOf;
  // 以前跑的结果（2026-11-11 前）没有 SPSS 那一套：两种视图都给三线表
  const tables = view === "spss" && result.spss?.length ? result.spss : result.tables;
  return (
    // 结果卡里的每一项：上面一条细线分开，不再一项一个描边框（卡里套框，2026-10-14）
    <div className="space-y-3 border-t border-border/60 pt-5 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-body-lg font-semibold">{index}. {result.title}</h3>
        <span className="text-xs text-muted-foreground">n = {result.n}</span>
        <Segmented<"tables" | "charts" | "text" | "syntax">
          ariaLabel="看哪一部分"
          className="ml-auto"
          optionClassName="min-h-7 text-xs"
          value={tab}
          onChange={setTab}
          options={[
            { value: "tables", label: `表格 ${tables.length}` },
            { value: "text", label: "正文写法" },
            { value: "charts", label: `图 ${charts.length}` },
            { value: "syntax", label: "SPSS 语法" },
          ]}
        />
        <TextButton tone="danger" onClick={onDelete}>删除</TextButton>
      </div>
      {result.warnings.length > 0 && (
        <ul className="space-y-1 text-xs text-warning-foreground dark:text-warning">{result.warnings.map((w, i) => <li key={i}>⚠ {w}</li>)}</ul>
      )}
      {tab === "tables" && (
        <div className="space-y-5">
          {tables.map((tbl, i) => <ResultTableView key={`${view}-${tbl.id}-${i}`} table={tbl} spss={view === "spss" && !!result.spss?.length} />)}
        </div>
      )}
      {tab === "text" && (
        <div className="space-y-2">
          <p className="rounded-lg bg-muted/40 p-3 text-sm leading-relaxed">{result.narrative}</p>
          <button type="button" className="text-xs text-muted-foreground underline underline-offset-4" onClick={() => void copyText(result.narrative, "已复制解读文字")}>复制这段话</button>
        </div>
      )}
      {tab === "charts" && (
        charts.length === 0 ? <p className="text-xs text-muted-foreground">这项分析没有配图。</p> : (
          <div className="grid gap-4 md:grid-cols-2">
            {charts.map((chart) => (
              <figure key={chart.id} className="space-y-2 rounded-lg border bg-white p-3">
                <img src={`data:image/png;base64,${chart.png_base64}`} alt={chart.title} className="w-full" />
                <figcaption className="text-center text-xs text-muted-foreground">{chart.title}</figcaption>
                {/* 页面上的图是预览（垫网格）；下载向导出接口要原图：盖水印，或扣一次无水印导出 */}
                <TextButton
                  tone="default"
                  className="mx-auto flex text-xs underline"
                  loading={chartDownload.busy(chart.id)}
                  onClick={() => void chartDownload.run(chart.id, () => downloadFigure(`/tools/stats/${setId}/results/${result.id}/charts/${result.charts.indexOf(chart)}.png`, `${chart.title}.png`))}
                >
                  下载 PNG
                </TextButton>
              </figure>
            ))}
          </div>
        )
      )}
      {tab === "syntax" && (
        <div className="space-y-2">
          <pre className="overflow-x-auto rounded-lg bg-muted/40 p-3 text-xs leading-relaxed">{result.syntax}</pre>
          <button type="button" className="text-xs text-muted-foreground underline underline-offset-4" onClick={() => void copyText(result.syntax, "已复制 SPSS 语法，粘到 SPSS 语法窗口运行即可复算")}>复制语法</button>
        </div>
      )}
    </div>
  );
}

/** 一张结果表：表名一行（点表名折叠 / 展开，右边单独复制）；多层表头按 header 合并，行标签的 null 纵向合并；
 *  手机上表宽出屏就在自己的框里横向滚动。SPSS 视图数字右对齐、细分隔线（像结果查看器）；三线表视图居中、顶底粗线。 */
function ResultTableView({ table, spss }: { table: ResultTable; spss: boolean }) {
  const [open, setOpen] = useState(true);
  const heads = headerRows(table);
  const spans = rowSpans(table.rows);
  const stub = Math.max(1, table.stub ?? 1);
  const notes = table.footnotes?.length ? table.footnotes : table.note ? [table.note] : [];
  const copy = async () => {
    // 带三线表格式的富文本（合并表头、行标签合并都带上）+ 制表符文本一起放进剪贴板：贴进 Word / WPS 是排好的表，贴进 Excel 是分好列的格子
    await copyTable({ title: table.title, columns: table.columns, rows: table.rows, note: table.note, header: table.header, footnotes: table.footnotes, stub });
  };
  const depth = heads.length;
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <button type="button" className="flex min-w-0 items-center gap-1.5 text-left" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none", open && "rotate-90")} />
          <h4 className="truncate text-sm font-medium">{table.title}</h4>
        </button>
        <button type="button" className="ml-auto shrink-0 text-xs text-muted-foreground underline underline-offset-4" onClick={() => void copy()}>复制表格</button>
      </div>
      {open && (
        <>
          <div className="overflow-x-auto overscroll-x-contain">
            <table className={cn("w-full border-collapse text-body-sm tabular-nums", !spss && "text-center")}>
              <thead className={cn(spss ? "border-y border-border" : "border-t-2 border-foreground")}>
                {heads.map((cells, level) => (
                  <tr key={level}>
                    {cells.map((c, i) => {
                      const colspan = c.colspan ?? 1;
                      const rowspan = c.rowspan ?? 1;
                      const bottom = level + rowspan >= depth;
                      return (
                        <th
                          key={i}
                          colSpan={colspan > 1 ? colspan : undefined}
                          rowSpan={rowspan > 1 ? rowspan : undefined}
                          className={cn(
                            "whitespace-nowrap px-2 py-1.5 align-bottom font-medium",
                            spss ? "text-center text-muted-foreground" : "text-center",
                            bottom ? (spss ? "border-b border-border" : "border-b border-foreground") : colspan > 1 && "border-b border-border",
                          )}
                        >
                          {c.text}
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className={cn(spss ? "border-b border-border" : "border-b-2 border-foreground")}>
                {table.rows.map((row, ri) => (
                  <tr key={ri} className={cn(spss && "border-t border-border/50 first:border-t-0")}>
                    {row.map((cell, ci) => {
                      const span = spans[ri][ci];
                      if (span === 0) return null;
                      const isStub = ci < stub;
                      return (
                        <td
                          key={ci}
                          rowSpan={span > 1 ? span : undefined}
                          className={cn(
                            "whitespace-nowrap px-2 py-1",
                            isStub ? "text-left" : spss ? "text-right" : "text-center",
                            isStub && spss && "text-foreground/80",
                            span > 1 && "align-top",
                          )}
                        >
                          {cell}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {notes.length > 0 && (
            <div className="space-y-0.5 text-xs text-muted-foreground">{notes.map((n, i) => <p key={i}>{n}</p>)}</div>
          )}
        </>
      )}
    </section>
  );
}
