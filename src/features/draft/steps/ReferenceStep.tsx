import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, RefreshCw } from "lucide-react";

import { ApiError, api } from "@/lib/api";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet } from "@/components/ui/sheet";
import { ActionBar } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { REFERENCE_DEFAULTS } from "@/features/draft/referenceDefaults";
import { LongWait } from "@/components/ui/long-wait";
import { field, num, errorCode } from "@/features/draft/wizardFields";
import { type StepProps, BackStep } from "@/features/draft/steps/StepParts";

/** 初稿向导第 2 步：文献。 */

/** 文献预订问进度时的 429：只有这几种等一等会好（没带 code 的是网关限流）。其余（literature_quota_exceeded、
 *  reference_daily_limit、reference_concurrent_limit、reference_replace_limit、agent_daily_quota……）要到明天或要客户自己处理，
 *  不再重试，把服务端那句话摆出来。 */
const RETRYABLE_REFERENCE_429 = new Set(["rate_limited", "too_many_inflight", ""]);

/** 向导里写给开发者的 409 换成人话（2026-10-04 对账审计 P1-14）。轮询只带 workflow_id 之后不该再遇到
 *  workflow_draft_mismatch；真遇到了，就是篇数 / 年限在别的页面改过，页面已经按服务端刷新。 */
function referenceErrorMessage(error: unknown): string {
  if (errorCode(error) === "workflow_draft_mismatch") {
    return "这篇论文的篇数或年限在别的页面改过了，页面已按最新的设置刷新，请重新检索。";
  }
  return (error as Error).message;
}

