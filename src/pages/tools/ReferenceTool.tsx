import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { Download, Search } from "lucide-react";

import { ApiError, api } from "@/lib/api";
import { useFieldExample } from "@/lib/examples";
import { Button } from "@/components/ui/button";
import { PayTag } from "@/features/billing/PayTag";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { SubmitRow } from "@/components/ui/submit-row";
import { toast } from "@/components/ui/toast";
import { Thinking } from "@/components/ui/thinking";
import { LoadingRegion } from "@/components/ui/data-state";
import { WaitLine } from "@/components/ui/long-wait";
import { copyText } from "@/features/tools/clipboard";
import { ReferenceList } from "@/features/tools/ReferenceList";
import { MoreMenu } from "@/components/ui/more-menu";
import { patchParams } from "@/lib/searchParams";
import { DampedSlider } from "@/components/ui/damped-slider";
import { type ExportFile, downloadExport } from "@/features/tools/exportFile";

/* ── 找文献工具 ─────────────────────────────────────────────────────────────── */

type RefLanguage = "zh" | "en";
/** 发表年限：1～15 年，0 表示不限 */
type RefYears = number;
type RefStyle = { id: string; label: string; kind: "text" | "export" };

/** 一条真实文献的结构化记录。切换引用格式时把它原样交回给格式接口重排，不重新检索。
 *  id 是不透明编号（「换一批」时交回去排除）；服务端不再给来源渠道和平台链接，只有电子资源（EB）带著录要写的网址。 */
type ReferenceDetail = {
  id: string;
  title: string;
  authors: string[];
  year: string | number;
  source: string;
  volume: string;
  issue: string;
  pages: string;
  doi: string;
  url?: string;
  language: RefLanguage;
  kind: string;
  citation: string;
};

type ReferenceReply = {
  ok: boolean;
  count: number;
  style: string;
  references: string[];
  reference_details: ReferenceDetail[];
  /** 选的是导出类格式（BibTeX / RIS）时带导出文件 */
  export?: ExportFile;
  /** 首批没凑够要的条数：先给已有的，拿 plan_token 隔几秒来问「补充」接口（路径沿用 /english/），补好了接在后面；
   *  补上的可能是中文也可能是英文，各条 language 照实。english_pending 是老字段名，与 pending 同值 */
  pending?: boolean;
  english_pending?: boolean;
  plan_token?: string;
  /** 各语种要几条 / 这一批中文几条、英文几条 */
  requested?: Partial<Record<RefLanguage, number>>;
  /** 这一次记进了生成记录：页面放进地址 ?run=，刷新后按它取回 */
  result_id?: string;
  language_counts?: Partial<Record<RefLanguage, number>>;
};

/** 「补充」接口的回包：pending 时几秒后再问；补完 count 可能为 0，编号接着原来那一批往下排 */
type EnglishSupplementReply = {
  ok: boolean;
  pending: boolean;
  retry_after?: number;
  count?: number;
  style?: string;
  references?: string[];
  reference_details?: ReferenceDetail[];
};

// 补充最多等多久（从检索回来算起；服务端后台补齐最多 40 秒，reference_tool_routes._FILL_BUDGET_SECONDS）；
// 问的间隔听接口的 retry_after，不短于 2 秒
const ENGLISH_WAIT_MS = 50_000;
const ENGLISH_NOT_READY = "还没补上，可以稍后点「换一批」再找";
type FormatReply = { references?: string[]; export?: ExportFile };
/** 生成记录里的一条（GET /tools/history/{编号}）：工具页刷新后按地址里的编号把这一次摆回来 */
type HistoryRecord<I, O> = { id: string; tool: string; created_at: string; input: I; output: O };
type ReferenceRunInput = { query?: string; chinese_share?: number; years?: number; style?: string };

// 格式列表接口没回来之前先给国标兜底，客户不用等着才能点检索。
// id 要和后端 styles 接口里的一致，联调时对一下。
const FALLBACK_STYLES: RefStyle[] = [{ id: "gbt7714-2015", label: "GB/T 7714-2015", kind: "text" }];


// 滑杆刻度：1～15 年，最右一格是“不限”（值 0）
const YEAR_STOPS: RefYears[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 0];
const yearLabel = (value: RefYears) => (value === 0 ? "不限" : `近 ${value} 年`);

function YearSlider({ value, onChange }: { value: RefYears; onChange: (value: RefYears) => void }) {
  return (
    <DampedSlider
      count={YEAR_STOPS.length}
      index={Math.max(0, YEAR_STOPS.indexOf(value))}
      onIndex={(i) => onChange(YEAR_STOPS[i])}
      valueText={yearLabel(value)}
    >
      {value !== 0 && value <= 3 && <span className="block whitespace-nowrap">年限太近，能找到的文献会少。</span>}
    </DampedSlider>
  );
}

