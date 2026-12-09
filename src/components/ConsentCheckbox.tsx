import { Fragment, forwardRef } from "react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { PARTNER_MODE } from "@/lib/embedMode";
import { useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

/** 注册前的“我已阅读并同意《使用条款》《隐私政策》《免责声明》”（2026-10-03 后台审计 P2-14；合规批加上《免责声明》）。
 *
 *  以前注册页只有一行小字“注册即表示同意…”，没有勾选。淘宝、京东、阿里云注册都要本人勾一下、默认不勾
 *  （《个人信息保护法》第十四条：同意要在充分知情的前提下自愿、明确作出）。没勾就不让注册，点按钮时说清楚要勾什么。
 *  - 平台直营：《使用条款》《隐私政策》《免责声明》（/legal/terms、/legal/privacy、/legal/disclaimer），新标签页打开：
 *    填了一半的注册表不丢。《免责声明》是 10-03 合规批加的：生成的内容只是写作参考、和平台观点无关，注册时就让人看到；
 *  - 托管分站：代理填了服务条款地址的，是代理自己的《服务条款》；没填就不出这一项（分站里不出现平台的法律页）。
 *  密码注册（登录页的注册）、第三方登录第一次新建账号（OAuthCallbackPage）、验证码登录（没注册的号码验证后自动注册，
 *  所以登录也要勾；没勾就点「获取验证码」「登录」弹 ConsentDialog）都用它。勾了就把 agree 和 consentVersion() 一起交给
 *  服务端，时间和版本记在账号上（backend/terms_consent.py）。 */

export type ConsentLink = { label: string; href: string; external: boolean };

/** 平台这一套条款（使用条款、隐私政策、免责声明）的版本：和 backend/terms_consent.py 的 TERMS_VERSION 是同一个值，
 *  条款的意思变了就两边一起往后改（日期即可）。同意时交给服务端，和时间一起记在账号上，以后能分清谁同意的是哪一版。 */
export const TERMS_VERSION = "2026-10-03";

/** 勾了同意交给服务端的那一版：直营站是平台条款的版本；托管分站 / 嵌入里页面上是代理自己的服务条款（或者没有），记 partner */
export function consentVersion(): string {
  return PARTNER_MODE ? "partner" : TERMS_VERSION;
}

/** 这个站点注册时要同意哪几份：legalUrl 是代理品牌里的服务条款地址（只在托管分站用） */
export function consentLinks(legalUrl = ""): ConsentLink[] {
  if (PARTNER_MODE) return legalUrl ? [{ label: "服务条款", href: legalUrl, external: true }] : [];
  return [
    { label: "使用条款", href: "/legal/terms", external: false },
    { label: "隐私政策", href: "/legal/privacy", external: false },
    { label: "免责声明", href: "/legal/disclaimer", external: false },
  ];
}

/** 没勾就点了注册时的那句话 */
export function consentMissingMessage(links: ConsentLink[]): string {
  return `请先阅读并勾选同意${links.map((link) => `《${link.label}》`).join("")}`;
}

export const ConsentCheckbox = forwardRef<
  HTMLInputElement,
  { id: string; links: ConsentLink[]; checked: boolean; onChange: (checked: boolean) => void; invalid?: boolean; className?: string }
>(function ConsentCheckbox({ id, links, checked, onChange, invalid = false, className }, ref) {
  // 英文界面书名号没了，几份之间要补“, ”和“ and ”；中文《》《》之间什么都不加
  const { locale } = useLocale();
  if (!links.length) return null;
  // 一份条款名整个不断开：手机上以前折成“《免 / 责声明》”，放不下就整份换到下一行
  const linkClass = "whitespace-nowrap text-link underline-offset-4 hover:underline";
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-xl px-1 py-1 text-body-sm leading-5 transition-shadow",
        invalid && "bg-destructive/5 ring-1 ring-destructive/40",
        className,
      )}
    >
      <input
        ref={ref}
        id={id}
        type="checkbox"
        checked={checked}
        aria-invalid={invalid || undefined}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-[var(--primary)]"
      />
      {/* 点文字也能勾；点里面的链接只打开条款（标签里的链接不会顺带勾上）。中文《》之间不空格、不加“和”；
          英文界面（i18n 按段替换文字）书名号换成了英文名，几份之间按英文补逗号和 and */}
      <label htmlFor={id} className="cursor-pointer text-muted-foreground">
        我已阅读并同意
        {links.map((link, index) => (
          <Fragment key={link.href}>
            {index > 0 && locale === "en" && <span>{index === links.length - 1 ? " and " : ", "}</span>}
            <ConsentAnchor link={link} className={linkClass} />
          </Fragment>
        ))}
      </label>
    </div>
  );
});

/** 一份条款的链接：新标签页打开，填了一半的表不丢。代理自己的服务条款是站外地址，平台的是站内的法律页。 */
function ConsentAnchor({ link, className }: { link: ConsentLink; className?: string }) {
  return link.external ? (
    <a href={link.href} target="_blank" rel="noopener noreferrer" className={className}>
      {`《${link.label}》`}
    </a>
  ) : (
    <Link to={link.href} target="_blank" rel="noopener" className={className}>
      {`《${link.label}》`}
    </Link>
  );
}

/** 没勾同意就点了「获取验证码」或「登录」时弹的小框（2026-10-03，验证码登录）。照美团、京东、拼多多的登录页：
 *  不只是一句红字让人回头找勾选框，而是把这几份条款列出来（点开是新标签页），给「同意并继续」「不同意」两个按钮——
 *  同意 = 替他勾上，接着做刚才那件事（发验证码 / 登录）；不同意 = 关掉，什么都不做。关掉弹窗也算不同意。 */
export function ConsentDialog({
  open,
  links,
  onAgree,
  onDecline,
}: {
  open: boolean;
  links: ConsentLink[];
  onAgree: () => void;
  onDecline: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(value) => !value && onDecline()} title="请先阅读并同意" size="sm">
      <p className="text-sm leading-6 text-muted-foreground">为了保障你的权益，继续之前请阅读并同意以下条款：</p>
      <ul className="mt-2 space-y-1.5 text-sm">
        {links.map((link) => (
          <li key={link.href}>
            <ConsentAnchor link={link} className="text-link underline-offset-4 hover:underline" />
          </li>
        ))}
      </ul>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={onDecline}>
          不同意
        </Button>
        <Button type="button" onClick={onAgree}>
          同意并继续
        </Button>
      </div>
    </Dialog>
  );
}