export function ReferenceStep({ workflow, save, project, back }: StepProps) {
  const client = useQueryClient();
  const draft = workflow.draft || {};
  // 服务端草稿里的篇数与年限才是准：检索、锁定、下单都按它。下面三个框是客户正在改、还没存的值。
  const serverZh = num(draft, "chinese_reference_count", REFERENCE_DEFAULTS.chinese);
  const serverEn = num(draft, "english_reference_count", REFERENCE_DEFAULTS.english);
  const serverYears = num(draft, "reference_years", REFERENCE_DEFAULTS.years);
  const [zh, setZh] = useState(serverZh);
  const [en, setEn] = useState(serverEn);
  const [years, setYears] = useState(serverYears);
  // 服务端的篇数变了（检索放宽到底按核验篇数锁定、别的页面改过）：框里跟着换成服务端的值。
  // 以前三个框只在挂载时取一次（五步常驻挂载，之后再不刷新），点「下一步」把挂载时的旧篇数又存回去，刚锁定的文献
  // 被作废，第 5 步付款报“文献仍在准备中”，这一步却一直显示已备齐（2026-10-04 对账审计 P0-2）。
  useEffect(() => setZh(serverZh), [serverZh]);
  useEffect(() => setEn(serverEn), [serverEn]);
  useEffect(() => setYears(serverYears), [serverYears]);
  // 框里的值和服务端草稿不一样 = 客户改了篇数 / 年限、还没按新设置检索：已备好的那份是按旧设置找的，不能拿它「下一步」
  const dirty = zh !== serverZh || en !== serverEn || years !== serverYears;
  type SearchState = {
    status: string;
    message: string;
    count: number;
    references?: string[];
    exhausted?: boolean;
    preparation_id?: string;
    language_counts?: { zh: number; en: number };
    language_targets?: { zh: number; en: number };
    achievable_counts?: { zh: number; en: number };
    progress?: { state?: string; deadline_at?: string; missing_counts?: { zh: number; en: number }; relevance_tolerance?: number };
  };
  const [state, setState] = useState<SearchState | null>(null);
  const [showList, setShowList] = useState(false);
  // 问进度出了错：failures 连着失败几次；stopped = 等下去也不会好（409 / 其余 4xx），停下来把原因摆出来
  const [pollError, setPollError] = useState<{ failures: number; stopped: boolean; message: string } | null>(null);

  // 这一份进度 / 清单属于哪一组设置：题目、专业、关键词、篇数、年限任何一项在服务端变了（回第一步改了题目、
  // 降了篇数……），手上的进度和清单就过期了，清掉重新问（问的时候服务端按新设置答）。
  const inputsKey = [
    field(draft, "title", workflow.title), field(draft, "major", workflow.major), field(draft, "keywords", workflow.keywords),
    serverZh, serverEn, serverYears,
  ].join("\u0001");
  const seenInputs = useRef(inputsKey);
  useEffect(() => {
    if (seenInputs.current === inputsKey) return;
    seenInputs.current = inputsKey;
    setState(null);
    setPollError(null);
  }, [inputsKey]);

  const wanted = { chinese_reference_count: zh, english_reference_count: en, reference_years: years };
  // 检索和问进度都只带 workflow_id：题目、篇数、年限由服务端按已保存的草稿补（2026-10-04 对账审计 P1-14）。
  // 以前每次都带框里的篇数：检索进行中客户改了篇数（还没存），下一次轮询就和草稿对不上，409 workflow_draft_mismatch
  // 停住，还把写给开发者的那句（“请先保存（PATCH …）”）摆给客户看。
  const ask = () => api.post<SearchState>("/preview/references", { workflow_id: workflow.workflow_id });
  // 服务端动过草稿（降了篇数、挂上 / 清掉了锁定的文献、代数变了）之后重新取工作流；返回的 Promise 等取完才结束
  const refreshWorkflow = () => client.invalidateQueries({ queryKey: ["workflow", workflow.workflow_id] });

  const search = useMutation({
    mutationFn: async () => {
      // 检索按服务端草稿里的篇数和年限来：框里改过（或草稿里还没存过），先存进草稿，再发起检索
      const stored = workflow.draft || {};
      const changed = Object.entries(wanted).some(([key, value]) => Number(stored[key] ?? NaN) !== value);
      if (changed) await save.mutateAsync({ draft: wanted });
      return ask();
    },
    onSuccess: async (data) => {
      // 发起检索会推进服务端的预览代数（备齐了还会挂上预留单号）：先把工作流取回来，「已备齐」才按最新的算
      await refreshWorkflow();
      setPollError(null);
      setState(data);
    },
    // 失败的话摆在这一步的按钮上面（search.isError），全局不再另弹一条（P2-16）
    meta: { quiet: true },
  });

  // 必须补齐（用户 2026-10-10：“不要按照现有篇数继续，放宽找就行，放宽的不用告诉客户”）：凑不够时服务端自己逐档放宽检索，
  // 放宽到底按核验篇数锁定；页面上没有“按现有篇数继续”，也不说放宽了什么，只显示检索进度。

  // 进度条：从服务端的话里读出「中文 a/b，英文 c/d」
  const progress = (() => {
    const text = state?.message ?? "";
    const zhMatch = /中文\s*(\d+)\s*\/\s*(\d+)/.exec(text);
    const enMatch = /英文\s*(\d+)\s*\/\s*(\d+)/.exec(text);
    const have = Number(zhMatch?.[1] ?? 0) + Number(enMatch?.[1] ?? 0);
    const want = Number(zhMatch?.[2] ?? 0) + Number(enMatch?.[2] ?? 0);
    return want > 0 ? { have, want, ratio: Math.min(1, have / want), zh: zhMatch, en: enMatch } : null;
  })();

  // “已备齐”只认服务端（P0-2）：草稿上挂着预留单号、且预览代数和产物代数一致（没有更新中的检索），篇数也没在框里改过。
  // 以前检索过的页面只看本地 state：本地说已备齐，服务端那份却已经被旧篇数作废了。
  const settled =
    Boolean(workflow.reference_reservation_id) &&
    (workflow.reference_preview_generation ?? 0) === (workflow.reference_artifact_generation ?? 0);
  const ready = settled && !dirty;
  // 刷新过页面：只要之前发起过检索（有预留单号或预览代数），就问一次拿回当前进度 / 清单
  // （同一接口，检索中的返回进度，已备好的返回清单，不会重新检索）。从没检索过的不动。
  const started = Boolean(workflow.reference_reservation_id) || (workflow.reference_preview_generation ?? 0) > 0;
  // 正在发起检索 / 锁定 / 再找一轮时不另外问进度，免得同一时刻两个请求各开一轮
  const busy = search.isPending;
  // 检索在服务器上跑，可能要一两分钟。没搜完就隔 6 秒问一次进度——用单独的请求，不走「开始检索」那个按钮的
  // mutation：否则按钮每 6 秒闪一次"提交中"，像断网重连。服务端到头了自己放宽 / 过一阵再找，这里一直问到备齐。
  // 本地说备齐了、服务端草稿上还没挂上（工作流没取到最新）也接着问，问到了再取一次工作流。
  // 框里改了篇数还没重新检索时不问：问到的是旧设置的进度，客户要先决定按新设置重新检索还是改回去。
  // 一次没问到：断网、网关 5xx、限流按 12 → 24 → 48 → 60 秒退避接着问，问到了回到 6 秒；409（设置在别处改过、
  // 这一单已经提交）和其余 4xx 等下去也不会好——停下来，把服务端的话摆出来，给「重新检索」。
  // 以前 catch 里什么都不做，下一次定时器再也排不上，页面一直停在"正在检索并核验文献"。
  const polling = !busy && !dirty && (state ? state.status !== "ready" || !settled : started);
  useEffect(() => {
    if (!polling || pollError?.stopped) return;
    const failures = pollError?.failures ?? 0;
    const delay = failures > 0 ? Math.min(60000, 6000 * 2 ** failures) : state ? 6000 : 0;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const reply = await ask();
        if (cancelled) return;
        // 备齐时服务端可能动过草稿（放宽到底按核验篇数锁定：降篇数、挂上锁定的那一份）：先把工作流取回来
        if (reply.status === "ready") await refreshWorkflow();
        if (cancelled) return;
        setPollError(null);
        setState(reply);
      } catch (error) {
        if (cancelled) return;
        // 没连上（fetch 直接抛错）、网关 5xx、超时：检索照样在服务器上跑，等一等再问
        const code = error instanceof ApiError ? error.status : 0;
        // 429 不无限重试（2026-10-26 文献防爬）：今天的文献用完了、预订份数 / 同时几份 / 换的次数到顶了、这家网站今天的预订用完了，
        // 等下去也问不出来，当场停下把服务端那句话摆出来；只有“太频繁”“同时只能查一个”这种等一等会好的，退避再问，连着 3 次还不行也停
        const retryable429 = code === 429 && RETRYABLE_REFERENCE_429.has(errorCode(error)) && failures < 3;
        const transient = code === 0 || code >= 500 || code === 408 || retryable429;
        if (code === 409) {
          // 草稿在别处改过 / 这一单已经下了：以服务端为准重新读
          void refreshWorkflow();
          if (project?.id) client.invalidateQueries({ queryKey: ["project", project.id] });
        }
        setPollError({ failures: failures + 1, stopped: !transient, message: referenceErrorMessage(error) });
      }
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只按进度、上一次问的结果重排下一次
  }, [state, pollError, polling]);

  const stalled = Boolean(pollError?.stopped);
  const reconnecting = Boolean(pollError && !pollError.stopped);
  const searching = !dirty && !ready && Boolean(state) && !stalled;
  // 检索过（或正在检索）之后框里又改了篇数 / 年限：手上的进度和清单都是按旧设置的，要按新设置重新检索（P1-14）
  const changedAfterSearch = dirty && (started || Boolean(state));
  const references = state?.references ?? [];
  // 「下一步」只推步骤，不再带篇数：篇数以服务端草稿为准（P0-2）。改过篇数的不给「下一步」，先按新设置重新检索。
  const next = () => save.mutate({ step: 3 });
  const restore = () => {
    setZh(serverZh);
    setEn(serverEn);
    setYears(serverYears);
  };

  return (
    <div className="space-y-5">
      {/* 篇数与年限有默认值：一行摘要，点"修改"才出三个框 */}
      <Disclosure
        variant="row"
        label="更改"
        summary={
          <span>
            <span className="text-foreground" data-no-convert>{`中文 ${zh} 篇 · 英文 ${en} 篇`}</span>
            {` · ${years === 0 ? "年限不限" : `近 ${years} 年`}`}
          </span>
        }
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <div className="space-y-2">
            <Label htmlFor="zh" className="text-body-sm font-normal text-muted-foreground">中文文献</Label>
            <Input id="zh" type="number" min={0} max={30} value={zh} className="bg-background" onChange={(e) => setZh(Number(e.target.value))} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="en" className="text-body-sm font-normal text-muted-foreground">英文文献</Label>
            <Input id="en" type="number" min={0} max={20} value={en} className="bg-background" onChange={(e) => setEn(Number(e.target.value))} />
          </div>
          <div className="space-y-2">
            <Label className="text-body-sm font-normal text-muted-foreground">发表年限</Label>
            <Segmented ariaLabel="发表年限" value={String(years)} options={[3, 5, 10, 0].map((item) => ({ value: String(item), label: item === 0 ? "不限" : `${item} 年内` }))}
              onChange={(value) => setYears(Number(value))} />
          </div>
        </div>
      </Disclosure>

      {searching && state && (
        // 检索进度是这一步的主角：等待卡（插画 + 一行状态 + 进度条）；进度是服务端报的篇数（凑齐了几篇），还没报上来就是不定态
        <LongWait
          art="references"
          title={reconnecting ? "网络不稳，正在重新连接…" : "正在检索文献并查出处"}
          barLabel="检索文献"
          tone={reconnecting ? "warning" : "default"}
          meta={progress ? [progress.zh ? `中文 ${progress.zh[1]}/${progress.zh[2]}` : "", progress.en ? `英文 ${progress.en[1]}/${progress.en[2]}` : ""].filter(Boolean).join(" · ") : undefined}
          value={progress ? progress.ratio * 100 : null}
          detail="检索在服务器上进行，关闭页面也不会中断，会一直补到凑齐。"
          tips={["references"]}
        />
      )}

      {ready && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-lg">
          <CheckCircle2 className="size-5 shrink-0 text-success" />
          <span className="min-w-0">{(state?.status === "ready" && state.message) || "文献已备齐"}</span>
          {references.length > 0 && (
            <TextButton onClick={() => setShowList(true)} aria-haspopup="dialog">
              {`查看这 ${references.length} 篇`}
            </TextButton>
          )}
        </div>
      )}

      {changedAfterSearch && (
        // 检索过之后又改了篇数 / 年限：已备好（或正在找）的是按原来的设置，说清楚，给「按新设置重新检索」和「改回去」两个出口
        <p className="rounded-lg bg-warning/10 px-3 py-2 text-body-sm text-warning-foreground dark:text-warning">
          {`篇数或年限改了（原来是中文 ${serverZh} 篇 · 英文 ${serverEn} 篇 · ${serverYears === 0 ? "年限不限" : `近 ${serverYears} 年`}）：要按新的设置重新检索，之前找的这一份不再用。`}
        </p>
      )}

      {search.isError && (
        <p className="text-sm text-destructive">{referenceErrorMessage(search.error)}</p>
      )}
      {/* 问进度被服务端拒了（设置在别处改过这类）：不再转圈，把原因摆出来 */}
      {stalled && pollError && !search.isError && !dirty && (
        <p className="text-sm text-destructive">{pollError.message}</p>
      )}

      <ActionBar
        back={<BackStep onBack={back} disabled={save.isPending} />}
        primary={
          changedAfterSearch ? (
            <Button loading={search.isPending} onClick={() => search.mutate()}>
              按新设置重新检索
            </Button>
          ) : ready ? (
            <Button loading={save.isPending} onClick={next}>下一步</Button>
          ) : !state ? (
            <Button loading={search.isPending} onClick={() => search.mutate()}>
              开始检索
            </Button>
          ) : stalled ? (
            <Button loading={search.isPending} onClick={() => search.mutate()}>
              重新检索
            </Button>
          ) : undefined
        }
      >
        {changedAfterSearch && (
          <TextButton disabled={search.isPending} onClick={restore}>
            改回原来的设置
          </TextButton>
        )}
        {/* 检索进行中不放「重新检索」：反正点了也只是再问一次进度，放着只会让人以为要重试 */}
        {ready && (
          <TextButton loading={search.isPending} onClick={() => search.mutate()}>
            <RefreshCw />
            {state ? "重新检索" : "开始检索"}
          </TextButton>
        )}
      </ActionBar>

      <Sheet open={showList} onOpenChange={setShowList} title={`已备齐的 ${references.length} 篇文献`} description="都来自真实数据库，逐条查过出处">
        {/* 文献条目是真实著录，不做语言转换 */}
        <ol className="space-y-2.5 text-body-sm leading-relaxed text-muted-foreground" data-no-convert>
          {references.map((item, index) => (
            <li key={index} className="flex gap-2 break-words">
              <span className="w-6 shrink-0 text-right tabular-nums">{`[${index + 1}]`}</span>
              <span className="min-w-0">{item}</span>
            </li>
          ))}
        </ol>
      </Sheet>
    </div>
  );
}
