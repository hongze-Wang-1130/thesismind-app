import { Check } from "lucide-react";

import { Surface } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { Switch } from "@/components/ui/switch";
import { choiceClass } from "@/components/ui/choice";
import { offerPrice, useAddonOffers } from "@/features/draft/addons";
import { MethodAdvisor, type MethodChoice } from "@/features/draft/MethodAdvisor";
import { InfoTip } from "@/components/ui/infotip";
import { type MethodSelection, type QuickQuote, type QuoteLine, yuanLabel } from "@/features/project/quickApi";
import { cn } from "@/lib/utils";
import { STEPS, type Selection } from "@/features/draft/quick/quickShared";

/** 写论文页普通版的小部件：步骤条、价格明细、研究方法。 */

/** 步骤条（几步按 labels）：当前步实心，做完的那步换成对勾（轻弹一下），两步之间的细线从左往右长过去。
 *  给了 onPick：做完的那步可以点回去（每一步都能到） */
export function Stepper({ current, labels = STEPS, onPick }: { current: number; labels?: string[]; onPick?: (index: number) => void }) {
  return (
    <ol className="mx-auto flex w-full max-w-sm items-center" aria-label="步骤">
      {labels.map((label, index) => {
        const done = index < current;
        const here = index === current;
        const Tag = done && onPick ? "button" : "span";
        return (
          <li key={label} className={cn("flex items-center", index < labels.length - 1 && "flex-1")} aria-current={here ? "step" : undefined}>
            <Tag {...(Tag === "button" ? { type: "button" as const, onClick: () => onPick?.(index) } : {})}
              className={cn("flex items-center gap-2", Tag === "button" && "press rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}>
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full text-caption font-medium tabular-nums transition-colors duration-300",
                  done || here ? "bg-foreground text-background" : "bg-muted text-muted-foreground",
                )}
              >
                {done ? <Check key="done" className="check-pop size-3.5" strokeWidth={3} /> : index + 1}
              </span>
              <span className={cn("whitespace-nowrap text-body-sm transition-colors duration-300", here ? "font-medium text-foreground" : "text-muted-foreground")}>
                {label}
              </span>
            </Tag>
            {index < labels.length - 1 && (
              <span aria-hidden className="relative mx-3 h-px flex-1 overflow-hidden rounded-full bg-border">
                <span className="line-fill absolute inset-0 bg-foreground" style={{ transform: `scaleX(${done ? 1 : 0})` }} />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function PriceLines({ quote, picked }: { quote: QuickQuote; picked?: Selection }) {
  // 价格条的明细跟着格子当场变（报价里六格各自的价）；确认弹层用服务端刚报的那份
  const lines: QuoteLine[] = picked && quote.catalog ? quote.catalog.filter((item) => picked[item.kind] === "need") : quote.lines;
  return (
    <ul className="divide-y divide-border/60">
      {lines.map((line: QuoteLine) => (
        <li key={line.kind} className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
          <span className="min-w-0">
            <span className="block text-body">{line.name}</span>
            {line.note && <span className="block text-caption leading-5 text-muted-foreground">{line.note}</span>}
          </span>
          <span className="shrink-0 text-body tabular-nums" data-no-convert>
            {line.charge ? yuanLabel(line.price_yuan) : <span className="text-muted-foreground">不收费</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** 一键全出第 2 步的“研究方法”（2026-11-06）：系统按题目判定用哪些方法、为什么；问卷 / 实证两个开关（收费加项）和其余方法
 *  都能选用 / 不用，和专业版向导第一步同一个组件（MethodAdvisor）。改了方法，大纲要按新方法重排（stale 时给“按新方法重出大纲”）。 */
export function QuickMethods({ major, title, quote, choice, onChoice, stale, onRedo }: {
  major: string;
  title: string;
  quote: QuickQuote | null;
  choice: MethodSelection | null;
  onChoice: (next: MethodSelection) => void;
  stale: boolean;
  onRedo: () => void;
}) {
  const offers = useAddonOffers({ major, title });
  const current = quote?.methods ?? null;
  const value: MethodChoice = {
    questionnaire: choice?.questionnaire ?? Boolean(current?.questionnaire),
    empirical: choice?.empirical ?? Boolean(current?.empirical),
  };
  const off = choice?.off ?? current?.off ?? [];
  const extras = (offers.data?.items ?? []).filter((offer) => !offer.request_flag && offer.applicable !== false);
  const picked = choice?.addons ?? [];
  // 等报价把这一单按的方法带回来再摆开关：先摆的话，MethodAdvisor 会拿判定默认值当成“客户选的”写回来，大纲就被判成过期
  if (!major || !current) return null;
  return (
    <Surface className="space-y-3" data-testid="quick-methods">
      <div className="flex items-center gap-1.5">
        <h2 className="text-body-lg font-medium">研究方法</h2>
        <InfoTip text="系统按题目和专业判断这篇论文用哪些方法、为什么；每一项都可以选用或不用。做问卷的：系统出问卷，你发放、回收后上传数据，论文按真实数据写；不等数据也可以先写成调查方案。" />
      </div>
      <MethodAdvisor major={major} title={title} value={value} chosen
        offers={offers.data?.items}
        onChange={(next) => onChoice({ ...(choice ?? { off }), questionnaire: Boolean(next.questionnaire), empirical: Boolean(next.empirical) })}
        off={off} onOffChange={(next) => onChoice({ ...(choice ?? {}), off: next })} />
      {/* 问卷 / 实证以外的加项（如「生成后降 AI 率」）：自己勾，价格写在旁边，计入初稿的价 */}
      {extras.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2" data-testid="quick-addons">
          {extras.map((offer) => {
            const on = picked.includes(offer.key);
            return (
              <label key={offer.key} htmlFor={`quick-addon-${offer.key}`}
                className={choiceClass({ active: on, className: "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5" })}>
                <Switch id={`quick-addon-${offer.key}`} checked={on}
                  onCheckedChange={(next) => onChoice({ ...(choice ?? { off }), addons: next ? [...picked.filter((key) => key !== offer.key), offer.key] : picked.filter((key) => key !== offer.key) })} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{offer.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{`+${offerPrice(offer)}`}</span>
                {offer.description && <InfoTip text={offer.description} />}
              </label>
            );
          })}
        </div>
      )}
      {stale && (
        <p className="view-enter flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-muted-foreground" role="status">
          研究方法改了，大纲要按新的方法重排。
          <TextButton onClick={onRedo}>按新方法重出大纲</TextButton>
        </p>
      )}
    </Surface>
  );
}
