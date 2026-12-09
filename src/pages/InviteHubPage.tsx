import { Gift, Share2, UserPlus, Wallet } from "lucide-react";
import { useRef } from "react";
import { Link, Navigate } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { InitialAvatar } from "@/features/promoter/InviteBits";
import { delay, useRevealMotion } from "@/features/promoter/motion";
import { DisabledNotice, InviteBox, JoinButton } from "@/features/promoter/PromoterCard";
import { ShareActions } from "@/features/promoter/ShareKit";
import {
  money,
  type PromoterOverview,
  type PromoterProgram,
  useInvitees,
  usePromoter,
  useProgram,
} from "@/features/promoter/promoterApi";
import { PARTNER_MODE } from "@/lib/embedMode";
import { useSession } from "@/lib/session";
import { fmtBJ, fmtBJMonthDay } from "@/lib/time";
import { cn } from "@/lib/utils";

/** 「邀请有礼」/invite：推广的总入口（顶栏、个人中心、论文列表、成稿后的提示都指到这里）。
 *
 *  用户 2026-10-01：“做的这么不明显怎么推广啊……别人看也看不见，参与不进来的”。照常见的“邀请有礼 / 推荐返佣”页做：
 *  首屏大字“好友下单，你得 X% 佣金”（比例从接口来），下面三步怎么拿、我的收益、我邀请的好友、规则与常见问题。
 *  没登录的人也能看（注册后开通）；能开通的就在这页一键开通；代理名下的账号、管理员看到的是“不能开通”的说明。
 *  收益明细、转余额、提现在个人中心「邀请好友」/account/invite。白标嵌入没有这一页。 */

const PAGE = 20;

function Hero({
  program,
  data,
  signedIn,
  loading,
  failed,
}: {
  program?: PromoterProgram;
  data?: PromoterOverview;
  signedIn: boolean;
  loading: boolean;
  /** 推广中心读不到时的那句话（网络、服务重启） */
  failed?: string;
}) {
  const rate = data?.rate_percent ?? program?.rate_percent;
  let actions: React.ReactNode;
  if (signedIn && failed && !data) {
    actions = <p className="mx-auto max-w-md rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">{failed}</p>;
  } else if (!signedIn) {
    actions = (
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
        <Link to="/register?next=/invite" className={cn(buttonVariants({ size: "lg" }), "press h-12 w-full rounded-full px-8 text-base sm:w-auto")}>
          注册后开通
        </Link>
        <Link to="/login?next=/invite" className="text-sm text-link underline-offset-4 hover:underline">
          已有账号，登录后开通
        </Link>
      </div>
    );
  } else if (loading || !data) {
    actions = <Skeleton className="mx-auto h-12 w-64 rounded-full" />;
  } else if (!data.joined) {
    actions = data.eligible ? (
      <div className="flex flex-col items-center gap-3">
        <JoinButton className="press h-12 rounded-full px-8 text-base" label="一键开通，生成我的邀请链接" />
        <p className="text-body-sm text-muted-foreground">开通不收费，马上拿到邀请链接、二维码和分享海报。</p>
      </div>
    ) : (
      <p className="mx-auto max-w-md rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">{data.ineligible_message}</p>
    );
  } else {
    actions = (
      <div className="mx-auto max-w-xl space-y-4 text-left">
        {data.status === "disabled" && <DisabledNotice />}
        <ShareActions data={data} className="sm:justify-center" />
      </div>
    );
  }
  return (
    <section className="hero-glow px-4 pb-16 pt-8 sm:pb-20">
      {/* 左上角全站同一个「返回」，和别的页面同一个位置（这一页通栏，自己摆在和顶栏同宽的那一列里） */}
      <div className="mx-auto max-w-6xl">
        <BackLink title="邀请有礼" />
      </div>
      <div className="mx-auto max-w-3xl pt-2 text-center sm:pt-8">
        <p className="inv-enter inline-flex items-center gap-2 rounded-full bg-background/70 px-3 py-1 text-sm font-medium ring-1 ring-border" style={delay(0)}>
          <Gift className="size-4 text-success" />
          邀请有礼
        </p>
        {/* 固定两行：“好友下单，/ 你得 X% 佣金”，宽屏也不让“金”字单独掉到第三行 */}
        <h1 className="inv-enter mt-5 text-[clamp(2.1rem,9vw,4.25rem)] font-semibold leading-[1.1] tracking-tight" style={delay(100)}>
          好友下单，
          <br />
          <span className="whitespace-nowrap">
            你得{" "}
            {rate ? <span className="inv-gradient-text tabular-nums">{rate}%</span> : <span className="text-muted-foreground">…</span>} 佣金
          </span>
        </h1>
        <p className="inv-enter mx-auto mt-5 max-w-xl text-title leading-relaxed text-muted-foreground" style={delay(200)}>
          {`好友每次付款，你得实付金额的 ${rate ?? "…"}%。`}
        </p>
        <div className="inv-enter mt-8" style={delay(300)}>
          {actions}
        </div>
        {data?.joined && (
          <div className="inv-enter mx-auto mt-8 max-w-xl text-left" style={delay(380)}>
            <InviteBox data={data} />
          </div>
        )}
      </div>
    </section>
  );
}

