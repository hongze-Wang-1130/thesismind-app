import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { History, Trash2 } from "lucide-react";
import { useState } from "react";

import { api } from "@/lib/api";
import { fmtBJMonthDayTime } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";

/** 小工具的生成记录（backend/tool_history.py）：照秘塔写作猫 / Notion AI 的生成记录做——工具页右上角「历史记录」，
 *  抽屉里新的在前、往下翻页，每条有时间（北京时间）、当时的条件和结果。条目里放什么（复制、用这次的条件再生成）
 *  由各工具自己画（renderEntry），这里只管列表、翻页、删除。删除只是从客户的列表里拿掉，记录在后台留着。 */

export type HistoryEntry<I, O> = { id: string; tool: string; created_at: string; input: I; output: O; summary: string };

type HistoryPage<I, O> = {
  items: HistoryEntry<I, O>[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
  keep: { max_items: number; days: number };
};

const PAGE_SIZE = 10;

const historyKey = (tool: string) => ["tool-history", tool] as const;

/** 生成成功以后让历史记录重新读（抽屉开着时立刻看到新的一条） */
export function useRefreshHistory(tool: string) {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: historyKey(tool) });
}

export function HistoryButton({ onClick }: { onClick: () => void }) {
  return (
    <TextButton onClick={onClick} aria-haspopup="dialog">
      <History />
      历史记录
      <span aria-hidden>›</span>
    </TextButton>
  );
}

export function ToolHistorySheet<I, O>({
  tool,
  title,
  open,
  onOpenChange,
  renderEntry,
}: {
  /** 功能目录里的产品编号：topic-generator / outline-generator */
  tool: string;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 一条记录的正文和动作；close 用来"用这次的条件再生成"后收起抽屉 */
  renderEntry: (entry: HistoryEntry<I, O>, close: () => void) => React.ReactNode;
}) {
  const client = useQueryClient();
  const [removing, setRemoving] = useState<HistoryEntry<I, O> | null>(null);
  const history = useInfiniteQuery({
    queryKey: historyKey(tool),
    queryFn: ({ pageParam }) =>
      api.get<HistoryPage<I, O>>(`/tools/history?tool=${encodeURIComponent(tool)}&limit=${PAGE_SIZE}&offset=${pageParam}`),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.has_more ? last.offset + last.items.length : undefined),
    enabled: open,
  });
  const hide = useMutation({
    mutationFn: (entry: HistoryEntry<I, O>) => api.del(`/tools/history/${encodeURIComponent(entry.id)}`),
    onSuccess: () => {
      setRemoving(null);
      client.invalidateQueries({ queryKey: historyKey(tool) });
      toast.success("已删除这条记录");
    },
    onError: (error) => toast.error("没能删除", (error as Error).message),
  });
  const pages = history.data?.pages ?? [];
  const items = pages.flatMap((page) => page.items);
  const keep = pages[0]?.keep;
  const close = () => onOpenChange(false);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={keep ? `保留最近 ${keep.max_items} 次、${keep.days} 天内的生成记录（北京时间）` : undefined}
    >
      {history.isPending ? (
        <div className="space-y-3">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
        </div>
      ) : history.isError ? (
        <p className="py-10 text-center text-sm text-muted-foreground">历史记录暂时打不开，请稍后再试。</p>
      ) : items.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">还没有生成记录。每次生成成功的结果都会自动存在这里。</p>
      ) : (
        <ol className="space-y-3">
          {items.map((entry) => (
            <li key={entry.id} className="rounded-xl border px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs tabular-nums text-muted-foreground">{fmtBJMonthDayTime(entry.created_at)}</span>
                <TextButton tone="danger" onClick={() => setRemoving(entry)} aria-label="删除这条记录">
                  <Trash2 />
                  删除
                </TextButton>
              </div>
              {renderEntry(entry, close)}
            </li>
          ))}
        </ol>
      )}
      {history.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button size="sm" variant="outline" loading={history.isFetchingNextPage} onClick={() => history.fetchNextPage()}>
            加载更多
          </Button>
        </div>
      )}
      {/* 确认框渲染在抽屉里面：Base UI 认得出是嵌套的，点确认框不会把抽屉当成"点了外面"收起来 */}
      <Dialog
        open={Boolean(removing)}
        onOpenChange={(value) => {
          if (!value) setRemoving(null);
        }}
        size="md"
        title="删除这条记录？"
        description="从你的历史记录里移除，已经用这些结果建好的论文不受影响。"
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setRemoving(null)} disabled={hide.isPending}>
            先留着
          </Button>
          <Button variant="destructive" loading={hide.isPending} onClick={() => removing && hide.mutate(removing)}>
            删除
          </Button>
        </div>
      </Dialog>
    </Sheet>
  );
}
