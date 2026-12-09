import { Check } from "lucide-react";

import { Collapse } from "@/components/ui/collapse";
import { PLAN_LABELS } from "@/features/project/StagePlanDialog";
import { TONE_TEXT, stageTone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { TINT } from "@/lib/segmented";
import type { PlanState } from "@/types";
import { INCLUDES, INCLUDE_NAMES } from "@/features/draft/quick/quickShared";

/** 一键全出「这一套包括」里的一格。 */

/** “这一套包括”的一格：点一下在“需要”和“不需要 / 已有”之间切；没选的格子下面一枚小切换说是已有还是不需要 */
export function IncludeTile({ kind, state, sub, index, onToggle, onState }: {
  kind: string;
  state: PlanState;
  sub: string;
  index: number;
  onToggle: () => void;
  onState: (state: PlanState) => void;
}) {
  const item = INCLUDES[kind];
  const Icon = item.icon;
  const on = state === "need";
  // 问卷那一格以前点不掉（2026-11-06 体检 A1）：现在点一下 = 不做问卷（研究方法里能再打开）；没有“已有 / 不需要”两档
  const fixed = false;
  const questionnaireTile = kind === "questionnaire";
  return (
    <li className="bubble-in" style={{ animationDelay: `${120 + index * 60}ms` }} data-tile={kind} data-state={state}>
      <div
        className={cn(
          "flex h-full flex-col items-center gap-1 rounded-2xl px-1.5 pb-2 pt-3 text-center transition-[background-color,opacity,box-shadow] duration-200",
          on ? TINT : "bg-muted/35 ring-1 ring-inset ring-border/60",
        )}
      >
        <button
          type="button"
          onClick={onToggle}
          disabled={fixed}
          aria-pressed={on}
          title={questionnaireTile ? "不做问卷调查（在研究方法里可以再打开）" : on ? `不要${INCLUDE_NAMES[kind]}` : `也要${INCLUDE_NAMES[kind]}`}
          className={cn("press relative flex w-full flex-col items-center gap-1.5 rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
            !on && "opacity-55", "transition-opacity duration-200 disabled:cursor-default")}
        >
          <span className={cn("absolute right-0.5 top-[-2px] flex size-4 items-center justify-center rounded-full transition-colors duration-200",
            on ? "bg-foreground text-background" : "ring-1 ring-inset ring-border")}>
            {on && <Check className="check-pop size-2.5" strokeWidth={3.5} />}
          </span>
          {/* 环节图标带这一环节的点缀色（lib/tones.ts 的 stageTone），没选上时整格淡下去 */}
          <Icon className={cn("size-5", TONE_TEXT[stageTone(kind)])} strokeWidth={1.6} />
          <span className="text-body-sm font-medium leading-5">{INCLUDE_NAMES[kind]}</span>
          <span className="text-2xs leading-4 text-muted-foreground">{on || fixed ? sub : PLAN_LABELS[state]}</span>
        </button>
        {!fixed && !questionnaireTile && (
          <Collapse open={!on} className="w-full">
            {/* 两枚各自不折行，格子窄（电脑上一排 7 格、每格约 90px）就上下各一枚——以前逐字折成“已 / 有”“不需 / 要”（11-08 走查） */}
            <div className="flex flex-wrap justify-center gap-0.5 pt-1" role="radiogroup" aria-label={`${INCLUDE_NAMES[kind]}：已有还是不需要`}>
              {(["have", "skip"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={state === value}
                  onClick={() => onState(value)}
                  className={cn("press whitespace-nowrap rounded-full px-2 py-0.5 text-2xs leading-4 transition-colors duration-150",
                    state === value ? cn(TINT, "text-foreground") : "text-muted-foreground hover:text-foreground")}
                >
                  {PLAN_LABELS[value]}
                </button>
              ))}
            </div>
          </Collapse>
        )}
      </div>
    </li>
  );
}
