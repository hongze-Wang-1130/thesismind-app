import { useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, ChevronDown, Sparkles, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { ACTIONS, POLISH_STYLES } from "@/features/rewrite/types";

/** 选中文字后浮出来的磨砂工具条（照 WPS「帮我改」、Word Copilot 的选中菜单）：
 *  润色 ▸（快速润色 / 更正式 / 更学术 / 更简洁 / 口语化）、纠错、缩写、扩写、重写、换同义词、续写，再加一行“说说想怎么改”。
 *
 *  电脑上浮在选区上方（贴不下就放下面）；手机上固定在屏幕底部（选区上方是系统自己的复制菜单，别和它抢）。
 *  材质用 index.css 的 .glass-menu，不另写一套。 */

export type BarAction = { action: string; style?: string; instruction?: string };

export function SelectionBar({
  rect,
  docked,
  chars,
  limit,
  instructionLimit,
  onAction,
  onClose,
}: {
  rect: DOMRect | null;
  /** 固定在屏幕底部（手机、或者选区不在屏幕里） */
  docked: boolean;
  chars: number;
  limit: number;
  instructionLimit: number;
  onAction: (action: BarAction) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [polishOpen, setPolishOpen] = useState(false);
  const [text, setText] = useState("");
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const tooLong = chars > limit;

  useLayoutEffect(() => {
    if (docked || !rect || !ref.current) {
      setPos(null);
      return;
    }
    const box = ref.current.getBoundingClientRect();
    const margin = 12;
    let top = rect.top - box.height - 10;
    if (top < 76) top = rect.bottom + 10;
    top = Math.min(top, window.innerHeight - box.height - margin);
    const left = Math.min(Math.max(rect.left + rect.width / 2 - box.width / 2, margin), window.innerWidth - box.width - margin);
    setPos({ top, left });
  }, [rect, docked, polishOpen]);

  const send = () => {
    const value = text.trim();
    if (value.length < 2 || tooLong) return;
    onAction({ action: "custom", instruction: value.slice(0, instructionLimit) });
  };

  const chip = "press inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-body-sm text-foreground outline-none transition-colors hover:bg-foreground/[0.06] focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-40 dark:hover:bg-foreground/10";

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label="修改选中的文字"
      onMouseDown={(event) => {
        // 点工具条不把页面上的选区点没（输入框照常能点进去）
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
      className={cn(
        "glass-menu announce-in z-40 rounded-2xl p-1.5",
        docked
          ? "fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] mx-auto max-w-xl"
          : "fixed w-[min(34rem,calc(100vw-1.5rem))]",
        !docked && !pos && "invisible",
      )}
      style={!docked && pos ? { top: pos.top, left: pos.left } : undefined}
    >
      <div className={cn("flex items-center gap-0.5", docked ? "flex-wrap" : "overflow-x-auto [scrollbar-width:none]")}>
        <button type="button" className={cn(chip, polishOpen && "bg-foreground/[0.06] dark:bg-foreground/10")} disabled={tooLong}
                aria-expanded={polishOpen} onClick={() => setPolishOpen((v) => !v)}>
          <Sparkles className="size-3.5" strokeWidth={1.75} />
          润色
          <ChevronDown className={cn("size-3 text-muted-foreground transition-transform duration-200", polishOpen && "rotate-180")} />
        </button>
        {ACTIONS.map((item) => (
          <button key={item.id} type="button" className={chip} disabled={tooLong} onClick={() => onAction({ action: item.id })}>
            {item.label}
          </button>
        ))}
        <span className="ml-auto" />
        <button type="button" aria-label="关闭" onClick={onClose}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground">
          <X className="size-3.5" />
        </button>
      </div>
      {polishOpen && (
        <div className="view-enter flex flex-wrap gap-0.5 border-t border-foreground/[0.06] pt-1 mt-1">
          {POLISH_STYLES.map((item) => (
            <button key={item.id} type="button" className={chip} disabled={tooLong}
                    onClick={() => onAction({ action: "polish", style: item.id })}>
              {item.label}
            </button>
          ))}
        </div>
      )}
      <form
        className="mt-1 flex items-center gap-1.5 border-t border-foreground/[0.06] pt-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <input
          value={text}
          maxLength={instructionLimit}
          onChange={(event) => setText(event.target.value)}
          placeholder="说说想怎么改，比如“语气更客观一些”"
          aria-label="说说想怎么改"
          className="h-8 min-w-0 flex-1 rounded-lg bg-transparent px-2.5 text-body-sm outline-none placeholder:text-muted-foreground"
        />
        <button type="submit" aria-label="按这个要求改" disabled={text.trim().length < 2 || tooLong}
                className="press inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity disabled:opacity-25">
          <ArrowUp className="size-4" />
        </button>
      </form>
      {tooLong && (
        <p className="px-2.5 pb-1 pt-1 text-caption text-muted-foreground">
          选中了 {chars} 字，一次最多改 {limit} 字；全文请用上面的「全文润色」
        </p>
      )}
    </div>
  );
}
