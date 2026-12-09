import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock, Sparkles, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { AdvancedBadge } from "@/features/project/AdvancedGate";
import { foldOf, useEntitlements, usePlanCatalog } from "@/features/billing/billingApi";
import { useTopupPath } from "@/features/wallet/walletApi";
import { ApiError, api } from "@/lib/api";
import { PRO_TONE, TONE_TEXT } from "@/lib/tones";
import { cn } from "@/lib/utils";
import type { AdvancedAccess, Project } from "@/types";

/** 开通高级版的卡片（2026-12-06）。
 *
 *  - 普通版的步骤页上点「升级到高级版」（features/project/ProjectActions.tsx 的 UpgradeButton）→ 在按钮旁边浮出开通卡（不是全屏遮罩）：
 *    一句话价值、这篇的开通价、会员怎么更划算、一个主按钮。价格从论文详情的 advanced 来，会员权益从 /plans、/entitlements 来，一个数都不写死。
 *  - 开通成功 → 论文详情里 advanced.open 变真，页面自己换到三栏工作台（features/project/edition.ts）。
 *  - 工作台里 request() 直接放行（进得来的都是开通了的）；中途被服务端拦下（退款后）时论文详情刷新，页面回到步骤页。
 *  - 只写系统真有的能力，不说“AI”。 */

type Pending = { run: () => void; rect: DOMRect | null; what: string };
type LockApi = { locked: boolean; request: (what: string, run: () => void, from?: Element | DOMRect | null) => void };

const LockContext = createContext<LockApi>({ locked: false, request: (_what, run) => run() });

export function useAdvancedLock(): LockApi {
  return useContext(LockContext);
}

export function AdvancedLockProvider({ project, children }: { project: Project; children: React.ReactNode }) {
  const access = project.advanced;
  const locked = access?.open === false;
  const [pending, setPending] = useState<Pending | null>(null);
  const request = useCallback((what: string, run: () => void, from?: Element | DOMRect | null) => {
    if (!locked) {
      run();
      return;
    }
    const rect = from instanceof Element ? from.getBoundingClientRect() : from ?? null;
    setPending({ run, rect, what });
  }, [locked]);
  // 开通了：卡片收起，过一小会儿（锁淡出的动画）接着做刚才那件事
  const wasLocked = useRef(locked);
  useEffect(() => {
    if (wasLocked.current && !locked && pending) {
      const job = pending.run;
      setPending(null);
      window.setTimeout(job, 380);
    }
    wasLocked.current = locked;
  }, [locked, pending]);
  return (
    <LockContext.Provider value={{ locked, request }}>
      <div data-advanced={locked ? "locked" : "open"} className="contents">{children}</div>
      {pending && locked && access && (
        <UnlockCard project={project} access={access} rect={pending.rect} what={pending.what} onClose={() => setPending(null)} />
      )}
    </LockContext.Provider>
  );
}

/** 按钮上的小锁（开通后缩小淡出）。 */
export function LockMark({ className }: { className?: string }) {
  const { locked } = useAdvancedLock();
  return (
    <span aria-hidden className={cn("wb-lockmark inline-flex items-center", !locked && "wb-lockmark-off", className)}>
      <Lock className={cn("size-3", TONE_TEXT[PRO_TONE])} strokeWidth={2.4} />
    </span>
  );
}

const CARD_W = 340;

function place(rect: DOMRect | null): React.CSSProperties {
  if (typeof window === "undefined") return {};
  if (window.innerWidth < 640 || !rect) return {};
  const left = Math.min(Math.max(rect.left + rect.width / 2 - CARD_W / 2, 12), window.innerWidth - CARD_W - 12);
  const below = rect.bottom + 12;
  const fitsBelow = below + 360 < window.innerHeight;
  return fitsBelow ? { left, top: below, width: CARD_W } : { left, bottom: Math.max(12, window.innerHeight - rect.top + 12), width: CARD_W };
}

