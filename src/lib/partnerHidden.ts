import { PARTNER_MODE } from "@/lib/embedMode";
import { type PartnerFeatures, productAllowed, usePartnerFeatures } from "@/lib/partnerFeatures";
import type { Product } from "@/types";

/** 代理分站、白标嵌入、前端部署包上不摆的功能：按后台「代理可用的功能」开关（服务端 partner_features，品牌接口的 features），
 *  2026-10-21 起不再写死——以前一期写死藏毕设成品（sample-search）、毕设开发（capstone-dev）。
 *  顶栏下拉、窄屏「全部功能」、手机「全部功能」整页、页脚目录都过这一道；服务端对关着的功能回 403 partner_feature_closed。 */
export function visibleProducts(products: Product[], features?: PartnerFeatures | null): Product[] {
  if (!PARTNER_MODE || !features) return products;
  return products.filter((item) => productAllowed(item.id, features));
}

/** 组件里用：按当前的开关过滤目录（还没拿到开关时毕业设计先不露出来）。 */
export function useVisibleProducts(products: Product[]): Product[] {
  const { features } = usePartnerFeatures();
  return visibleProducts(products, features);
}
