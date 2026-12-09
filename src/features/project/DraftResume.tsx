import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { ApiError, api } from "@/lib/api";
import { isChargeConfirm } from "@/lib/chargeConfirm";
import { useEmbed } from "@/lib/embed";
import { TOPUP_ROUTE, topUpLabel } from "@/lib/embedBrand";
import { PARTNER_MODE } from "@/lib/embedMode";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/infotip";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { useTopupPath } from "@/features/wallet/walletApi";
import { supportHref } from "@/features/support/contacts";
import type { Deliverable, ResumeCharge, ThesisJob } from "@/types";

/** 初稿那一单停下了（client_state = needs_action）：能从断点续跑就给「继续生成」，不能就请客服看。
 *
 *  以前卡片上是通用的"重试"：点了只是再开一次初稿这一步（POST /stages/draft），服务端原样返回，任务照旧停着。
 *  续跑是另一个接口：POST /theses/{job}/retry（backend/main.py retry_job），任务失败了、检查点还在
 *  （GET /theses/{job} 的 resume_available）才能用。
 *  要不要再付费（2026-10-04 门户对账 P0-8）：上一次的费用已经自动退回的，接着生成要按下单时的价再付一次。GET /theses/{job}
 *  带 resume_charge，按钮旁写清“要再付 ¥X / 不再付费”；点了以后服务端先回 402 charge_confirm_required，全站那个付费确认框
 *  （ChargeConfirmHost）弹出来，确认了才带着确认价重发、扣钱——和下单一个规矩，不再点了就直接扣。价刚变了回 409 price_changed。
 *  返回三样给环节卡片摆：status 放正文里，primary 是主按钮，extras 跟在主按钮后面。 */

type RetryReply = { status?: string; message?: string; charged_yuan?: number };
type PaymentRequired = { code?: string; price_yuan?: number; balance?: number };

function yuan(value: unknown): string {
  return `¥${Number(value || 0).toFixed(2)}`;
}

/** 按钮旁那一句：继续生成要不要再付费。没有报价（老后端）就不说，点了以后以服务端为准。 */
export function resumeChargeText(charge: ResumeCharge | null | undefined): string {
  if (!charge) return "";
  if (Number(charge.price_yuan) > 0) return `接着生成要再付 ${yuan(charge.price_yuan)}（上一次的费用已经自动退回），点了会先请你确认。`;
  if (charge.needs_charge && charge.credits) return `接着生成要用 ${charge.credits} 次（这一单是早期按次数下的）。`;
  return "接着生成不用再付费。";
}

export const RESUME_TIP = "从断点接着生成，不用重新下单。要再付费的会先弹出确认框、写清多少钱，确认了才扣；没生成完会自动退回。";

/** 继续生成失败时那一行怎么说（论文卡片和论文外订单两处共用）。null = 不用说（客户在确认框里点了“先不用了”，什么都没发生）。
 *  topUp：余额不够，后面跟“去充值 / 联系客服充值”。 */
export function resumeFailure(error: unknown): { text: string; topUp: boolean } | null {
  if (error instanceof ApiError && error.status === 402) {
    if (isChargeConfirm(error.detail)) return null;
    const detail = (error.detail ?? {}) as PaymentRequired;
    if (detail.code === "payment_required") {
      return { text: `${error.message}（需要 ${yuan(detail.price_yuan)}，余额 ${yuan(detail.balance)}）`, topUp: true };
    }
    return { text: error.message, topUp: false };
  }
  // 409：价格刚变了（price_changed）、任务状态已经变了（别处点过、自动恢复接上了）或者这一单不能续跑——以服务端为准重新读
  return { text: (error as Error).message, topUp: false };
}

export function useDraftResume({ projectId, item }: { projectId: string; item: Deliverable | undefined }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { name: partner, partnerTopUp } = useEmbed();
  // 余额不够时的出路：在线支付还没开通时是“请联系客服”，不是点不动的“去充值”（钱的审计 P2-12）
  const topup = useTopupPath(Boolean(item));
  const jobId = item?.job_id ?? "";
  const [notice, setNotice] = useState<{ text: string; topUp: boolean } | null>(null);

  const job = useQuery({
    queryKey: ["thesis", jobId],
    queryFn: () => api.get<ThesisJob>(`/theses/${jobId}`),
    enabled: Boolean(jobId),
  });
  const refresh = () => {
    client.invalidateQueries({ queryKey: ["project", projectId] });
    client.invalidateQueries({ queryKey: ["thesis", jobId] });
    client.invalidateQueries({ queryKey: ["theses"] });
  };
  const resume = useMutation({
    mutationFn: () => api.post<RetryReply>(`/theses/${jobId}/retry`),
    onSuccess: (reply) => {
      setNotice(null);
      const charged = Number(reply?.charged_yuan || 0);
      toast.success("已从断点继续生成", charged > 0 ? `本次支付 ${yuan(charged)}` : "本次不另收费");
      refresh();
      client.invalidateQueries({ queryKey: ["wallet"] });
    },
    onError: (error) => {
      const failure = resumeFailure(error);
      setNotice(failure);
      // 余额不够以外的（价格刚变了、状态变了）：以服务端为准重新读，按钮旁的价跟着更新
      if (failure && !failure.topUp) refresh();
    },
  });

  if (!item || !jobId) return null;
  const resumable = Boolean(job.data?.resume_available);
  const priceNote = resumable ? resumeChargeText(job.data?.resume_charge) : "";

  const status = (
    <div className="space-y-1">
      <p className="text-body-lg text-destructive">{item.message || "初稿没有生成完"}</p>
      {job.data && (
        <p className="text-body-sm text-muted-foreground">
          {resumable ? "生成进度已保存，可以从当前阶段接着生成。" : "这一单没法从断点接着生成，联系客服帮你处理。"}
          {priceNote && <span className="ml-1">{priceNote}</span>}
        </p>
      )}
      {notice && (
        <p className="flex flex-wrap items-center gap-x-2 text-body-sm text-destructive">
          <span>{notice.text}</span>
          {/* 白标嵌入：钱由代理收，去个人中心里代理的联系卡片 */}
          {notice.topUp &&
            (partnerTopUp ? (
              <TextButton tone="default" onClick={() => navigate(TOPUP_ROUTE)}>{topUpLabel(partner)}</TextButton>
            ) : (
              <TextButton tone="default" onClick={() => navigate(topup.href)}>{topup.label}</TextButton>
            ))}
        </p>
      )}
    </div>
  );
  const primary = resumable ? (
    <Button loading={resume.isPending} onClick={() => resume.mutate()}>
      继续生成
    </Button>
  ) : job.data || job.isError ? (
    // 读不到这一单的状态时也给个去处，只是不说"没法续跑"。白标嵌入的客服是代理：去代理的联系卡片
    <Button onClick={() => navigate(PARTNER_MODE ? TOPUP_ROUTE : supportHref("thesis_aftersale"))}>联系客服</Button>
  ) : null;
  // 能接着生成的也在旁边放一个“联系客服”（2026-10-09：出问题的地方就地有客服入口）；不能续跑的主按钮本身就是联系客服
  const extras = resumable ? (
    <>
      <InfoTip text={RESUME_TIP} />
      <TextButton onClick={() => navigate(PARTNER_MODE ? TOPUP_ROUTE : supportHref("thesis_aftersale"))}>联系客服</TextButton>
    </>
  ) : null;
  return { status, primary, extras };
}