function Steps({ minimum }: { minimum?: number }) {
  const steps = [
    // 主按钮已是「复制邀请文案」（一段说明 + 链接 + 邀请码，2026-10-03），这里跟着说
    { icon: Share2, title: "分享给好友", body: "复制邀请文案（带链接和邀请码）、出示二维码，或者生成一张分享海报，发到微信聊天、群里、朋友圈。" },
    { icon: UserPlus, title: "好友注册并下单", body: "好友通过你的链接、二维码或邀请码注册。之后他每次付款，都按实付金额给你记一笔。" },
    {
      icon: Wallet,
      title: "佣金入账",
      body: `好友的订单完成满 7 天后，佣金变成可提现：随时 1:1 转进账户余额，满 ${minimum !== undefined ? money(minimum) : "门槛"} 也能申请提现。`,
    },
  ];
  return (
    <section className="px-4 py-16 sm:py-24">
      <div data-reveal className="text-center">
        <p className="text-sm font-medium text-muted-foreground">怎么拿</p>
        <h2 className="mt-2 text-[clamp(1.75rem,7vw,2.75rem)] font-semibold tracking-tight">三步，拿到佣金。</h2>
      </div>
      <ol className="relative mx-auto mt-10 grid max-w-4xl gap-4 sm:grid-cols-3">
        <span aria-hidden data-reveal className="pointer-events-none absolute left-[16%] right-[16%] top-[58px] hidden sm:block">
          <span className="inv-step-line block h-px w-full bg-border" style={delay(300)} />
        </span>
        {steps.map((step, index) => (
          <li key={step.title} data-reveal className="relative rounded-3xl border bg-card p-6 text-left" style={delay(index * 150)}>
            <div className="flex items-center justify-between">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-secondary">
                <step.icon className="size-5" />
              </span>
              <span className="text-3xl font-semibold tabular-nums text-border">{`0${index + 1}`}</span>
            </div>
            <h3 className="mt-5 text-lg font-semibold">{step.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Earnings({ data }: { data: PromoterOverview }) {
  const earnings = data.earnings;
  const tiles = [
    { label: "待结算", value: money(earnings?.pending_yuan), muted: true },
    { label: "可提现", value: money(earnings?.available_yuan) },
    { label: "已提现", value: money(earnings?.withdrawn_yuan) },
  ];
  return (
    <section className="px-4 pb-6">
      <div data-reveal className="mx-auto max-w-4xl rounded-3xl border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">我的推广收益</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {`邀请注册 ${data.counts?.invited ?? 0} 人，其中已付款 ${data.counts?.paying ?? 0} 人`}
            </p>
          </div>
          <Link to="/account/invite" className="text-sm text-link underline-offset-4 hover:underline">
            收益明细、转余额与提现 →
          </Link>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-3">
          {tiles.map((tile, index) => (
            <div key={tile.label} data-reveal className="rounded-2xl bg-muted/60 p-4" style={delay(100 + index * 90)}>
              <p className="text-xs text-muted-foreground">{tile.label}</p>
              <p className={cn("mt-1 text-lg font-semibold tabular-nums tracking-tight sm:text-2xl", tile.muted && "text-muted-foreground")}>{tile.value}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Invitees() {
  const invitees = useInvitees(true, PAGE);
  const pages = invitees.data?.pages ?? [];
  const rows = pages.flatMap((page) => page.items);
  const total = pages[pages.length - 1]?.total ?? 0;
  return (
    <section className="px-4 py-10">
      <div data-reveal className="mx-auto max-w-4xl">
        <h2 className="text-xl font-semibold tracking-tight">我邀请的好友</h2>
        <p className="mt-1 text-sm text-muted-foreground">只显示打码的称呼。好友付过款就算“已下单”。</p>
        <div className="mt-4">
          {invitees.isLoading ? (
            <Skeleton className="h-24 rounded-2xl" />
          ) : invitees.isError && !invitees.data ? (
            // 读失败不说“还没有好友注册”（2026-10-03 后台审计 P1-2：失败和空分开）
            <LoadError compact title="好友列表加载失败" error={invitees.error} retrying={invitees.isFetching} onRetry={() => void invitees.refetch()} />
          ) : rows.length === 0 ? (
            <p className="rounded-2xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              还没有好友注册。
            </p>
          ) : (
            <>
              <ul className="divide-y rounded-2xl border bg-card">
                {rows.map((item, index) => (
                  <li key={`${item.name}-${item.registered_at}-${index}`} className="bubble-in flex items-center gap-3 px-4 py-3" style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}>
                    <InitialAvatar name={item.name} className="size-8 text-xs" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium" data-no-convert>
                        {item.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">{item.registered_at ? `${fmtBJMonthDay(item.registered_at)} 注册` : "已注册"}</span>
                    </span>
                    <Badge variant={item.status === "ordered" ? "success" : "muted"}>{item.status_label}</Badge>
                  </li>
                ))}
              </ul>
              {invitees.hasNextPage && (
                <Button variant="outline" size="sm" className="mt-3" loading={invitees.isFetchingNextPage} onClick={() => void invitees.fetchNextPage()}>
                  {`再看 ${Math.min(PAGE, total - rows.length)} 位`}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function Rules({ rate = "…", minimumYuan, upcoming }: { rate?: string; minimumYuan?: number; upcoming: PromoterProgram["upcoming_rate"] }) {
  const minimum = minimumYuan !== undefined ? money(minimumYuan) : "门槛";
  const items: { q: string; a: string }[] = [
    {
      q: "佣金怎么算？",
      a: `好友每次付款，按付款那一刻的比例（现在是 ${rate}%）乘以实付的现金计算（平台赠送的余额不计），先记“待结算”；订单完成满 7 天后变成“可提现”。生成失败退款的那一笔会取消；好友退款的，按退款金额冲回。`,
    },
    {
      q: "佣金怎么拿到手？",
      a: `可用的推广收益随时可以 1:1 转进你的账户余额，用来生成论文；满 ${minimum} 也可以申请提现，我们核对后打到你的支付宝或微信。`,
    },
    { q: "好友有优惠吗？", a: "没有。好友的价格和直接注册一样，你拿到的佣金不会让好友多付一分钱。" },
    {
      q: "什么样的好友算我邀请的？",
      a: "好友点你的邀请链接、扫你的二维码或分享海报注册，或者注册时手填你的邀请码，都算你邀请的。一个人只算一次，以第一个邀请他的人为准；只算你直接邀请的人，不算多级。",
    },
    { q: "哪些账号不能开通？", a: "由分销代理开通的账号、管理员账号不能开通推广。" },
    {
      q: "推广资格会被暂停吗？",
      a: "平台可以暂停推广资格：暂停期间邀请链接失效、新的订单不计收益，已有的收益暂时不能转出。有疑问请联系客服。",
    },
  ];
  if (upcoming) {
    items.splice(1, 0, {
      q: "比例会调整吗？",
      a: `会提前写在这里：${fmtBJ(upcoming.effective_at)} 起调整为 ${upcoming.rate_percent}%，之前的订单按当时的比例算，不受影响。`,
    });
  }
  return (
    <section className="px-4 pb-24 pt-10">
      <div data-reveal className="mx-auto max-w-3xl">
        <h2 className="text-xl font-semibold tracking-tight">规则与常见问题</h2>
        <div className="mt-4 divide-y rounded-2xl border bg-card">
          {items.map((item) => (
            <Disclosure
              key={item.q}
              label={<span className="text-body-lg font-medium text-foreground">{item.q}</span>}
              className="px-4 py-4"
              triggerClassName="flex w-full justify-between text-left after:hidden"
            >
              <p className="text-sm leading-relaxed text-muted-foreground">{item.a}</p>
            </Disclosure>
          ))}
        </div>
      </div>
    </section>
  );
}

export function InviteHubPage() {
  const { signedIn } = useSession();
  const program = useProgram(signedIn);
  const overview = usePromoter(signedIn);
  const root = useRef<HTMLDivElement>(null);
  useRevealMotion(root);
  if (PARTNER_MODE) return <Navigate to="/" replace />;
  const data = signedIn ? overview.data : undefined;
  const minimum = data?.withdraw_min_yuan ?? program.data?.withdraw_min_yuan;
  return (
    <div ref={root}>
      <Hero
        program={program.data}
        data={data}
        signedIn={signedIn}
        loading={signedIn && overview.isLoading}
        failed={overview.isError ? (overview.error as Error | null)?.message || "推广信息暂时读不到，请稍后再试" : undefined}
      />
      {data?.joined && <Earnings data={data} />}
      {data?.joined && <Invitees />}
      <Steps minimum={minimum} />
      <Rules
        rate={data?.rate_percent ?? program.data?.rate_percent}
        minimumYuan={minimum}
        upcoming={data?.upcoming_rate ?? program.data?.upcoming_rate ?? null}
      />
    </div>
  );
}
