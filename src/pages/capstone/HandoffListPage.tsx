import { ArrowRight, ChevronRight, PencilRuler, Plus } from "lucide-react";
import { Link } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { EmptyState } from "@/components/ui/empty-state";
import { PageIntro } from "@/components/ui/page-intro";
import { BADGE_VARIANT, STATUS_TONE, handoffPage, useMyHandoffs } from "@/features/capstone/handoffApi";
import { yuan } from "@/features/capstone/HandoffParts";
import { fmtBJMonthDay } from "@/lib/time";
import { cn } from "@/lib/utils";

/** 我的需求单（/capstone/handoff，专人对接的单子统一叫“需求单”）：每张一行——需求单号、状态、题目 / 专业、要交的东西、
 *  下一步（待付多少、制作中……）。入口：个人中心「毕设需求单」、需求单提交成功页、「毕设开发」页右上「我的订单」。 */

export function HandoffListPage() {
  const query = useMyHandoffs();
  const items = query.data?.items ?? [];
  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <BackLink title="我的需求单" parentLabel="毕设开发" />
      <PageIntro
        pageKey="capstone-handoff-list"
        title="我的需求单"
        intro="交给专人做的毕设（施工图、效果图、三维模型、电路实物、影视作品……）在这里：每张需求单的报价、付款、交付文件和留言都点进去看。"
      >
        <Link to="/capstone/handoff/new" className={cn(buttonVariants({ variant: "outline" }), "press")}>
          <Plus />
          新的需求单
        </Link>
      </PageIntro>
      <DataState
        loading={query.isLoading}
        error={query.isError ? query.error : null}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
        isEmpty={items.length === 0}
        empty={
          <EmptyState
            icon={PencilRuler}
            title="还没有需求单"
            actions={
              <Link to="/capstone/handoff/new" className={cn(buttonVariants(), "press rounded-full px-6")}>
                填一份需求单
                <ArrowRight />
              </Link>
            }
          >
            要专业软件的毕设，可以交给专人做。
          </EmptyState>
        }
      >
        <ul className="space-y-2.5">
          {items.map((item, index) => {
            const due = Number(item.totals.due_yuan);
            return (
              <li key={item.id} className="bubble-in" style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}>
                <Link
                  to={handoffPage(item.id)}
                  className="group flex items-center gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3.5 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-px hover:border-foreground/20 hover:shadow-float motion-reduce:hover:translate-y-0"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-caption tracking-wider text-muted-foreground" data-no-convert>{item.id}</span>
                      <Badge variant={BADGE_VARIANT[STATUS_TONE[item.status]]}>{item.status_label}</Badge>
                      {item.cancel_requested && <Badge variant="warning">申请取消中</Badge>}
                    </div>
                    <p className="truncate text-body-lg font-medium">{item.title || `${item.major} 毕设`}</p>
                    <p className="truncate text-caption text-muted-foreground">{`${item.deliverables.join("、")} · ${fmtBJMonthDay(item.created_at)} 提交`}</p>
                    <p className={cn("text-body-sm", due > 0 && item.status !== "cancelled" ? "font-medium text-foreground" : "text-muted-foreground")} data-no-convert>
                      {due > 0 && item.status !== "cancelled" ? `待付 ${yuan(due)}` : item.hint}
                    </p>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5" />
                </Link>
              </li>
            );
          })}
        </ul>
      </DataState>
    </div>
  );
}
