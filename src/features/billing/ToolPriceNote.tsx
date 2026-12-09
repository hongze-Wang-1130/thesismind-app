import { useCatalogProduct } from "@/components/NotFound";
import { useItemQuote } from "@/features/billing/billingApi";

/** 按次收费的工具（目录里 billing=per_use：答辩稿、答辩 PPT）标题下的一行价：没有每日免费次数，按目录给的 price_item 报价——
 *  和论文里那一步同一项、同一个价：开着就写每次多少钱，关着就是免费、什么都不写。
 *
 *  有每日免费次数的工具这里什么都不写（2026-10-15 用户：“全系统不要加这个提示词”——以前每个小工具、绘图工具标题下面都有一行
 *  “今天还能免费用 N 次；用完之后每次 ¥…，用前会先问你”）：用完的那一刻服务端回 402 / 429，全站的 ChargeConfirmHost 自动弹
 *  「今天的免费次数用完了」（features/billing/FreeQuotaDialog.tsx），价、会员、充值都在那个框里说。 */

export function ToolPriceNote({ toolId, route }: {
  /** 产品目录里的 id（地址里的工具名也行） */
  toolId?: string;
  /** 这个工具页在目录里登记的地址；不给按 /tools/<toolId> 找 */
  route?: string;
}) {
  const { product: entry } = useCatalogProduct(route ?? (toolId ? `/tools/${toolId}` : null));
  const perUse = entry?.billing === "per_use" ? entry.price_item ?? "" : "";
  // 目录回来才知道这个工具是不是按次收费：没回来、或者有每日免费次数的，都不报价
  const quote = useItemQuote(perUse, Boolean(perUse));
  const data = quote.data;
  if (!perUse || !data?.charge) return null;
  return (
    <p className="text-sm text-muted-foreground" aria-live="polite">
      每次 <span className="font-medium text-foreground tabular-nums">¥{data.price_yuan}</span>
      ，没做成自动退回
    </p>
  );
}
