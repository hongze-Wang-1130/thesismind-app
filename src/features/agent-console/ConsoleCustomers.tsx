import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/ui/load-error";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { EmptyLine, Pager, SearchBox, Section } from "@/features/agent-console/ConsoleParts";
import {
  type ConsoleAgent,
  type ConsoleCustomer,
  OVERVIEW_KEY,
  money,
  multiplierText,
  newRequestId,
  useConsoleCustomers,
} from "@/features/agent-console/consoleApi";
import { ApiError, api } from "@/lib/api";
import { fmtBJMonthDay } from "@/lib/time";

const PAGE = 20;

type Transfer = { customer: ConsoleCustomer; direction: "credit" | "reclaim" };

type TransferProblem =
  /** 这个请求号已经办成过另一笔：多半是上一次其实成功了（网络断了没收到回包），然后改了金额再点 */
  | { kind: "conflict" }
  /** 收回超过了累计划给他、还没收回的部分：max 是最多能收回多少 */
  | { kind: "reclaim_limit"; max: number }
  | { kind: "message"; text: string };

function detailOf(caught: unknown): Record<string, unknown> {
  const detail = caught instanceof ApiError ? caught.detail : null;
  return detail && typeof detail === "object" ? (detail as Record<string, unknown>) : {};
}

/** 划余额 / 收回：金额到分，1–100000 元；同一个对话框里的请求号不变，网络抖了重点一次也不会重复扣（服务端按请求号认，
 *  回 replayed）。请求号撞了另一笔（改了金额再点，上一次其实已经成功）不悄悄换号重扣——先说清楚、刷新余额，
 *  确认还要再办一笔才换新号提交（照 Stripe 幂等键的做法，门户对账 P2-20）。 */
