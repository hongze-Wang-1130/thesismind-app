import { Check } from "lucide-react";
import { Link } from "react-router-dom";

import { buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { type PublicQuote, usePublicAddons, usePublicItems, wordsLabel, yuanShort } from "@/features/billing/billingApi";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";

/** 首页的价格明细弹层与“开始写”的去处（从 pages/HomePage.tsx 搬来，2026-12-05 双入口第 2 期：老首屏的价格一行和新的开始框都用它）。 */

/** 首页上“开始写”的去处：登录了去「我的论文」，没登录先去注册、注册完回来（以前主按钮把新访客送进登录页） */
export function useStartHref(target = "/projects/new"): string {
  const { signedIn } = useSession();
  return signedIn ? target : `/register?next=${encodeURIComponent(target)}`;
}

/** “开始写”那几枚按钮上的字：一律“开始写论文”（2026-12-06 用户定；去处是写论文页，没登录先注册再回来，useStartHref） */
export function StartText() {
  return <>开始写论文</>;
}

/** 价格明细里、确认页上都写的三句 */
// 不写"一般要多久"（10-15 用户：全系统不报时长）
const PROMISES = ["没生成成功，自动退款", "导师意见修改不另收费", "生成时可以关掉页面"];

function PriceRow({ label, value, sub, strong }: { label: React.ReactNode; value: React.ReactNode; sub?: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-2.5">
      <dt className="min-w-0 text-sm">
        <span>{label}</span>
        {sub && <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{sub}</span>}
      </dt>
      <dd className={cn("shrink-0 text-sm tabular-nums", strong && "font-semibold")}>{value}</dd>
    </div>
  );
}

/** 价格明细：千字价、1 万字多少、不分专业都能加的加项、任务书这类文件每次多少、修改不另收费；数字全读接口 */
export function PriceDetails({ open, onOpenChange, quote }: { open: boolean; onOpenChange: (open: boolean) => void; quote?: PublicQuote }) {
  const addons = usePublicAddons(10000, open);
  const items = usePublicItems(open);
  const start = useStartHref();
  const stages = (items.data?.items ?? []).filter((item) => item.group === "stage");
  const words = quote?.word_count || 10000;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="价格明细"
      description="按字数计价。这一篇的准确价格在下单确认页，按你的专业和字数算，确认了才付款。"
    >
      <div className="space-y-5 text-left">
        <dl className="divide-y divide-border/60 rounded-xl border">
          <PriceRow label="全文初稿" value={quote ? `每千字 ¥${yuanShort(quote.per_kilo)}` : "—"} />
          {/* 会员折扣只打在总价上（pricing._discounted_quote），千字价是折前的：先摆折前的那个数，再摆折扣和会员价，
              “每千字价 × 字数”才对得上（2026-10-04 对账审计 P2-17） */}
          {quote && Number(quote.discount_yuan ?? 0) > 0 ? (
            <>
              <PriceRow label={wordsLabel(words)} value={`约 ¥${yuanShort(quote.list_price_yuan)}`} />
              <PriceRow label={`会员折扣（${quote.discount_pct ?? 0}%）`} value={`−¥${yuanShort(quote.discount_yuan)}`} />
              <PriceRow label="会员价" value={`约 ¥${yuanShort(quote.price_yuan)}`} strong />
            </>
          ) : (
            quote && <PriceRow label={wordsLabel(words)} value={`约 ¥${yuanShort(quote.price_yuan)}`} strong />
          )}
          {(addons.data?.items ?? []).map((addon) => (
            <PriceRow
              key={addon.key}
              label={addon.name}
              sub={addon.description || undefined}
              value={addon.unit === "per_kilo" ? `+¥${yuanShort(addon.price_yuan)}/千字` : `+¥${yuanShort(addon.amount_yuan || addon.price_yuan)}`}
            />
          ))}
          {stages.map((item) => (
            <PriceRow key={item.item} label={item.label} value={item.charge ? `¥${yuanShort(item.price_yuan)} / 次` : "不收费"} />
          ))}
          <PriceRow label="按导师意见修改" value="不另收费" />
        </dl>
        <ul className="space-y-1.5">
          {PROMISES.map((line) => (
            <li key={line} className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <Check className="size-3.5 shrink-0 text-foreground/70" strokeWidth={2.5} />
              {line}
            </li>
          ))}
        </ul>
        <Link to={start} onClick={() => onOpenChange(false)} className={cn(buttonVariants({ size: "lg" }), "w-full rounded-full")}>
          <StartText />
        </Link>
      </div>
    </Dialog>
  );
}

