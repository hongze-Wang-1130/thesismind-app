import { Activity, Check, ChevronRight, Circle, CircleAlert, CircleDashed, FolderOpen, History, ListChecks, School } from "lucide-react";
import { Fragment, useState } from "react";

import { STAGE_NAMES } from "@/features/project/stageMeta";
import { QUESTIONNAIRE_STEP } from "@/features/project/stageSteps";
import { STATUS_TEXT as QUESTIONNAIRE_STATUS } from "@/features/questionnaire/questionnaireApi";
import { paperDocs } from "@/features/project/workbenchDocs";
import type { WbDoc } from "@/features/workbench/workbenchApi";
import { STATUS_TONE, TONE_TEXT } from "@/lib/tones";
import { cn } from "@/lib/utils";
import type { Project, Stage } from "@/types";

/** 工作台左栏：上面是当前这份的目录（点了滚过去），下面是步骤（任务书、开题……每步状态一目了然；有文件的点了在中间打开，
 *  其余点了打开这一步的详情——上传、换版本、按意见改都在那里）。最底下四个入口：资料（传的文件、助手做的文件、各步的成稿和历史版本、图，在中间一栏看）、学校与专业、要做的步骤、修改记录。 */

const HIDDEN = new Set(["revision"]);
/** 左栏目录只列到节（章、节两级）：三级标题一列出来，一篇论文几十行，把下面的「步骤」挤得看不见（2026-12-08 用户：“这个目录的显示太奇怪了”） */
const NAV_DEPTH = 2;

/** 状态色全站一套（lib/tones.ts 的 STATUS_TONE）：进行中蓝、完成绿、失败红、等你处理黄，其余灰 */
function StatusIcon({ stage }: { stage: Stage }) {
  if (stage.status === "done") return <Check className={cn("size-3.5", TONE_TEXT[STATUS_TONE.done])} strokeWidth={2.6} />;
  if (stage.status === "in_progress") return <span className="breathe-dot size-2 rounded-full bg-tint-blue" aria-hidden />;
  if (stage.status === "error") return <CircleAlert className={cn("size-3.5", TONE_TEXT[STATUS_TONE.failed])} strokeWidth={2.2} />;
  if (stage.plan === "skip" || stage.status === "skipped") return <CircleDashed className="size-3.5 text-muted-foreground/50" strokeWidth={2} />;
  if (stage.plan === "have" || stage.awaiting_upload) return <Circle className={cn("size-3", TONE_TEXT[STATUS_TONE.waiting])} strokeWidth={2.4} />;
  return <Circle className="size-3 text-muted-foreground/40" strokeWidth={2.2} />;
}

function statusText(stage: Stage): string {
  if (stage.plan === "skip" || stage.status === "skipped") return "不需要";
  if (stage.status === "in_progress") return "正在生成";
  if (stage.status === "error") return "这次没成功";
  if (stage.status === "done") {
    const current = stage.versions?.current;
    if (!current) return "已完成";
    if (stage.kind === "draft") return current.title || "已完成";
    return `第 ${current.version} 版${current.final ? " · 终版" : ""}`;
  }
  if (stage.plan === "have" || stage.awaiting_upload) return "等你上传";
  return "还没开始";
}

