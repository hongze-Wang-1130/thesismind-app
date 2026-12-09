import { ArrowRight, Check } from "lucide-react";
import { Link } from "react-router-dom";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { CopyButton, CopyLine, Section, Tile } from "@/features/agent-console/ConsoleParts";
import { type ConsoleBilling, type ConsoleOverview, billingPlain, money, multiplierText, percent } from "@/features/agent-console/consoleApi";
import { cn } from "@/lib/utils";

/** 概览：上手清单（第一次用时放最上面，做完一步打一个勾，照 Stripe Connect 的开户清单）、名下客户、近 30 天订单与成交额
 *  （预存模式是零售额）、钱包余额或本月佣金、分站地址。 */

type Step = {
  key: string;
  done: boolean;
  optional?: boolean;
  title: string;
  body: string;
  /** 去做这一步的地方；copy 有值时按钮是“复制分站地址” */
  to?: string;
  action?: string;
  copy?: string;
};

function steps(data: ConsoleOverview): Step[] {
  const agent = data.agent;
  const prepaid = agent.billing_mode === "prepaid";
  const list: Step[] = [
    {
      key: "brand",
      done: Boolean(agent.brand_configured),
      title: "设好品牌",
      body: agent.brand_configured
        ? `客户在分站上看到的是「${agent.display_name}」和你的 logo、客服联系方式。`
        : `客户在分站上看到的名称、logo 和客服联系方式。现在用的是代理名称「${agent.display_name}」，确认一下再保存。`,
      to: "/agent/site#brand",
      action: agent.brand_configured ? "改一改" : "去设置",
    },
    {
      key: "share",
      // 按自己注册来的客户算：用接口替客户开的号不说明地址发出去了（老后端没有这个数时退回客户总数）
      done: (data.signup_customers ?? data.customers) > 0,
      title: "把分站地址发给客户",
      body: "发到朋友圈、群里或公众号菜单。有客户在你的分站（或你自己的网站）上注册后，这一步自动打勾；用接口开的号不算。",
      copy: agent.site_enabled ? agent.site.path_url : "",
      to: "/agent/site",
      action: "看地址",
    },
  ];
  if (prepaid) {
    list.push({
      key: "wallet",
      done: Boolean(data.wallet?.funded),
      title: "往钱包里预存",
      body: `客户用的余额从你的钱包里出：先联系平台往钱包加款，再到「客户」里给客户划余额（划 ${Number((100 * (data.wallet?.retail_multiplier ?? 1)).toFixed(2))} 元扣 100 元）。`,
      to: "/agent/wallet",
      action: "看怎么加款",
    });
  }
  list.push({
    key: "key",
    done: agent.api_key.configured,
    optional: true,
    title: "接进自己的网站或系统",
    body: "要嵌进自己的网站、自建前端或让程序替客户下单：看开发者文档、生成代理密钥。只用分站就不用管这一步。",
    to: "/agent/developer",
    action: agent.api_key.configured ? "已生成密钥" : "去开发对接",
  });
  return list;
}