function TransferDialog({ transfer, multiplier, onClose }: { transfer: Transfer | null; multiplier: number; onClose: () => void }) {
  const client = useQueryClient();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<TransferProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const [requestId, setRequestId] = useState(newRequestId);
  const credit = transfer?.direction === "credit";
  const valid = /^\d+(\.\d{1,2})?$/.test(amount.trim()) && Number(amount) >= 1 && Number(amount) <= 100000;
  const platform = valid ? Number(amount) / (multiplier || 1) : 0;
  // 整句写全（不拼动词）：读起来顺，英文词典也按整句查
  const words = credit
    ? {
        replayed: "这一笔刚才已经划入了，没有重复扣钱",
        conflict: "刚才那一次其实已经划入了（当时网络断开，没收到结果），金额是你上一次填的。先关掉这个框看看客户余额；确认还要再划一笔，再点下面的按钮。",
        again: "作为新的一笔划入",
      }
    : {
        replayed: "这一笔刚才已经收回了，没有重复收回",
        conflict: "刚才那一次其实已经收回了（当时网络断开，没收到结果），金额是你上一次填的。先关掉这个框看看客户余额；确认还要再收回一笔，再点下面的按钮。",
        again: "作为新的一笔收回",
      };

  function refresh() {
    client.invalidateQueries({ queryKey: ["agent-console", "customers"] });
    client.invalidateQueries({ queryKey: ["agent-console", "wallet"] });
    client.invalidateQueries({ queryKey: OVERVIEW_KEY });
  }

  function close() {
    setAmount("");
    setNote("");
    setProblem(null);
    setRequestId(newRequestId());
    onClose();
  }

  async function submit(asNew = false) {
    if (!transfer || !valid) return;
    // “作为新的一笔”：换一个请求号；之后网络抖了再点，用的还是这个新号
    const id = asNew ? newRequestId() : requestId;
    if (asNew) setRequestId(id);
    setBusy(true);
    setProblem(null);
    try {
      const reply = await api.post<{ user_balance_yuan: number; agent_balance_yuan: number; replayed: boolean }>(
        `/agent-console/customers/${transfer.customer.id}/${transfer.direction}`,
        { amount_yuan: Number(amount), note: note.trim(), request_id: id },
      );
      const balances = `客户余额 ${money(reply.user_balance_yuan)} · 你的钱包 ${money(reply.agent_balance_yuan)}`;
      if (reply.replayed) toast.success(words.replayed, balances);
      else toast.success(credit ? "已划入余额" : "已收回", balances);
      refresh();
      close();
    } catch (caught) {
      const detail = detailOf(caught);
      const code = String(detail.code ?? "");
      if (code === "idempotency_conflict") {
        setProblem({ kind: "conflict" });
        refresh();
      } else if (code === "reclaim_exceeds_credited") {
        setProblem({ kind: "reclaim_limit", max: Number(detail.credited_yuan ?? 0) });
      } else if (code === "user_balance_insufficient") {
        setProblem({ kind: "message", text: `客户现在的余额是 ${money(Number(detail.balance_yuan ?? 0))}，收回的金额不能超过它。` });
      } else if (code === "agent_balance_insufficient") {
        setProblem({
          kind: "message",
          text: `这一笔要从你的钱包扣 ${money(Number(detail.need_yuan ?? 0))}，钱包里只有 ${money(Number(detail.balance_yuan ?? 0))}：先往钱包里预存。`,
        });
      } else {
        setProblem({ kind: "message", text: (caught as Error).message });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={transfer !== null}
      onOpenChange={(next) => !next && close()}
      title={credit ? "给客户划余额" : "从客户收回余额"}
      description={transfer ? `${transfer.customer.display_name || transfer.customer.account} · 现在余额 ${money(transfer.customer.balance_yuan)}` : undefined}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="transfer-amount">金额（元，客户看到的价）</Label>
          <Input
            id="transfer-amount"
            inputMode="decimal"
            autoFocus
            placeholder="例如 300"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
              // 改了金额：上一句针对旧金额的提示不再作数（请求号撞了的那句除外：改金额解决不了它）
              setProblem((current) => (current?.kind === "conflict" ? current : null));
            }}
          />
          {valid && (
            <p className="text-xs text-muted-foreground">
              {credit
                ? `从你的钱包扣约 ${money(platform)}（客户价 ÷ ${multiplierText(multiplier)} = 平台价）`
                : `约 ${money(platform)} 退回你的钱包（不超过当初划给他时扣的钱）`}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="transfer-note">备注（选填，客户在账单里看得见）</Label>
          <Input id="transfer-note" maxLength={200} placeholder={credit ? "例如 微信收款 300 元" : "例如 退款"} value={note} onChange={(event) => setNote(event.target.value)} />
        </div>
        {problem?.kind === "message" && <p className="text-sm text-destructive">{problem.text}</p>}
        {problem?.kind === "reclaim_limit" && (
          <div className="space-y-2 text-sm">
            <p className="text-destructive">
              {problem.max >= 1
                ? `最多能收回 ${money(problem.max)}：只能收回你累计划给这位客户、还没收回的部分。`
                : "这位客户没有可以收回的部分了：只能收回你累计划给他、还没收回的余额。"}
            </p>
            {problem.max >= 1 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setAmount(problem.max.toFixed(2));
                  setProblem(null);
                }}
              >
                {`改成 ${money(problem.max)}`}
              </Button>
            )}
          </div>
        )}
        {problem?.kind === "conflict" && (
          <div className="space-y-2 rounded-lg bg-secondary/60 p-3 text-sm leading-relaxed">
            <p>{words.conflict}</p>
            <Button type="button" size="sm" variant="outline" disabled={!valid || busy} onClick={() => void submit(true)}>
              {words.again}
            </Button>
          </div>
        )}
        <div className="flex gap-2">
          <Button type="submit" loading={busy} disabled={!valid}>
            {credit ? "确认划入" : "确认收回"}
          </Button>
          <Button type="button" variant="ghost" onClick={close}>
            取消
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** 客户：只看自己名下的；账号打码，按完整手机号 / 邮箱、昵称、客户号、你系统里的编号搜。预存模式能划额度 / 收回。 */
export function ConsoleCustomers({ agent }: { agent: ConsoleAgent }) {
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const list = useConsoleCustomers(q, offset, PAGE);
  const prepaid = agent.billing_mode === "prepaid";
  const search = useCallback((value: string) => {
    setQ(value);
    setOffset(0);
  }, []);
  const rows = list.data?.items ?? [];

  return (
    <Section
      title="客户"
      tip="只列你名下的客户：在你的分站、你的网站上注册的，和你用接口开的号。账号打了码；要找人请输完整的手机号或邮箱。"
      action={<SearchBox value={q} onChange={search} placeholder="手机号 / 邮箱 / 昵称 / 客户号" />}
    >
      {list.isLoading ? (
        <Skeleton className="h-40" />
      ) : list.isError ? (
        <LoadError title="客户列表读不到" error={list.error} compact retrying={list.isFetching} onRetry={() => void list.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyLine>{q ? "没找到这位客户。" : "还没有客户：把分站地址发出去，客户注册后就会出现在这里。"}</EmptyLine>
      ) : (
        <ul className="divide-y">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium" data-no-convert>{row.display_name || row.account}</span>
                  {row.disabled && <Badge variant="destructive">已禁用</Badge>}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {row.display_name ? `${row.account} · ` : ""}#{row.id} · {fmtBJMonthDay(row.created_at)} 注册
                </span>
              </span>
              <span className="text-right text-sm tabular-nums">
                <span className="block">{money(row.balance_yuan)}</span>
                <span className="block text-xs text-muted-foreground">{row.orders} 单</span>
              </span>
              {prepaid && (
                <span className="flex w-full gap-2 sm:w-auto">
                  <Button size="sm" disabled={agent.disabled} onClick={() => setTransfer({ customer: row, direction: "credit" })}>
                    划余额
                  </Button>
                  <Button size="sm" variant="outline" disabled={agent.disabled || row.balance_yuan <= 0} onClick={() => setTransfer({ customer: row, direction: "reclaim" })}>
                    收回
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {list.data && <Pager total={list.data.total} limit={PAGE} offset={offset} onChange={setOffset} unit="位" />}
      {prepaid && <TransferDialog transfer={transfer} multiplier={agent.retail_multiplier ?? 1} onClose={() => setTransfer(null)} />}
    </Section>
  );
}
