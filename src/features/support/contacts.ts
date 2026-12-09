import { useQuery } from "@tanstack/react-query";

import { FOOTER_CONTACTS, type FooterContact } from "@/brand";
import { api, apiUrl } from "@/lib/api";
import { PARTNER_MODE } from "@/lib/embedMode";

/** 客服联系方式：后台「客服 → 客服联系方式」按业务线配（backend/support_contacts.py），这里取公开接口。
 *
 *  取法：这条业务线 → 通用（default）→ brand.tsx 里原来写死的常量（FOOTER_CONTACTS）。接口取不到、后台还没填，
 *  页脚和客服页照旧显示原来的邮箱和微信二维码，不会空掉。
 *  托管分站、白标嵌入、前端部署包（PARTNER_MODE）不取：客服是代理自己的，维持原来的逻辑（部署包里常量本来就是空的）。 */

export type ContactLineId = "default" | "thesis_aftersale" | "works_aftersale" | "capstone_handoff";
export type ContactLine = {
  line: string;
  name: string;
  wechat_id: string;
  wechat_qr_url: string;
  work_wechat_qr_url: string;
  work_wechat_url: string;
  phone: string;
  email: string;
  hours: string;
  note: string;
};

type Reply = { lines: Partial<Record<ContactLineId, ContactLine>> };

/** 原来写死的那一份，当作一条通用线 */
function builtin(): ContactLine | null {
  const email = FOOTER_CONTACTS.find((item) => item.kind === "email" && item.href.trim())?.href.replace(/^mailto:/, "") || "";
  const qr = FOOTER_CONTACTS.find((item) => item.kind === "wechat" && item.href.trim())?.href || "";
  if (!email && !qr) return null;
  return { line: "builtin", name: "客服", wechat_id: "", wechat_qr_url: qr, work_wechat_qr_url: "", work_wechat_url: "", phone: "", email, hours: "", note: "" };
}

function absolute(line: ContactLine): ContactLine {
  // 二维码图是平台接口给的相对地址：拼上接口的站点（直营站同源，是空串）
  const fix = (url: string) => (url.startsWith("/api/") ? apiUrl(url) : url);
  return { ...line, wechat_qr_url: fix(line.wechat_qr_url), work_wechat_qr_url: fix(line.work_wechat_qr_url) };
}

/** 页脚那一排图标：邮箱、微信用后台配的（通用那组），其余（GitHub、X……）照旧是常量 */
function footerItems(contact: ContactLine | null): FooterContact[] {
  return FOOTER_CONTACTS.map((item) => {
    if (item.kind === "email" && contact?.email) return { ...item, href: `mailto:${contact.email}` };
    if (item.kind === "wechat" && (contact?.wechat_qr_url || contact?.work_wechat_qr_url)) {
      return { ...item, href: contact.wechat_qr_url || contact.work_wechat_qr_url };
    }
    return item;
  }).filter((item) => item.href.trim());
}

const LINE_IDS: readonly ContactLineId[] = ["default", "thesis_aftersale", "works_aftersale", "capstone_handoff"];

export function isContactLine(value: string | null | undefined): value is ContactLineId {
  return Boolean(value) && (LINE_IDS as readonly string[]).includes(value as string);
}

/** “联系客服”去哪：带上业务线（/support?line=thesis_aftersale），客服页先摆这条线在后台配的那组（论文订单、交付、修改出问题的地方
 *  用论文售后那组，2026-10-20：以前后台配了「论文售后」，门户一处都没用上）。通用线、代理的站点（客服是代理）就是 /support */
export function supportHref(line: ContactLineId = "default"): string {
  return line === "default" || PARTNER_MODE ? "/support" : `/support?line=${line}`;
}

/** 后台配了、和通用那组不一样的业务线（客服页“按业务找人”用）：通用线不在里面；代理的站点是空的 */
export function useContactLines(): ContactLine[] {
  const query = useQuery({
    queryKey: ["support-contacts"],
    queryFn: () => api.get<Reply>("/support/contacts"),
    enabled: !PARTNER_MODE,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  if (PARTNER_MODE) return [];
  const lines = query.data?.lines ?? {};
  return LINE_IDS.filter((id) => id !== "default" && lines[id]).map((id) => absolute(lines[id]!));
}

export function useSupportContacts(line: ContactLineId = "default") {
  const query = useQuery({
    queryKey: ["support-contacts"],
    queryFn: () => api.get<Reply>("/support/contacts"),
    enabled: !PARTNER_MODE,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  if (PARTNER_MODE) return { contact: null, footer: [] as FooterContact[], loading: false };
  const lines = query.data?.lines ?? {};
  const picked = lines[line] ?? lines.default ?? null;
  const contact = picked ? absolute(picked) : builtin();
  return { contact, footer: footerItems(lines.default ? absolute(lines.default) : null), loading: query.isLoading };
}
