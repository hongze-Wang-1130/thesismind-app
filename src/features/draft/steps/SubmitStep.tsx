import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, RefreshCw } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { ApiError, api, userCancelled } from "@/lib/api";
import { BUSY } from "@/lib/busyCopy";
import { useEmbed } from "@/lib/embed";
import { TOPUP_ROUTE, topUpLabel } from "@/lib/embedBrand";
import { Button } from "@/components/ui/button";
import { DetailList } from "@/components/ui/summary-row";
import { ActionBar } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { chartEngineLabel, isChartEngine } from "@/components/ChartEngineSelect";
import { REFERENCE_DEFAULTS } from "@/features/draft/referenceDefaults";
import { toast } from "@/components/ui/toast";
import { useTemplateCard } from "@/features/templates/templateApi";
import { TopupAction } from "@/features/wallet/TopupAction";
import { rangeOf, wordFields, field, contractFields, optionalNum, num, errorCode } from "@/features/draft/wizardFields";
import { type StepProps, BackStep } from "@/features/draft/steps/StepParts";
import type { Preset } from "@/features/draft/steps/FormatStep";

/** 初稿向导第 5 步：确认生成。 */

/** 白标嵌入：余额不够（402）时给一条去代理联系卡片的路——钱由代理收。直营站照旧只显示服务端那句话。 */
function EmbedTopUpHint({ error }: { error: unknown }) {
  const navigate = useNavigate();
  const { name, partnerTopUp } = useEmbed();
  if (!partnerTopUp || !(error instanceof ApiError) || error.status !== 402) return null;
  return (
    <TextButton tone="default" onClick={() => navigate(TOPUP_ROUTE)}>
      {topUpLabel(name)}
      <span aria-hidden>›</span>
    </TextButton>
  );
}

/** 按这篇论文草稿报的价（GET /thesis-workflows/{id}/quote）：和下单时扣的同一个函数、同一组参数。 */
type TopupHint = { via: "agent" | "platform" | "support"; href: string; label: string; name?: string };
type QuoteLine = { key: string; name: string; amount_yuan: string };
type WorkflowQuote = {
  price_yuan: string;
  billing_enabled: boolean;
  charge_yuan?: string;
  balance_yuan: string;
  enough_balance: boolean;
  shortfall_yuan?: string;
  topup?: TopupHint | null;
  /** 现在能不能下单（和下单时的校验同一口径）：文献备齐、大纲不在生成中、题目专业字数都存了、草稿还没提交 */
  ready?: { references?: boolean; outline?: "ready" | "generating" | "none"; missing?: string[]; can_submit?: boolean };
  /** 明细：基础价（按计价字数）+ 逐项加项；有会员折扣的另带折前价与折扣 */
  breakdown?: {
    base_yuan?: string;
    word_count?: number;
    addons?: QuoteLine[];
    list_price_yuan?: string;
    discount_pct?: number;
    discount_yuan?: string;
  };
};
type Created = { job_id: string; existing?: boolean; charged_yuan?: string; balance_yuan?: string | null };

/** 余额不够 / 在线支付没开通时的出路：服务端给的去处（预存代理的客户找代理；在线支付开通中找客服；开通了去充值）。 */
function TopupPath({ hint }: { hint?: TopupHint | null }) {
  return <TopupAction href={hint?.href || "/account"} label={hint?.label || "去充值"} className="ml-1" />;
}

/** 确认页价格下面固定的三句（C 端评审 P0-5 第 3 条）。第二句核过计费规则：按导师意见改（全文的修改轮次、任务书等的修改轮次、
 *  对话里的“按意见改”）都不走收费项，只有生成全文、生成任务书这类文件、小工具超次、无水印导出收钱（backend/price_items.py）。 */
const PROMISES = ["没生成成功，自动退款", "导师意见修改不另收费", "生成时可以关掉页面"];

