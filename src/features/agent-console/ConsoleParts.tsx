import { Check, ChevronLeft, ChevronRight, Copy, ExternalLink, Search } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/infotip";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { copyText } from "@/features/agent-console/consoleApi";
import { cn } from "@/lib/utils";

/** 代理后台各页共用的小件：数字格子、分区卡片、可复制的一行、搜索框、翻页。 */

export function Tile({ label, value, hint, tip, delay = 0 }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tip?: string; delay?: number }) {
  return (
    <div className="announce-in rounded-xl border bg-card p-4" style={{ animationDelay: `${delay}ms` }}>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {label}
        {tip && <InfoTip text={tip} />}
      </p>
      <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight sm:text-2xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Section({
  title,
  tip,
  action,
  children,
  className,
}: {
  title: string;
  tip?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-2xl border bg-card p-4 sm:p-5", className)}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-1.5 text-base font-semibold">
          {title}
          {tip && <InfoTip text={tip} />}
        </h2>
        {action && <div className="ml-auto flex flex-wrap items-center gap-2">{action}</div>}
      </div>
      {children}
    </section>
  );
}

export function CopyButton({ text, label = "复制", size = "sm" }: { text: string; label?: string; size?: "sm" | "default" }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      size={size}
      variant="outline"
      disabled={!text}
      onClick={async () => {
        if (await copyText(text)) {
          setDone(true);
          window.setTimeout(() => setDone(false), 1600);
        } else {
          toast.error("没能复制", "请长按或手动选中后复制");
        }
      }}
    >
      {done ? <Check /> : <Copy />}
      {done ? "已复制" : label}
    </Button>
  );
}

/** 一行地址 / 代码 + 复制（+ 打开）。窄屏上地址自己换行，不撑出横向滚动。 */
export function CopyLine({ value, open = false, mono = true }: { value: string; open?: boolean; mono?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className={cn("min-w-0 flex-1 break-all rounded-lg bg-muted px-3 py-2 text-body-sm", !mono && "font-sans")}>{value}</code>
      <div className="flex gap-2">
        <CopyButton text={value} />
        {open && (
          <a href={value} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-background px-3 text-sm shadow-xs transition-colors hover:bg-accent">
            <ExternalLink className="size-4" />
            打开
          </a>
        )}
      </div>
    </div>
  );
}

/** 代码块 + 复制。 */
export function CodeBlock({ code, label = "复制代码" }: { code: string; label?: string }) {
  return (
    <div className="space-y-2">
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted px-3 py-2.5 text-caption leading-relaxed">{code}</pre>
      <CopyButton text={code} label={label} />
    </div>
  );
}

/** 搜索框：停下来 300ms 才发请求，不是每敲一个字查一次。 */
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text === value) return;
    const timer = window.setTimeout(() => onChange(text.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [text, value, onChange]);
  return (
    <div className="relative w-full sm:max-w-xs">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input className="pl-8" value={text} placeholder={placeholder} onChange={(event) => setText(event.target.value)} />
    </div>
  );
}

/** 翻页：共几条、第几页、上一页 / 下一页。 */
export function Pager({ total, limit, offset, onChange, unit = "条" }: { total: number; limit: number; offset: number; onChange: (offset: number) => void; unit?: string }) {
  if (total <= limit && offset === 0) {
    return total > 0 ? <p className="pt-3 text-xs text-muted-foreground">共 {total} {unit}</p> : null;
  }
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="flex items-center gap-2 pt-3 text-xs text-muted-foreground">
      <span>
        共 {total} {unit} · 第 {page} / {pages} 页
      </span>
      <span className="ml-auto flex gap-1.5">
        <Button size="sm" variant="outline" disabled={offset <= 0} onClick={() => onChange(Math.max(0, offset - limit))} aria-label="上一页">
          <ChevronLeft />
        </Button>
        <Button size="sm" variant="outline" disabled={offset + limit >= total} onClick={() => onChange(offset + limit)} aria-label="下一页">
          <ChevronRight />
        </Button>
      </span>
    </div>
  );
}

export function EmptyLine({ children }: { children: React.ReactNode }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{children}</p>;
}
