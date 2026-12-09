import { ArrowUp, FilePlus2, MessageCircleQuestion, PenLine, PencilRuler, Search, SquarePen, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** 一张能力卡（服务端 unit_chat_starters：按专业换“查”“画”的说法）。 */
export type ChatStarter = { key: string; label: string; hint: string; example: string };

const ICONS: Record<string, LucideIcon> = {
  write: PenLine, revise: SquarePen, find: Search, draw: PencilRuler, file: FilePlus2, ask: MessageCircleQuestion,
};

/** 整屏对话页还没聊过时（方案 3.3「空状态与引导」）：一句标题 + 2×3 能力卡（点了把示例句填进输入框，不直接发）+ 一句规矩。 */
export function UnitChatEmpty({ starters, onPick }: { starters: ChatStarter[]; onPick: (text: string) => void }) {
  return (
    <div className="view-enter mx-auto max-w-lg py-6 text-center" data-testid="chat-empty">
      <p className="text-title font-semibold tracking-tight">这篇论文，想从哪儿开始？</p>
      <p className="mt-1 text-body-sm text-muted-foreground">只管这一篇；要动稿子、要花钱的事都先问你。</p>
      {starters.length > 0 && (
        <div className="mt-5 grid grid-cols-2 gap-2 text-left sm:grid-cols-3">
          {starters.map((item, index) => {
            const Icon = ICONS[item.key] ?? PenLine;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onPick(item.example)}
                style={{ animationDelay: `${60 + index * 40}ms` }}
                className="bubble-in press group rounded-2xl border border-border/70 bg-card px-3 py-2.5 text-left transition-colors hover:bg-accent"
                data-testid={`starter-${item.key}`}
              >
                <span className="flex items-center gap-1.5 text-body-sm font-medium">
                  <Icon className="size-3.5 text-muted-foreground transition-colors group-hover:text-foreground" />
                  {item.label}
                </span>
                <span className="mt-0.5 block text-caption leading-5 text-muted-foreground">{item.hint}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** 「有 n 件事等你确认 ↑」：等确认的卡片被后面的消息顶出视野时贴在输入框上方，点了滚到卡片（方案 3.3）。 */
export function usePendingCards(list: React.RefObject<HTMLDivElement | null>, deps: unknown[]) {
  const [hidden, setHidden] = useState(0);
  const frame = useRef(0);
  const check = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const box = list.current;
      // 对话这一栏没显示着（手机上切到别的栏）量不出位置：不算
      if (!box || box.offsetParent === null) return setHidden(0);
      const top = box.getBoundingClientRect().top;
      const cards = Array.from(box.querySelectorAll<HTMLElement>("[data-pending-card]"));
      setHidden(cards.filter((card) => card.getBoundingClientRect().bottom < top + 8).length);
    });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(check, deps);
  // 这一栏从隐藏变成显示、窗口变了大小：重新量
  useEffect(() => {
    const box = list.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(check);
    observer.observe(box);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const jump = () => {
    const card = list.current?.querySelector<HTMLElement>("[data-pending-card]");
    card?.scrollIntoView({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
  };
  return { hidden, check, jump };
}

export function PendingBar({ count, onJump }: { count: number; onJump: () => void }) {
  if (count <= 0) return null;
  return (
    <button
      type="button"
      onClick={onJump}
      className="glass-menu press mb-2 inline-flex items-center gap-1 rounded-full border border-border/60 px-3 py-1 text-caption text-foreground [animation:fade-in_160ms_ease-out_both] motion-reduce:[animation:none]"
      data-testid="pending-bar"
    >
      有 {count} 件事等你确认
      <ArrowUp className="size-3.5" />
    </button>
  );
}
