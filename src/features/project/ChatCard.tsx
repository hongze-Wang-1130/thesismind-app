import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Check, ChevronDown, Minus, Undo2 } from "lucide-react";

import { ProgressBar } from "@/components/ui/progress-bar";
import { Spinner } from "@/components/ui/spinner";
import { TextButton } from "@/components/ui/text-button";
import { cardCost, type ChatCard } from "@/features/project/unitChatBlocks";
import { withTopupReturn } from "@/features/wallet/walletApi";
import { useEmbed } from "@/lib/embed";
import { TOPUP_ROUTE } from "@/lib/embedBrand";
import { cn } from "@/lib/utils";

/** 对话里的确认卡片（2026-12-06 重做，所有卡片类型共用这一个）。
 *
 *  - 等确认（pending）：一句问题 + 两三行关键参数（多的收进「详情」）+ 一行价格 + 竖排带编号的选项：
 *    1 是主选项（黑底），有几个去处就一项一个，最后一项固定「不，告诉助手怎么改」。
 *    键盘：上下键移动、数字键直选、Enter 确认、Esc＝最后一项；只有最新一张等确认的卡片听全局键盘，输入框里有字时不抢键。
 *    点过立刻锁住（防连点），处理完焦点回输入框。
 *  - 正在办（running）：同一张卡片上显示进度和「还没扣钱」，只能取消，不出第二张卡。
 *  - 办完（done）：收成一行结果；被新卡替换（replaced）：一行灰字，不带价格和按钮。
 *  - 已直接生效（applied）：一行小卡片 +「撤销」；撤销了（undone）：一行“已撤销”。
 *  - 跳转（link）：照旧是一个文字链接。 */

const KEEP = 3; // 关键参数最多露几行，其余收进「详情」
const NO_LABEL = "不，告诉助手怎么改";

type Choice = { key: string; label: string; accept: boolean; choice?: string };