// 中文占比刻度：0%（全外文）～100%（全中文），每格 10%
const SHARE_STOPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

/** 中外文占比：越往左中文越多，越往右外文越多，中间对半；同时显示这一批各几篇。 */
function LanguageShareSlider({ share, onChange, batch }: { share: number; onChange: (share: number) => void; batch: number }) {
  const zh = share === 100 ? batch : share === 0 ? 0 : Math.max(1, Math.min(batch - 1, Math.round((batch * share) / 100)));
  const text = share === 100 ? `全部中文 · ${batch} 篇` : share === 0 ? `全部外文 · ${batch} 篇` : `中文 ${share}% · 外文 ${100 - share}%（${zh} 篇 / ${batch - zh} 篇）`;
  return (
    <DampedSlider
      count={SHARE_STOPS.length}
      index={SHARE_STOPS.length - 1 - SHARE_STOPS.indexOf(share)}
      onIndex={(i) => onChange(SHARE_STOPS[SHARE_STOPS.length - 1 - i])}
      valueText={text}
    >
      <span className="block whitespace-nowrap">左中文 · 右外文</span>
    </DampedSlider>
  );
}

// 每批固定 10 条：客户不必先猜要几条，不够就「换一批」，服务端排除已经给过的。
const BATCH_SIZE = 10;

