import { useState } from "react";
import { ArrowDownToLine, Check, RefreshCw, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { GeneratedLabel } from "@/components/GeneratedLabel";
import { Button } from "@/components/ui/button";
import { WaitLine } from "@/components/ui/long-wait";
import { Segmented } from "@/components/ui/segmented";
import { TextButton } from "@/components/ui/text-button";
import type { DiffOp, Proposal } from "@/features/rewrite/types";

/** 改完的结果卡片（照 Word Copilot：一次给 1–3 个候选，原文和改后对照着看）。
 *  插在选区最后一段的下面，不盖住正文；替换 / 插到下方 / 再换一批 / 放弃。 */

export function DiffText({ ops, onlyResult }: { ops: DiffOp[]; onlyResult?: boolean }) {
  return (
    <>
      {ops.map(([op, text], index) => {
        if (op === "=") return <span key={index}>{text}</span>;
        if (op === "-") {
          return onlyResult ? null : (
            <del key={index} className="text-muted-foreground decoration-foreground/40">
              {text}
            </del>
          );
        }
        return (
          <ins key={index} className="rounded-xs bg-foreground/[0.08] px-px no-underline dark:bg-foreground/[0.14]">
            {text}
          </ins>
        );
      })}
    </>
  );
}

function shownText(text: string) {
  return text.replace(/⟦\s*\d{1,3}\s*⟧/g, "▢");
}

export type CardState =
  | { kind: "loading"; label: string }
  | { kind: "ready"; proposal: Proposal }
  | { kind: "failed"; label: string; message: string; retry: boolean };

export function ResultCard({
  state,
  busy,
  onAccept,
  onAgain,
  onClose,
}: {
  state: CardState;
  busy: boolean;
  onAccept: (candidateId: string, mode: "replace" | "insert") => void;
  onAgain: () => void;
  onClose: () => void;
}) {
  const [pick, setPick] = useState(0);
  const [onlyResult, setOnlyResult] = useState(false);
  const label = state.kind === "ready" ? state.proposal.label : state.label;

  return (
    <div className="glass-panel announce-in my-3 rounded-2xl p-4 sm:p-5" role="region" aria-label={`${label}的结果`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-body-sm font-medium">{label}</span>
        {state.kind === "ready" && state.proposal.candidates.length > 1 && (
          <Segmented
            variant="tint"
            className="glass-menu glass-flat"
            ariaLabel="候选"
            value={String(pick)}
            onChange={(value) => setPick(Number(value))}
            options={state.proposal.candidates.map((_c, n) => ({ value: String(n), label: `候选 ${n + 1}` }))}
          />
        )}
        <span className="ml-auto" />
        <button type="button" aria-label="关闭" onClick={onClose}
                className="-mr-1.5 inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
          <X className="size-4" />
        </button>
      </div>

      {state.kind === "loading" && (
        <div className="mt-4 space-y-2.5">
          <WaitLine active label="正在改" className="text-muted-foreground" />
          {[92, 100, 76].map((w, n) => (
            <div key={n} aria-hidden className="skeleton h-3 rounded-full" style={{ width: `${w}%` }} />
          ))}
        </div>
      )}

      {state.kind === "failed" && (
        <div className="mt-3 space-y-3">
          <p className="text-body">{state.message}</p>
          <div className="flex flex-wrap gap-2">
            {state.retry && (
              <Button size="sm" variant="outline" onClick={onAgain} disabled={busy}>
                <RefreshCw className="size-3.5" />
                再试一次
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={onClose}>关闭</Button>
          </div>
        </div>
      )}

      {state.kind === "ready" && (() => {
        const proposal = state.proposal;
        const candidate = proposal.candidates[Math.min(pick, proposal.candidates.length - 1)];
        const isContinue = proposal.action === "continue";
        return (
          <div className="mt-3 space-y-3">
            <div className="space-y-2.5 rounded-xl bg-foreground/[0.025] px-3.5 py-3 text-body-lg leading-[1.9] dark:bg-foreground/[0.05]">
              {candidate.segments.map((seg, n) => (
                <p key={`${candidate.id}-${n}`} className="break-words">
                  <DiffText ops={seg.diff.map(([op, text]) => [op, shownText(text)] as DiffOp)} onlyResult={onlyResult} />
                </p>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" disabled={busy} onClick={() => onAccept(candidate.id, "replace")}>
                <Check className="size-3.5" />
                {isContinue ? "接在后面" : "替换"}
              </Button>
              {proposal.insert_ok !== false && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => onAccept(candidate.id, "insert")}>
                  <ArrowDownToLine className="size-3.5" />
                  插到下方
                </Button>
              )}
              <Button size="sm" variant="ghost" disabled={busy} onClick={onAgain}>
                <RefreshCw className="size-3.5" />
                再换一批
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={onClose}>放弃</Button>
              <span className="ml-auto flex items-center gap-3">
                {!isContinue && (
                  <TextButton onClick={() => setOnlyResult((v) => !v)}>{onlyResult ? "看改动" : "只看改后"}</TextButton>
                )}
                <GeneratedLabel />
              </span>
            </div>
            <p className={cn("text-caption text-muted-foreground")}>
              数字、引用标号、图表编号和英文术语都按原文保留；替换后随时能在「修改记录」里撤销。
            </p>
          </div>
        );
      })()}
    </div>
  );
}