function Lines({ lines, className }: { lines: string[]; className?: string }) {
  return (
    <dl className={cn("space-y-0.5 text-caption leading-5", className)}>
      {lines.map((line, index) => {
        const at = line.search(/[：:]/);
        // “键：值”分两种颜色；不是这种格式的整行照写
        if (at <= 0 || at > 10) return <div key={index} className="break-words text-muted-foreground">{line}</div>;
        return (
          <div key={index} className="flex gap-2">
            <dt className="shrink-0 text-muted-foreground">{line.slice(0, at)}</dt>
            <dd className="min-w-0 break-words text-foreground/85">{line.slice(at + 1).trim()}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** 进度那句话里的“15/15”“4/5”合成一个真实百分比；一个都没有就不编数字（进度条走不定态）。 */
function progressRatio(text: string): number | null {
  let done = 0;
  let total = 0;
  for (const found of text.matchAll(/(\d+)\s*\/\s*(\d+)/g)) {
    done += Math.min(Number(found[1]), Number(found[2]));
    total += Number(found[2]);
  }
  return total > 0 ? Math.round((done / total) * 100) : null;
}

function ResultLine({ card, tone, children }: { card: ChatCard; tone: "ok" | "off" | "undo"; children: React.ReactNode }) {
  const Icon = tone === "ok" ? Check : tone === "undo" ? Undo2 : Minus;
  return (
    <p className="flex items-start gap-1.5 pl-0.5 text-caption leading-5 text-muted-foreground [animation:fade-in_200ms_ease-out_both] motion-reduce:[animation:none]"
       data-testid="chat-card" data-status={card.status}>
      <Icon className={cn("mt-1 size-3 shrink-0", tone === "ok" && "check-pop text-success")} strokeWidth={2.5} />
      <span className="min-w-0 break-words">
        <span className="text-foreground/80">{card.title}</span>
        <span> · {children}</span>
      </span>
    </p>
  );
}

export function ConfirmCard({ card, busy, active, onAct, onOpenStage, onSettled }: {
  card: ChatCard;
  busy: boolean;
  /** 最新一张等确认的卡片：听全局键盘 */
  active: boolean;
  onAct: (id: string, accept: boolean, choice?: string) => void;
  onOpenStage: (stage: string) => void;
  /** 点过了：把焦点还给输入框（say = 学生接下来要打字，手机上也弹键盘） */
  onSettled?: (say: boolean) => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { partnerTopUp } = useEmbed();
  const box = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [more, setMore] = useState(false);
  // 点过立刻锁住：这一下的结果回来（状态变了）或者没做成（busy 落回去）再放开
  const [sent, setSent] = useState(false);
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (wasBusy.current && !busy) setSent(false);
    wasBusy.current = busy;
  }, [busy]);
  useEffect(() => {
    setSent(false);
    setIndex(0);
  }, [card.status]);

  const options = card.options ?? [];
  const choices: Choice[] = card.status !== "pending" ? [] : [
    ...(options.length
      ? options.map((option) => ({ key: option.key, label: option.label, accept: true, choice: option.key }))
      : [{ key: "yes", label: card.confirm || "确认", accept: true }]),
    { key: "no", label: NO_LABEL, accept: false },
  ];
  const locked = busy || sent;
  const pick = (at: number) => {
    const choice = choices[at];
    if (!choice || locked) return;
    setSent(true);
    setIndex(at);
    onAct(card.id, choice.accept, choice.choice);
    onSettled?.(!choice.accept);
  };
  const onKey = (event: KeyboardEvent | React.KeyboardEvent): boolean => {
    const native = "nativeEvent" in event ? event.nativeEvent : event;
    if (locked || !choices.length || event.ctrlKey || event.metaKey || event.altKey || native.isComposing) return false;
    if (event.key === "ArrowDown") setIndex((current) => (current + 1) % choices.length);
    else if (event.key === "ArrowUp") setIndex((current) => (current - 1 + choices.length) % choices.length);
    else if (event.key === "Enter") pick(index);
    else if (event.key === "Escape") pick(choices.length - 1);
    else if (/^[1-9]$/.test(event.key) && Number(event.key) <= choices.length) pick(Number(event.key) - 1);
    else return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  const listening = active && card.status === "pending";
  useEffect(() => {
    if (!listening) return;
    const handler = (event: KeyboardEvent) => {
      const el = box.current;
      // 卡片没显示着（手机上切到别的栏）不听
      if (!el || el.offsetParent === null) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const chat = el.closest("section");
      // 只管对话这一块里的按键（和页面上没有焦点时）；弹层、中间文档、别的输入框里的键不碰
      if (target && target !== document.body && !(chat && chat.contains(target))) return;
      if (target && !el.contains(target)) {
        const typing = target.matches("input, textarea, select, [contenteditable='true']");
        // 输入框里正在打字（有字）不抢键；别的输入控件一律不抢
        if (typing && (!target.matches("[data-chat-input]") || (target as HTMLTextAreaElement).value)) return;
        if (!typing && event.key === "Enter" && target.matches("button, a, [role='button']")) return;
      }
      keyRef.current(event);
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [listening]);

  if (card.status === "link") {
    // 站内页面（比如余额不够时的「去充值」）带 href；其余是论文里的某一步。
    // 白标嵌入里充值找代理：指向个人中心的那张卡片都落到代理的联系卡片上（#topup）；
    // 平台充值带上“到账后回到这篇论文”（2026-10-29 体检 B7）
    const raw = String(card.payload?.href ?? "");
    const href = partnerTopUp && raw === "/account" ? TOPUP_ROUTE : withTopupReturn(raw, location);
    if (href.startsWith("/")) return <TextButton tone="default" onClick={() => navigate(href)}>{card.title} ›</TextButton>;
    const stage = String(card.payload?.stage ?? "");
    return <TextButton tone="default" onClick={() => onOpenStage(stage)}>{card.title} ›</TextButton>;
  }
  if (card.status === "replaced") return <ResultLine card={card} tone="off">已被新的一张替换</ResultLine>;
  if (card.status === "undone") return <ResultLine card={card} tone="undo">已撤销</ResultLine>;
  if (card.status === "done") {
    const result = (card.result || "").trim() || "已处理";
    return <ResultLine card={card} tone={/^(已取消|没做成)/.test(result) ? "off" : "ok"}>{result}</ResultLine>;
  }

  const detail = (card.detail || "").split("\n").map((line) => line.trim()).filter(Boolean);
  const shell = "w-full min-w-[16rem] rounded-2xl border border-border/70 bg-background text-foreground";

  if (card.status === "applied") {
    return (
      <div className={cn(shell, "px-3 py-2 [animation:fade-in_200ms_ease-out_both] motion-reduce:[animation:none]")} data-testid="chat-card" data-status="applied">
        <div className="flex items-center gap-2">
          <Check className="check-pop size-3.5 shrink-0 text-success" strokeWidth={2.5} />
          <span className="min-w-0 flex-1 truncate text-body-sm font-medium">{card.title}</span>
          {detail.length > 0 && (
            <button type="button" onClick={() => setMore(!more)} aria-expanded={more} aria-label="详情" title="详情"
                    className="flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
              <ChevronDown className={cn("size-3.5 transition-transform duration-200", more && "rotate-180")} />
            </button>
          )}
          {card.undo && (
            <TextButton tone="default" disabled={locked} data-testid="card-undo"
                        onClick={() => { setSent(true); onAct(card.id, true); onSettled?.(false); }}>
              {card.undo}
            </TextButton>
          )}
        </div>
        {more && <Lines lines={detail} className="mt-1.5 pl-[1.375rem]" />}
      </div>
    );
  }

  const cost = cardCost(card);
  const unpaid = Boolean(cost?.paid) && card.charged !== true;
  const costLine = cost && (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-caption text-muted-foreground" data-testid="card-cost">
      <span className={cn("font-medium tabular-nums", cost.paid ? "text-foreground" : "text-success")}>{cost.text}</span>
      {cost.paid && <span>· 从余额扣，没做成自动退回</span>}
      {unpaid && <span className="ml-auto shrink-0 rounded-full bg-muted px-2 py-0.5 text-2xs" data-testid="card-unpaid">还没扣钱</span>}
    </p>
  );

  if (card.status === "running") {
    const progress = (card.progress || "").trim() || "正在办";
    return (
      <div className={cn(shell, "p-3")} data-testid="chat-card" data-status="running" aria-live="polite">
        <p className="text-body-sm font-medium">{card.title}</p>
        <p className="mt-2 flex items-center gap-2 text-caption text-foreground/85" data-testid="card-progress">
          <Spinner size="xs" className="shrink-0 text-muted-foreground" />
          <span className="min-w-0 break-words">{progress}</span>
        </p>
        <ProgressBar size="sm" value={progressRatio(progress)} label={card.title} valueText={progress} className="mt-2" />
        <div className="mt-2.5 flex items-center gap-3">
          <p className="min-w-0 flex-1 text-caption text-muted-foreground" data-testid="card-cost">
            {cost?.paid && <span className="font-medium tabular-nums text-foreground">{cost.text}</span>}
            {cost?.paid && <span> · </span>}
            <span data-testid="card-unpaid">{card.charged === true ? "已从余额扣" : "还没扣钱"}</span>
          </p>
          <TextButton disabled={locked} data-testid="card-cancel" onClick={() => { setSent(true); onAct(card.id, false); onSettled?.(false); }}>
            取消
          </TextButton>
        </div>
      </div>
    );
  }

  const points = card.points ?? [];
  const rows = points.length ? points : detail;
  const shown = more ? rows : rows.slice(0, KEEP);
  return (
    <div ref={box} className={cn(shell, "p-3")} data-pending-card="" data-testid="chat-card" data-status="pending">
      <p className="text-body-sm font-medium" id={`card-${card.id}`}>{card.title}</p>
      {points.length > 0 ? (
        // 改稿：将要改的要点（选项已经带编号了，这里用圆点）
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-caption leading-5 text-foreground/85 marker:text-muted-foreground">
          {shown.map((point, at) => <li key={at} className="break-words">{point}</li>)}
        </ul>
      ) : (
        shown.length > 0 && <Lines lines={shown} className="mt-1.5" />
      )}
      {rows.length > KEEP && (
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} data-testid="card-more"
                className="mt-1 inline-flex items-center gap-0.5 text-caption text-muted-foreground hover:text-foreground">
          {more ? "收起" : `详情（还有 ${rows.length - KEEP} 项）`}
          <ChevronDown className={cn("size-3 transition-transform duration-200", more && "rotate-180")} />
        </button>
      )}
      {points.length > 0 && card.note && <p className="mt-1 text-caption leading-5 text-muted-foreground">{card.note}</p>}
      {costLine && <div className="mt-2 border-t border-dashed border-border/70 pt-2">{costLine}</div>}
      <div role="radiogroup" aria-labelledby={`card-${card.id}`} className="mt-2.5 space-y-1" onKeyDown={listening ? undefined : onKey}>
        {choices.map((choice, at) => {
          const main = at === 0;
          const last = at === choices.length - 1;
          const on = at === index;
          return (
            <button key={choice.key} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} disabled={locked}
                    onClick={() => pick(at)} onFocus={() => setIndex(at)} onMouseEnter={() => !locked && setIndex(at)}
                    data-testid={`card-choice-${at + 1}`} data-on={on || undefined}
                    className={cn(
                      "press flex min-h-9 w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-body-sm outline-none transition-[background-color,box-shadow,opacity] duration-200 disabled:opacity-60",
                      main ? "bg-foreground font-medium text-background"
                        : last ? "text-muted-foreground hover:text-foreground"
                          : "shadow-[inset_0_0_0_1px_var(--border)] hover:bg-foreground/[0.04]",
                      on && !main && "bg-foreground/[0.06] text-foreground",
                      on && listening && "[@media(pointer:fine)]:ring-[3px] [@media(pointer:fine)]:ring-ring/50",
                    )}>
              <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-md text-2xs font-medium tabular-nums",
                                  main ? "bg-background/20" : "bg-muted text-muted-foreground")}>{at + 1}</span>
              <span className="min-w-0 flex-1 break-words">{choice.label}</span>
              {sent && on && <Spinner size="xs" className="shrink-0" />}
            </button>
          );
        })}
      </div>
      {listening && (
        <p className="mt-2 text-2xs text-muted-foreground max-sm:hidden [@media(pointer:coarse)]:hidden" aria-hidden>
          数字键直选 · Enter 确认 · Esc 取消
        </p>
      )}
    </div>
  );
}
