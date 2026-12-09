import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { AnchoredPanel } from "@/components/ui/anchored-panel";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { BUSY } from "@/lib/busyCopy";

type MajorRow = { n: string; c: string; t?: string };

/** 专业选择：和学校一样，只能选教育部专业目录里的名字（服务端也校验）。
 *
 * 输入几个字就出候选；点候选才算选定，直接敲的字不算——失焦后退回上一次选定的值。
 * ``allowEmpty`` 时留空表示“全校通用”（模板用），否则留空就是没填。 */
export function MajorPicker({
  id,
  value,
  onChange,
  placeholder = "",
}: {
  id?: string;
  value: string;
  onChange: (major: string) => void;
  placeholder?: string;
}) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => setQuery(value), [value]);
  const search = query.trim();
  const majors = useQuery({
    queryKey: ["majors", search],
    queryFn: () => api.get<{ majors: MajorRow[] }>(`/majors?q=${encodeURIComponent(search)}&limit=12`),
    enabled: open && search.length >= 1 && search !== value,
    staleTime: 60 * 1000,
  });
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      // 候选层渲染在 body 下（AnchoredPanel），点在候选层里也算在里面
      const target = event.target as Node;
      if (!holder.current?.contains(target) && !panel.current?.contains(target)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);
  const rows = majors.data?.majors ?? [];
  return (
    <div ref={holder} className="relative">
      <Input
        id={id}
        value={query}
        placeholder={placeholder}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          if (!event.target.value.trim()) onChange("");
        }}
        onBlur={() => window.setTimeout(() => setQuery((current) => (current.trim() === value ? current : value)), 150)}
      />
      {open && search && search !== value && (
        <AnchoredPanel ref={panel} anchor={holder} maxHeight={256}>
          {rows.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">{majors.isLoading ? BUSY.searching : "目录里没有这个专业"}</p>
          ) : (
            rows.map((row) => (
              <button
                key={row.n}
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange(row.n);
                  setQuery(row.n);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-accent"
              >
                <span>{row.n}</span>
                <span className="text-xs text-muted-foreground">{row.c}{row.t ? ` · ${row.t}` : ""}</span>
              </button>
            ))
          )}
        </AnchoredPanel>
      )}
    </div>
  );
}
