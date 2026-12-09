import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useItemQuote } from "@/features/billing/billingApi";
import { api } from "@/lib/api";
import { markPriceShown, onPriceTouched } from "@/lib/chargeConfirm";
import type { Catalog } from "@/types";

/** 这个工具下一次用要不要钱、多少钱（主按钮上的那一小段价，2026-12-06 小额付款不再确认）。
 *
 *  - 今天还有免费次数、会员不限次、这一项没开收费：不要钱，按钮上什么都不加；
 *  - 按次收费的工具（答辩稿、答辩 PPT）、今天的免费次数用完了：返回这一次的价。
 *
 *  显示出来的价登记到 lib/chargeConfirm.ts：点下去服务端报的价和这里显示的一分不差、金额不超过免确认上限时不再弹确认框；
 *  对不上（价刚改过、页面还显示着免费）照旧弹框，绝不按客户没看到的价付。 */
export function useToolPrice(productId: string): string | null {
  // 和全站读目录的是同一个缓存（components/NotFound.tsx 的 useCatalogProduct）
  const catalog = useQuery({ queryKey: ["catalog"], queryFn: () => api.get<Catalog>("/catalog"), staleTime: 5 * 60 * 1000 });
  const product = catalog.data?.products.find((entry) => entry.id === productId);
  const client = useQueryClient();
  const item = !product ? "" : product.billing === "per_use" ? product.price_item ?? "" : `tool.${product.id}`;
  const quote = useItemQuote(item, Boolean(item));
  const data = quote.data;
  // 有每日免费次数的工具：只有“今天的免费次数用完了”（free_left 正好是 0）才要钱；不限次、读不到次数都按不要钱
  const free = !data?.charge || (product?.billing !== "per_use" && data.free_left !== 0);
  const price = !item || !data || free ? null : data.price_yuan;

  useEffect(() => {
    if (!item || !price) return undefined;
    return markPriceShown(item, price);
  }, [item, price]);
  // 这一项刚报过价 / 刚扣过钱（免费次数刚用完）：重新读一次，按钮从不带价变成带价
  useEffect(() => {
    if (!item) return undefined;
    return onPriceTouched((touched) => {
      if (touched === item) void client.invalidateQueries({ queryKey: ["item-quote", item] });
    });
  }, [client, item]);
  return price;
}

/** 主按钮文字后面的那一小段价：「开始分析 · ¥0.50」。不要钱时什么都不渲染。 */
export function PayTag({ product }: { product: string }) {
  const price = useToolPrice(product);
  if (!price) return null;
  return (
    <span className="tabular-nums opacity-80" data-testid="pay-tag">
      {" · "}¥{price}
    </span>
  );
}