export function ReferenceTool() {
  const [query, setQuery] = useState("");
  // 输入框以前没有占位字，空着一条框不知道该填题目还是关键词（11-08 走查）；例子各专业轮换
  const example = useFieldExample();
  // 中文占比（%）：100 只要中文，0 只要外文，其余两种都要、按比例分名额
  const [chineseShare, setChineseShare] = useState(100);
  const [years, setYears] = useState<RefYears>(5);
  // 已经给过的条目 id：「换一批」时交给服务端排除
  const [seen, setSeen] = useState<string[]>([]);
  // 检索时用的格式；结果区顶部还有一个格式选择，切换只重排不重检
  const [style, setStyle] = useState(FALLBACK_STYLES[0].id);
  const [resultStyle, setResultStyle] = useState(FALLBACK_STYLES[0].id);
  const [citations, setCitations] = useState<string[]>([]);
  const [exportFile, setExportFile] = useState<ExportFile | null>(null);
  // 结果列表（检索回来的 + 稍后补上的英文）；补上的那几条写「刚补上」
  const [details, setDetails] = useState<ReferenceDetail[]>([]);
  const [freshIds, setFreshIds] = useState<string[]>([]);
  // 英文检索词还在准备：拿令牌隔几秒问一次，最多等 ENGLISH_WAIT_MS
  const [pending, setPending] = useState<{ token: string; since: number } | null>(null);
  const [pendingNote, setPendingNote] = useState("");
  // 检索成功过一次：之后「换一批」被拒（今天的次数用完、太频繁……）时，手上这一批照样摆着，原因写在「换一批」旁边
  const [searched, setSearched] = useState(false);

  // 结果编号在地址里（?run=）：刷新、后退都能回到这一批（2026-10-29 体检 B9：以前一刷新就没了，再检索还要再算一次次数）。
  // shownRun 是现在摆着的那一次：刚检索出来的不用再去取
  const [params, setParams] = useSearchParams();
  const runId = params.get("run") || "";
  const shownRun = useRef("");
  const [runGone, setRunGone] = useState("");
  const restore = useQuery({
    queryKey: ["tool-run", "reference-search", runId],
    queryFn: () =>
      api.get<HistoryRecord<ReferenceRunInput, ReferenceReply>>(`/tools/history/${encodeURIComponent(runId)}?tool=reference-search`),
    enabled: Boolean(runId) && runId !== shownRun.current,
    staleTime: Infinity,
  });
  useEffect(() => {
    const record = restore.data;
    if (!record || record.id !== runId || shownRun.current === runId) return;
    shownRun.current = record.id;
    const input = record.input ?? {};
    const output = record.output ?? ({} as ReferenceReply);
    if (input.query) setQuery(input.query);
    if (typeof input.chinese_share === "number") setChineseShare(Math.round(input.chinese_share * 100));
    if (typeof input.years === "number") setYears(input.years as RefYears);
    if (input.style) setStyle(input.style);
    setResultStyle(output.style || input.style || FALLBACK_STYLES[0].id);
    setCitations(output.references ?? []);
    setExportFile(output.export ?? null);
    setDetails(output.reference_details ?? []);
    setSeen((output.reference_details ?? []).map((item) => item.id).filter(Boolean));
    setFreshIds([]);
    setPending(null);
    setPendingNote("");
    setSearched(true);
    setRunGone("");
  }, [restore.data, runId]);
  useEffect(() => {
    if (!restore.isError || !runId) return;
    setRunGone("上次的检索结果找不到了（可能删掉了或过了保留期），重新检索一下就行");
    patchParams(setParams, { run: "" }, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在取回失败时
  }, [restore.isError]);
  // 后退到没有编号的地址：回到这个工具的最初状态（结果收起来，填的条件留着）
  useEffect(() => {
    if (runId || !shownRun.current) return;
    shownRun.current = "";
    setCitations([]);
    setDetails([]);
    setExportFile(null);
    setFreshIds([]);
    setSeen([]);
    setPending(null);
    setPendingNote("");
    setSearched(false);
  }, [runId]);

  const stylesQuery = useQuery({
    queryKey: ["reference-styles"],
    queryFn: () => api.get<{ styles: RefStyle[] }>("/tools/references/styles"),
    staleTime: 10 * 60 * 1000,
  });
  const styles = stylesQuery.data?.styles?.length ? stylesQuery.data.styles : FALLBACK_STYLES;
  const styleOptions = styles.map((item) => ({
    value: item.id,
    label: item.kind === "export" ? `${item.label}（导出文件）` : item.label,
  }));
  const styleOf = (id: string) => styles.find((item) => item.id === id);

  const search = useMutation({
    mutationFn: (more: boolean) =>
      api.post<ReferenceReply>("/tools/references", {
        query: query.trim(),
        languages: chineseShare === 100 ? ["zh"] : chineseShare === 0 ? ["en"] : ["zh", "en"],
        chinese_share: chineseShare / 100,
        years,
        limit: BATCH_SIZE,
        style,
        exclude: more ? seen : [],
      }),
    onMutate: () => {
      // 新的一次检索：上一次还在等的英文不再补
      setPending(null);
      setPendingNote("");
    },
    onSuccess: (data, more) => {
      setSearched(true);
      setResultStyle(data.style || style);
      setCitations(data.references ?? []);
      // 检索时选的就是 BibTeX / RIS：文件跟着检索结果一起回来（对账 P1-20）
      setExportFile(data.export ?? null);
      setDetails(data.reference_details ?? []);
      setFreshIds([]);
      setPendingNote("");
      const waiting = Boolean((data.pending || data.english_pending) && data.plan_token);
      setPending(waiting && data.plan_token ? { token: data.plan_token, since: Date.now() } : null);
      const ids = (data.reference_details ?? []).map((item) => item.id).filter(Boolean);
      setSeen(more ? [...seen, ...ids] : ids);
      if (ids.length) toast.success(more ? `换了 ${ids.length} 条` : `检索到 ${ids.length} 条`);
      // 编号放进地址：新检索是新的一页（后退回到上一次），「换一批」换掉当前这一页
      setRunGone("");
      if (data.result_id) {
        shownRun.current = data.result_id;
        patchParams(setParams, { run: data.result_id }, more);
      } else if (runId) {
        // 这一次没记上（老服务端、记录写失败）：地址里不能还挂着上一次的编号，刷新会回到那一次
        shownRun.current = "";
        patchParams(setParams, { run: "" }, true);
      }
    },
  });

  const reformat = useMutation({
    mutationFn: ({ records, style: nextStyle }: { records: ReferenceDetail[]; style: string }) =>
      api.post<FormatReply>("/tools/references/format", { records, style: nextStyle }),
    onSuccess: (data, { style: nextStyle }) => {
      setResultStyle(nextStyle);
      if (data.export) {
        // 导出类格式给文件；列表继续显示上一次的文字著录，客户对照着看
        setExportFile(data.export);
      } else {
        setExportFile(null);
        setCitations(data.references ?? []);
      }
    },
  });

  // 「导出」：按整张表生成 BibTeX / RIS 文件直接下载，列表上的格式不动
  const exportAs = useMutation({
    mutationFn: (nextStyle: string) => api.post<FormatReply>("/tools/references/format", { records: details, style: nextStyle }),
    onSuccess: (data) => {
      if (data.export) downloadExport(data.export);
    },
  });

  // 没凑够的稍后补上：隔几秒拿令牌问一次，补到了接在列表后面（那几条的次要信息里写「刚补上」）；超时就提示可以点「换一批」。
  // 补充不另扣每日次数（和原检索算一次），令牌用一次就作废
  const latest = useRef({ details, resultStyle, styles });
  latest.current = { details, resultStyle, styles };
  useEffect(() => {
    if (!pending) return;
    let cancelled = false;
    let timer: number | undefined;
    const stop = (note: string) => {
      if (cancelled) return;
      setPending(null);
      setPendingNote(note);
    };
    const poll = async () => {
      if (cancelled) return;
      if (Date.now() - pending.since > ENGLISH_WAIT_MS) return stop(ENGLISH_NOT_READY);
      try {
        const reply = await api.get<EnglishSupplementReply>(`/tools/references/english/${encodeURIComponent(pending.token)}`);
        if (cancelled) return;
        if (reply.pending) {
          timer = window.setTimeout(poll, Math.max(2, reply.retry_after ?? 3) * 1000);
          return;
        }
        const now = latest.current;
        const known = new Set(now.details.map((item) => item.id));
        const added = (reply.reference_details ?? []).filter((item) => item.id && !known.has(item.id));
        if (!added.length) return stop("这次没有补到新的文献，可以点「换一批」再找");
        const merged = [...now.details, ...added];
        setDetails(merged);
        setFreshIds(added.map((item) => item.id));
        setSeen((prev) => [...prev, ...added.map((item) => item.id)]);
        const sameStyle = (reply.style ?? "") === now.resultStyle;
        const textStyle = now.styles.find((item) => item.id === now.resultStyle)?.kind !== "export";
        if (sameStyle && textStyle && (reply.references ?? []).length === added.length) {
          // 编号服务端已经接着原来那一批排好了
          setCitations((prev) => [...prev.slice(0, now.details.length), ...(reply.references ?? [])]);
        } else {
          // 客户中途换过格式、或选的是导出文件：按当前格式把整张表重排一遍（不重新检索、不计次）
          reformat.mutate({ records: merged, style: now.resultStyle });
        }
        stop("");
        toast.success(`补上了 ${added.length} 条文献`);
      } catch (error) {
        // 被限了（429：今天的文献用完了、太频繁）：不再问，把服务端那句话摆出来；别的照旧说“稍后换一批”
        stop(error instanceof ApiError && error.status === 429 ? error.message : ENGLISH_NOT_READY);
      }
    };
    timer = window.setTimeout(poll, 3000);
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
    // reformat 是稳定的 mutation 对象；只在拿到新令牌时重开轮询
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  // 结果列表按条对齐：文字格式的每条著录来自 citations，条目元数据来自 details
  const rows = details.map((item, index) => ({
    detail: item,
    citation: citations[index] ?? item.citation,
  }));
  const resultStyleMeta = styleOf(resultStyle);
  // 结果区的格式下拉只列文字著录的格式；导出文件（BibTeX / RIS）在旁边的「导出」里。
  // 检索时选的就是导出格式的那一次，下拉里还得有它（不然选中值对不上）
  const exportStyles = styles.filter((item) => item.kind === "export");
  const resultStyleOptions = resultStyleMeta?.kind === "export" ? styleOptions : styleOptions.filter((item) => styleOf(item.value)?.kind !== "export");

  return (
    // 卡片里不再写“文献检索”：页面标题就是它（2026-10-14，同一个名字上下摆两遍）
    <Card className="gap-4">
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="ref-query">题目或关键词</Label>
          <Input
            id="ref-query"
            value={query}
            autoComplete="off"
            enterKeyHint="search"
            placeholder={`例如：${example.title}`}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && query.trim() && !search.isPending) search.mutate(false);
            }}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>中外文占比</Label>
            <LanguageShareSlider share={chineseShare} onChange={setChineseShare} batch={BATCH_SIZE} />
          </div>
          <div className="space-y-2">
            <Label>发表年限</Label>
            <YearSlider value={years} onChange={setYears} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ref-style">引用格式</Label>
            <Select id="ref-style" value={style} onValueChange={setStyle} options={styleOptions} />
          </div>
        </div>

        {/* 检索被拒（429 今天的文献用完了、同时只能查一个、太频繁……）：服务端那句话原样摆出来；「换一批」被拒的写在那个按钮旁边 */}
        {search.isError && !(searched && search.variables === true) && (
          <p className="text-sm text-destructive">{(search.error as Error).message}</p>
        )}
        {runGone && !search.isPending && <p className="text-sm text-muted-foreground" role="status">{runGone}</p>}
        {restore.isFetching && !searched && <WaitLine active label="正在取回上次的检索结果" />}
        <SubmitRow hint={!query.trim() ? "先填题目或关键词" : undefined}>
          <Button loading={search.isPending} disabled={!query.trim()} onClick={() => search.mutate(false)}>
            检索文献
            <PayTag product="reference-search" />
          </Button>
        </SubmitRow>

        {/* 中等待：一行“正在检索文献”（服务端检索预算 5 秒，到点带着已回的结果走，reference_tool_routes._TOOL_BUDGET_SECONDS；
            10-15 起不报已用几秒、一般要多久），下面先摆结果的骨架 */}
        {search.isPending && (
          <div className="space-y-2">
            <WaitLine active label="正在检索文献" />
            <LoadingRegion label="正在检索文献" className="space-y-2">
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-14 rounded-lg" />
              ))}
            </LoadingRegion>
          </div>
        )}

        {search.isSuccess && rows.length === 0 && !pending && !pendingNote && (
          <EmptyState icon={Search} size="sm" title="没有检索到文献">换个关键词再试。</EmptyState>
        )}

        {searched && !search.isPending && (rows.length > 0 || pending || pendingNote) && (
          <div className="space-y-3">
            {reformat.isError && (
              <p className="text-sm text-destructive">{(reformat.error as Error).message}</p>
            )}
            {reformat.isPending && <p className="text-xs text-muted-foreground">正在按新格式重排…</p>}
            {/* 首批没凑够：先给已有的，后台补好了自动接在后面（不另计次数） */}
            {pending && (
              <p className="bubble-in">
                <Thinking label="还在补充检索，稍后自动补上" />
              </p>
            )}
            {!pending && pendingNote && (
              <p className="bubble-in text-sm text-muted-foreground" role="status">{pendingNote}</p>
            )}

            {exportFile && resultStyleMeta?.kind === "export" && (
              <div className="space-y-2 rounded-lg border bg-secondary/40 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="mr-auto text-sm">
                    {resultStyleMeta.label} 文件已生成：<code className="text-xs">{exportFile.filename}</code>
                  </p>
                  <Button size="sm" onClick={() => downloadExport(exportFile)}>
                    下载
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => copyText(exportFile.content, "已复制导出内容")}
                  >
                    复制内容
                  </Button>
                </div>
                <pre className="max-h-40 overflow-auto whitespace-pre-wrap text-xs text-muted-foreground">
                  {exportFile.content}
                </pre>
              </div>
            )}

            {rows.length > 0 ? (
              <ReferenceList
                entries={rows.map(({ detail, citation }) => ({
                  id: detail.id,
                  title: detail.title,
                  authors: detail.authors ?? [],
                  year: detail.year,
                  source: detail.source,
                  kind: detail.kind,
                  language: detail.language,
                  doi: detail.doi,
                  citation,
                  fresh: freshIds.includes(detail.id),
                }))}
                actions={
                  <>
                    <div className="flex items-center gap-2">
                      <Label htmlFor="ref-result-style" className="text-body-sm font-normal text-muted-foreground">
                        格式
                      </Label>
                      {/* 切换格式只调重排接口，不重新检索——检索次数是有额度的 */}
                      <Select
                        id="ref-result-style"
                        size="sm"
                        className="w-44 sm:w-56"
                        value={resultStyle}
                        disabled={reformat.isPending}
                        onValueChange={(next) => {
                          if (next !== resultStyle) reformat.mutate({ records: details, style: next });
                        }}
                        options={resultStyleOptions}
                      />
                    </div>
                    {/* 导出文件（BibTeX / RIS）：不换列表上的格式，直接按整张表生成文件下载（同一个重排接口，不计次） */}
                    <MoreMenu
                      label="导出"
                      className="size-auto h-7 gap-1 rounded-md px-1.5 text-body-sm text-foreground after:-inset-y-2"
                      items={exportStyles.map((item) => ({
                        key: item.id,
                        label: item.label,
                        disabled: exportAs.isPending,
                        onSelect: () => exportAs.mutate(item.id),
                      }))}
                    >
                      <Download className="size-3.5" />
                      导出
                    </MoreMenu>
                  </>
                }
              />
            ) : (
              <p className="text-sm text-muted-foreground">暂时还没有检索到</p>
            )}
            {exportAs.isError && (
              <p className="text-sm text-destructive" role="alert">{(exportAs.error as Error).message}</p>
            )}
            {search.isError && search.variables === true && (
              <p className="text-sm text-destructive" role="alert">{(search.error as Error).message}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" loading={search.isPending} onClick={() => search.mutate(true)}>
                换一批
              </Button>
              {exportFile && (
                <Button size="sm" variant="outline" onClick={() => downloadExport(exportFile)}>
                  下载 {resultStyleMeta?.label ?? "文件"}
                </Button>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
