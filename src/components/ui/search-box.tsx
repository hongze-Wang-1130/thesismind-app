import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/features/draft/addons";
import { cn } from "@/lib/utils";

/** 列表工具条上的搜索框（「我的论文」、格式模板库）：边打边筛（停下 300ms 再交给 onChange，由页面写进地址栏、问服务端），
 *  右边一个清空按钮；地址栏变了（清除筛选、浏览器后退）框里跟着变。圆角胶囊、发丝线描边，和旁边的下拉一个样子。 */
export function SearchBox({
  value,
  onChange,
  placeholder,
  ariaLabel,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  className?: string;
}) {
  const [text, setText] = useState(value);
  const settled = useDebouncedValue(text, 300);
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setText(value);
    }
  }, [value]);
  useEffect(() => {
    const next = settled.trim();
    if (next !== last.current) {
      last.current = next;
      onChange(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在停下来时提交一次
  }, [settled]);
  return (
    <div className={cn("relative min-w-0", className)}>
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="h-9 rounded-full border-border/60 bg-background pl-9 pr-9 shadow-none [&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <button
          type="button"
          aria-label="清空搜索"
          onClick={() => setText("")}
          className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}
