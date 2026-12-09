import { Check, Undo2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { fmtBJMonthDayTime } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Segmented } from "@/components/ui/segmented";
import { TextButton, Dot } from "@/components/ui/text-button";
import { DiffText } from "@/features/rewrite/ResultCard";
import type { DiffOp, EditView, Proposal } from "@/features/rewrite/types";

/** 右侧（手机上是底部抽屉）：「修改记录」逐条能撤销、点一条跳到那一段；「全文建议」是全文纠错 / 润色出的逐条建议卡
 *  （照 Grammarly、秘塔写作猫：每条采纳 / 忽略，上面一键全部采纳）。 */

export type PanelTab = "edits" | "suggestions";

export type RunState = {
  op: "proofread" | "polish";
  label: string;
  done: number;
  total: number;
  running: boolean;
  stopped?: boolean;
  message?: string;
};

function shown(text: string) {
  return text.replace(/⟦\s*\d{1,3}\s*⟧/g, "▢");
}

export function SidePanel({
  tab,
  onTab,
  edits,
  suggestions,
  run,
  busy,
  onStop,
  onUndo,
  onJump,
  onAccept,
  onDismiss,
  onAcceptAll,
}: {
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  edits: EditView[];
  suggestions: Proposal[];
  run: RunState | null;
  busy: boolean;
  onStop: () => void;
  onUndo: (id: string) => void;
  onJump: (blockId: string) => void;
  onAccept: (proposal: Proposal) => void;
  onDismiss: (proposal: Proposal) => void;
  onAcceptAll: () => void;
}) {
  const active = edits.filter((e) => e.status === "active").length;
  return (
    <div className="space-y-4">
      <Segmented<PanelTab>
        variant="tint"
        className="glass-menu glass-flat w-full [&>button]:flex-1"
        ariaLabel="修改记录与全文建议"
        value={tab}
        onChange={onTab}
        options={[
          { value: "edits", label: `修改记录${active ? ` ${active}` : ""}` },
          { value: "suggestions", label: `全文建议${suggestions.length ? ` ${suggestions.length}` : ""}` },
        ]}
      />
      {run && (
        <div className="rounded-xl bg-foreground/[0.035] px-3.5 py-3 dark:bg-foreground/[0.06]">
          <div className="flex items-center gap-2 text-body-sm">
            <span className="font-medium">{run.label}</span>
            <span className="tabular-nums text-muted-foreground" role="status">
              {run.running ? `已查 ${run.done} / ${run.total} 段` : run.stopped ? `已停下 · 查了 ${run.done} / ${run.total} 段` : `查完了 · ${run.total} 段`}
            </span>
            {run.running && (
              <TextButton className="ml-auto" onClick={onStop}>
                停止
              </TextButton>
            )}
          </div>
          {/* 查了几段是真实进度；停下、查完的不再流动 */}
          <ProgressBar
            className="mt-2"
            size="sm"
            label={run.label}
            value={run.total ? (run.done / run.total) * 100 : null}
            indeterminate={run.running ? undefined : false}
            valueText={`${run.done} / ${run.total} 段`}
          />
          {run.message && <p className="mt-2 text-caption text-muted-foreground">{run.message}</p>}
        </div>
      )}

      {tab === "edits" ? (
        edits.length ? (
          <ol className="space-y-2">
            {[...edits].reverse().map((edit) => (
              <li
                key={edit.id}
                className={cn("rounded-xl px-3.5 py-3 transition-colors hover:bg-foreground/[0.03]", edit.status !== "active" && "opacity-55")}
              >
                <button type="button" className="block w-full text-left" onClick={() => edit.blocks[0] && onJump(edit.blocks[0])}>
                  <span className="flex items-center gap-1.5 text-caption text-muted-foreground">
                    <span className="text-foreground">{edit.label || "修改"}</span>
                    <Dot />
                    {fmtBJMonthDayTime(edit.created_at)}
                    {edit.status !== "active" && (
                      <>
                        <Dot />
                        已撤销
                      </>
                    )}
                  </span>
                  <span className="mt-1.5 block text-body-sm leading-6">
                    {edit.kind === "insert" ? (
                      <span>插入：{shown(edit.after)}</span>
                    ) : (
                      <>
                        <del className="text-muted-foreground decoration-foreground/40">{shown(edit.before)}</del>
                        <span className="mx-1 text-muted-foreground">→</span>
                        <span>{shown(edit.after)}</span>
                      </>
                    )}
                  </span>
                </button>
                {edit.status === "active" && (
                  <TextButton className="mt-1.5" tone="danger" disabled={busy} onClick={() => onUndo(edit.id)}>
                    <Undo2 />
                    撤销
                  </TextButton>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p className="px-1 text-body-sm leading-6 text-muted-foreground">
            还没有修改。在左边划选一段文字，或者把鼠标移到段落左边点「改这一段」；采纳的每一处都记在这里，能逐条撤销。
          </p>
        )
      ) : suggestions.length ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-caption text-muted-foreground">点一条看它在哪一段</span>
            <Button size="sm" variant="outline" disabled={busy || Boolean(run?.running)} onClick={onAcceptAll}>
              <Check className="size-3.5" />
              全部采纳（{suggestions.length}）
            </Button>
          </div>
          <ol className="space-y-2">
            {suggestions.map((item) => {
              const seg = item.candidates[0]?.segments[0];
              return (
                <li key={item.id} className="rounded-xl border border-border/60 px-3.5 py-3">
                  <button type="button" className="block w-full text-left" onClick={() => item.segments[0] && onJump(item.segments[0].block)}>
                    <span className="text-caption text-muted-foreground">
                      {item.op === "proofread" ? item.issue_type || "纠错" : item.label}
                    </span>
                    <span className={cn("mt-1 block text-body-sm leading-6", item.op === "polish" && "line-clamp-6")}>
                      {seg ? <DiffText ops={seg.diff.map(([op, text]) => [op, shown(text)] as DiffOp)} /> : null}
                    </span>
                    {item.reason && <span className="mt-1 block text-caption text-muted-foreground">{item.reason}</span>}
                  </button>
                  <div className="mt-2 flex items-center gap-3">
                    <TextButton tone="default" disabled={busy} onClick={() => onAccept(item)}>
                      <Check />
                      采纳
                    </TextButton>
                    <TextButton disabled={busy} onClick={() => onDismiss(item)}>
                      忽略
                    </TextButton>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
        <p className="px-1 text-body-sm leading-6 text-muted-foreground">
          {run?.running
            ? "正在检查，发现的问题会一条条出现在这里。"
            : "点上面的「全文纠错」查错别字、标点、的地得和语病，或者「全文润色」逐段给出润色建议；改过的段不会再查。"}
        </p>
      )}
    </div>
  );
}
