import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { SchoolCrest } from "@/components/SchoolCrest";
import { AnchoredPanel } from "@/components/ui/anchored-panel";
import { Input } from "@/components/ui/input";
import { api, apiUrl } from "@/lib/api";
import { BUSY } from "@/lib/busyCopy";
import { cn } from "@/lib/utils";

type SchoolRow = { n: string; p: string; l?: string };

/** 选学校：输入几个字弹出候选，每行校徽 + 校名 + 省份，三个字还没读完就认出学校了。
 * 数据来自教育部名单（/api/v1/schools），只能选名单里的名字——格式模板都是按这个名字挂的。 */
export function SchoolPicker({
  id,
  value,
  onChange,
  placeholder = "输入学校名的几个字",
}: {
  id?: string;
  value: string;
  onChange: (school: string) => void;
  placeholder?: string;
}) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  const search = query.trim();
  const schools = useQuery({
    queryKey: ["schools", search],
    queryFn: () => api.get<{ schools: SchoolRow[] }>(`/schools?q=${encodeURIComponent(search)}&limit=12`),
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

  const rows = schools.data?.schools ?? [];
  // 输入框里只在真有校徽图时才放图：没有图就是普通输入框，别摆一个写着首字的灰圈。
  const [logoOk, setLogoOk] = useState(false);
  useEffect(() => setLogoOk(false), [value]);

  return (
    <div ref={holder} className="relative">
      <div className="relative">
        {value && (
          <img
            src={apiUrl(`/school-logos/${encodeURIComponent(value)}.png`)}
            alt=""
            className={cn(
              "pointer-events-none absolute left-2.5 top-1/2 size-6 -translate-y-1/2 rounded-full object-contain",
              logoOk ? "" : "hidden",
            )}
            onLoad={() => setLogoOk(true)}
            onError={() => setLogoOk(false)}
          />
        )}
        <Input
          id={id}
          value={query}
          placeholder={placeholder}
          className={logoOk ? "pl-10" : undefined}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            // 清空就是清掉；改了字但还没选，先不动已选的学校
            if (!event.target.value.trim()) onChange("");
          }}
          onBlur={() => {
            // 没从候选里选，就把输入恢复成已选的学校名，别留一个不在名单里的名字
            window.setTimeout(() => setQuery((current) => (current.trim() === value ? current : value)), 150);
          }}
        />
      </div>
      {open && search && search !== value && (
        <AnchoredPanel ref={panel} anchor={holder} maxHeight={288}>
          {schools.isLoading ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">{BUSY.searching}</p>
          ) : rows.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">名单里没有这个学校，换几个字试试</p>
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
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-accent",
                  row.n === value && "bg-accent/60",
                )}
              >
                <SchoolCrest school={row.n} className="size-7" fallback="none" />
                <span className="min-w-0 flex-1 truncate">{row.n}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {row.p}
                  {row.l ? ` · ${row.l}` : ""}
                </span>
              </button>
            ))
          )}
        </AnchoredPanel>
      )}
    </div>
  );
}
