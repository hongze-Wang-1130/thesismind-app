import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";

import { api } from "@/lib/api";
import { downloadFigure } from "@/lib/download";
import { bjNowParts } from "@/lib/time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PayTag } from "@/features/billing/PayTag";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { LongWait, WaitLine } from "@/components/ui/long-wait";
import { copyTable } from "@/features/tools/clipboard";
import { patchParams } from "@/lib/searchParams";
import { Segmented } from "@/features/tools/ToolSegmented";
import { type ExportFile, downloadExport } from "@/features/tools/exportFile";

/* ── 企业数据工具 ─────────────────────────────────────────────────────────── */

type Company = {
  symbol: string;
  code: string;
  name: string;
  exchange: string;
  market: string;
  board?: string;
  latestPeriod?: string;
};
type AnchorField = { name: string; unit: string; period: string; source?: string; formula?: string };
type AnchorRow = Record<string, string>;
type DataTable = { columns: string[]; rows: (string | number | null)[][] };
/** 一份数据集。id 是服务端发给本人的令牌（有效期内、只认本人）；来源只给通俗名称和能打开看的官方页面。 */
type DatasetInfo = {
  id: string;
  kind: string;
  name: string;
  entityName?: string;
  periodStart: string;
  periodEnd: string;
  freq?: string;
  rowCount: number;
  fetchedAt: string | null;
  attribution: string;
  sourceName?: string;
  sourceUrl?: string;
  currency: string;
};
type CoverageItem = { kind: string; name: string; available: boolean; dataset: DatasetInfo | null; documents?: number };
type DocumentItem = {
  docId: string;
  reportYear: number;
  title: string;
  officialUrl: string;
  noticeDate: string;
  fileType?: string;
  fileName?: string;
};
const FILE_TYPE_LABEL: Record<string, string> = { pdf: "PDF", html: "年报原件", xlsx: "Excel" };
type CompanyReply = {
  ok: boolean;
  status: "ready" | "fetching" | "choose" | "failed";
  task_id?: string;
  message?: string;
  candidates?: Company[];
  fromLibrary?: boolean;
  entity?: { name: string; code: string; symbol: string; exchange: string };
  company?: Company | null;
  fields?: AnchorField[];
  rows?: AnchorRow[];
  sourceName?: string;
  sourceNote?: string;
  sourceUrl?: string;
  periods?: string[];
  currency?: string;
  fetchedAt?: string;
  yearFrom?: number;
  yearTo?: number;
  yearsAvailable?: number;
  notice?: string;
  table?: DataTable;
  datasets?: CoverageItem[];
  documents?: DocumentItem[];
};
/** total / succeeded / failed / warnings：一次取齐几项（kind=bundle）的汇总，和后台财报库的任务同字段 */
type TaskReply = CompanyReply & {
  meta?: Record<string, unknown>;
  total?: number;
  succeeded?: number;
  failed?: number;
  warnings?: string[];
};
type DatasetTable = DatasetInfo & DataTable & { adjustType?: string };

/** 一次取齐几项的任务有没取到的：写明“部分完成（x / y 项取到）”和哪几项没取到，别只当完成（以前子任务全失败也显示完成）。
 *  一项都没取到的服务端判失败、带原因，走 onFail。 */
function partialNotice(reply: TaskReply): string[] {
  if (!reply.total || !reply.failed) return [];
  return [`部分完成（${reply.succeeded ?? 0} / ${reply.total} 项取到）`, ...(reply.warnings ?? [])];
}

/** 现在应该已经披露的最新完整年度：7 月起是去年，上半年只算前年（和服务端一致，按北京日期） */
function latestFiscalYear(): number {
  const now = bjNowParts();
  return now.month >= 7 ? now.year - 1 : now.year - 2;
}
/** 可以选的最新年度：上一个自然年，1 月起就能选（2026-11-28 用户：“如果 26 年的财报数据出来要用户怎么选到”——以前要等到
 *  7 月才出现在下拉里）。还在披露期（上半年）的那一年标“披露中”，选了没有的服务端会如实说。默认范围仍止于“应已披露”的年度。 */