function UnlockCard({ project, access, rect, what, onClose }: {
  project: Project; access: AdvancedAccess; rect: DOMRect | null; what: string; onClose: () => void;
}) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const ents = useEntitlements();
  const plans = usePlanCatalog();
  const topup = useTopupPath(access.enough_balance === false);
  const [price, setPrice] = useState(access.price_yuan);
  const [style, setStyle] = useState<React.CSSProperties>(() => place(rect));
  const card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => setStyle(place(rect)), [rect]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    const onDown = (event: PointerEvent) => {
      if (card.current && !card.current.contains(event.target as Node)) onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [onClose]);

  // 会员额度：只认开通接口自己报的（access.member_unlocks_left，第 1 期 advanced_access.access 返回）——开通走不走会员额度由服务端定，前端不猜，免得写着免费却扣了钱
  const creditLeft = Number(access.member_unlocks_left || 0);
  const memberFree = creditLeft > 0;
  const isMember = Boolean(ents.data?.member);
  const offer = plans.data?.switches.subscription
    ? plans.data.plans.find((plan) => plan.kind === "subscription" && Number(plan.entitlements.advanced_unlocks_monthly || 0) > 0)
    : undefined;
  const offerLine = offer ? [
    `¥${offer.price_yuan}${offer.duration_days && offer.duration_days >= 28 && offer.duration_days <= 31 ? "/月" : ""}`,
    `含 ${Number(offer.entitlements.advanced_unlocks_monthly)} 篇高级版`,
    offer.entitlements.site_discount_pct ? `全站${foldOf(Number(offer.entitlements.site_discount_pct))}折` : "",
  ].filter(Boolean) : [];

  const unlock = useMutation({
    mutationFn: () => api.post<AdvancedAccess>(`/projects/${project.id}/advanced/unlock`, { expected_price_yuan: price }),
    onSuccess: (next) => {
      client.setQueryData<Project>(["project", project.id], (current) => (current ? { ...current, advanced: next } : current));
      for (const key of ["wallet", "entitlements"]) void client.invalidateQueries({ queryKey: [key] });
      toast.success("已开通高级版", "这篇论文的改写、答辩、检查都能用了。");
    },
    onError: (error) => {
      const detail = error instanceof ApiError ? (error.detail as { code?: string; price_yuan?: string } | undefined) : undefined;
      if (detail?.code === "price_changed" && detail.price_yuan) {
        setPrice(detail.price_yuan);
        toast.error("价格刚调整过", `现在是 ¥${detail.price_yuan}，确认后再开通。`);
      } else {
        toast.error("没开通成功", (error as Error).message);
      }
      void client.invalidateQueries({ queryKey: ["project", project.id] });
    },
    meta: { quiet: true },
  });
  const short = access.enough_balance === false && !memberFree;

  return createPortal(
    <div
      ref={card}
      role="dialog"
      aria-label="开通高级版"
      data-testid="unlock-card"
      style={style}
      className={cn(
        "glass-panel fixed z-[70] rounded-3xl p-5 shadow-float [animation:wb-card-in_260ms_var(--ease-apple)_both] motion-reduce:[animation:none]",
        "max-sm:inset-x-3 max-sm:bottom-3",
      )}
    >
      <div className="flex items-start gap-3">
        <AdvancedBadge />
        <span className="flex-1" />
        <button type="button" onClick={onClose} aria-label="关闭" className="-mr-1.5 -mt-1.5 rounded-full p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">
          <X className="size-4" />
        </button>
      </div>
      <p className="mt-3 text-title font-semibold tracking-tight">{what ? `${what}，开通高级版就能用` : "开通高级版"}</p>
      <p className="mt-1 text-body-sm leading-6 text-muted-foreground">这篇论文不限次改：选中就改、逐条接受修订、模拟答辩、一致性检查。</p>
      <div className="mt-4 flex items-baseline gap-2">
        <span className="text-heading-lg font-semibold tabular-nums" data-testid="unlock-price">¥{price}</span>
        <span className="text-caption text-muted-foreground">只开通这一篇</span>
      </div>
      {memberFree ? (
        <p className="mt-1 text-caption text-muted-foreground" data-testid="unlock-member">会员本期还能免费开通 {creditLeft} 篇</p>
      ) : !isMember && offerLine.length > 0 ? (
        <Link to="/account/membership" className="mt-2 flex items-center gap-1.5 rounded-xl bg-muted/60 px-3 py-2 text-caption transition-colors hover:bg-muted"
              data-testid="unlock-member-offer">
          <Sparkles className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1"><span className="font-medium">开会员更划算</span><span className="text-muted-foreground">：{offerLine.join(" · ")}</span></span>
          <span aria-hidden className="text-muted-foreground">›</span>
        </Link>
      ) : null}
      {short && <p className="mt-2 text-caption text-destructive">余额不够，先充值再开通。</p>}
      <div className="mt-4">
        {short ? (
          <Button className="press w-full" onClick={() => navigate(topup.href)}>{topup.label}</Button>
        ) : (
          <Button className="press w-full" loading={unlock.isPending} onClick={() => unlock.mutate()} data-testid="unlock-go">
            {memberFree ? "会员免费开通" : "开通高级版"}
          </Button>
        )}
      </div>
      <p className="mt-2.5 text-center text-2xs text-muted-foreground">按步骤写、一键全出照常能用</p>
    </div>,
    document.body,
  );
}
