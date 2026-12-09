import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, PanelLeftClose, PanelLeftOpen, PanelRightClose } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { MajorPicker } from "@/components/MajorPicker";
import { SchoolPicker } from "@/components/SchoolPicker";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { CompleteRest } from "@/features/project/QuickView";
import { StagePanel } from "@/features/project/StagePanel";
import { StagePlanDialog } from "@/features/project/StagePlanDialog";
import { VersionList } from "@/features/project/StageVersions";
import { closeChatFile } from "@/features/project/chatOpen";
import { UnitChat } from "@/features/project/UnitChat";
import { UnitTimeline } from "@/features/project/UnitTimeline";
import { defaultDoc, paperDocs } from "@/features/project/workbenchDocs";
import { QUESTIONNAIRE_STEP } from "@/features/project/stageSteps";
import { QuestionnairePanel } from "@/features/questionnaire/QuestionnairePanel";
import { AdvancedLockProvider, useAdvancedLock } from "@/features/workbench/AdvancedLock";
import { type DocHeader, DocumentPane } from "@/features/workbench/DocumentPane";
import { TaskStrip } from "@/features/workbench/TaskStrip";
import { WorkbenchNav } from "@/features/workbench/WorkbenchNav";
import type { WbDoc } from "@/features/workbench/workbenchApi";
import { api, userCancelled } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { Project } from "@/types";

/** 高级版工作台（第 3 期，2026-12-06 用户：“高级版一点也不高级”）：一屏三栏，所有操作在这一屏完成。
 *
 *  电脑（≥1024px）：左 目录与步骤、资料入口（WorkbenchNav）| 中 当前文档（DocumentPane：文本视图选中就改、修订、检查、插图、模拟答辩）|
 *  右 写作助手对话（UnitChat）。两道中缝都能拖、两边都能收起（宽度和收起状态记在本机），收起展开是宽度过渡，拖的时候不做过渡。
 *  手机（<1024px）：顶上「目录 / 文档 / 助手」三选一，三块都留在页面上只是隐藏（切走再回来不丢输入、不重排版）。
 *  改学校专业、调整要做的步骤、上传、换版本 / 设终版、修改记录：都是这一屏里的弹层，不再跳回步骤页。
 *  2026-12-06 去掉「工作台 | 步骤」切换：高级版论文只有这一屏，步骤页上的东西这里都有——
 *  - 「进度」：初稿在生成时，初稿这一步的进度和日志（StagePanel，“正在撰写 4.3 …（13/18）47%”）排在中间一栏；开始生成时自动切过去。
 *  - 左栏：各步状态、问卷与数据、「一键补全剩下的」（补全 = 改成一键全出，那是普通版，页面跟着换到它的结果页）；
 *    按意见修改、问卷、每一步的详情在弹层里。
 *  - 地址上的 ?stage=（老链接、别处跳过来）打开那一步。
 *  没开通的论文不进这一屏（普通版只有步骤页，features/project/edition.ts）。 */

type Layout = { nav: number; chat: number; navOpen: boolean; chatOpen: boolean };
const LAYOUT_KEY = "wb3:layout";
const DEFAULT_LAYOUT: Layout = { nav: 248, chat: 400, navOpen: true, chatOpen: true };
const NAV_MIN = 200, NAV_MAX = 360, CHAT_MIN = 340, CHAT_MAX = 620, DOC_MIN = 460;

export type WorkbenchCommand = { kind: "meta" | "plan" | "timeline" | "versions" | "stage"; stage?: string; nonce: number };

/** 页面里的按钮、输入框统一 12px 圆角（和步骤页一样）：进度那一栏里放的是步骤页的面板。 */
const SOFT_CONTROLS = "[&_[data-slot=button]]:rounded-xl [&_[data-slot=input]]:rounded-xl [&_[data-slot=textarea]]:rounded-xl";

/** 地址上点名的那一步（?stage=，只有 ?step= 的是初稿向导）。 */
function urlStage(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get("stage") || (params.get("step") ? "draft" : "");
}

function readLayout(): Layout {
  try {
    const raw = JSON.parse(localStorage.getItem(LAYOUT_KEY) || "null");
    if (raw && typeof raw === "object") return { ...DEFAULT_LAYOUT, ...raw };
  } catch {
    /* 坏了用默认 */
  }
  return DEFAULT_LAYOUT;
}

