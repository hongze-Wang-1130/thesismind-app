import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AlertCircle, Check, Download, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ProgressStatus } from "@/components/ui/progress-status";
import { Spinner } from "@/components/ui/spinner";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { fmtBJMonthDayTime } from "@/lib/time";
import { BUSY_STATES, downloadOrderFile, type Order } from "@/features/detection/api";
import { OrderStatus } from "@/features/detection/parts";
import { cn } from "@/lib/utils";

/** 论文详情交付物区的「降 AI 率」（2026-12-05，后端 backend/detection/thesis_deai.py）：
 *  - 下单时勾了「生成后降 AI 率」的：原稿先交付，这里显示降 AI 版的进度 / 下载；没做成写明这一项已退款；
 *  - 没勾的、已完成的论文：「一键降 AI 率」→ 按这篇字数报价 → 确认扣费 → 跑 → 下载；失败自动退；
 *  - 做过的每一次都列在这里（新的在前），可以再降一次。 */

type DeaiItem = Order & { origin: "addon" | "order_center" | "" };
type Overview = { open: boolean; per_kilo_yuan: string | null; addon: boolean; items: DeaiItem[] };

function useThesisDeai(jobId: string) {
  const overview = useQuery({
    queryKey: ["thesis-deai", jobId],
    queryFn: () => api.get<Overview>(`/theses/${jobId}/deai`),
    refetchInterval: (query) => {
      const data = query.state.data as Overview | undefined;
      return data?.items.some((item) => BUSY_STATES.has(item.state)) ? 5000 : false;
    },
    retry: false,
  });
  const [orderId, setOrderId] = useState("");
  const quote = useMutation({
    mutationFn: () => api.post<DeaiItem>(`/theses/${jobId}/deai`),
    onSuccess: (order) => setOrderId(order.id),
  });
  return { overview, orderId, setOrderId, quote };
}

export function ThesisDeaiPanel({ jobId }: { jobId: string }) {
  const client = useQueryClient();
  const { overview, orderId, setOrderId, quote } = useThesisDeai(jobId);
  const data = overview.data;
  if (!data || (!data.open && !data.items.length && !data.addon)) return null;
  const latest = data.items[0];
  const running = data.items.some((item) => BUSY_STATES.has(item.state) || item.state === "quoted");

  return (
    <section className="space-y-3 rounded-2xl border border-border/70 px-4 py-3" data-testid="thesis-deai">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">降 AI 率版本</p>
          <p className="text-xs text-muted-foreground">
            {data.addon ? "下单时选了「生成后降 AI 率」：原稿照常交付，降 AI 率版本做好后在这里下载。" : "整篇改写降低 AIGC 检测率，格式保持不变；原稿不受影响。"}
            {data.per_kilo_yuan ? ` 每千字 ¥${data.per_kilo_yuan}。` : ""}
          </p>
        </div>
        {data.open && !running && !orderId && (
          <Button variant={latest ? "outline" : "default"} size="sm" loading={quote.isPending} onClick={() => quote.mutate()}>
            <Sparkles className="size-4" aria-hidden />{latest ? "再降一次" : "一键降 AI 率"}
          </Button>
        )}
      </div>
      {quote.isError && <p role="alert" className="text-sm text-destructive">{(quote.error as Error).message}</p>}
      {orderId ? (
        <OrderStatus orderId={orderId} onReset={() => { setOrderId(""); void client.invalidateQueries({ queryKey: ["thesis-deai", jobId] }); }}
          onDone={() => void client.invalidateQueries({ queryKey: ["thesis-deai", jobId] })} />
      ) : (
        data.items.length > 0 && (
          <ul className="divide-y">
            {data.items.map((item, index) => <DeaiRow key={item.id} item={item} index={data.items.length - index} onOpen={() => setOrderId(item.id)} />)}
          </ul>
        )
      )}
    </section>
  );
}

