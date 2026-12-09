import { Link, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/infotip";
import { PageIntro } from "@/components/ui/page-intro";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError } from "@/components/ui/load-error";
import { ConsoleCustomers } from "@/features/agent-console/ConsoleCustomers";
import { ConsoleDeveloper } from "@/features/agent-console/ConsoleDeveloper";
import { ConsoleOrders } from "@/features/agent-console/ConsoleOrders";
import { ConsoleOverviewView } from "@/features/agent-console/ConsoleOverviewView";
import { ConsoleSite } from "@/features/agent-console/ConsoleSite";
import { ConsoleWallet } from "@/features/agent-console/ConsoleWallet";
import { billingPlain, useConsoleOverview } from "@/features/agent-console/consoleApi";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

/** 代理后台（/agent，docs/agent_program.md §2）：代理的负责人用自己的账号登录就能进。
 *  接口 /api/v1/agent-console/* 只认“当前登录的人是这家代理的所有者”；这里看到的只有你自己名下的客户、订单、钱包和站点，
 *  不出现模型用量、成本、内部状态，也不出现别的代理和平台直营的任何东西。 */

const NAV = [
  { to: "/agent", label: "概览", end: true },
  { to: "/agent/customers", label: "客户" },
  { to: "/agent/orders", label: "订单" },
  { to: "/agent/wallet", label: "钱包与结算" },
  { to: "/agent/site", label: "站点" },
  { to: "/agent/developer", label: "开发对接" },
];

const INTRO = (
  <>
    <b>这是什么：</b>你作为代理的工作台：你的客户、订单、钱和分站都在这里。
    <br />
    <b>第一次用：</b>照「概览」里的上手清单做——设好品牌、把分站地址发给客户（预存模式再往钱包里存钱），做完一步打一个勾。
    <br />
    <b>只用分站</b>的不用管「开发对接」；要接进自己的网站或系统，再去那里看文档、生成密钥。
  </>
);

function ConsoleNav() {
  return (
    <nav aria-label="代理后台" className="no-scrollbar -mx-4 mb-5 flex gap-1 overflow-x-auto px-4 lg:sticky lg:top-20 lg:mx-0 lg:mb-0 lg:flex-col lg:self-start lg:overflow-visible lg:px-0">
      {NAV.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            cn(
              "shrink-0 rounded-full px-3.5 py-1.5 text-sm transition-all duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none lg:rounded-lg lg:px-3",
              isActive ? "glass font-medium text-foreground shadow-xs" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}

function NotAgent({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <p className="text-lg font-semibold">你还不是代理</p>
      <p className="mt-2 text-sm text-muted-foreground">{message}</p>
      <Link to="/partner" className={cn(buttonVariants({ size: "lg" }), "mt-6 rounded-full")}>
        了解并申请
      </Link>
    </div>
  );
}

export function AgentConsolePage() {
  const overview = useConsoleOverview();
  const location = useLocation();
  // 读的时候、不是代理、读不到：左上角照样有「返回」（几个页签算一页，返回是回进后台之前的那一页）
  if (overview.isLoading) {
    return (
      <div>
        <BackLink title="代理后台" />
        <Skeleton className="h-96" />
      </div>
    );
  }
  if (overview.error) {
    const error = overview.error;
    return (
      <div>
        <BackLink title="代理后台" />
        {error instanceof ApiError && error.status === 403 ? (
          <NotAgent message={error.message} />
        ) : (
          <LoadError title="代理后台暂时打不开" error={overview.error} retrying={overview.isFetching} onRetry={() => void overview.refetch()} />
        )}
      </div>
    );
  }
  if (!overview.data) return null;
  const data = overview.data;
  const agent = data.agent;
  // 以前这里只写“预存 ×1.200”，代理看不懂：换成大白话，ⓘ 里举例说清钱怎么走
  const plain = billingPlain(agent);

  return (
    <div className="space-y-6">
      <div>
      <BackLink title="代理后台" />
      <PageIntro pageKey="agent-console" title="代理后台" intro={INTRO}>
        <span className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium" data-no-convert>
            {agent.display_name}
          </span>
          <Badge variant="muted" className="font-mono" title="代理编号：分站地址、对接里都用它">
            {agent.code}
          </Badge>
          <span className="inline-flex items-center gap-1">
            <Badge variant="secondary">{plain.badge}</Badge>
            <InfoTip text={plain.tip} />
          </span>
        </span>
      </PageIntro>
      </div>
      {agent.disabled && (
        <p className="rounded-xl bg-warning/10 px-4 py-3 text-sm">
          你的代理账号已被平台停用：分站、嵌入和代理密钥暂时都不能用，这里只能查看。有疑问请联系平台客服。
        </p>
      )}
      <div className="lg:grid lg:grid-cols-[10.5rem_minmax(0,1fr)] lg:gap-8">
        <ConsoleNav />
        {/* 换页时内容轻轻浮上来（系统关了动效就直接切） */}
        <div key={location.pathname} className="announce-in min-w-0">
          <Routes>
            <Route index element={<ConsoleOverviewView data={data} />} />
            <Route path="customers" element={<ConsoleCustomers agent={agent} />} />
            <Route path="orders" element={<ConsoleOrders />} />
            <Route path="wallet" element={<ConsoleWallet />} />
            <Route path="site" element={<ConsoleSite agent={agent} />} />
            <Route path="developer" element={<ConsoleDeveloper agent={agent} />} />
            <Route path="*" element={<Navigate to="/agent" replace />} />
          </Routes>
        </div>
      </div>
    </div>
  );
}