function useWide(): boolean {
  const query = "(min-width: 1024px)";
  const [wide, setWide] = useState(() => window.matchMedia?.(query).matches ?? true);
  useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) return;
    const onChange = () => setWide(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return wide;
}

export function AdvancedWorkbench(props: {
  project: Project;
  opening?: string;
  onOpeningSent?: () => void;
  onHeader?: (info: DocHeader | null) => void;
  command?: WorkbenchCommand;
  /** 没题目挡着时“去填题目” */
  onEditTitle?: () => void;
}) {
  return (
    <AdvancedLockProvider project={props.project}>
      <Workbench {...props} />
    </AdvancedLockProvider>
  );
}

function Workbench({ project, opening, onOpeningSent, onHeader, command, onEditTitle }: {
  project: Project;
  opening?: string;
  onOpeningSent?: () => void;
  onHeader?: (info: DocHeader | null) => void;
  command?: WorkbenchCommand;
  onEditTitle?: () => void;
}) {
  const wide = useWide();
  const client = useQueryClient();
  const { request } = useAdvancedLock();
  const docs = useMemo(() => paperDocs(project), [project]);
  const docKey = `wb3:doc:${project.id}`;
  const [doc, setDocState] = useState<string>(() => {
    try {
      const asked = urlStage();
      if (asked && docs.some((item) => item.key === asked)) return asked;
      const saved = localStorage.getItem(docKey) || "";
      if (docs.some((item) => item.key === saved)) return saved;
    } catch {
      /* 读不了用默认 */
    }
    return defaultDoc(docs)?.key ?? "";
  });
  const setDoc = useCallback((next: string) => {
    setDocState(next);
    try {
      localStorage.setItem(docKey, next);
    } catch {
      /* 存不了只在这一次有效 */
    }
  }, [docKey]);
  // 文档后来才有（大纲 → 正文）：落到默认那份
  useEffect(() => {
    if (!docs.some((item) => item.key === doc)) setDocState(defaultDoc(docs)?.key ?? "");
  }, [docs, doc]);

  const [layout, setLayoutState] = useState<Layout>(readLayout);
  const setLayout = (patch: Partial<Layout>) => setLayoutState((current) => {
    const next = { ...current, ...patch };
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(next));
    } catch {
      /* 只在这一次有效 */
    }
    return next;
  });
  const [mobile, setMobile] = useState<"nav" | "doc" | "chat">("doc");
  const [outline, setOutline] = useState<WbDoc["outline"]>([]);
  const [focus, setFocus] = useState<{ id: string; nonce: number } | undefined>();
  const [defense, setDefense] = useState(false);
  const [library, setLibrary] = useState(false);
  // 助手刚存了大纲（对话消息带 refresh: outline）：论文详情重取回来、有了「大纲」这一份，中间就换成它
  const [wantOutline, setWantOutline] = useState(0);
  useEffect(() => {
    if (!wantOutline) return;
    if (docs.some((item) => item.key === "outline")) {
      setDoc("outline");
      setDefense(false);
      setWantOutline(0);
      return;
    }
    const timer = window.setTimeout(() => setWantOutline(0), 20_000);
    return () => window.clearTimeout(timer);
  }, [wantOutline, docs, setDoc]);
  const [prefill, setPrefill] = useState<{ text: string; nonce: number } | undefined>();
  // 地址上点名的那一步没有能在中间看的文件：打开它的详情
  const [stageSheet, setStageSheet] = useState(() => {
    const asked = urlStage();
    return asked && !docs.some((item) => item.key === asked) ? asked : "";
  });
  // 「进度」：初稿正在生成时的进度和日志，排在中间一栏
  const draftStage = project.stages.find((item) => item.kind === "draft");
  const draftRunning = Boolean(draftStage && (draftStage.status === "in_progress" || draftStage.deliverables.some((item) => item.status === "in_progress")));
  const hasProgress = draftRunning;
  const live = draftRunning;
  const [progress, setProgress] = useState(() => !urlStage() && live);
  const wasLive = useRef(live);
  useEffect(() => {
    // 刚开始生成：切到进度（正看着资料就不打断）
    if (live && !wasLive.current) setProgress(true);
    wasLive.current = live;
  }, [live]);
  const showProgress = progress && hasProgress;
  const changed = (updated: Project) => {
    client.setQueryData(["project", project.id], updated);
    void client.invalidateQueries({ queryKey: ["projects"] });
  };
  // 初稿上点“按老师意见修改”、修改这一步却是不需要：先把修改打开（不扣钱），再打开它
  const enableRevision = useMutation({
    mutationFn: () => api.post<Project>(`/projects/${project.id}/plan`, { stages: { revision: "need" } }),
    onSuccess: (updated) => {
      changed(updated);
      setStageSheet("revision");
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没能打开修改", (error as Error).message); },
    meta: { quiet: true },
  });
  const revise = () => {
    if (project.stages.find((item) => item.kind === "revision")?.status === "skipped") {
      if (!enableRevision.isPending) enableRevision.mutate();
      return;
    }
    setStageSheet("revision");
  };
  const [metaOpen, setMetaOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [dragging, setDragging] = useState<"" | "nav" | "chat">("");
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!command) return;
    if (command.kind === "meta") setMetaOpen(true);
    if (command.kind === "plan") setPlanOpen(true);
    if (command.kind === "timeline") setTimelineOpen(true);
    if (command.kind === "versions") setVersionsOpen(true);
    if (command.kind === "stage" && command.stage) setStageSheet(command.stage);
  }, [command]);

  const ask = (text: string) => {
    request("和助手对话", () => {
      setPrefill({ text, nonce: Date.now() });
      if (!wide) setMobile("chat");
      else if (!layout.chatOpen) setLayout({ chatOpen: true });
    });
  };
  const openLibrary = () => {
    closeChatFile();
    setLibrary(true);
    if (!wide) setMobile("doc");
  };
  const openProgress = () => {
    closeChatFile();
    setLibrary(false);
    setDefense(false);
    setProgress(true);
    if (!wide) setMobile("doc");
  };
  const pickDoc = (key: string) => {
    setDoc(key);
    setDefense(false);
    setLibrary(false);
    setProgress(false);
    closeChatFile();
    if (!wide) setMobile("doc");
  };
  const jump = (id: string) => {
    setDefense(false);
    setLibrary(false);
    setProgress(false);
    closeChatFile();
    setFocus({ id, nonce: Date.now() });
    if (!wide) setMobile("doc");
  };

  // 拖中缝：直接改宽度（px），放手时记下来
  const onDrag = (which: "nav" | "chat") => (event: React.PointerEvent<HTMLDivElement>) => {
    const box = host.current;
    if (!box) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(which);
    const rect = box.getBoundingClientRect();
    let frame = 0;
    const move = (next: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setLayoutState((current) => {
          if (which === "nav") {
            const max = Math.min(NAV_MAX, rect.width - DOC_MIN - (current.chatOpen ? current.chat : 0));
            return { ...current, nav: Math.round(Math.min(Math.max(next.clientX - rect.left, NAV_MIN), max)) };
          }
          const max = Math.min(CHAT_MAX, rect.width - DOC_MIN - (current.navOpen ? current.nav : 0));
          return { ...current, chat: Math.round(Math.min(Math.max(rect.right - next.clientX, CHAT_MIN), max)) };
        });
      });
    };
    const up = () => {
      setDragging("");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setLayoutState((current) => {
        try {
          localStorage.setItem(LAYOUT_KEY, JSON.stringify(current));
        } catch {
          /* 只在这一次有效 */
        }
        return current;
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const nav = (
    <WorkbenchNav project={project} doc={doc} outline={doc === "draft" || docs.length ? outline : []} onDoc={pickDoc} onOutline={jump}
                  library={library} onLibrary={openLibrary}
                  progress={hasProgress ? { live, on: showProgress && !library, label: "初稿" } : undefined} onProgress={openProgress}
                  footer={project.onboarded !== false ? <CompleteRest project={project} onChanged={changed} onNeedTitle={onEditTitle} /> : undefined}
                  onStage={setStageSheet} onMeta={() => setMetaOpen(true)} onPlan={() => setPlanOpen(true)} onTimeline={() => setTimelineOpen(true)} />
  );
  const center = (
    <DocumentPane project={project} doc={doc} onAsk={ask} onHeader={onHeader} focusBlock={focus} onOutline={setOutline}
                  defenseOpen={defense} onDefense={setDefense} library={library} onLibrary={setLibrary}
                  progress={showProgress ? (
                    <div className="h-full overflow-y-auto bg-muted/30 px-3 py-5 sm:px-6 sm:py-8 view-enter" data-testid="progress-pane">
                      <div className={cn("mx-auto max-w-3xl space-y-6", SOFT_CONTROLS)}>
                        {draftStage && <StagePanel project={project} stage={draftStage} onSwitch={(kind) => setStageSheet(kind)} onRevise={revise} onEditTitle={onEditTitle} />}
                      </div>
                    </div>
                  ) : undefined} />
  );
  const chat = (
    <UnitChat projectId={project.id} fill opening={opening} onOpeningSent={onOpeningSent} prefill={prefill}
              onOpenStage={(kind) => (kind ? setStageSheet(kind) : undefined)}
              onRefresh={(kinds) => { if (kinds.includes("outline")) setWantOutline(Date.now()); }}
              banner={<TaskStrip project={project} onView={() => (hasProgress ? openProgress() : setTimelineOpen(true))} />} />
  );
  const stage = project.stages.find((item) => item.kind === stageSheet);
  const versionStage = project.stages.find((item) => item.kind === (doc === "outline" ? "draft" : doc));

  const overlays = (
    <>
      <Sheet open={Boolean(stage)} onOpenChange={(open) => !open && setStageSheet("")} title={stage ? (stage.kind === "draft" ? "论文正文" : stage.name) : ""}
             className="sm:w-[min(760px,calc(100vw-2rem))]">
        {stage && <StagePanel project={project} stage={stage} onSwitch={(kind) => setStageSheet(kind)} onRevise={revise} onEditTitle={onEditTitle} />}
      </Sheet>
      <Sheet open={stageSheet === QUESTIONNAIRE_STEP && Boolean(project.questionnaire?.enabled)} onOpenChange={(open) => !open && setStageSheet("")} title="问卷与数据"
             className="sm:w-[min(760px,calc(100vw-2rem))]">
        {stageSheet === QUESTIONNAIRE_STEP && <QuestionnairePanel projectId={project.id} onRevisionRound={() => setStageSheet("revision")} />}
      </Sheet>
      <Sheet open={timelineOpen} onOpenChange={setTimelineOpen} title="修改记录" className="sm:w-[min(640px,calc(100vw-2rem))]">
        {timelineOpen && <UnitTimeline project={project} />}
      </Sheet>
      {versionStage?.versions && (
        <VersionList project={project} stage={versionStage} open={versionsOpen} onOpenChange={setVersionsOpen} showTrigger={false} />
      )}
      <MetaDialog project={project} open={metaOpen} onOpenChange={setMetaOpen} />
      <StagePlanDialog project={project} open={planOpen} mode="edit" onDone={() => setPlanOpen(false)} />
    </>
  );

  if (!wide) {
    return (
      <div className="flex h-full min-h-0 flex-col" data-testid="advanced-workbench" data-layout="mobile">
        <div className="flex shrink-0 justify-center border-b border-border/60 px-3 py-1.5">
          <Segmented<"nav" | "doc" | "chat">
            ariaLabel="看哪一块"
            value={mobile}
            onChange={setMobile}
            variant="tint"
            className="glass-menu glass-flat w-full max-w-sm rounded-full"
            optionClassName="h-8 flex-1 rounded-full"
            options={[{ value: "nav", label: "目录" }, { value: "doc", label: "文档" }, { value: "chat", label: "助手" }]}
          />
        </div>
        <div className={cn("min-h-0 flex-1", mobile !== "nav" && "hidden")}>{nav}</div>
        <div className={cn("min-h-0 flex-1", mobile !== "doc" && "hidden")}>{center}</div>
        <div className={cn("min-h-0 flex-1", mobile !== "chat" && "hidden")}>{chat}</div>
        {overlays}
      </div>
    );
  }
  const anim = dragging ? "" : "transition-[width,opacity] duration-300 ease-[var(--ease-apple)] motion-reduce:transition-none";
  return (
    <div ref={host} className={cn("relative flex h-full min-h-0 p-2", dragging && "cursor-col-resize select-none")} data-testid="advanced-workbench"
         data-layout={`${layout.navOpen ? "nav" : ""}-doc-${layout.chatOpen ? "chat" : ""}`}>
      <div className={cn("min-h-0 shrink-0 overflow-hidden", anim, !layout.navOpen && "opacity-0")} style={{ width: layout.navOpen ? layout.nav : 0 }}
           aria-hidden={!layout.navOpen} data-testid="wb-nav">
        <div className="relative h-full" style={{ width: layout.nav }}>
          {nav}
          <button type="button" onClick={() => setLayout({ navOpen: false })} aria-label="收起目录" title="收起目录" data-testid="nav-collapse"
                  className="press absolute right-1 top-1.5 flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
            <PanelLeftClose className="size-3.5" />
          </button>
        </div>
      </div>
      {layout.navOpen && <div className="wb-divider" role="separator" aria-orientation="vertical" aria-label="拖动调整目录宽度"
                              data-dragging={dragging === "nav" || undefined} onPointerDown={onDrag("nav")} onDoubleClick={() => setLayout({ nav: DEFAULT_LAYOUT.nav })} />}
      <div className="relative min-h-0 min-w-0 flex-1 overflow-clip rounded-2xl border border-border/70 bg-card" data-testid="wb-doc">
        {center}
        {!layout.navOpen && (
          <button type="button" onClick={() => setLayout({ navOpen: true })} data-testid="nav-reopen" aria-label="展开目录" title="展开目录"
                  className="press glass-menu absolute bottom-4 left-4 z-10 flex size-9 items-center justify-center rounded-full border border-border/60 shadow-sm [animation:fade-in_200ms_ease-out_both]">
            <PanelLeftOpen className="size-4" />
          </button>
        )}
        {!layout.chatOpen && (
          <button type="button" onClick={() => setLayout({ chatOpen: true })} data-testid="chat-reopen"
                  className="press glass-menu absolute bottom-4 right-4 z-10 inline-flex h-9 items-center gap-1.5 rounded-full border border-border/60 px-3.5 text-caption font-medium shadow-sm [animation:fade-in_200ms_ease-out_both]">
            <MessageCircle className="size-3.5" />写作助手
          </button>
        )}
      </div>
      {layout.chatOpen && <div className="wb-divider" role="separator" aria-orientation="vertical" aria-label="拖动调整助手宽度"
                               data-dragging={dragging === "chat" || undefined} onPointerDown={onDrag("chat")} onDoubleClick={() => setLayout({ chat: DEFAULT_LAYOUT.chat })} />}
      <div className={cn("min-h-0 shrink-0 overflow-hidden", anim, !layout.chatOpen && "opacity-0")} style={{ width: layout.chatOpen ? layout.chat : 0 }}
           aria-hidden={!layout.chatOpen} data-testid="wb-chat">
        <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-border/70 bg-background" style={{ width: layout.chat }}>
          {/* 和左栏“目录”同一种页眉：标题 + 收起，不压在对话上 */}
          <div className="flex h-10 shrink-0 items-center justify-between pl-4 pr-1.5">
            <span className="text-caption text-muted-foreground">写作助手</span>
            <button type="button" onClick={() => setLayout({ chatOpen: false })} aria-label="收起助手" title="收起助手" data-testid="chat-collapse"
                    className="press flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
              <PanelRightClose className="size-3.5" />
            </button>
          </div>
          <div className="min-h-0 flex-1">{chat}</div>
        </div>
      </div>
      {overlays}
    </div>
  );
}

/** 这篇论文的学校和专业（和步骤页同一个接口：PATCH /projects/{id}）。 */
function MetaDialog({ project, open, onOpenChange }: { project: Project; open: boolean; onOpenChange: (open: boolean) => void }) {
  const client = useQueryClient();
  const [school, setSchool] = useState(project.school || "");
  const [major, setMajor] = useState(project.major || "");
  useEffect(() => {
    if (open) {
      setSchool(project.school || "");
      setMajor(project.major || "");
    }
  }, [open, project.school, project.major]);
  const save = useMutation({
    mutationFn: () => api.patch<Project>(`/projects/${project.id}`, { school: school.trim(), major: major.trim() }),
    onSuccess: (updated) => {
      client.setQueryData(["project", project.id], updated);
      void client.invalidateQueries({ queryKey: ["projects"] });
      onOpenChange(false);
      toast.success("已更新学校和专业");
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("保存失败", (error as Error).message); },
    meta: { quiet: true },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="这篇论文的学校和专业">
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="wb-school">学校</Label>
          <SchoolPicker id="wb-school" value={school} onChange={setSchool} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="wb-major">专业</Label>
          <MajorPicker id="wb-major" value={major} onChange={setMajor} />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>取消</Button>
          <Button loading={save.isPending} onClick={() => save.mutate()}>保存</Button>
        </div>
      </div>
    </Dialog>
  );
}