function Checklist({ data }: { data: ConsoleOverview }) {
  const list = steps(data);
  const required = list.filter((step) => !step.optional);
  const doneCount = required.filter((step) => step.done).length;
  const next = list.find((step) => !step.done && !step.optional);
  return (
    <Section
      title="上手清单"
      tip="第一次用代理后台，照着做完这几步就能开张。每一步做完会自动打勾。"
      action={
        <span className="text-xs text-muted-foreground tabular-nums">
          已完成 {doneCount} / {required.length}
        </span>
      }
    >
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden>
        <div
          className="h-full rounded-full bg-success transition-[width] duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
          style={{ width: `${required.length ? (doneCount / required.length) * 100 : 0}%` }}
        />
      </div>
      <ol className="space-y-3">
        {list.map((step, index) => {
          const current = next?.key === step.key;
          return (
            // 行尾的动作（“看怎么加款”“改一改”）在手机、平板和窄一些的电脑上单独一行、和说明左对齐，宽屏才放在右边：
            // 代理后台左边有菜单，内容区不宽，以前动作从右边把说明挤成一列窄条（10-16 折行体检）
            <li key={step.key} className={cn("grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 rounded-xl p-2 transition-colors duration-300 xl:grid-cols-[auto_minmax(0,1fr)_auto]", current && "bg-secondary/50")}>
              <span
                className={cn(
                  "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors duration-300",
                  step.done ? "bg-success text-success-foreground" : current ? "bg-primary text-primary-foreground" : "bg-secondary",
                )}
                aria-label={step.done ? "已完成" : "未完成"}
              >
                {step.done ? <Check className="size-3.5" /> : index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  <span className={cn(step.done && "text-muted-foreground")}>{step.title}</span>
                  {step.optional && <Badge variant="muted">可选</Badge>}
                </span>
                <span className="block text-body-sm leading-relaxed text-muted-foreground" data-no-convert>
                  {step.body}
                </span>
              </span>
              <span className="col-start-2 flex flex-wrap items-center gap-2 empty:hidden xl:col-start-3 xl:row-start-1 xl:justify-end">
                {step.copy && !step.done ? <CopyButton text={step.copy} label="复制分站地址" /> : null}
                {step.to && !(step.copy && !step.done) && (
                  <Link
                    to={step.to}
                    className={cn(
                      current ? buttonVariants({ size: "sm" }) : "group inline-flex items-center gap-1 text-body-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline",
                    )}
                  >
                    {step.action}
                    <ArrowRight className="size-3.5 transition-transform duration-300 group-hover:translate-x-0.5 motion-reduce:transition-none" />
                  </Link>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

/** 计费模式与一句话说明：分成代理以为往钱包里存钱就能给客户扣款（2026-10-22 线上真事），首页直接写明钱怎么走。
 *  预存模式另摆“名下客户余额合计 / 钱包可划余额”：客户下单回余额不足时，先看这两个数。 */
function BillingCard({ billing }: { billing: ConsoleBilling }) {
  const prepaid = billing.mode === "prepaid";
  const direct = billing.mode === "wallet";
  return (
    <Section
      title="计费模式"
      tip={
        direct
          ? "每一单直接从你的代理钱包按平台价扣，不用给客户划余额；钱包不够时客户下单回 402，请联系平台加款。"
          : prepaid
            ? "客户下单扣的是客户自己的余额：余额不够时先到「客户」里给他划余额（或用代理接口 /credit）。"
            : "客户的钱不经过你的代理钱包：客户余额不够请客户自己充值。"
      }
      action={<Badge variant="secondary">{billing.label}</Badge>}
    >
      <p className="text-sm leading-relaxed text-muted-foreground" data-no-convert>
        {billing.summary}
      </p>
      {direct && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-secondary/50 p-3">
            <p className="text-xs text-muted-foreground">代理钱包余额</p>
            <p className="mt-1 text-lg font-semibold tabular-nums tracking-tight">{money(billing.wallet_balance_yuan)}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">每一单按平台价从这里扣</p>
          </div>
          <div className="rounded-xl bg-secondary/50 p-3">
            <p className="text-xs text-muted-foreground">近 30 天消耗</p>
            <p className="mt-1 text-lg font-semibold tabular-nums tracking-tight">{money(billing.spent_30d_yuan)}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">扣款减去退回；明细在「钱包」里，可导出</p>
          </div>
        </div>
      )}
      {prepaid && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-secondary/50 p-3">
            <p className="text-xs text-muted-foreground">名下客户余额合计</p>
            <p className="mt-1 text-lg font-semibold tabular-nums tracking-tight">{money(billing.customer_balance_yuan)}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{billing.customers_with_balance ?? 0} 位客户有余额（零售价）</p>
          </div>
          <div className="rounded-xl bg-secondary/50 p-3">
            <p className="text-xs text-muted-foreground">钱包可划余额</p>
            <p className="mt-1 text-lg font-semibold tabular-nums tracking-tight">{money(billing.wallet_creditable_yuan)}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              钱包 {money(billing.wallet_balance_yuan)} × {multiplierText(billing.retail_multiplier)}，最多还能给客户划这么多
            </p>
          </div>
        </div>
      )}
    </Section>
  );
}

export function ConsoleOverviewView({ data }: { data: ConsoleOverview }) {
  const agent = data.agent;
  const prepaid = agent.billing_mode === "prepaid";
  const plain = billingPlain(agent);
  const setupDone = steps(data).every((step) => step.done || step.optional);
  const checklist = <Checklist data={data} />;
  return (
    <div className="space-y-5">
      {/* 第一次用：清单放最上面；都做完了就挪到最下面，不再占着首屏 */}
      {!setupDone && checklist}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="名下客户" value={`${data.customers} 位`} hint={`近 30 天新增 ${data.new_customers_30d} 位`} />
        <Tile label="近 30 天订单" value={`${data.orders_30d} 单`} hint={`完成 ${data.done_30d} · 进行中 ${data.active_orders}`} delay={50} />
        <Tile
          label={data.sales_label}
          value={money(data.sales_30d_yuan)}
          tip={prepaid ? "近 30 天完成的订单，客户按你的零售价付的钱。" : "近 30 天完成的订单，客户在平台付的钱。"}
          delay={100}
        />
        {prepaid ? (
          <Tile
            label="钱包余额"
            value={money(data.wallet?.balance_yuan)}
            hint={`客户价 = 平台价 × ${multiplierText(data.wallet?.retail_multiplier)}`}
            tip={`你预存在平台的钱（按平台价算）。${plain.tip}`}
            delay={150}
          />
        ) : agent.billing_mode === "wallet" ? (
          <Tile
            label="钱包余额"
            value={money(data.wallet?.balance_yuan)}
            hint="每一单按平台价扣"
            tip={`你预存在平台的钱（按平台价算）。${plain.tip}`}
            delay={150}
          />
        ) : (
          <Tile
            label={`本月佣金（${data.commission?.month ?? ""}）`}
            value={money(data.commission?.month_commission_yuan)}
            hint={`每单拿 ${percent(data.commission?.rate)}`}
            tip="本月完成的订单按分成比例算的佣金，按月结算；生成失败退款的单不算。"
            delay={150}
          />
        )}
      </div>

      {data.billing && <BillingCard billing={data.billing} />}

      <Section
        title="你的分站"
        tip="客户打开这个地址，看到的是你的名称、logo 和颜色；在这里注册的客户都算你的。"
        action={agent.site_enabled ? <Badge variant="success">开通中</Badge> : <Badge variant="muted">已关闭</Badge>}
      >
        <div className="space-y-3">
          <CopyLine value={agent.site.path_url} open={agent.site_enabled} />
          {agent.site.subdomain_url && (
            <p className="text-xs text-muted-foreground">
              子域名 <span className="font-mono">{agent.site.subdomain_url}</span>
              {agent.site.subdomain_live ? "（已开通）" : "（即将开通）"}
            </p>
          )}
          {!agent.site_enabled && <p className="text-sm text-muted-foreground">分站被平台关闭了，客户暂时打不开；有疑问请联系平台客服。</p>}
        </div>
      </Section>

      {setupDone && checklist}
    </div>
  );
}
