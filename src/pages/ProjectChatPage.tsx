import { useQuery } from "@tanstack/react-query";
import { Download, FileSearch, History, Layers, LayoutList, LifeBuoy, ListChecks, PenLine, School, Trash2, UserRound } from "lucide-react";
import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";

import { Dialog } from "@/components/ui/dialog";

import { BRAND_NAME, BrandMark } from "@/brand";
import { BackLink } from "@/components/BackLink";
import { NotFoundPanel, PanelLink } from "@/components/NotFound";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LoadError } from "@/components/ui/load-error";
import { MoreMenu } from "@/components/ui/more-menu";
import { Thinking } from "@/components/ui/thinking";
import { TitleDialog, TitlePrompt } from "@/features/project/TitleEditor";
import { DeleteProjectDialog, useQuestionnaireToggle } from "@/features/project/ProjectActions";
import { MemoryChip } from "@/features/project/MemoryChip";
import { QUESTIONNAIRE_STEP } from "@/features/project/stageSteps";
import { AdvancedBadge, AdvancedGate } from "@/features/project/AdvancedGate";
import { useDownload } from "@/components/ui/use-download";
import { AdvancedWorkbench, type WorkbenchCommand } from "@/features/workbench/AdvancedWorkbench";
import type { DocHeader } from "@/features/workbench/DocumentPane";
import { downloadFigure } from "@/lib/download";
import { UnitChat } from "@/features/project/UnitChat";
import { runningStages } from "@/features/project/workbenchDocs";
import { useVisibleBox } from "@/features/project/unitChatLayout";
import { chatRouteOpen, isAdvancedProject, workbenchOffered } from "@/features/project/edition";
import { clearChatOpening, peekChatOpening } from "@/features/start/startApi";
import { ApiError, api } from "@/lib/api";
import { PARTNER_MODE } from "@/lib/embedMode";
import type { Project } from "@/types";

/** 论文的整屏对话页（/projects/<编号>/chat，双入口第 1 期，2026-11-30）。
 *
 *  以前对话是步骤页右上第三个小页签，关在 768 宽的一栏里，一键全出的论文连这个页签都没有。现在它有自己的地址、占满整屏：
 *  - 不进全站的外壳（AppShell）：全站顶栏和论文标题条合成一条（负责人 11-30 定）——标识、「← 我的论文」、题目、
 *    「对话 / 步骤」切换、浅深色、⋯；没有页脚和手机底栏，高度全部留给对话，输入框一直在第一屏底部。
 *  - 这一期只有对话一栏（消息和输入框在中间，最宽 48rem）；右边的成品区是第 3 期，到时候在 <main> 里并排加一栏。
 *  - 外壳的高度跟着“看得见的那一块”走（useVisibleBox）：手机软键盘弹起时输入框贴着键盘上沿。
 *  - 对话面板还是 features/project/UnitChat（传 fill），流式、停止、卡片、拖文件、历史一样不变。
 *  - 后台把「对话整屏页」关掉、或者是代理名下的客户：这个地址转回步骤页（对话在那边原来的页签里）。
 *  - 不是自己的论文、已删除、链接不对：说“没有找到这篇论文”，给回我的论文；未登录由路由外面的 RequireAuth 送去登录再回来。
 *  2026-12-05 双入口第 3 期：右边加成品区（ChatWorkbench：论文 / 图表 / 文件 / 步骤，能在线改；手机上「对话 / 成品」二选一）；
 *  后台关了成品区（论文详情 chat_workbench=false）还是第 1 期的单栏。和助手对话是**高级版**：顶栏标「高级版」，这篇没开通
 *  （论文详情 advanced.open=false）就在正中放开通卡片（AdvancedGate），不报错；没定价时人人能用。
 *  有步骤在生成时论文详情每 8 秒刷一次（任务条、成品区跟着变），平时 30 秒。
 *  2026-12-06 高级版工作台（第 3 期）：成品区开着时换成三栏工作台（features/workbench/AdvancedWorkbench：目录与步骤 | 当前文档 | 助手），
 *  没开通也照样画出来、高级能力上锁（点了就地弹开通卡），不再整页挡一张开通卡。顶栏多了当前文档的版本和导出；“学校专业 / 要做的步骤 /
 *  修改记录”在工作台里弹层打开，不再跳回步骤页。
 *  2026-12-06 去掉「工作台 | 步骤」切换（features/project/edition.ts）：高级版论文只有这一页（步骤页的地址都转过来），顶栏一直标着「高级版」，
 *  「⋯」里补齐步骤页有的每一项（填 / 改题目、学校专业、要做的步骤、这篇做不做问卷、修改记录、删除）；这篇没开通的（普通版）转回步骤页，
 *  在那边升级。后台关了工作台的回退（单栏对话）不变，「⋯」里多一项「步骤页」。 */
