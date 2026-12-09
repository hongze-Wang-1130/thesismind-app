import { ParticleField } from "@/components/ParticleField";
import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { UserX } from "lucide-react";

import { BRAND_NAME, BrandMark } from "@/brand";
import { PartnerBrand } from "@/components/EmbedViews";
import { SupportContact } from "@/components/SupportContact";
import { ThemeToggle } from "@/components/ThemeToggle";
import { buttonVariants } from "@/components/ui/button";
import { useEmbed } from "@/lib/embed";
import { EMBED_MODE, PARTNER_MODE } from "@/lib/embedMode";
import { useSession } from "@/lib/session";
import { readAccountDisabled } from "@/lib/sessionNotice";
import { cn } from "@/lib/utils";

/** 账号已停用（2026-10-03 后台审计 P1-2）。
 *
 *  后台停用了一位客户，他的任何一个接口都回 403 account_disabled；lib/session.tsx 收到后清掉本机会话、整页跳到这里。
 *  以前他点哪一页都是一句红字，列表页还画成“还没有论文单元”，顶栏照样是已登录——很可能以为论文没了、重新付钱。
 *  照淘宝、京东“账户已冻结”页：说清楚是什么状态、为什么（后台写了原因才有）、找谁（联系客服）；
 *  不说“联系管理员”（客户不知道管理员是谁）。客服：直营是平台的邮箱、微信，托管分站和白标嵌入是这家代理。
 *  原因从 sessionStorage 带过来（lib/sessionNotice.ts），不进地址栏：地址里的话谁都能编一句发给客户。 */
export function AccountDisabledPage() {
  const { signedIn } = useSession();
  const { name, returnUrl } = useEmbed();
  const [notice] = useState(readAccountDisabled);

  // 没有停用记录、又登录着：不是被停用跳过来的（直接打开了这个地址），回首页
  if (!notice && signedIn) return <Navigate to="/" replace />;

  return (
    <div className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-16">
      <ParticleField center={[0.5, 0.5]} quiet={[0.2, 0.26]} density={0.85} />
      {/* 和登录页一样：整页只有这张卡。白标嵌入没有平台首页，标识不做成链接 */}
      {EMBED_MODE ? (
        <div className="absolute left-5 top-5 flex max-w-[60vw] items-center gap-2 font-semibold tracking-tight">
          <PartnerBrand />
        </div>
      ) : (
        <Link to="/" className="absolute left-5 top-5 flex max-w-[60vw] items-center gap-2 font-semibold tracking-tight">
          {PARTNER_MODE ? (
            <PartnerBrand />
          ) : (
            <>
              <BrandMark className="size-7 text-primary" />
              {BRAND_NAME}
            </>
          )}
        </Link>
      )}
      <ThemeToggle className="absolute right-5 top-5" />
      <div className="glass-panel announce-in w-full max-w-md rounded-3xl p-6 sm:p-8">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-muted">
          <UserX className="size-6 text-muted-foreground" strokeWidth={1.75} aria-hidden />
        </span>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">账号已停用</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">这个账号已被停用，暂时不能登录和使用。</p>
        {notice?.reason && (
          <div className="mt-4 rounded-2xl bg-muted/60 px-4 py-3 text-sm">
            <p className="text-xs text-muted-foreground">停用原因</p>
            <p className="mt-1 whitespace-pre-wrap leading-6" data-no-convert>
              {notice.reason}
            </p>
          </div>
        )}
        <p className="mt-4 text-sm leading-6 text-muted-foreground">停用不会删除账号里的论文和余额。有疑问或需要恢复，请联系客服。</p>

        <section className="mt-6 space-y-3 border-t pt-5 text-sm" aria-labelledby="disabled-support">
          <h2 id="disabled-support" className="text-body-lg font-medium">
            联系客服
          </h2>
          <SupportContact note="说明是哪个账号（注册用的手机号或邮箱），客服核实后帮你处理。" />
        </section>

        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          {EMBED_MODE ? (
            returnUrl && (
              <a href={returnUrl} target="_top" rel="noopener" className={cn(buttonVariants({ size: "lg" }), "w-full rounded-full")}>
                {name ? `回到${name}` : "回到原网站"}
              </a>
            )
          ) : (
            <>
              <Link to="/" className={cn(buttonVariants({ size: "lg" }), "w-full rounded-full sm:flex-1")}>
                回首页
              </Link>
              <Link to="/login" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full rounded-full sm:flex-1")}>
                换个账号登录
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
