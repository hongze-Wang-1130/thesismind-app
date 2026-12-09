import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

import { cn } from "@/lib/utils";

/** 全站的即时反馈：顶部居中弹出一条玻璃质感的小卡，几秒后自己走。
 *
 * 目的是让客户每做一件事都**立刻知道结果**——存好了、提交了、失败了为什么。
 * 出错时 App 里的 QueryClient 会统一把变更失败推到这里，所以哪个页面忘了写错误
 * 提示，客户也不会对着一个没反应的按钮发呆。
 *
 * 做成模块级的小仓库而不是 Context：这样 `toast.success(...)` 在任何地方都能调，
 * 包括 QueryClient 这种 React 外面的位置。
 */

type Kind = "success" | "error" | "info";
type Item = { id: number; kind: Kind; title: string; body?: string };

let items: Item[] = [];
let sequence = 0;
const listeners = new Set<(next: Item[]) => void>();

function emit() {
  listeners.forEach((listener) => listener(items));
}

function show(kind: Kind, title: string, body?: string, ms = 4000) {
  const id = ++sequence;
  items = [...items.slice(-3), { id, kind, title, body }];
  emit();
  window.setTimeout(() => dismiss(id), ms);
  return id;
}

function dismiss(id: number) {
  items = items.filter((item) => item.id !== id);
  emit();
}

export const toast = {
  success: (title: string, body?: string) => show("success", title, body),
  error: (title: string, body?: string) => show("error", title, body, 6500),
  info: (title: string, body?: string) => show("info", title, body),
  dismiss,
};

const ICON = {
  success: <CheckCircle2 className="size-5 text-success" />,
  error: <AlertCircle className="size-5 text-destructive" />,
  info: <Info className="size-5 text-link" />,
};

export function Toaster() {
  const [list, setList] = useState<Item[]>(items);
  useEffect(() => {
    listeners.add(setList);
    return () => {
      listeners.delete(setList);
    };
  }, []);
  if (!list.length) return null;
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex flex-col items-center gap-2 px-4"
      role="status"
      aria-live="polite"
    >
      {list.map((item) => (
        <div
          key={item.id}
          className={cn(
            "glass-panel announce-in pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl px-4 py-3 text-sm shadow-lg",
          )}
        >
          <span className="mt-0.5 shrink-0">{ICON[item.kind]}</span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">{item.title}</p>
            {/* 说明可能是复制走的原文（邀请文案带换行、一长串链接，2026-10-03）：换行照留，长链接在框里折行，不撑出卡片 */}
            {item.body && <p className="mt-0.5 whitespace-pre-line text-muted-foreground [overflow-wrap:anywhere]">{item.body}</p>}
          </div>
          <button
            type="button"
            aria-label="关闭"
            onClick={() => dismiss(item.id)}
            className="shrink-0 rounded-full p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
