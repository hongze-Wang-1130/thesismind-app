import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";

/** 加项（价目第二版，2026-10-03）：按专业能选的附加内容，各有价。
 *
 *  服务端只列「开着、能力已上线、适用这个专业」的（GET /pricing/addons），价按这位客户报（预存代理的客户已乘倍率）。
 *  实证分析、问卷调查在草稿里照旧是 empirical / questionnaire 两个开关（研究方法那几个开关，价格标在开关旁边）；
 *  别的加项（以后的程序开发……）把 key 存进草稿的 addons。preselected 的先替客户勾上，客户能取消；
 *  确认页逐项列出每一项多少钱——没有藏起来的加项。 */

export type AddonOffer = {
  key: string;
  name: string;
  capability: string;
  capability_label: string;
  /** 非空（empirical / questionnaire）= 草稿里用这个开关表示；空 = key 存进 addons */
  request_flag: string;
  unit: "per_doc" | "per_kilo";
  unit_label: string;
  price_yuan: string;
  /** 带了字数时：这一单这一项多少钱 */
  amount_yuan?: string;
  mode: "optional" | "recommended";
  suggested: boolean;
  preselected: boolean;
  description: string;
  /** 这篇论文用不用得上（综述题的问卷 / 实证是 false：照样列出标价，但置灰、不勾，下单也不收） */
  applicable?: boolean;
  /** 用不上时给客户看的原因（ⓘ 里显示） */
  not_applicable_reason?: string;
};

type Offers = { major: string; items: AddonOffer[] };

export function useAddonOffers({
  major,
  title,
  requirements,
  degreeLevel,
  words,
}: {
  major: string;
  title: string;
  requirements?: string;
  degreeLevel?: string;
  words?: number;
}) {
  const params = new URLSearchParams({
    major: major.trim(),
    title: title.trim(),
    requirements: (requirements || "").trim(),
    degree_level: degreeLevel || "",
    words: String(words || 0),
  });
  return useQuery({
    queryKey: ["addon-offers", params.toString()],
    queryFn: () => api.get<Offers>(`/pricing/addons?${params.toString()}`),
    enabled: Boolean(major.trim()),
    staleTime: 60 * 1000,
  });
}

/** 输入停下来再问服务端：题目、要求边打字边请求既慢又闪（和 MethodAdvisor 同一个节奏）。 */
export function useDebouncedValue<T>(value: T, delay = 500) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

/** 价格怎么写：每篇的写这一项的价；每千字的写单价，带了这一单的金额再写“约多少”。 */
export function offerPrice(offer: AddonOffer): string {
  if (offer.unit === "per_kilo") {
    return offer.amount_yuan ? `¥${offer.price_yuan}/千字（约 ¥${offer.amount_yuan}）` : `¥${offer.price_yuan}/千字`;
  }
  return `¥${offer.amount_yuan || offer.price_yuan}`;
}

/** 草稿里存的加项（实证 / 问卷之外的）：没这个键 = 还没选过（null，按系统建议先勾），空列表 = 一项都不要。 */
export function savedAddons(draft: Record<string, unknown>): string[] | null {
  const value = draft?.addons;
  if (!Array.isArray(value)) return null;
  return value.map((item) => String(item));
}