function DeaiRow({ item, index, onOpen }: { item: DeaiItem; index: number; onOpen: () => void }) {
  const [busy, setBusy] = useState(false);
  const file = item.files.find((entry) => entry.kind === "result");
  const download = async () => {
    if (!file) return;
    setBusy(true);
    try {
      await downloadOrderFile(item, "result", `降 AI 率版本_${index}.docx`);
    } catch (error) {
      toast.error("没有下载成功", (error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const label = item.origin === "addon" ? "下单时选的" : "一键降";
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-sm">{`第 ${index} 版 · ${label}`}</p>
        <p className="text-xs text-muted-foreground">
          {[item.state_label, item.price_yuan && item.origin !== "addon" ? `¥${item.price_yuan}` : "",
            item.created_at ? fmtBJMonthDayTime(item.created_at) : ""].filter(Boolean).join(" · ")}
        </p>
        {item.state === "failed" && <p className="text-xs text-muted-foreground">{item.error || "没有做成，这一项的钱已退回余额。"}</p>}
        {BUSY_STATES.has(item.state) && <ProgressStatus label="正在降 AI 率" value={item.progress} meta={item.progress ? `${item.progress}%` : undefined} className="mt-2" />}
      </div>
      {item.state === "done" && file && (
        <Button size="sm" variant="outline" loading={busy} onClick={() => void download()}>
          <Download className="size-4" aria-hidden />下载降 AI 率版本
        </Button>
      )}
      {item.state === "quoted" && <TextButton onClick={onOpen}>去确认报价</TextButton>}
    </li>
  );
}

/** 一键全出结果页（features/project/QuickView）论文那一行下面的「降 AI 率版本」：和结果页别的行同一个样子（行首小图标、
 *  标题一行、一句状态、右边按钮）。下单勾了的显示进度 / 下载；没勾的给「一键降 AI 率」（按字数报价、确认后扣，失败自动退）；
 *  做过几次的，最新一版摆在行上，之前的收在「之前的版本」里。数据、接口与 ThesisDeaiPanel 同一套（GET/POST /theses/{id}/deai）。 */
export function ThesisDeaiRow({ jobId }: { jobId: string }) {
  const client = useQueryClient();
  const { overview, orderId, setOrderId, quote } = useThesisDeai(jobId);
  const [older, setOlder] = useState(false);
  const [busy, setBusy] = useState(false);
  const data = overview.data;
  if (!data || (!data.open && !data.items.length && !data.addon)) return null;
  const latest = data.items[0];
  const running = latest ? BUSY_STATES.has(latest.state) : false;
  const file = latest?.files.find((entry) => entry.kind === "result");
  const refresh = () => void client.invalidateQueries({ queryKey: ["thesis-deai", jobId] });
  const download = async () => {
    if (!latest || !file) return;
    setBusy(true);
    try {
      await downloadOrderFile(latest, "result", `降 AI 率版本_${data.items.length}.docx`);
    } catch (error) {
      toast.error("没有下载成功", (error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const price = data.per_kilo_yuan ? `每千字 ¥${data.per_kilo_yuan}` : "";
  const when = latest?.finished_at || latest?.created_at || "";
  let line: string;
  if (!latest) line = data.addon ? "下单时选了：原稿做好后接着做" : ["整篇改写降低检测率，格式不变", price].filter(Boolean).join(" · ");
  else if (latest.state === "done") line = [latest.origin === "addon" ? "下单时选的" : "做好了", when ? fmtBJMonthDayTime(when) : ""].filter(Boolean).join(" · ");
  else if (latest.state === "failed") line = latest.error || "没有做成，这一项的钱已退回余额";
  else if (latest.state === "quoted") line = "报价待确认";
  else line = latest.state_label || "正在降 AI 率";
  const icon = running ? <Spinner size="sm" className="text-muted-foreground" />
    : latest?.state === "done" ? <Check className="size-4 text-foreground/70" strokeWidth={2.5} />
      : latest?.state === "failed" ? <AlertCircle className="size-4 text-warning" strokeWidth={2} />
        : <Sparkles className="size-4 text-muted-foreground" strokeWidth={2} />;
  const canOrder = data.open && !running && latest?.state !== "quoted" && !orderId;

  return (
    <li className="view-enter relative flex gap-3.5 px-4 py-4 sm:px-5" data-step="deai" data-testid="thesis-deai-row">
      <span className="mt-1 flex size-5 shrink-0 items-center justify-center">{icon}</span>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <p className={cn("text-body-lg leading-6", latest || data.addon ? "font-medium" : "text-muted-foreground")}>降 AI 率版本</p>
            <p className="text-body-sm leading-5 text-muted-foreground">{line}</p>
          </div>
          <span className="flex shrink-0 items-center gap-3">
            {canOrder && latest && <TextButton onClick={() => quote.mutate()} disabled={quote.isPending}>再降一次</TextButton>}
            {latest?.state === "quoted" && !orderId && <TextButton onClick={() => setOrderId(latest.id)}>去确认报价</TextButton>}
            {latest?.state === "done" && file ? (
              <Button size="sm" variant="outline" className="press rounded-full px-4" loading={busy} onClick={() => void download()}>
                <Download />
                下载
              </Button>
            ) : canOrder && !latest ? (
              <Button size="sm" variant="outline" className="press rounded-full px-4" loading={quote.isPending} onClick={() => quote.mutate()}>
                <Sparkles />
                一键降 AI 率
              </Button>
            ) : null}
          </span>
        </div>
        {running && latest && <ProgressStatus label="正在降 AI 率" value={latest.progress} meta={latest.progress ? `${latest.progress}%` : undefined} />}
        {quote.isError && <p role="alert" className="text-body-sm text-destructive">{(quote.error as Error).message}</p>}
        {orderId && <OrderStatus orderId={orderId} onReset={() => { setOrderId(""); refresh(); }} onDone={refresh} />}
        {!orderId && data.items.length > 1 && (
          <>
            <TextButton onClick={() => setOlder((value) => !value)} aria-expanded={older}>
              {older ? "收起之前的版本" : `之前的版本（${data.items.length - 1}）`}
            </TextButton>
            {older && (
              <ul className="divide-y divide-border/60">
                {data.items.slice(1).map((item, index) => (
                  <DeaiRow key={item.id} item={item} index={data.items.length - 1 - index} onOpen={() => setOrderId(item.id)} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </li>
  );
}
