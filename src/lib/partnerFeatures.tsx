import { Navigate } from "react-router-dom";

import { useEmbed } from "@/lib/embed";
import type { PartnerFeatureKey, PartnerFeatures } from "@/lib/embedBrand";
import { PARTNER_MODE } from "@/lib/embedMode";

export type { PartnerFeatureKey, PartnerFeatures } from "@/lib/embedBrand";

/** 代理那边能用哪些功能（后台「代理与推广 → 代理可用的功能」，服务端 partner_features）。
 *  代理分站、白标嵌入、前端部署包从品牌接口的 features 读（/embed/brand/public、/embed/brand、换票回包），不在前端写死；
 *  直营全开。还没拿到品牌时按保守的来：论文和工具照常（一直对代理开放），毕业设计三块先不露出来。 */
const ALL_ON: PartnerFeatures = { thesis: true, tools: true, capstone_auto: true, works: true, capstone_handoff: true };
const UNKNOWN: PartnerFeatures = { thesis: true, tools: true, capstone_auto: false, works: false, capstone_handoff: false };

export function usePartnerFeatures(): { known: boolean; features: PartnerFeatures } {
  const { brand } = useEmbed();
  if (!PARTNER_MODE) return { known: true, features: ALL_ON };
  return brand?.features ? { known: true, features: brand.features } : { known: false, features: UNKNOWN };
}

/** 目录里一个功能归哪一项开关（和服务端 partner_features.product_feature 同一张表）。毕设开发两档有一档开着就列。 */
export function productAllowed(productId: string, features: PartnerFeatures): boolean {
  if (productId === "capstone-dev") return features.capstone_auto || features.capstone_handoff;
  if (productId === "sample-search") return features.works;
  if (productId === "thesis-project") return features.thesis;
  if (productId === "support") return true;
  return features.tools;
}

/** 路由守门：这一项对代理关着就回 ``fallback``（默认首页；专人对接的需求单回客服页——代理那边的客服是代理自己的）。
 *  还不知道时先不渲染；直营原样渲染。 */
export function PartnerFeatureGate({ feature, fallback = "/", children }: {
  feature: PartnerFeatureKey;
  fallback?: string;
  children: React.ReactNode;
}) {
  const { known, features } = usePartnerFeatures();
  if (!PARTNER_MODE) return <>{children}</>;
  if (!known) return null;
  return features[feature] ? <>{children}</> : <Navigate to={fallback} replace />;
}

/** 专人对接（人工需求单）能不能用：直营能；代理那边看开关（一期默认关）。 */
export function useHandoffAllowed(): boolean {
  return usePartnerFeatures().features.capstone_handoff;
}