function selectableLatestYear(): number {
  return bjNowParts().year - 1;
}
const COMPANY_YEAR_CHOICES = Array.from({ length: 10 }, (_, i) => selectableLatestYear() - i);
const companyYearLabel = (y: number) => (y > latestFiscalYear() ? `${y} 年（披露中）` : `${y} 年`);
const COMPANY_TABS: { id: string; label: string }[] = [
  { id: "statements", label: "财务数据" },
  { id: "datasets", label: "更多数据" },
  { id: "documents", label: "年报" },
  { id: "market", label: "宏观与市场" },
];

/** 表格：横向可滚，卡片不溢出；数字列右对齐。 */
function DataTableView({ table, caption }: { table: DataTable; caption?: string }) {
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm [&_tbody_tr]:border-t [&_td]:px-3 [&_td]:py-1.5 [&_td]:align-top [&_th]:whitespace-nowrap [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-medium [&_thead]:bg-secondary [&_thead]:text-xs [&_thead]:text-muted-foreground">
          <thead>
            <tr>
              {table.columns.map((column, index) => (
                <th key={`${column}-${index}`}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className={cellIndex === 0 ? "whitespace-nowrap font-medium" : "whitespace-nowrap tabular-nums"}>
                    {cell === null || cell === undefined ? "" : String(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {caption && <p className="text-xs text-muted-foreground" data-no-convert>{caption}</p>}
    </div>
  );
}

/** 年报原件下载：和出图下载同一套（lib/download）——错误读服务端那句话（年报代理下载失败现在回 424 带 code 和一句话，
 *  以前这里只认字符串，只能显示“下载失败（状态码）”）、401 带着令牌交给登录过期处理。 */
async function downloadProtectedFile(path: string, fallbackName: string) {
  await downloadFigure(path, fallbackName);
}

/** 最多轮这么久：比服务端的取数超时（finance_datasets.TASK_TIMEOUT_SECONDS = 180 秒）略长——服务端到点会把任务判失败、
 *  退回次数和钱，页面这边到点也停下说清楚。以前一直轮，后台任务卡住页面就一直转（对账 P0-7）。 */
const TASK_POLL_LIMIT_MS = 200 * 1000;

/** 轮询一个后台任务：2 秒一次，组件卸载、任务结束或等太久就停。 */
function useTaskPolling(taskId: string, onDone: (reply: TaskReply) => void, onFail: (message: string) => void) {
  const handlers = useRef({ onDone, onFail });
  handlers.current = { onDone, onFail };
  useEffect(() => {
    if (!taskId) return;
    let stopped = false;
    let timer = 0;
    const started = Date.now();
    const stop = () => {
      stopped = true;
      window.clearInterval(timer);
    };
    const tick = async () => {
      if (stopped) return;
      if (Date.now() - started > TASK_POLL_LIMIT_MS) {
        stop();
        handlers.current.onFail("取数超时了，请稍后再查一次（这一次不算次数、不收费）");
        return;
      }
      try {
        const reply = await api.get<TaskReply>(`/tools/company-data/status?task_id=${encodeURIComponent(taskId)}`);
        if (stopped) return;
        if (reply.status === "ready") {
          stop();
          handlers.current.onDone(reply);
        } else if (reply.status === "failed") {
          stop();
          handlers.current.onFail(reply.message || "取数失败");
        }
      } catch (error) {
        if (stopped) return;
        stop();
        handlers.current.onFail((error as Error).message);
      }
    };
    void tick();
    timer = window.setInterval(tick, 2000);
    return stop;
  }, [taskId]);
}

export function CompanyDataTool() {
  const [query, setQuery] = useState("");
  const [yearFrom, setYearFrom] = useState<number>(latestFiscalYear() - 4);
  const [yearTo, setYearTo] = useState<number>(latestFiscalYear());
  const [focused, setFocused] = useState(false);
  const [result, setResult] = useState<CompanyReply | null>(null);
  const [candidates, setCandidates] = useState<Company[]>([]);
  const [taskId, setTaskId] = useState("");
  const [error, setError] = useState("");
  // 正在下载的那份年报（2026-11-28 用户：“下载年报数据点了一点反馈也没有……有用户反馈以为卡了”）：没有本机副本时要先去
  // 交易所网站代理取回，几 MB 到几十 MB，常要十几秒到半分钟
  const [downloadingDoc, setDownloadingDoc] = useState("");
  const [tab, setTab] = useState(COMPANY_TABS[0].id);
  const [datasetTable, setDatasetTable] = useState<DatasetTable | null>(null);
  const [datasetTaskId, setDatasetTaskId] = useState("");
  const [datasetTaskKind, setDatasetTaskKind] = useState("");
  const [datasetNotice, setDatasetNotice] = useState<string[]>([]);

  // 查到的公司和年份在地址里（?company=&from=&to=，还在取数时是 ?task=）：刷新、后退都回到这一家（2026-10-29 体检 B9）。
  // 取回只认查过（计过次）、24 小时内的公司，不再计次；过了时间请重新查
  const [params, setParams] = useSearchParams();
  const companyParam = params.get("company") || "";
  const taskParam = params.get("task") || "";
  const fromParam = Number(params.get("from")) || 0;
  const toParam = Number(params.get("to")) || 0;
  const shownKey = useRef("");
  const companyKey = companyParam ? `${companyParam}:${fromParam}:${toParam}` : "";
  const [restoreNote, setRestoreNote] = useState("");
  const restore = useQuery({
    queryKey: ["company-data-result", companyKey],
    queryFn: () => api.get<CompanyReply>(`/tools/company-data/result?${new URLSearchParams({
      symbol: companyParam, ...(fromParam ? { year_from: String(fromParam) } : {}), ...(toParam ? { year_to: String(toParam) } : {}),
    }).toString()}`),
    enabled: Boolean(companyKey) && !taskParam && shownKey.current !== companyKey,
    staleTime: Infinity,
  });
  useEffect(() => {
    if (fromParam) setYearFrom(fromParam);
    if (toParam) setYearTo(toParam);
    if (taskParam && shownKey.current !== `task:${taskParam}`) {
      // 刷新时还在取数：接着问这一个任务
      shownKey.current = `task:${taskParam}`;
      setResult(null);
      setTaskId(taskParam);
      return;
    }
    if (!taskParam && !companyParam && shownKey.current) {
      // 后退到没有公司的地址：回到这个工具的最初状态
      shownKey.current = "";
      setResult(null);
      setTaskId("");
      setCandidates([]);
      setDatasetTable(null);
      setDatasetNotice([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只认地址变化
  }, [taskParam, companyParam, fromParam, toParam]);
  useEffect(() => {
    const reply = restore.data;
    if (!reply || shownKey.current === companyKey || !companyKey) return;
    shownKey.current = companyKey;
    setResult(reply);
    setQuery(reply.entity?.name || reply.company?.name || companyParam);
    setTab(COMPANY_TABS[0].id);
    setRestoreNote("");
  }, [restore.data, companyKey, companyParam]);
  useEffect(() => {
    if (!restore.isError || !companyKey) return;
    setQuery(companyParam);
    setRestoreNote("这家公司查过已经超过 24 小时，再点一次「查询」就能看到");
    patchParams(setParams, { company: "", from: "", to: "" }, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在取回失败时
  }, [restore.isError]);
  // 一家公司出了数：地址换成这一家（新查的另起一页；取数任务做完的换掉“取数中”那一页）
  const showCompany = (reply: CompanyReply, replace: boolean) => {
    const code = reply.entity?.symbol || reply.company?.symbol || "";
    if (!code) return;
    const from = String(reply.yearFrom ?? yearFrom);
    const to = String(reply.yearTo ?? yearTo);
    shownKey.current = `${code}:${from}:${to}`;
    setRestoreNote("");
    patchParams(setParams, { company: code, from, to, task: "" }, replace);
  };

  const suggestions = useQuery({
    queryKey: ["company-data-suggest", query.trim()],
    queryFn: () => api.get<{ items: Company[] }>(`/tools/company-data/suggest?q=${encodeURIComponent(query.trim())}`),
    enabled: focused && query.trim().length >= 2,
    staleTime: 60 * 1000,
  });
  const symbol = result?.entity?.symbol || result?.company?.symbol || "";

  const search = useMutation({
    mutationFn: (picked?: Company) =>
      api.post<CompanyReply>("/tools/company-data", { query: query.trim(), year_from: yearFrom, year_to: yearTo, symbol: picked?.symbol || "" }),
    onMutate: () => {
      setError("");
      setCandidates([]);
      setTaskId("");
      setDatasetTable(null);
      setDatasetNotice([]);
    },
    onSuccess: (reply) => {
      if (reply.status === "choose") {
        setCandidates(reply.candidates ?? []);
        return;
      }
      if (reply.status === "fetching" && reply.task_id) {
        setResult(null);
        setTaskId(reply.task_id);
        shownKey.current = `task:${reply.task_id}`;
        setRestoreNote("");
        patchParams(setParams, { task: reply.task_id, company: "", from: String(yearFrom), to: String(yearTo) });
        return;
      }
      setResult(reply);
      setTab(COMPANY_TABS[0].id);
      showCompany(reply, false);
    },
    onError: (caught) => setError((caught as Error).message),
  });

  useTaskPolling(
    taskId,
    (reply) => {
      setTaskId("");
      setResult(reply);
      setTab(COMPANY_TABS[0].id);
      showCompany(reply, true);
    },
    (message) => {
      setTaskId("");
      setError(message);
      shownKey.current = "";
      patchParams(setParams, { task: "" }, true);
    },
  );

  const coverage = useQuery({
    queryKey: ["company-data-coverage", symbol],
    queryFn: () => api.get<{ items: CoverageItem[] }>(`/tools/company-data/datasets?symbol=${encodeURIComponent(symbol)}`),
    enabled: Boolean(symbol) && tab === "datasets" && result?.status === "ready",
    initialData: result?.datasets ? { items: result.datasets } : undefined,
  });
  const documents = useQuery({
    queryKey: ["company-data-documents", symbol],
    queryFn: () => api.get<{ items: DocumentItem[] }>(`/tools/company-data/documents?symbol=${encodeURIComponent(symbol)}`),
    enabled: Boolean(symbol) && tab === "documents" && result?.status === "ready",
    initialData: result?.documents ? { items: result.documents } : undefined,
  });
  const market = useQuery({
    queryKey: ["company-data-market"],
    queryFn: () => api.get<{ items: DatasetInfo[] }>("/tools/company-data/market"),
    enabled: (result?.status === "ready" ? tab : "market") === "market",
    staleTime: 5 * 60 * 1000,
  });

  // 数据集编号是服务端发给本人的令牌（有效期内）；过期或数据已更新时服务端回一句“请重新查询”，照常摆出来
  const openDataset = useMutation({
    mutationFn: (id: string) => api.get<DatasetTable>(`/tools/company-data/datasets/${encodeURIComponent(id)}`),
    onSuccess: (table) => setDatasetTable(table),
    onError: (caught) => setError((caught as Error).message),
  });
  const fetchDataset = useMutation({
    mutationFn: (kind: string) =>
      api.post<{ task_id: string }>(
        kind === "annual-report-document" ? "/tools/company-data/documents/fetch" : "/tools/company-data/datasets/fetch",
        { symbol, kind },
      ),
    onMutate: (kind) => {
      setError("");
      setDatasetNotice([]);
      setDatasetTaskKind(kind);
    },
    onSuccess: (reply) => setDatasetTaskId(reply.task_id),
    onError: (caught) => {
      setDatasetTaskKind("");
      setError((caught as Error).message);
    },
  });
  useTaskPolling(
    datasetTaskId,
    (reply) => {
      setDatasetTaskId("");
      setDatasetTaskKind("");
      setDatasetNotice(partialNotice(reply));
      void coverage.refetch();
      void documents.refetch();
    },
    (message) => {
      setDatasetTaskId("");
      setDatasetTaskKind("");
      setError(message);
    },
  );

  const exportTable = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.post<{ export: ExportFile }>("/tools/company-data/export", payload),
    onSuccess: (reply) => downloadExport(reply.export),
    onError: (caught) => setError((caught as Error).message),
  });

  const busy = search.isPending || Boolean(taskId);
  const anchorTable = result?.table;
  const entity = result?.entity;
  // 没查公司时只剩「宏观与市场」这一页：宏观、指数、利率不挂在任何一家公司下面
  const tabs = result?.status === "ready" ? COMPANY_TABS : COMPANY_TABS.filter((item) => item.id === "market");
  const activeTab = tabs.some((item) => item.id === tab) ? tab : tabs[0].id;

  return (
    // 卡片里不再写“企业数据”（页面标题就是它）
    <Card className="gap-4">
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="company-query">公司名称或证券代码</Label>
          <div className="relative">
            <Input
              id="company-query"
              value={query}
              placeholder="例如：贵州茅台、600519、00700.HK、AAPL.US"
              autoComplete="off"
              onFocus={() => setFocused(true)}
              onBlur={() => window.setTimeout(() => setFocused(false), 150)}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && query.trim() && !busy) search.mutate(undefined);
              }}
            />
            {focused && (suggestions.data?.items?.length ?? 0) > 0 && (
              <ul className="glass-panel absolute z-20 mt-1 w-full overflow-hidden rounded-lg border text-sm shadow-lg">
                {suggestions.data!.items.map((item) => (
                  <li key={item.symbol}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-accent/60"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setQuery(item.name);
                        setFocused(false);
                        search.mutate(item);
                      }}
                    >
                      <span className="font-medium">{item.name}</span>
                      <span className="text-xs text-muted-foreground" data-no-convert>{item.symbol}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-2">
            <Label>年份</Label>
            {/* 起止年各一个下拉：只要一年就把两头选成同一年 */}
            <div className="flex items-center gap-2">
              <Select
                value={String(yearFrom)}
                onValueChange={(value) => { const y = Number(value); setYearFrom(y); if (y > yearTo) setYearTo(y); }}
                options={COMPANY_YEAR_CHOICES.map((y) => ({ value: String(y), label: companyYearLabel(y) }))}
              />
              <span className="text-sm text-muted-foreground">至</span>
              <Select
                value={String(yearTo)}
                onValueChange={(value) => { const y = Number(value); setYearTo(y); if (y < yearFrom) setYearFrom(y); }}
                options={COMPANY_YEAR_CHOICES.map((y) => ({ value: String(y), label: companyYearLabel(y) }))}
              />
            </div>
          </div>
          <Button loading={busy} disabled={!query.trim()} onClick={() => search.mutate(undefined)}>
            查询
            <PayTag product="company-data" />
          </Button>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}
        {restoreNote && !busy && <p className="text-sm text-muted-foreground" role="status">{restoreNote}</p>}
        {restore.isFetching && !result && <WaitLine active label="正在取回上次查的数据" />}
        {/* 取数在服务器上跑（轮询任务）：等待只说在做什么，不报已用几秒、一般要多久（10-15） */}
        {taskId && (
          <LongWait art="chart" title="正在核对并取数" detail="先认公司，再取数据。" />
        )}

        {candidates.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm">请选一家：</p>
            <div className="flex flex-wrap gap-2">
              {candidates.map((item) => (
                <Button key={item.symbol} size="sm" variant="outline" onClick={() => search.mutate(item)}>
                  {item.name}
                  <span className="ml-1 text-xs text-muted-foreground" data-no-convert>{item.symbol}</span>
                </Button>
              ))}
            </div>
          </div>
        )}

        {result && result.status === "ready" && entity && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/50 px-4 py-3">
              <span className="text-base font-semibold">{entity.name}</span>
              <Badge variant="outline" data-no-convert>{entity.symbol}</Badge>
              {entity.exchange && <Badge variant="muted" data-no-convert>{entity.exchange}</Badge>}
              {result.currency && <Badge variant="muted" data-no-convert>{result.currency}</Badge>}
              {result.notice && <span className="order-last w-full text-xs text-muted-foreground">{result.notice}</span>}
              {result.periods && result.periods.length > 0 && (
                <Badge variant="secondary" data-no-convert>{`${result.periods[0]}—${result.periods[result.periods.length - 1]}`}</Badge>
              )}
              {result.sourceUrl && (
                <a href={result.sourceUrl} target="_blank" rel="noreferrer" className="ml-auto text-sm underline underline-offset-4">
                  原文
                </a>
              )}
          </div>
        )}

        {/* 只有一页（还没查公司，只剩「宏观与市场」）时不摆一个只有一格的切换，写成一行小标题（2026-10-14） */}
        {tabs.length > 1 ? (
          <Segmented value={activeTab} options={tabs.map((item) => ({ value: item.id, label: item.label }))} onChange={setTab} ariaLabel="数据分类" />
        ) : (
          <p className="pt-1 text-body-sm font-medium text-muted-foreground">{tabs[0].label}</p>
        )}

        {result && result.status === "ready" && entity && (
          <div className="space-y-4">
            {activeTab === "statements" && anchorTable && (
              <div className="space-y-3">
                <DataTableView table={anchorTable} caption={result.sourceNote} />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => copyTable(anchorTable)}>
                    复制表格
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    loading={exportTable.isPending}
                    onClick={() => exportTable.mutate({ entity, fields: result.fields, rows: result.rows })}
                  >
                    下载 CSV
                  </Button>
                </div>
              </div>
            )}

            {activeTab === "datasets" && (
              <div className="space-y-3">
                {datasetNotice.length > 0 && (
                  <div className="space-y-0.5 rounded-lg border px-3 py-2 text-sm" role="status">
                    <p className="font-medium">{datasetNotice[0]}</p>
                    {datasetNotice.slice(1).map((line) => (
                      <p key={line} className="text-xs text-muted-foreground">{line}</p>
                    ))}
                  </div>
                )}
                <div className="grid gap-2 sm:grid-cols-2">
                  {(coverage.data?.items ?? []).filter((item) => item.kind !== "annual-report-document").map((item) => (
                    <div key={item.kind} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{item.name}</p>
                        {item.dataset && (
                          <p className="truncate text-xs text-muted-foreground" data-no-convert>
                            {item.dataset.periodStart && item.dataset.periodEnd ? `${item.dataset.periodStart} — ${item.dataset.periodEnd}` : ""}
                            {item.dataset.rowCount ? ` · ${item.dataset.rowCount}` : ""}
                          </p>
                        )}
                      </div>
                      {item.available && item.dataset ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={openDataset.isPending && openDataset.variables === item.dataset.id}
                          disabled={openDataset.isPending}
                          onClick={() => openDataset.mutate(item.dataset!.id)}
                        >
                          查看
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          loading={datasetTaskKind === item.kind}
                          disabled={Boolean(datasetTaskId)}
                          onClick={() => fetchDataset.mutate(item.kind)}
                        >
                          取数
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
                {datasetTable && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="mr-auto text-sm font-medium">
                        {datasetTable.name}
                        {datasetTable.adjustType && datasetTable.adjustType !== "none" && (
                          <span className="ml-2 text-xs text-muted-foreground">{datasetTable.adjustType === "hfq" ? "后复权" : "前复权"}</span>
                        )}
                      </p>
                      <Button size="sm" variant="outline" onClick={() => copyTable(datasetTable)}>
                        复制表格
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        loading={exportTable.isPending}
                        onClick={() =>
                          exportTable.mutate({
                            columns: datasetTable.columns,
                            rows: datasetTable.rows,
                            filename: `${entity.name}-${datasetTable.name}`,
                          })
                        }
                      >
                        下载 CSV
                      </Button>
                    </div>
                    <DataTableView table={datasetTable} caption={datasetTable.attribution} />
                  </div>
                )}
              </div>
            )}

            {activeTab === "documents" && (
              <div className="space-y-3">
                {(documents.data?.items ?? []).length === 0 ? (
                  <Button size="sm" loading={datasetTaskKind === "annual-report-document"} disabled={Boolean(datasetTaskId)} onClick={() => fetchDataset.mutate("annual-report-document")}>
                    取年报
                  </Button>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {(documents.data?.items ?? []).map((item) => (
                      <li key={item.docId} className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2">
                        <Badge variant="outline" data-no-convert>{item.reportYear}</Badge>
                        <span className="mr-auto min-w-0 flex-1 truncate">{item.title}</span>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={downloadingDoc === item.docId}
                          disabled={Boolean(downloadingDoc)}
                          onClick={() => {
                            setDownloadingDoc(item.docId);
                            setError("");
                            downloadProtectedFile(
                              `/api/v1/tools/company-data/documents/${item.docId}/file`,
                              item.fileName || `${entity.name}-${item.reportYear}.pdf`,
                            )
                              .catch((caught) => setError((caught as Error).message))
                              .finally(() => setDownloadingDoc(""));
                          }}
                        >
                          {`下载 ${FILE_TYPE_LABEL[item.fileType ?? "pdf"] ?? "文件"}`}
                        </Button>
                        {downloadingDoc === item.docId && (
                          <span className="basis-full text-xs text-muted-foreground" role="status">
                            正在从交易所取回年报原件，文件较大，请别关页面，取回后会自动保存。
                          </span>
                        )}
                        {item.officialUrl && (
                          <a href={item.officialUrl} target="_blank" rel="noreferrer" className="text-xs underline underline-offset-4">
                            官方原文
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

          </div>
        )}

        {activeTab === "market" && (
              <div className="space-y-3">
                {market.isLoading && <Skeleton className="h-20 rounded-lg" />}
                {/* 一组浅底列表、行间细线，整行点得开（2026-10-14 以前是卡片里两列描边小框，每个框一个灰按钮） */}
                {(market.data?.items ?? []).length > 0 && (
                  <ul className="divide-y divide-border/60 overflow-hidden rounded-xl bg-muted/40">
                    {(market.data?.items ?? []).map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          disabled={openDataset.isPending}
                          onClick={() => openDataset.mutate(item.id)}
                          className="group flex w-full items-center gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-accent/50 disabled:opacity-60"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{item.entityName || item.name}</span>
                            <span className="block truncate text-xs text-muted-foreground" data-no-convert>
                              {item.periodStart && item.periodEnd ? `${item.periodStart} — ${item.periodEnd}` : ""}
                            </span>
                          </span>
                          {openDataset.isPending && openDataset.variables === item.id ? (
                            <Spinner size="sm" className="shrink-0 text-muted-foreground" />
                          ) : (
                            <span className="shrink-0 text-body-sm text-muted-foreground group-hover:text-foreground">查看</span>
                          )}
                          <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {datasetTable && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="mr-auto text-sm font-medium">{datasetTable.entityName || datasetTable.name}</p>
                      <Button size="sm" variant="outline" onClick={() => copyTable(datasetTable)}>
                        复制表格
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        loading={exportTable.isPending}
                        onClick={() => exportTable.mutate({ columns: datasetTable.columns, rows: datasetTable.rows, filename: datasetTable.entityName || datasetTable.name })}
                      >
                        下载 CSV
                      </Button>
                    </div>
                    <DataTableView table={datasetTable} caption={datasetTable.attribution} />
                  </div>
                )}
              </div>
        )}
      </CardContent>
    </Card>
  );
}