export function SubmitStep({ workflow, project, goto, back }: StepProps) {
  const client = useQueryClient();
  // 白标嵌入 / 分站的预存客户：402 的出路由下面的 EmbedTopUpHint 给（代理的联系卡片），这里不再重复给一条
  const { partnerTopUp } = useEmbed();
  const draft = workflow.draft || {};
  const range = rangeOf(draft);
  const major = field(draft, "major", workflow.major);
  // 选了哪套学校模板：按编号取这一张卡片（模板库分页了，不再整库取回来找）
  const presetCard = useTemplateCard(field(draft, "format_preset_id", workflow.format_preset_id));

  // 收银台的价按服务端存的草稿报（专业、字数、问卷 / 实证都取草稿，和下单扣的一分不差）；草稿每改一次 revision 就变，跟着重报
  // 键里带上文献预留单号和两组代数：文献挂上、大纲生成完都不改 revision，不带的话“能不能下单”会停在旧的那一份（P2-37）
  const quote = useQuery({
    queryKey: [
      "workflow-quote", workflow.workflow_id, workflow.revision, workflow.reference_reservation_id,
      workflow.reference_artifact_generation, workflow.outline_preview_generation, workflow.outline_artifact_generation,
    ],
    queryFn: () => api.get<WorkflowQuote>(`/thesis-workflows/${workflow.workflow_id}/quote`),
  });
  const billing = Boolean(quote.data?.billing_enabled);
  const price = quote.data?.price_yuan ?? "";
  const enough = !billing || quote.data?.enough_balance !== false;
  // 报价接口顺带说了现在能不能下单（P2-37）：文献没备齐、大纲还在生成、题目专业字数没存，先说清楚、给回去的路，
  // 不让客户点了“确认支付”再撞 409
  const readiness = quote.data?.ready;
  const blockers: { key: string; text: string; step: number }[] = [];
  if (readiness && readiness.can_submit === false) {
    if (readiness.references === false) blockers.push({ key: "refs", text: "参考文献还没备齐", step: 2 });
    if (readiness.outline === "generating") blockers.push({ key: "outline", text: "大纲还在生成", step: 4 });
    if ((readiness.missing ?? []).length > 0) blockers.push({ key: "missing", text: "题目、专业或字数还没保存", step: 1 });
  }

  const submit = useMutation({
    mutationFn: () =>
      api.post<Created>("/theses", {
        workflow_id: workflow.workflow_id,
        title: field(draft, "title", workflow.title),
        major,
        keywords: field(draft, "keywords", workflow.keywords),
        requirements: field(draft, "requirements"),
        ...wordFields(draft),
        format_preset_id: field(draft, "format_preset_id", workflow.format_preset_id),
        // 服务端按"合同"核对：文献篇数、年限、已确认的文献清单和大纲都要随提交一起带上，
        // 缺一个就是 409（"请明确设置中文和英文参考文献数量" / "不能跳过该大纲"）。
        // 这些前面几步都已存进草稿 / 任务，这里只是原样交回去。
        chinese_reference_count: num(draft, "chinese_reference_count", REFERENCE_DEFAULTS.chinese),
        english_reference_count: num(draft, "english_reference_count", REFERENCE_DEFAULTS.english),
        reference_years: num(draft, "reference_years", 5),
        figure_count: optionalNum(draft, "figure_count"),
        table_count: optionalNum(draft, "table_count"),
        reference_reservation_id: workflow.reference_reservation_id || undefined,
        outline_override: workflow.outline ?? undefined,
        ...contractFields(draft),
        // 确认价：客户在这一页看到并点了“确认支付”的那个数。服务端和下单这一刻的价比，不一样就不扣（409 price_changed）
        ...(billing && price ? { expected_price_yuan: price } : {}),
      }),
    onSuccess: (reply) => {
      // 收银台的最后一句：扣了多少、还剩多少（页面马上切到进度条，这一句用提示条说）
      const charged = Number(reply?.charged_yuan ?? 0);
      if (charged > 0 && !reply?.existing) {
        toast.success("已提交，正在生成",
          `已用余额支付 ¥${reply.charged_yuan}${reply.balance_yuan ? `，余额 ¥${reply.balance_yuan}` : ""}；生成没完成会自动退回。`);
      }
      // 任务已经挂到环节上了：立刻刷新论文单元，页面才会从向导切到进度条并开始轮询；
      // 以前不刷新，客户就一直停在"已提交"这张卡上，后台生成完了前台也不知道。
      if (project?.id) client.invalidateQueries({ queryKey: ["project", project.id] });
      client.invalidateQueries({ queryKey: ["projects"] });
      client.invalidateQueries({ queryKey: ["wallet"] });
    },
    onError: (error) => {
      // 价刚调过 / 余额变了 / 加项刚停售：重报一次价，页面上换成现在的价（或说清楚哪一项选不了），客户再确认（这一次没下单、没扣钱）
      const code = errorCode(error);
      if (code === "price_changed" || code === "payment_required" || code === "charge_confirm_required" || code === "addon_unavailable") {
        client.invalidateQueries({ queryKey: ["workflow-quote", workflow.workflow_id] });
      }
      // 下单可能在服务端改完草稿之后才失败（选了学校模板时先把模板的学校写进草稿，再扣钱时余额不够 / 价变了）：
      // 草稿的 revision 已经变了，不重新取工作流的话，下一次保存先撞 409（2026-10-04 对账审计存疑 E，复核属实）
      if (!userCancelled(error)) client.invalidateQueries({ queryKey: ["workflow", workflow.workflow_id] });
    },
    // 失败的话摆在「确认支付」按钮上面（submit.isError），全局不再另弹一条（P2-16）
    meta: { quiet: true },
  });

  if (submit.isSuccess) {
    const charged = Number(submit.data?.charged_yuan ?? 0);
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center">
        <CheckCircle2 className="rv-pop size-8 text-success" />
        <p className="text-body-lg font-medium">已提交，正在生成</p>
        {charged > 0 && (
          <p className="text-body-sm text-muted-foreground" data-no-convert>
            {`已用余额支付 ¥${submit.data?.charged_yuan}`}
            {submit.data?.balance_yuan ? `，余额 ¥${submit.data.balance_yuan}` : ""}。生成没完成会自动退回。
          </p>
        )}
      </div>
    );
  }

  const presetId = field(draft, "format_preset_id", workflow.format_preset_id);
  const preset: Preset | undefined = presetId ? presetCard.data : undefined;
  const years = num(draft, "reference_years", 5);
  const figures = optionalNum(draft, "figure_count");
  const tables = optionalNum(draft, "table_count");
  const chartEngine = isChartEngine(draft.chart_engine) ? String(draft.chart_engine) : "auto";
  const failure = submit.error;
  const failureCode = errorCode(failure);
  const failureTopup = failure instanceof ApiError
    ? ((failure.detail as { topup?: TopupHint | null } | null)?.topup ?? null)
    : null;
  // 草稿里勾的加项现在选不了（后台停售了、换了专业）：报价接口回 addon_unavailable，回第一步去掉再确认
  const addonProblem = errorCode(quote.error) === "addon_unavailable" ? (quote.error as Error).message : "";
  const breakdown = quote.data?.breakdown;
  const quoteLines = breakdown?.addons ?? [];

  return (
    <div className="space-y-5">
      <DetailList
        rows={[
          { key: "title", label: "题目", value: field(draft, "title", workflow.title) || "未填写", sub: major || "专业未填写", onEdit: goto ? () => goto(1) : undefined },
          { key: "words", label: "字数", value: range.label, onEdit: goto ? () => goto(1) : undefined },
          {
            key: "format",
            label: "格式",
            value: presetId ? preset?.template_name || "学校模板" : "系统默认模板",
            sub: field(draft, "school") || undefined,
            onEdit: goto ? () => goto(3) : undefined,
          },
          {
            key: "refs",
            label: "文献",
            value: <span data-no-convert>{`中文 ${num(draft, "chinese_reference_count", REFERENCE_DEFAULTS.chinese)} · 英文 ${num(draft, "english_reference_count", REFERENCE_DEFAULTS.english)}`}</span>,
            sub: years === 0 ? "年限不限" : `近 ${years} 年`,
            onEdit: goto ? () => goto(2) : undefined,
          },
          ...(figures !== undefined || tables !== undefined
            ? [{ key: "visuals", label: "图表", value: `图 ${figures ?? "按默认"} · 表 ${tables ?? "按默认"}`, onEdit: goto ? () => goto(4) : undefined }]
            : []),
          ...(chartEngine !== "auto"
            ? [{ key: "engine", label: "配图软件", value: chartEngineLabel(chartEngine), onEdit: goto ? () => goto(3) : undefined }]
            : []),
        ]}
      />

      {/* 收银台：本次扣多少、从哪扣（余额多少）、够不够；不够就先拦下并给出路，不让客户点了再撞 402 */}
      <div className="space-y-2.5 rounded-xl bg-muted/50 px-4 py-3" data-testid="draft-cashier">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-body-sm text-muted-foreground">本次费用</span>
          <span className="text-2xl font-semibold tabular-nums tracking-tight" data-no-convert>
            {quote.data ? (billing ? `¥${price}` : "¥0.00") : quote.isError ? "—" : BUSY.calculating}
          </span>
        </div>
        {/* 价格明细：基础价 + 每一项加项（+ 会员折扣），加起来就是上面那个数；没有藏起来的加项 */}
        {quote.data && billing && breakdown?.base_yuan && (
          <ul className="space-y-1 border-b border-foreground/10 pb-2.5 text-body-sm" data-testid="draft-price-breakdown">
            <li className="flex items-baseline justify-between gap-3">
              <span className="text-muted-foreground">
                {breakdown.word_count ? `基础价（按 ${breakdown.word_count} 字计）` : "基础价"}
              </span>
              <span className="tabular-nums">{`¥${breakdown.base_yuan}`}</span>
            </li>
            {quoteLines.map((line) => (
              <li key={line.key} className="flex items-baseline justify-between gap-3">
                <span className="text-muted-foreground">{line.name}</span>
                <span className="tabular-nums">{`¥${line.amount_yuan}`}</span>
              </li>
            ))}
            {breakdown.discount_yuan && Number(breakdown.discount_yuan) > 0 && (
              <li className="flex items-baseline justify-between gap-3">
                <span className="text-muted-foreground">{`会员折扣（${breakdown.discount_pct ?? 0}%）`}</span>
                <span className="tabular-nums">{`−¥${breakdown.discount_yuan}`}</span>
              </li>
            )}
          </ul>
        )}
        {quote.data && billing && (
          <div className="flex items-baseline justify-between gap-3 text-body-sm">
            <span className="text-muted-foreground">用余额支付</span>
            <span className="tabular-nums" data-no-convert>{`当前余额 ¥${quote.data.balance_yuan}`}</span>
          </div>
        )}
        {quote.data && !billing && (
          <p className="text-body-sm text-muted-foreground">现在生成全文不收费。</p>
        )}
        {quote.data && billing && !enough && (
          <p className="rounded-lg bg-warning/10 px-3 py-2 text-body-sm text-warning-foreground dark:text-warning" data-no-convert>
            {`余额不够这一篇，还差 ¥${quote.data.shortfall_yuan ?? ""}。`}
            <TopupPath hint={quote.data.topup} />
          </p>
        )}
        {quote.isError && addonProblem && (
          <p className="text-body-sm text-destructive">
            {addonProblem}
            {goto && (
              <TextButton tone="default" onClick={() => goto(1)}>
                回到第一步修改
              </TextButton>
            )}
          </p>
        )}
        {quote.isError && !addonProblem && (
          <p className="text-body-sm text-destructive">
            价格没取到，请稍后刷新再试。
            <TextButton tone="default" onClick={() => quote.refetch()}>
              <RefreshCw className="size-3.5" />
              重新取价
            </TextButton>
          </p>
        )}
      </div>

      {blockers.length > 0 && (
        <ul className="space-y-1 rounded-lg bg-warning/10 px-3 py-2 text-body-sm text-warning-foreground dark:text-warning" data-testid="draft-blockers">
          {blockers.map((item) => (
            <li key={item.key} className="flex flex-wrap items-center gap-x-2">
              <span>{`还不能下单：${item.text}`}</span>
              {goto && (
                <TextButton tone="default" onClick={() => goto(item.step)}>
                  去处理
                </TextButton>
              )}
            </li>
          ))}
        </ul>
      )}

      <ul className="space-y-1.5 px-1" data-testid="draft-promises">
        {PROMISES.map((line) => (
          <li key={line} className="flex items-center gap-2 text-body-sm text-muted-foreground">
            <Check className="size-3.5 shrink-0 text-foreground/70" strokeWidth={2.5} />
            {line}
          </li>
        ))}
      </ul>

      {submit.isError && !userCancelled(submit.error) && (
        <p className="text-sm text-destructive">
          {failureCode === "price_changed"
            ? `${(failure as Error).message}（上面已换成现在的价）`
            : (failure as Error).message}
          {failureCode === "payment_required" && !partnerTopUp && <TopupPath hint={failureTopup} />}
        </p>
      )}
      <EmbedTopUpHint error={submit.error} />

      <ActionBar
        back={<BackStep onBack={back} disabled={submit.isPending} />}
        primary={
          <Button size="lg" loading={submit.isPending} disabled={!quote.data || !enough || blockers.length > 0} onClick={() => submit.mutate()}>
            {billing && price ? `确认支付 ¥${price}，开始生成` : "开始生成"}
          </Button>
        }
      />
    </div>
  );
}
