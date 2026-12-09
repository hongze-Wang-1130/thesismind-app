import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronRight, Crown, PenLine } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { foldOf } from "@/features/billing/billingApi";
import { PriceLines } from "@/features/draft/quick/QuickParts";
import { INCLUDE_NAMES, rangeShort, selectionTotal } from "@/features/draft/quick/quickShared";
import { type QuickQuote, SELECTABLE_KINDS, createQuickProject, fetchNewQuote, newRequestId, yuanLabel } from "@/features/project/quickApi";
import { OutlinePeek } from "@/features/start/OutlinePeek";
import type { WriteForm } from "@/features/start/writeForm";
import { TopupAction } from "@/features/wallet/TopupAction";
import { useTopupPath } from "@/features/wallet/walletApi";
import { ApiError, userCancelled } from "@/lib/api";
import { confirmGeneration } from "@/lib/generationNotice";

/** 普通版第 ② 步：确认并付款（2026-12-06）。一页摆完：这篇论文 → 先看大纲（可选）→ 报价明细 → 会员提示 → 确认支付。
 *  一处主按钮（确认支付），会员是次要链接；不弹窗打断。付款前按此刻的参数再报一次价，一分不差才建论文。 */

const PROMISES = ["没做成的那一步自动退款", "导师意见修改不另收费", "生成时可以关掉页面"];

