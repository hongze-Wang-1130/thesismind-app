import { Layers } from "lucide-react";
import { Link } from "react-router-dom";

import { type EntitlementSummary, useEntitlements } from "@/features/billing/billingApi";
import { EMBED_MODE } from "@/lib/embedMode";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";

/** 字数包的总量与用量（2026-12-07 用户：“买了字数包也要有显示总量的地方啊”）。
 *  以前只在会员页写一句“还剩 N 千字”，看不到一共买了多少、用了多少。现在三处都摆：会员页「我现在有的」一条带进度的用量条、
 *  个人中心会员卡的一句话、降重 / 降 AI 率页输入区上方的一枚小标（用的地方就看得到）。
 *  只算还能用的包（生效中）；用完、过期的在「买过的」里。 */

export type PackTotals = { total: number; used: number; left: number; count: number };

/** 生效中的字数包合起来：一共多少千字、用了多少、还剩多少 */
export function packTotals(data: EntitlementSummary | undefined): PackTotals {
  const packs = (data?.packs ?? []).filter((grant) => grant.credit_key === "rewrite_kchars" && grant.state === "active");
  let total = 0;
  let used = 0;
  for (const grant of packs) {
    total += Number(grant.quantity_total) || 0;
    used += Number(grant.quantity_used) || 0;
  }
  // 以服务端算的余量为准（它扣过冻结中的）；老回包没有这一项时用 总量 − 已用
  const serverLeft = data?.rewrite_kchars?.kchars_left;
  const left = Math.max(0, typeof serverLeft === "number" ? serverLeft : total - used);
  if (!packs.length && left > 0) return { total: left, used: 0, left, count: 1 };
  return { total: Math.max(total, left), used: Math.max(0, Math.max(total, left) - left), left, count: packs.length };
}

export function usePackTotals(): PackTotals {
  const { signedIn } = useSession();
  const summary = useEntitlements(signedIn && !EMBED_MODE);
  return packTotals(summary.data);
}

/** 数字不带多余的小数：12 / 12.5 */
function kilo(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** 会员页的用量条：还剩多少（大字）· 共多少 · 已用多少 + 一条进度 */
export function PackMeter({ totals, className }: { totals: PackTotals; className?: string }) {
  if (!totals.total) return null;
  const pct = Math.min(100, Math.max(0, (totals.used / totals.total) * 100));
  return (
    <div className={cn("rounded-2xl border bg-card px-4 py-4 sm:px-5", className)} data-testid="pack-meter">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Layers className="size-4 text-tint-blue" strokeWidth={1.8} />
            字数包{totals.count > 1 ? ` · ${totals.count} 个` : ""}
          </p>
          <p className="mt-1 text-title font-semibold tabular-nums tracking-tight">
            还剩 {kilo(totals.left)} <span className="text-sm font-normal text-muted-foreground">千字</span>
          </p>
        </div>
        <p className="shrink-0 text-right text-sm tabular-nums text-muted-foreground">
          共 {kilo(totals.total)} 千字
          <br />
          已用 {kilo(totals.used)} 千字
        </p>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="字数包已用" aria-valuemin={0} aria-valuemax={totals.total} aria-valuenow={totals.used}>
        <div className="h-full rounded-full bg-tint-blue transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** 用的地方的一枚小标：字数包 82 / 100 千字，点了去会员页 */
export function PackChip({ className }: { className?: string }) {
  const totals = usePackTotals();
  if (!totals.total) return null;
  return (
    <Link to="/account/membership" title="字数包：还剩 / 一共"
      className={cn("press inline-flex items-center gap-1.5 rounded-full bg-tint-blue-soft px-2.5 py-1 text-xs font-medium tabular-nums text-tint-blue", className)}
      data-testid="pack-chip">
      <Layers className="size-3.5" strokeWidth={2} />
      字数包 {kilo(totals.left)} / {kilo(totals.total)} 千字
    </Link>
  );
}
