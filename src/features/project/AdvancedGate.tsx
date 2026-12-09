import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Check, FileText, ListChecks, Lock, LockOpen, MessageCircle, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { usePlanCatalog, yuanShort, type Plan } from "@/features/billing/billingApi";
import { useTopupPath } from "@/features/wallet/walletApi";
import { ApiError, api } from "@/lib/api";
import { EMBED_MODE } from "@/lib/embedMode";
import { PRO_TONE, TONE_CHIP } from "@/lib/tones";
import { cn } from "@/lib/utils";
import type { AdvancedAccess, Project } from "@/types";

/** 「高级版」小标：整屏对话页顶栏、开通卡片上用（和助手对话是高级版，2026-12-05 负责人定）。
 *  高级版有一个克制的专属色（靛紫，lib/tones.ts 的 PRO_TONE）：只用在这枚小标和上锁图标上。 */
export function AdvancedBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-medium ${TONE_CHIP[PRO_TONE]} ${className}`}
          data-testid="advanced-badge">
      <Sparkles className="size-3" />
      高级版
    </span>
  );
}

// ───────── 接口闸（2026-12-06）：没开通时发消息 / 上传 / 点卡片 / 在线改，服务端回 402 advanced_required ─────────

const RESUME_KEY = (projectId: string) => `advanced-resume:${projectId}`;

/** 是不是“这篇要先开通高级版”（402 advanced_required）。是的话把论文详情里的 advanced 换成服务端给的，页面就地出开通卡；
 *  ``resume`` 是刚才没发出去的那句话：存进这个标签页，开通后对话面板自动接着发（只发一次）。 */
export function handleAdvancedRequired(client: QueryClient, projectId: string, error: unknown, resume = ""): boolean {
  if (!(error instanceof ApiError) || error.status !== 402) return false;
  const detail = error.detail as { code?: string; advanced?: AdvancedAccess } | null;
  if (detail?.code !== "advanced_required") return false;
  if (resume.trim()) {
    try {
      sessionStorage.setItem(RESUME_KEY(projectId), resume.trim());
    } catch {
      /* 存不了就让他自己再发一次 */
    }
  }
  if (detail.advanced) client.setQueryData<Project>(["project", projectId], (current) => (current ? { ...current, advanced: detail.advanced } : current));
  void client.invalidateQueries({ queryKey: ["project", projectId] });
  return true;
}

/** 开通前没发出去的那句话（看一眼，不清）。 */
export function peekAdvancedResume(projectId: string): string {
  try {
    return sessionStorage.getItem(RESUME_KEY(projectId)) ?? "";
  } catch {
    return "";
  }
}

export function clearAdvancedResume(projectId: string): void {
  try {
    sessionStorage.removeItem(RESUME_KEY(projectId));
  } catch {
    /* 无所谓 */
  }
}

// ───────── 会员引导：能买的会员卡里带“每月高级版开通次数”的那张 ─────────

const ADVANCED_UNLOCKS = "advanced_unlocks_monthly";
const SITE_DISCOUNT = "site_discount_pct";

function memberOffer(plans: Plan[] | undefined): { plan: Plan; text: string } | null {
  const picks = (plans ?? []).filter((plan) => plan.kind === "subscription" && Number(plan.entitlements?.[ADVANCED_UNLOCKS] || 0) > 0);
  if (!picks.length) return null;
  const plan = [...picks].sort((a, b) => Number(a.price_yuan) - Number(b.price_yuan))[0];
  const days = plan.duration_days ?? 0;
  const per = days >= 28 && days <= 31 ? "月" : days >= 360 && days <= 366 ? "年" : days ? `${days} 天` : "";
  const unlocks = Number(plan.entitlements[ADVANCED_UNLOCKS]);
  const discount = Number(plan.entitlements[SITE_DISCOUNT] || 0);
  const fold = discount > 0 ? ` + 全站 ${yuanShort((100 - discount) / 10)} 折` : "";
  return { plan, text: `开会员更划算：¥${yuanShort(plan.price_yuan)}${per ? `/${per}` : ""} 含 ${unlocks} 篇高级版${fold}` };
}

const UNLOCK_SETTLE_MS = 900; // 开通成功：锁打开、对勾弹一下，停一会儿再换成对话

/** 这篇还没开通高级版时的开通卡（整屏对话页正中、步骤页的「对话」页签、工作台的上锁预览共用；不报错、不全屏遮罩）。
 *  - 一句话价值 + 三条系统真有的能力 + 这篇的开通价；只有一个主按钮：
 *    会员这一期还有开通次数 → 「会员免费开通」；余额不够 → 去充值；否则「开通 ¥x」（带上看到的价，服务端价变了 409 重新报价）。
 *  - 不是会员、而且有带高级版次数的会员卡在卖：主按钮下面一行次要链接去会员页（带 next，买完回到这里接着开）。
 *  - 开通成功：锁打开的小动效，停一下再换成对话；对话面板会接着发开通前没发出去的那句话（handleAdvancedRequired 存的）。
 *  - ``inline``：嵌在页面里（步骤页页签），不占满高度；``onSteps``：「先按步骤写」怎么走（不给就去这篇的步骤页）。 */
export function AdvancedGate({ project, access, inline = false, onSteps, onUnlocked }: {
  project: Project;
  access: AdvancedAccess;
  inline?: boolean;
  onSteps?: () => void;
  onUnlocked?: (next: AdvancedAccess) => void;
}) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const here = useLocation();
  const credits = Number(access.member_unlocks_left || 0);
  const member = credits > 0 || Number(access.member_unlocks_per_period || 0) > 0;
  const short = credits <= 0 && access.enough_balance === false;
  const topup = useTopupPath(short);
  const catalog = usePlanCatalog(!member && !EMBED_MODE);
  const offer = !member && !EMBED_MODE ? memberOffer(catalog.data?.plans) : null;
  const [price, setPrice] = useState(access.price_yuan);
  const [done, setDone] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  useEffect(() => setPrice(access.price_yuan), [access.price_yuan]);

  const unlock = useMutation({
    mutationFn: () => api.post<AdvancedAccess>(`/projects/${project.id}/advanced/unlock`, credits > 0 ? {} : { expected_price_yuan: price }),
    onSuccess: (next) => {
      void client.invalidateQueries({ queryKey: ["wallet"] });
      void client.invalidateQueries({ queryKey: ["entitlements"] });
      setDone(true);
      timer.current = window.setTimeout(() => {
        client.setQueryData<Project>(["project", project.id], (current) => (current ? { ...current, advanced: next } : current));
        onUnlocked?.(next);
      }, UNLOCK_SETTLE_MS);
    },
    onError: (error) => {
      const detail = error instanceof ApiError ? (error.detail as { code?: string; price_yuan?: string } | undefined) : undefined;
      if (detail?.code === "price_changed" && detail.price_yuan) {
        setPrice(detail.price_yuan);
        toast.error("价格刚调整过", `现在是 ¥${detail.price_yuan}，确认后再开通。`);
      } else if (detail?.code === "charge_confirm_required") {
        toast.error("会员本期次数刚用完", "按这篇的价开通。");
      } else {
        toast.error("没开通成功", (error as Error).message);
      }
      void client.invalidateQueries({ queryKey: ["project", project.id] });
    },
    meta: { quiet: true },
  });

  const LockIcon = done ? LockOpen : Lock;
  const steps = onSteps
    ? <button type="button" onClick={onSteps} className="text-body-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">先看步骤</button>
    : <Link to={`/projects/${project.id}`} className="text-body-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">先看步骤</Link>;

  return (
    <div className={cn("flex justify-center px-4", inline ? "py-6" : "h-full items-center overflow-y-auto py-8")} data-testid="advanced-gate">
      <div className="view-enter w-full max-w-md rounded-3xl border border-border/70 bg-card p-6 surface-shadow">
        <div className="flex items-center justify-between">
          <span
            className={cn(
              "flex size-10 items-center justify-center rounded-2xl transition-colors duration-300",
              done ? "bg-primary text-primary-foreground" : TONE_CHIP[PRO_TONE],
            )}
            aria-hidden
          >
            <LockIcon key={done ? "open" : "locked"} className={cn("size-5", done && "check-pop")} />
          </span>
          <AdvancedBadge />
        </div>
        <h2 className="mt-4 text-lg font-semibold tracking-tight">{done ? "已开通，接着写" : "和助手一起写这篇论文"}</h2>
        <p className="mt-1 text-body-sm leading-6 text-muted-foreground">一句话交代，论文、图表、文件跟着改好。</p>
        <ul className="mt-4 space-y-2 text-body-sm">
          {[
            { icon: MessageCircle, text: "写、改、查、画，说一句就做；动稿子、花钱先问你" },
            { icon: FileText, text: "随时看当前版，Word 在线改，改完存新版" },
            { icon: ListChecks, text: "和按步骤写共用步骤与版本，来回切不丢" },
          ].map(({ icon: Icon, text }) => (
            <li key={text} className="flex gap-2.5">
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span>{text}</span>
            </li>
          ))}
        </ul>

        <div className="mt-5 border-t border-dashed border-border/70 pt-4">
          {credits > 0 ? (
            <p className="flex flex-wrap items-baseline gap-x-2 text-body-sm text-muted-foreground">
              <span className="text-xl font-semibold text-foreground">会员免费</span>
              <span className="tabular-nums line-through" data-testid="advanced-price">¥{price}</span>
              <span className="tabular-nums">{`本期还剩 ${credits} 篇`}</span>
            </p>
          ) : (
            <p className="flex flex-wrap items-baseline gap-x-2 text-body-sm text-muted-foreground">
              <span className="text-xl font-semibold tabular-nums text-foreground" data-testid="advanced-price">¥{price}</span>
              <span>只开这一篇{access.balance_yuan ? ` · 余额 ¥${access.balance_yuan}` : ""}</span>
            </p>
          )}
          {short && !done && <p className="mt-1 text-caption text-destructive">余额不够，先充值再开通。</p>}

          <div className="mt-4">
            {done ? (
              <Button className="w-full rounded-full" disabled data-testid="advanced-unlocked">
                <Check className="check-pop" />
                已开通
              </Button>
            ) : short ? (
              <Button className="press w-full rounded-full" onClick={() => navigate(topup.href)}>{topup.label}</Button>
            ) : (
              <Button className="press w-full rounded-full" loading={unlock.isPending} onClick={() => unlock.mutate()} data-testid="advanced-unlock">
                {credits > 0 ? "会员免费开通" : `开通 ¥${price}`}
              </Button>
            )}
          </div>
          {offer && !done && (
            <Link
              to={`/account/membership?next=${encodeURIComponent(`${here.pathname}${here.search}`)}`}
              className="mt-3 flex items-center justify-center gap-1 text-caption text-foreground underline-offset-4 hover:underline"
              data-testid="advanced-member-offer"
            >
              <Sparkles className="size-3.5 shrink-0" />
              {offer.text}
            </Link>
          )}
          <div className="mt-4 flex items-center justify-center text-caption">{steps}</div>
        </div>
      </div>
    </div>
  );
}