export function NormalConfirm({ form, onBack }: { form: WriteForm; onBack: () => void }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const topup = useTopupPath();
  const [requestId] = useState(newRequestId);
  const [problem, setProblem] = useState("");
  const { data, selection } = form;
  const wantsDraft = selection.draft === "need";
  const local = selectionTotal(data?.catalog, selection);
  const total = data?.catalog ? local.total : Number(data?.total_yuan || 0);
  const charge = data?.catalog ? local.charge : Boolean(data?.charge);
  const balance = Number(data?.balance_yuan || 0);
  const short = charge && data ? Math.max(0, Math.round((total - balance) * 100) / 100) : 0;
  const chosen = SELECTABLE_KINDS.filter((kind) => selection[kind] === "need");
  const owned = SELECTABLE_KINDS.filter((kind) => selection[kind] === "have");
  const body = () => ({ ...form.extra, title: form.title.trim(), major: form.major.trim(), school: form.school.trim(), word_count_range: form.range,
    stages: selection, ...(form.methodChoice ? { methods: form.methodChoice } : {}) });

  const create = useMutation({
    mutationFn: (expected?: string) => createQuickProject({ ...body(), expected_total_yuan: expected, request_id: requestId,
      ...(wantsDraft && form.outline && form.outlineFresh ? { workflow_id: form.outline.workflow_id } : {}) }),
    onSuccess: (project) => {
      form.clear();
      client.invalidateQueries({ queryKey: ["projects"] });
      client.invalidateQueries({ queryKey: ["wallet"] });
      toast.success("开始生成", "可以先关掉页面，做好了会提醒你。");
      navigate(`/projects/${project.id}`, { replace: true });
    },
    onError: (error) => {
      if (userCancelled(error)) return;
      const detail = (error instanceof ApiError ? error.detail : null) as { code?: string } | null;
      if (detail?.code === "price_changed") {
        client.invalidateQueries({ queryKey: ["quick-quote"] });
        setProblem("价格刚调整过，按新的价格再确认一次。");
        return;
      }
      if (detail?.code === "quick_outline_used" || detail?.code === "quick_outline_not_found") {
        form.setOutlineFor("");
        setProblem("这份大纲已经用过了：换一版，或者直接付款（生成时自己排大纲）。");
        return;
      }
      setProblem((error as Error).message);
    },
    meta: { quiet: true },
  });

  const pay = async () => {
    setProblem("");
    if (!(await confirmGeneration())) return;
    const now = body();
    let fresh: QuickQuote;
    try {
      fresh = await client.fetchQuery({ queryKey: ["quick-quote", now], queryFn: () => fetchNewQuote(now), staleTime: 5 * 1000 });
    } catch (error) {
      setProblem((error as Error).message);
      return;
    }
    if (fresh.problems?.length) {
      setProblem(fresh.problems[0].message);
      return;
    }
    if (fresh.charge && Math.abs(Number(fresh.total_yuan) - total) > 0.005) {
      // 页面上的数和此刻对不上（刚调过价）：换成新的数，客户再点一次
      client.setQueryData(["quick-quote", now], fresh);
      client.invalidateQueries({ queryKey: ["quick-quote"] });
      setProblem(`价格刚调整过，现在是 ${yuanLabel(fresh.total_yuan)}，再确认一次。`);
      return;
    }
    if (fresh.charge && !fresh.enough_balance) {
      setProblem(`余额不够，还差 ¥${fresh.shortfall_yuan}。`);
      return;
    }
    create.mutate(fresh.charge ? fresh.total_yuan : undefined);
  };

  return (
    <div className="space-y-6" data-testid="write-confirm">
      {/* 这篇论文 */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold leading-snug tracking-tight sm:text-2xl" data-no-convert>{form.title.trim()}</h2>
          <p className="mt-1.5 text-body-sm text-muted-foreground">
            {[form.degree, form.major.trim(), form.school.trim(), rangeShort(form.range)].filter(Boolean).join(" · ")}
          </p>
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="要的文档">
            {chosen.map((kind) => (
              <li key={kind} className="rounded-full bg-foreground/[0.06] px-2.5 py-1 text-caption leading-4">{INCLUDE_NAMES[kind]}</li>
            ))}
          </ul>
        </div>
        <TextButton tone="muted" onClick={onBack} className="shrink-0">
          <PenLine />
          改要求
        </TextButton>
      </div>

      {wantsDraft && <OutlinePeek form={form} onEdit={onBack} />}

      {/* 报价明细 + 合计 + 会员 + 付款 */}
      <section className="rounded-2xl border border-border/70 bg-card px-5 py-5 surface-shadow" aria-label="报价">
        {data ? (
          <>
            <PriceLines quote={data} picked={data.catalog ? selection : undefined} />
            <div className="mt-4 flex items-baseline justify-between border-t border-border/60 pt-4">
              <span className="text-body-sm text-muted-foreground">{`合计 · ${chosen.length} 项`}</span>
              <span key={total} className="view-enter text-3xl font-semibold tabular-nums" data-no-convert data-testid="quick-total">
                {charge ? yuanLabel(total) : "免费"}
              </span>
            </div>
            <MemberNudge quote={data} selection={selection} charge={charge} />
          </>
        ) : (
          <p className="py-6 text-center text-body-sm text-muted-foreground">{form.quote.isError ? (form.quote.error as Error).message : "正在算价格…"}</p>
        )}
      </section>

      {owned.length > 0 && (
        <p className="text-body-sm leading-6 text-muted-foreground">{`已有的${owned.map((kind) => INCLUDE_NAMES[kind]).join("、")}：建好后传上来，后面的照着它写。`}</p>
      )}

      {problem && <p className="view-enter text-center text-body-sm text-destructive" role="alert">{problem}</p>}

      <div className="space-y-3 text-center">
        {charge && data && (
          <p className="text-body-sm tabular-nums text-muted-foreground" data-no-convert>
            {`余额 ¥${data.balance_yuan}`}
            {short > 0 && (
              <>
                {` · 还差 ¥${short.toFixed(2)} `}
                <TopupAction href={topup.href} label={topup.label} className="ml-1" />
              </>
            )}
          </p>
        )}
        <Button className="press h-12 w-full rounded-full px-10 text-body-lg sm:w-auto sm:min-w-72" loading={create.isPending}
          disabled={!data || short > 0} onClick={() => void pay()} data-testid="write-pay">
          {charge ? `确认支付 ${yuanLabel(total)}` : "开始生成"}
        </Button>
        <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 pt-1">
          {PROMISES.map((line) => (
            <li key={line} className="flex items-center gap-1 text-caption text-muted-foreground">
              <Check className="size-3 shrink-0" strokeWidth={2.5} />
              {line}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** 报价下面的会员提示：不是会员、后台开卖了会员卡时“开会员这单省 ¥X（全站 8.5 折）”，X 按选中的几格当场算；
 *  已是会员说“已享会员价”。数字全从报价接口来（member_offer），不写死。链去会员页，买完回到这一步接着付款。 */
function MemberNudge({ quote, selection, charge }: { quote: QuickQuote; selection: Record<string, string>; charge: boolean }) {
  const offer = quote.member_offer;
  if (!offer || !charge) return null;
  if (offer.active_pct > 0) {
    return (
      <p className="mt-3 flex items-center justify-end gap-1.5 text-body-sm text-muted-foreground" data-testid="member-active">
        <Crown className="size-3.5" strokeWidth={1.75} />
        {`已享会员价（${foldOf(offer.active_pct)} 折）`}
      </p>
    );
  }
  if (offer.offer_pct <= 0) return null;
  let base = 0;
  for (const item of quote.catalog ?? []) {
    if (selection[item.kind] === "need" && item.charge && offer.kinds.includes(item.kind)) base += Number(item.price_yuan || 0);
  }
  const save = Math.round(base * offer.offer_pct) / 100;
  if (save < 0.01) return null;
  const next = encodeURIComponent("/projects/new?step=confirm");
  return (
    <Link to={`/account/membership?next=${next}`} data-testid="member-offer"
      className="press mt-4 flex items-center gap-3 rounded-xl bg-foreground/[0.04] px-4 py-3 text-body-sm transition-colors hover:bg-foreground/[0.07] dark:bg-foreground/[0.06]">
      <Crown className="size-4 shrink-0" strokeWidth={1.75} />
      <span className="min-w-0 flex-1">
        <span className="font-medium tabular-nums" data-no-convert>{`开会员这单省 ¥${save.toFixed(2)}`}</span>
        <span className="ml-1.5 text-muted-foreground">{`全站 ${foldOf(offer.offer_pct)} 折`}</span>
      </span>
      <span className="inline-flex shrink-0 items-center text-muted-foreground">
        开通会员
        <ChevronRight className="size-4" />
      </span>
    </Link>
  );
}
