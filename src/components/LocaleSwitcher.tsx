import { Globe } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { LOCALES, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

/** 页脚右下角那个地区：以前是一行死文字"中国大陆"，现在点开能换语言 / 地区。 */
export function LocaleSwitcher({ className }: { className?: string }) {
  const { locale, setLocale } = useLocale();
  const [open, setOpen] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const current = LOCALES.find((item) => item.id === locale) ?? LOCALES[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!holder.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div ref={holder} className={cn("relative", className)}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="hit-area inline-flex items-center gap-1.5 rounded-full px-2 py-1 transition-colors hover:text-foreground"
      >
        <Globe className="size-3.5" />
        {/* 地区名本身不转换：繁体用户看到的也该是「中国大陆」这个专名 */}
        <span data-no-convert>{current.region}</span>
      </button>
      {open && (
        <ul
          role="listbox"
          className="glass-panel announce-in absolute bottom-full right-0 z-30 mb-2 w-52 rounded-xl p-1 text-sm"
        >
          {LOCALES.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                role="option"
                aria-selected={item.id === locale}
                data-no-convert
                onClick={() => {
                  setLocale(item.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-left transition-colors hover:bg-accent",
                  item.id === locale && "bg-accent/60 text-foreground",
                )}
              >
                <span>{item.label}</span>
                <span className="text-xs text-muted-foreground">{item.region}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
