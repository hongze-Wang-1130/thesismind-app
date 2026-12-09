import { Copy } from "lucide-react";

import { PartnerContact } from "@/components/EmbedViews";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { type ContactLineId, useSupportContacts } from "@/features/support/contacts";
import { useEmbed } from "@/lib/embed";
import { PARTNER_MODE } from "@/lib/embedMode";

/** 客服联系方式，不用登录也看得到：
 *  - 平台直营：后台「客服 → 客服联系方式」配的那一组（按业务线：通用 / 论文售后 / 毕设人工对接，没配的用通用那组），
 *    没配、取不到就是 brand.tsx 原来的邮箱、微信（和页脚同一份，features/support/contacts.ts）。客服工单（/support）要登录，
 *    忘了密码、账号被停用、页面打不开的人用不上，所以这里直接摆联系方式；
 *  - 托管分站、白标嵌入：客服是这家代理（品牌里填的文字 / 二维码 / 链接，没填就请他找提供网站的人），不出现平台的联系方式。
 *  找回密码（只绑了邮箱的账号）、账号已停用、页面出错了都用它。note 是给客服带什么话（“说明是哪个账号”）。 */
export function SupportContact({ note, line = "default" }: { note?: string; line?: ContactLineId }) {
  const { brand, name } = useEmbed();
  const { contact } = useSupportContacts(line);
  if (PARTNER_MODE) {
    const partner = brand?.contact;
    if (partner && (partner.text || partner.qr_url || partner.url)) {
      return (
        <div className="space-y-3">
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
          <PartnerContact brand={brand} />
        </div>
      );
    }
    return <p>{name ? `请联系${name}的客服。` : "请联系提供这个网站的老师或客服。"}</p>;
  }
  const email = contact?.email || "";
  const wechatQr = contact?.wechat_qr_url || contact?.work_wechat_qr_url || "";

  async function copy(text: string, label: string, fallback?: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label}已复制`, text);
    } catch {
      if (fallback) window.location.href = fallback;
    }
  }

  return (
    <div className="space-y-3">
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
      {contact?.wechat_id && (
        <div className="flex items-center gap-2">
          <span className="w-8 shrink-0 text-xs text-muted-foreground">微信</span>
          <span className="min-w-0 truncate font-medium" data-no-convert>
            {contact.wechat_id}
          </span>
          <TextButton onClick={() => void copy(contact.wechat_id, "微信号")} aria-label={`复制微信号 ${contact.wechat_id}`}>
            <Copy aria-hidden />
            复制
          </TextButton>
        </div>
      )}
      {contact?.phone && (
        <div className="flex items-center gap-2">
          <span className="w-8 shrink-0 text-xs text-muted-foreground">电话</span>
          <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} className="min-w-0 truncate font-medium" data-no-convert>
            {contact.phone}
          </a>
        </div>
      )}
      {email && (
        <div className="flex items-center gap-2">
          <span className="w-8 shrink-0 text-xs text-muted-foreground">邮箱</span>
          <span className="min-w-0 truncate font-medium" data-no-convert>
            {email}
          </span>
          <TextButton onClick={() => void copy(email, "邮箱", `mailto:${email}`)} aria-label={`复制邮箱 ${email}`}>
            <Copy aria-hidden />
            复制
          </TextButton>
        </div>
      )}
      {wechatQr && (
        <div className="flex items-start gap-2">
          <span className="w-8 shrink-0 pt-0.5 text-xs text-muted-foreground">{contact?.wechat_qr_url ? "微信" : "企微"}</span>
          <figure className="w-32">
            <img src={wechatQr} alt="客服微信二维码" className="aspect-square w-full rounded-lg border bg-white object-contain" />
            <figcaption className="mt-1.5 text-center text-xs text-muted-foreground">微信扫一扫</figcaption>
          </figure>
        </div>
      )}
      {contact?.hours && <p className="text-xs text-muted-foreground">{`服务时间：${contact.hours}`}</p>}
      {contact?.note && <p className="text-xs text-muted-foreground">{contact.note}</p>}
    </div>
  );
}
