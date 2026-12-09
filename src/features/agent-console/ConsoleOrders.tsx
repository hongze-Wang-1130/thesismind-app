import { useCallback, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError } from "@/components/ui/load-error";
import { EmptyLine, Pager, SearchBox, Section } from "@/features/agent-console/ConsoleParts";
import { money, useConsoleOrders } from "@/features/agent-console/consoleApi";
import { fmtBJMonthDayTime } from "@/lib/time";

const PAGE = 20;

const STATE_VARIANT: Record<string, "success" | "warning" | "destructive" | "secondary" | "muted"> = {
  done: "success",
  generating: "secondary",
  finalizing: "secondary",
  recovering: "warning",
  needs_action: "destructive",
};

/** 筛选按对外五态分组，和每一单的状态徽标一个口径（门户对账 P2-23）：进行中 = 生成中 / 收尾中 / 恢复中，要处理、已完成。
 *  以前按库里的状态分，“没完成”里混着正在自动恢复的单。后端回包里带同一份（filters），有就用后端的。 */
const FILTERS = [
  { value: "", label: "全部" },
  { value: "active", label: "进行中" },
  { value: "needs_action", label: "要处理" },
  { value: "done", label: "已完成" },
];

/** 订单：名下客户的订单，只有题目、状态、金额、时间（不给模型用量、成本、内部状态）。 */
export function ConsoleOrders() {
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [offset, setOffset] = useState(0);
  const list = useConsoleOrders(q, state, offset, PAGE);
  const search = useCallback((value: string) => {
    setQ(value);
    setOffset(0);
  }, []);
  const rows = list.data?.items ?? [];
  const filters = list.data?.filters?.length ? list.data.filters : FILTERS;

  return (
    <Section
      title="订单"
      tip="你名下客户下的全文订单。金额是客户付的钱（预存模式是你定的零售价）；“恢复中”是平台在自动接着生成，算进行中；“要处理”表示客户那边需要调整后继续，可以提醒他看一下。"
      action={<SearchBox value={q} onChange={search} placeholder="题目或订单号" />}
    >
      <div className="no-scrollbar -mx-1 mb-3 overflow-x-auto px-1">
        <Segmented
          ariaLabel="订单状态"
          value={state}
          onChange={(value) => {
            setState(value);
            setOffset(0);
          }}
          options={filters}
        />
      </div>
      {list.isLoading ? (
        <Skeleton className="h-40" />
      ) : list.isError ? (
        <LoadError title="订单读不到" error={list.error} compact retrying={list.isFetching} onRetry={() => void list.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyLine>{q || state ? "没有符合条件的订单。" : "还没有订单。"}</EmptyLine>
      ) : (
        <ul className="divide-y">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-start gap-x-4 gap-y-1.5 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-medium leading-snug">{row.title || "未命名论文"}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {fmtBJMonthDayTime(row.created_at)}
                  {row.customer ? ` · ${row.customer.display_name || row.customer.account}` : ""}
                  <span className="font-mono"> · {row.id}</span>
                </span>
              </span>
              <span className="flex items-center gap-3">
                <Badge variant={STATE_VARIANT[row.state] ?? "secondary"}>{row.state_label}</Badge>
                <span className="w-20 text-right text-sm tabular-nums">{money(row.amount_yuan)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {list.data && <Pager total={list.data.total} limit={PAGE} offset={offset} onChange={setOffset} unit="单" />}
    </Section>
  );
}