export function WorkbenchNav({ project, doc, outline, library, progress, footer, onDoc, onOutline, onStage, onLibrary, onProgress, onMeta, onPlan, onTimeline }: {
  project: Project;
  doc: string;
  outline: WbDoc["outline"];
  /** 中间一栏正开着「资料」 */
  library: boolean;
  onLibrary: () => void;
  /** 有「进度」可看时（一键全出 / 初稿正在生成）：live 正在跑、on 中间正开着它 */
  progress?: { live: boolean; on: boolean; label: string };
  onProgress?: () => void;
  /** 步骤下面的一块（「一键补全剩下的」） */
  footer?: React.ReactNode;
  onDoc: (key: string) => void;
  onOutline: (id: string) => void;
  onStage: (kind: string) => void;
  onMeta: () => void;
  onPlan: () => void;
  onTimeline: () => void;
}) {
  const docs = new Set(paperDocs(project).map((item) => item.key));
  const stages = project.stages.filter((stage) => !HIDDEN.has(stage.kind) && !(project.skipped_stages ?? []).includes(stage.kind));
  const headings = outline.filter((item) => item.level <= NAV_DEPTH);
  const [outlineOpen, setOutlineOpen] = useState(true);
  return (
    <nav className="flex h-full min-h-0 flex-col" aria-label="目录与步骤" data-testid="workbench-nav">
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-3">
        {headings.length > 0 && (
          <section className="mb-4">
            <button type="button" onClick={() => setOutlineOpen((open) => !open)} aria-expanded={outlineOpen} data-testid="nav-outline-toggle"
                    className="flex w-full items-center gap-1 rounded-lg px-2.5 pb-1.5 text-left text-2xs font-medium tracking-wide text-muted-foreground hover:text-foreground">
              目录
              <ChevronRight className={cn("size-3 transition-transform", outlineOpen && "rotate-90")} strokeWidth={2.2} />
            </button>
            {outlineOpen && (
              <ul data-testid="nav-outline">
                {headings.map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => onOutline(item.id)} title={item.text}
                            className={cn("w-full truncate rounded-lg py-1 pr-2 text-left text-body-sm transition-colors hover:bg-foreground/[0.05]",
                                          item.level <= 1 ? "mt-1 pl-2.5 font-medium text-foreground" : "pl-6 text-foreground/70")}>
                      {item.text}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        <section>
          <p className="px-2.5 pb-1.5 text-2xs font-medium tracking-wide text-muted-foreground">步骤</p>
          <ol data-testid="nav-steps">
            {progress && (
              <li>
                <button type="button" onClick={onProgress} data-testid="nav-progress" aria-current={progress.on || undefined}
                        className={cn("flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors",
                                      progress.on ? "bg-foreground/[0.07]" : "hover:bg-foreground/[0.04]")}>
                  <span className="flex size-4 shrink-0 items-center justify-center">
                    {progress.live ? <span className="breathe-dot size-2 rounded-full bg-tint-blue" aria-hidden /> : <Activity className="size-3.5 text-muted-foreground" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-body-sm", progress.on && "font-medium")}>进度</span>
                    <span className="block truncate text-2xs text-muted-foreground">{progress.label}{progress.live ? " · 正在生成" : ""}</span>
                  </span>
                </button>
              </li>
            )}
            {stages.map((stage) => {
              const name = stage.kind === "draft" ? "论文正文" : stage.name || STAGE_NAMES[stage.kind] || stage.kind;
              const key = stage.kind === "draft" ? (docs.has("draft") ? "draft" : docs.has("outline") ? "outline" : "") : docs.has(stage.kind) ? stage.kind : "";
              const active = key && key === doc && !library && !progress?.on;
              const questionnaire = stage.kind === "draft" && project.questionnaire?.enabled ? project.questionnaire : null;
              return (
                <Fragment key={stage.kind}>
                {questionnaire && (
                  <li>
                    <button type="button" onClick={() => onStage(QUESTIONNAIRE_STEP)} data-testid="nav-step-questionnaire"
                            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-foreground/[0.04]">
                      <span className="flex size-4 shrink-0 items-center justify-center">
                        {["ready", "plan"].includes(questionnaire.status) ? <Check className={cn("size-3.5", TONE_TEXT[STATUS_TONE.done])} strokeWidth={2.6} />
                          : <Circle className="size-3 text-muted-foreground/40" strokeWidth={2.2} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body-sm">问卷与数据</span>
                        <span className="block truncate text-2xs text-muted-foreground">{QUESTIONNAIRE_STATUS[questionnaire.status] ?? ""}</span>
                      </span>
                    </button>
                  </li>
                )}
                <li className="group relative">
                  <button type="button" onClick={() => (key ? onDoc(key) : onStage(stage.kind))} data-testid={`nav-step-${stage.kind}`}
                          className={cn("flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors",
                                        active ? "bg-foreground/[0.07]" : "hover:bg-foreground/[0.04]")}>
                    <span className="flex size-4 shrink-0 items-center justify-center"><StatusIcon stage={stage} /></span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-body-sm", active && "font-medium")}>{name}</span>
                      <span className="block truncate text-2xs text-muted-foreground">{statusText(stage)}</span>
                    </span>
                  </button>
                  <button type="button" onClick={() => onStage(stage.kind)} aria-label={`${name}的详情：上传、版本、按意见改`} title="上传、换版本、按意见改"
                          className="absolute right-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 max-lg:opacity-100">
                    <ChevronRight className="size-3.5" />
                  </button>
                </li>
                </Fragment>
              );
            })}
          </ol>
        </section>
        {footer && <div className="mt-3 [&_[data-testid^=complete-rest]]:px-3 [&_[data-testid^=complete-rest]]:py-2.5 [&_[data-testid^=complete-rest]>p]:basis-full">{footer}</div>}
      </div>
      <div className="shrink-0 space-y-0.5 border-t border-border/60 p-2">
        {[
          { icon: FolderOpen, label: "资料", onClick: onLibrary, hint: "文件 · 图表", on: library, id: "nav-library" },
          { icon: School, label: "学校与专业", onClick: onMeta, hint: [project.school, project.major].filter(Boolean).join(" · "), on: false, id: "" },
          { icon: ListChecks, label: "要做的步骤", onClick: onPlan, hint: "", on: false, id: "" },
          { icon: History, label: "修改记录", onClick: onTimeline, hint: "", on: false, id: "" },
        ].map(({ icon: Icon, label, onClick, hint, on, id }) => (
          <button key={label} type="button" onClick={onClick} data-testid={id || undefined} aria-current={on || undefined}
                  className={cn("flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-body-sm text-muted-foreground transition-colors hover:bg-foreground/[0.04] hover:text-foreground",
                                on && "bg-foreground/[0.07] text-foreground")}>
            <Icon className="size-3.5 shrink-0" />
            <span className="shrink-0">{label}</span>
            {hint && <span className="min-w-0 flex-1 truncate text-right text-2xs">{hint}</span>}
          </button>
        ))}
      </div>
    </nav>
  );
}