export function ProjectChatPage() {
  const { projectId = "" } = useParams();
  const navigate = useNavigate();
  const box = useVisibleBox();
  const [editTitle, setEditTitle] = useState(false);
  const [docHeader, setDocHeader] = useState<DocHeader | null>(null);
  const [command, setCommand] = useState<WorkbenchCommand | undefined>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [fillTitle, setFillTitle] = useState(false);
  const downloads = useDownload();
  // 从首页 / 新建论文的开始框选“和助手一起写”进来：那句话自动发出去（发出时清掉，刷新不会再发一遍）
  const [opening] = useState(() => peekChatOpening(projectId));
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => api.get<Project>(`/projects/${projectId}`),
    // 有步骤在生成、一键全出在跑：勤一点（进度、日志在中间一栏）
    refetchInterval: (query) => {
      const project = query.state.data;
      if (!project) return 30000;
      return runningStages(project).length || (project.mode === "quick" && project.quick?.status === "running") ? 5000 : 30000;
    },
  });
  const advancedOpen = data?.advanced?.open !== false;
  const stepsPath = `/projects/${projectId}`;
  const workbench = Boolean(data?.chat_workbench);
  const send = (kind: WorkbenchCommand["kind"], stage?: string) => setCommand({ kind, stage, nonce: Date.now() });
  const toggleQuestionnaire = useQuestionnaireToggle(projectId, () => send("stage", QUESTIONNAIRE_STEP));

  // 没有整屏页、或者这篇是普通版（有工作台但没开通）：只有步骤页，在那边升级
  if (data && (!chatRouteOpen(data) || (workbenchOffered(data) && !isAdvancedProject(data)))) {
    return <Navigate to={`${stepsPath}${window.location.search}`} replace />;
  }

  const title = data?.title || (data ? "还没定题目" : "");
  const titleMissing = Boolean(data) && (data?.title_missing ?? !data?.title);
  const meta = data ? [data.school, data.major].filter(Boolean).join(" · ") : "";
  // 修改记录在步骤页上：先把那边“上次看的是哪种”记成修改记录，再过去（步骤页自己按这个记号打开）
  const openTimeline = () => {
    try {
      localStorage.setItem(`unit-view:${projectId}`, "timeline");
    } catch {
      /* 存不了就落在按步骤看 */
    }
    navigate(stepsPath);
  };

  return (
    <div
      data-testid="chat-workbench"
      className="fixed inset-x-0 top-0 z-10 flex h-dvh flex-col bg-background"
      style={box ? { height: box.height, transform: box.top ? `translateY(${box.top}px)` : undefined } : undefined}
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border/60 px-3 sm:gap-3 sm:px-4">
        {/* 代理形态（分站 / 白标嵌入 / 部署包）不出平台标识 */}
        {!PARTNER_MODE && (
          <Link to="/" aria-label={`${BRAND_NAME} 首页`} className="hidden shrink-0 sm:block">
            <BrandMark className="size-7 text-primary" />
          </Link>
        )}
        <BackLink compact parent="/projects" className="max-sm:[&>span]:hidden" />
        {data && <span aria-hidden className="hidden h-4 w-px shrink-0 bg-border sm:block" />}
        <div className="flex min-w-0 flex-1 items-baseline gap-3">
          {data && !titleMissing ? (
            <button
              type="button"
              onClick={() => setEditTitle(true)}
              title="改题目"
              data-testid="chat-title"
              className="group -mx-1.5 flex min-w-0 items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[15px] font-semibold tracking-tight transition-colors hover:bg-[oklch(0_0_0/0.04)] dark:hover:bg-[oklch(1_0_0/0.06)]"
            >
              <span className="truncate">{title}</span>
              <PenLine aria-hidden className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
            </button>
          ) : (
            <span className="truncate text-[15px] font-semibold tracking-tight text-muted-foreground" data-testid="chat-title">{title}</span>
          )}
          {meta && <span className="hidden shrink-0 truncate text-[13px] text-muted-foreground lg:inline">{meta}</span>}
          {data && <AdvancedBadge className="self-center" />}
          {data && workbench && <span className="hidden self-center xl:inline-flex"><MemoryChip project={data} /></span>}
        </div>
        {data && workbench && docHeader && (
          <div className="hidden items-center gap-1 md:flex" data-testid="header-doc">
            <button type="button" onClick={() => send("versions")} title="换版本、设终版" data-testid="header-version"
                    className="press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-caption text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
              <Layers className="size-3.5" />
              <span className="max-w-[10rem] truncate">{docHeader.label} · {docHeader.versionLabel}</span>
            </button>
            <button type="button" title="导出当前版（Word）" aria-label="导出当前版" disabled={downloads.busy("doc")} data-testid="header-export"
                    onClick={() => void downloads.run("doc", () => downloadFigure(docHeader.download, `${docHeader.label}（${docHeader.versionLabel}）.docx`))}
                    className="press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-caption font-medium transition-colors hover:bg-muted disabled:opacity-60">
              <Download className="size-3.5" />
              导出
            </button>
          </div>
        )}
        {data && (
          <>
            <ThemeToggle variant="bar" className="max-sm:hidden" />
            <MoreMenu
              label="论文的更多操作"
              items={[
                { key: "title", label: titleMissing ? "填写题目" : "改题目", icon: PenLine,
                  onSelect: () => (titleMissing ? (workbench ? setFillTitle(true) : navigate(stepsPath)) : setEditTitle(true)) },
                ...(workbench ? [
                  { key: "meta", label: "学校与专业", icon: School, onSelect: () => send("meta") },
                  { key: "plan", label: "要做的步骤", icon: ListChecks, onSelect: () => send("plan") },
                  ...(data.questionnaire && data.mode !== "quick" ? [{
                    key: "questionnaire", label: data.questionnaire.enabled ? "这篇不做问卷" : "这篇要做问卷调查", icon: LayoutList,
                    onSelect: () => toggleQuestionnaire.mutate(!data.questionnaire?.enabled), disabled: toggleQuestionnaire.isPending,
                  }] : []),
                  { key: "timeline", label: "修改记录", icon: History, onSelect: () => send("timeline") },
                ] : [
                  { key: "steps", label: "步骤页", icon: ListChecks, onSelect: () => navigate(stepsPath) },
                  { key: "meta", label: "学校、专业和要做的步骤", icon: School, hint: "在步骤页改", onSelect: () => navigate(stepsPath) },
                  { key: "timeline", label: "修改记录", icon: History, onSelect: openTimeline },
                ]),
                { key: "sep", separator: true },
                { key: "account", label: "个人中心", icon: UserRound, onSelect: () => navigate("/account") },
                ...(PARTNER_MODE ? [] : [{ key: "support", label: "联系客服", icon: LifeBuoy, onSelect: () => navigate("/support") }]),
                { key: "sep2", separator: true },
                { key: "delete", label: "删除论文", icon: Trash2, destructive: true, onSelect: () => setConfirmDelete(true) },
              ]}
            />
          </>
        )}
      </header>
      <main className="min-h-0 flex-1">
        {isLoading ? (
          <div className="flex h-full items-center justify-center">
            <Thinking size="sm" label="正在打开这篇论文" />
          </div>
        ) : !data ? (
          <div className="mx-auto w-full max-w-3xl px-4 py-10">
            {error instanceof ApiError && error.status === 404 ? (
              <NotFoundPanel icon={FileSearch} title="没有找到这篇论文" actions={<PanelLink to="/projects" primary>回我的论文</PanelLink>}>
                <p>它可能已经删除，或者链接不对。你的论文都在「我的论文」里。</p>
              </NotFoundPanel>
            ) : (
              <LoadError title="论文加载失败" error={error} retrying={isFetching} onRetry={() => void refetch()}>
                <PanelLink to="/projects">回我的论文</PanelLink>
              </LoadError>
            )}
          </div>
        ) : data.chat_workbench ? (
          <AdvancedWorkbench project={data} opening={opening} onOpeningSent={() => clearChatOpening(projectId)}
                             onHeader={setDocHeader} command={command}
                             onEditTitle={() => (titleMissing ? setFillTitle(true) : setEditTitle(true))} />
        ) : !advancedOpen && data.advanced ? (
          <AdvancedGate project={data} access={data.advanced} />
        ) : (
          <UnitChat projectId={data.id} fill opening={opening} onOpeningSent={() => clearChatOpening(projectId)} onOpenStage={(kind) => navigate(kind ? `${stepsPath}?stage=${encodeURIComponent(kind)}` : stepsPath)} />
        )}
      </main>
      {data && !titleMissing && (
        <TitleDialog project={data} open={editTitle} onOpenChange={setEditTitle} onNeedMajor={() => (workbench ? send("meta") : navigate(stepsPath))} />
      )}
      {data && workbench && (
        // 还没题目：就地填（和步骤页顶上的「先定题目」同一个），填好自己收起
        <Dialog open={fillTitle && titleMissing} onOpenChange={setFillTitle} title="先定题目">
          <TitlePrompt project={data} focusSignal={fillTitle ? 1 : 0} onNeedMajor={() => { setFillTitle(false); send("meta"); }} />
        </Dialog>
      )}
      {data && <DeleteProjectDialog projectId={data.id} open={confirmDelete} onOpenChange={setConfirmDelete} />}
    </div>
  );
}
