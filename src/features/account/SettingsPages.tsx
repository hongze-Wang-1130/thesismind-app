import { IdentityCard } from "@/components/IdentityCard";
import { PartnerContact, PartnerMark } from "@/components/EmbedViews";
import { AccountHeader } from "@/features/account/AccountChrome";
import { useEmbed } from "@/lib/embed";

/** 个人中心里几张简单的子页面：账号与安全、联系客服（代理的客户）。
 *  原来的「消息通知」一页 2026-10-03 撤了（用户：“这个我感觉没有必要吧，客户没有必要选择这个”）：短信提醒只剩
 *  「账号与安全」里的一个开关（IdentityCard 的「接收短信提醒」），老地址 /account/notifications 转到账号与安全。 */

/** 「账号与安全」：登录密码、手机号、邮箱、接收短信提醒、第三方账号（IdentityCard）。白标嵌入没有这一页（账号由代理开、不能改绑），路由里转走。 */
export function SecurityPage() {
  return (
    <>
      <AccountHeader title="账号与安全" />
      <IdentityCard />
    </>
  );
}

/** 「联系客服」：代理的客户（白标嵌入、托管分站）的客服就是这家代理，平台的客服工单不出现。
 *  充值也找代理的（嵌入一律是、分站里这家的预存客户）：“联系某某充值”、/account#topup、/support 都落到这里。 */
export function ServicePage() {
  const { brand, name, partnerTopUp } = useEmbed();
  const who = name || "客服";
  return (
    <>
      <AccountHeader
        title="联系客服"
        description={partnerTopUp ? `充值、售后都由${who}负责，按下面的方式联系。` : `用的时候遇到问题，找${who}。`}
      />
      <section id="topup" className="max-w-xl rounded-2xl border bg-card p-5 sm:p-6">
        <div className="mb-5 flex items-center gap-3 border-b border-border/60 pb-5">
          <PartnerMark brand={brand} className="size-11 text-base" />
          <div className="min-w-0">
            <p className="truncate text-body-lg font-semibold" data-no-convert>
              {name}
            </p>
            <p className="text-xs text-muted-foreground">{partnerTopUp ? "充值与售后" : "客服"}</p>
          </div>
        </div>
        <PartnerContact brand={brand} />
      </section>
    </>
  );
}
