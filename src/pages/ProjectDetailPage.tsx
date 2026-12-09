import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useState } from "react";
import { FileSearch, History, LayoutList, ListChecks, MessageCircle, PenLine, School, Trash2, Type } from "lucide-react";

import { ApiError, api, userCancelled } from "@/lib/api";
import { BackLink } from "@/components/BackLink";
import { NotFoundPanel, PanelLink } from "@/components/NotFound";
import { workingStages } from "@/features/project/documents";
import { LoadError } from "@/components/ui/load-error";
import { WaitLine } from "@/components/ui/long-wait";
import { SchoolCrest } from "@/components/SchoolCrest";
import { cn } from "@/lib/utils";
import type { Project, StageStatus, TimelineEvent } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { MajorPicker } from "@/components/MajorPicker";
import { SchoolPicker } from "@/components/SchoolPicker";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { MoreMenu } from "@/components/ui/more-menu";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { StepTrack } from "@/components/ui/step-track";
import { Surface } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { UnitTimeline } from "@/features/project/UnitTimeline";
import { AdvancedGate } from "@/features/project/AdvancedGate";
import { clearChatOpening, peekChatOpening } from "@/features/start/startApi";
import { UnitChat } from "@/features/project/UnitChat";
import { chatPath, chatRouteOpen, isAdvancedProject, workbenchOffered } from "@/features/project/edition";
import { DeleteProjectDialog, UpgradeButton, useQuestionnaireToggle } from "@/features/project/ProjectActions";
import { AdvancedLockProvider } from "@/features/workbench/AdvancedLock";
import { CompleteRest, QuickView } from "@/features/project/QuickView";
import { StagePlanDialog } from "@/features/project/StagePlanDialog";
import { TitleDialog, TitlePrompt } from "@/features/project/TitleEditor";
import { QuestionnairePanel } from "@/features/questionnaire/QuestionnairePanel";
import { stageSteps, QUESTIONNAIRE_STEP, withQuestionnaireStep, defaultStageKind } from "@/features/project/stageSteps";
import { MemoryChip } from "@/features/project/MemoryChip";
import { type JumpFocus, StagePanel } from "@/features/project/StagePanel";

/** 论文单元页：一屏一件事。
 *
 *  顶部题目 + 学校专业一行（"已定下来的信息"收成一枚胶囊，点开是抽屉）；六个环节是一条干净的进度条；
 *  下面只有当前环节的一张主卡：状态一句话 + 一个实心主按钮（生成 / 下载 / 修改），
 *  版本、上传、学校表单、老师意见这些次要入口收进卡片的「⋯」和一排文字链接。时间线是右上角的切换。
 *  所有接口、状态、保存逻辑和以前一样，只是默认不摊开。
 *
 *  2026-10-06（用户：“没有返回的上一步的地方”）：左上角是全站同一个「返回」（components/BackLink.tsx），电脑上带面包屑
 *  「我的论文 › 论文题目 › 开题报告」；看的是哪一步写在地址上（?stage=proposal），点进度条、「下一步：xx」、时间线跳过去都往前
 *  叠一条记录——浏览器后退回到刚才那一步，刷新还停在这一步。初稿向导自己的第几步是 ?step=（features/draft/DraftWizard.tsx），
 *  只写了 ?step= 的也算在初稿。 */

/** 页面里的按钮、输入框统一 12px 圆角（控件），卡片 16px（Surface）。抽屉、菜单是浮层，各自带着。 */
const SOFT_CONTROLS = "[&_[data-slot=button]]:rounded-xl [&_[data-slot=input]]:rounded-xl [&_[data-slot=textarea]]:rounded-xl";

/** 六个环节 → 进度条上的六格：完成绿勾、上传绿箭头、失败红点、进行中呼吸；上游换了版的亮一个黄点。 */
/** 生成等待时先讲哪几组小贴士：这一步的；正在检索文献时文献的排最前 */

type UnitView = "stages" | "timeline" | "chat";

// 「对话」：unit_chat 的 agent 版，和按环节点按钮是同一件事的两种用法（2026-09-30 起线上开放）。
// 2026-12-06 去掉「工作台 | 步骤」切换（features/project/edition.ts）：高级版论文只有工作台，这一页的地址转过去；
// 普通版只有这一页，右上是「升级到高级版」+「修改记录」。下面这三个页签只在整屏页关着时用（后台「论文生成 → 对话整屏页」关掉、
// 代理没开高级版的客户）
const CHAT_ENABLED = true;
const VIEW_TABS = ([["stages", "步骤", LayoutList], ["timeline", "修改记录", History], ["chat", "对话", MessageCircle]] as const)
  .filter(([key]) => CHAT_ENABLED || key !== "chat");

function rememberedView(projectId: string): UnitView {
  try {
    const saved = localStorage.getItem(`unit-view:${projectId}`);
    if (saved === "stages" || saved === "timeline" || (saved === "chat" && CHAT_ENABLED)) return saved;
  } catch {
    /* 读不了就按环节看 */
  }
  return "stages";
}

export function ProjectDetailPage() {
  const { projectId = "" } = useParams();
  // 从「答辩 → 答辩稿 / 答辩 PPT」进来（/projects?stage=… 里挑了这个单元，2026-10-03 后台审计 P2-12）：直接打开那一环、按环节看。
  // 之后客户自己换步骤也写进 ?stage=（pickStage），浏览器前进后退在步骤之间走；只有 ?step=（初稿向导的第几步）也是初稿
  const [searchParams, setSearchParams] = useSearchParams();
  const urlStage = searchParams.get("stage") || (searchParams.get("step") ? "draft" : "");
  const [active, setActive] = useState(urlStage);
  // 上一次渲染时面板上摆的是哪个单元的哪一环、当时什么状态：用来认出"正看着的这一环刚做完"
  const [shown, setShown] = useState<{ project: string; kind: string; status: StageStatus } | null>(null);
  // “已有什么、还需要什么”开着没有（记着是哪个单元的）：第一次进单元时打开，一直开到客户点「开始」或关掉
  const [onboarding, setOnboarding] = useState<{ project: string; open: boolean } | null>(null);
  // 之后从进度条旁“调整要做的步骤”打开
  const [planOpen, setPlanOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editMeta, setEditMeta] = useState(false);
  // 改题目（已有题目时的弹窗）；没题目时顶上的「先定题目」靠 titleFocus 每加一次滚过去、放光标（2026-10-29）
  const [editTitle, setEditTitle] = useState(false);
  const [titleFocus, setTitleFocus] = useState(0);
  // 按环节看，还是看整个单元的时间线（像对话一样按时间往下排）
  // 按环节一步步来、看整个单元的时间线，或者用对话写（unit_chat）：记住这个单元上次用的是哪种
  // 从开始框选高级版进来、却没有整屏对话页（论文详情 chat_route=false）：第一句话在这儿的「对话」页签里接着发，不丢
  const [opening] = useState(() => peekChatOpening(projectId));
  const [view, setViewState] = useState<UnitView>(() => (urlStage ? "stages" : opening ? "chat" : rememberedView(projectId)));
  const setView = (next: UnitView) => {
    setViewState(next);
    try {
      localStorage.setItem(`unit-view:${projectId}`, next);
    } catch {
      /* 存不了就不记 */
    }
  };
  // 地址上的步骤变了（浏览器前进后退、面包屑点回论文题目）：面板跟着换过去，回到按步骤看
  const [seenUrlStage, setSeenUrlStage] = useState(urlStage);
  if (seenUrlStage !== urlStage) {
    setSeenUrlStage(urlStage);
    setActive(urlStage);
    if (urlStage) setViewState("stages");
  }
  // 客户自己换到某一步：写进地址、往前叠一条记录（后退回到刚才那一步），面板跟着地址换（上面那段）。
  // 初稿向导的 ?step= 只在初稿里有意义，换走就去掉。按浏览器里眼下的地址算：路由换页放在 startTransition 里，
  // 这一帧拿到的 searchParams 可能还是上一个地址。不先改本地的 active：先改了初稿向导会在旧地址上挂起来，
  // 拿着旧地址补 ?step=，把刚写进去的 ?stage= 冲掉
  const pickStage = (kind: string) => {
    const current = new URLSearchParams(window.location.search);
    const next = new URLSearchParams(current);
    next.set("stage", kind);
    if (kind !== "draft") next.delete("step");
    if ((current.get("stage") || (current.get("step") ? "draft" : "")) === kind) setActive(kind);
    if (next.toString() !== current.toString()) setSearchParams(next);
  };
  const [focus, setFocus] = useState<JumpFocus | null>(null);
  const [metaSchool, setMetaSchool] = useState("");
  const [metaMajor, setMetaMajor] = useState("");
  const navigate = useNavigate();
  const client = useQueryClient();
  // 学校 / 专业建单元时取自个人资料，客户在这里改只影响这个单元。
  const saveMeta = useMutation({
    mutationFn: () => api.patch<Project>(`/projects/${projectId}`, { school: metaSchool.trim(), major: metaMajor.trim() }),
    onSuccess: (updated) => {
      client.setQueryData(["project", projectId], updated);
      client.invalidateQueries({ queryKey: ["projects"] });
      setEditMeta(false);
      toast.success("已更新学校和专业");
    },
    onError: (err) => { if (!userCancelled(err)) toast.error("保存失败", (err as Error).message); },
    meta: { quiet: true },
  });
  // 第九十九批：这篇做不做问卷（开了进度条上多一格“问卷与数据”）
  const toggleQuestionnaire = useQuestionnaireToggle(projectId, () => pickStage(QUESTIONNAIRE_STEP));
  // 初稿上点“按老师意见修改”、修改这一步却是不需要（只买了全文、放进论文的那一单默认如此，2026-11-29）：
  // 客户这一下就是要改，先把修改打开（不扣钱），再切过去
  const enableRevision = useMutation({
    mutationFn: () => api.post<Project>(`/projects/${projectId}/plan`, { stages: { revision: "need" } }),
    onSuccess: (updated) => {
      client.setQueryData(["project", projectId], updated);
      client.invalidateQueries({ queryKey: ["projects"] });
      pickStage("revision");
      setFocus({ kind: "revision", open: true, nonce: Date.now() });
    },
    onError: (err) => { if (!userCancelled(err)) toast.error("没能打开修改", (err as Error).message); },
    meta: { quiet: true },
  });

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => api.get<Project>(`/projects/${projectId}`),
    // 有环节在跑的时候要看得到进度；没有就别一直打接口。初稿那一单自动恢复中也算在跑：服务端已经按进行中给
    // （projects.effective_status，2026-10-04 对账审计 P2-35：以前前端再转一道的 withClientState 已经永远不起作用，删了）
    refetchInterval: (query) => {
      const project = query.state.data as Project | undefined;
      // 一键全出在跑（哪怕这一刻没有步骤在生成，比如正在检索文献、等着开下一步）也一直看着
      const busy = project && (project.stages.some((stage) => stage.status === "in_progress")
        || (project.mode === "quick" && project.quick?.status === "running"));
      return busy ? 5000 : false;
    },
  });

  // 读的时候、读不到的时候左上角也有「返回」：位置和读到以后一样
  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-3xl">
        <BackLink />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (!data) {
    // 没有这个单元（删了、链接不对、不是这个账号的）和“这次没读出来”分开说（2026-10-03 后台审计 P2-11、P1-2）：
    // 以前两种都是一行灰字，没有“回我的论文”
    if (error instanceof ApiError && error.status === 404) {
      return (
        <div className="mx-auto w-full max-w-3xl">
          <BackLink />
          <NotFoundPanel
            icon={FileSearch}
            title="没有找到这篇论文"
            actions={
              <PanelLink to="/projects" primary>
                回我的论文
              </PanelLink>
            }
          >
            <p>它可能已经删除，或者链接不对。你的论文都在「我的论文」里。</p>
          </NotFoundPanel>
        </div>
      );
    }
    return (
      <div className="mx-auto w-full max-w-3xl">
        <BackLink />
        <LoadError title="论文加载失败" error={error} retrying={isFetching} onRetry={() => void refetch()}>
          <PanelLink to="/projects">回我的论文</PanelLink>
        </LoadError>
      </div>
    );
  }

  // 高级版论文只有工作台：这一页的地址（连同 ?stage=、?step= 这些参数）转过去
  if (isAdvancedProject(data)) return <Navigate to={`${chatPath(data.id)}${window.location.search}`} replace />;

  const visibleStages = data.stages.filter((item) => item.status !== "skipped");
  // 还要过问的几环：说了“已有”又不用传的（答辩稿 / PPT）进度条上照样摆着（虚线圈），但不当默认、不当“下一步”
  const working = workingStages(visibleStages);
  const workingKinds = new Set(working.map((item) => item.kind));
  const defaultKind = defaultStageKind(working.length ? working : visibleStages) ?? data.stages[0].kind;
  // “问卷与数据”这一步（不是交付环节）：地址上 ?stage=questionnaire 且这篇做问卷时打开它的面板
  const questionnaireOpen = active === QUESTIONNAIRE_STEP && Boolean(data.questionnaire?.enabled);
  // 客户点过的环节被起点向导跳过了，就回到默认
  let picked = active && visibleStages.some((item) => item.kind === active) ? active : "";
  // 客户正看着的那一环在后台跑完（或失败）了：把它钉住，之后再怎么轮询、别的环节怎么变都不挪走，
  // 下载按钮 / 失败原因要让他看得到。换环节只能他自己点进度条或"下一步"。
  if (!picked && shown?.project === data.id && shown.status === "in_progress") {
    const was = visibleStages.find((item) => item.kind === shown.kind);
    if (was && (was.status === "done" || was.status === "error")) {
      picked = was.kind;
      setActive(was.kind);
    }
  }
  const stage = data.stages.find((item) => item.kind === (picked || defaultKind)) ?? data.stages[0];
  if (shown?.project !== data.id || shown.kind !== stage.kind || shown.status !== stage.status) {
    setShown({ project: data.id, kind: stage.kind, status: stage.status });
  }
  const stageIndex = visibleStages.findIndex((item) => item.kind === stage.kind);
  const nextStageRaw = stageIndex >= 0 ? visibleStages.slice(stageIndex + 1).find((item) => workingKinds.has(item.kind)) : undefined;
  // 做问卷的论文：开题之后的“下一步”是问卷与数据（数据确认了或选了先不等数据，才轮到初稿）
  const questionnairePending = Boolean(data.questionnaire?.enabled) && !["ready", "plan"].includes(data.questionnaire?.status || "");
  const nextStage = nextStageRaw?.kind === "draft" && questionnairePending
    ? { kind: QUESTIONNAIRE_STEP, name: "问卷与数据" } : nextStageRaw;
  // “已有什么、还需要什么”：一条交付记录都没有、也没定过计划（onboarded = false）时打开。在弹窗里传了文件，服务端就有了
  // 交付记录、onboarded 变成 true——弹窗不跟着自己关掉，只认客户点「开始」或关掉
  if (data.onboarded === false && onboarding?.project !== data.id) setOnboarding({ project: data.id, open: true });
  const showOnboarding = onboarding?.project === data.id ? onboarding.open : data.onboarded === false;
  // 时间线上点"跳到这一版"：回到按环节看，打开那一环，点亮那一版（修改轮次顺带打开它改了什么）
  const openEvent = (event: TimelineEvent) => {
    // 事件记在哪一环就回哪一环：任务书、开题、答辩稿、PPT 的“老师意见”记在各自那一环（revision_service.open_stage_round），
    // 以前凡是老师意见一律跳到全文的修改（2026-10-04 对账审计 P1-11）。全文那条线的意见本来就记在 revision 上
    const wanted = event.stage || "revision";
    const kind = visibleStages.some((item) => item.kind === wanted) ? wanted : "revision";
    setView("stages");
    pickStage(kind);
    setFocus({ kind, deliverableId: event.deliverable_id || undefined, versionKey: event.version_id || event.deliverable_id || undefined, nonce: Date.now() });
  };
  const reviseStage = () => {
    if (data.stages.find((item) => item.kind === "revision")?.status === "skipped") {
      if (!enableRevision.isPending) enableRevision.mutate();
      return;
    }
    pickStage("revision");
    setFocus({ kind: "revision", open: true, nonce: Date.now() });
  };
  const meta = [data.school, data.major].filter(Boolean).join(" · ");
  const titleMissing = data.title_missing ?? !data.title;
  const title = data.title || "还没定题目";
  const openMeta = () => {
    setMetaSchool(data.school || "");
    setMetaMajor(data.major || "");
    setEditMeta(true);
  };
  // 去填 / 改题目：没题目滚到顶上的「先定题目」，有题目打开改题目的弹窗
  const openTitle = () => (titleMissing ? setTitleFocus((value) => value + 1) : setEditTitle(true));
  // 第九十八批 H：一键全出的论文换成结果页（进度时间线 + 修改区）；切到专业版就是下面的分步页
  const quick = data.mode === "quick";
  // 有整屏对话页的论文：对话不在这一页里了。以前在这儿用对话、本机记着“上次看的是对话”的老用户，转过去一次（记号改回按步骤看）
  const chatRoute = chatRouteOpen(data);
  // 普通版（有工作台、这篇没开通）：对话是高级版的，这一页不放；本机记着“上次看的是对话”的回到按步骤看
  const upgradable = workbenchOffered(data);
  if (upgradable && view === "chat") setViewState("stages");
  if (chatRoute && !upgradable && view === "chat") {
    try {
      localStorage.setItem(`unit-view:${projectId}`, "stages");
    } catch {
      /* 存不了也照样转过去 */
    }
    return <Navigate to={chatPath(data.id)} replace />;
  }
  const changed = (updated: Project) => {
    client.setQueryData(["project", data.id], updated);
    client.invalidateQueries({ queryKey: ["projects"] });
  };
  // 面包屑最后一级：按步骤看是这一步的名字，另两种看法是看法的名字
  const viewLabel = view === "stages" ? (questionnaireOpen ? "问卷与数据" : stage.name) : view === "timeline" ? "修改记录" : "对话";
  // 面包屑上点论文题目：回到这篇论文默认的样子（按步骤看、停在系统挑的那一步）
  const openHome = () => {
    setView("stages");
    setFocus(null);
    setActive("");
    if (window.location.search) setSearchParams(new URLSearchParams());
    window.scrollTo({ top: 0 });
  };

  return (
    <AdvancedLockProvider project={data}>
    <div className={cn("mx-auto w-full max-w-3xl space-y-8", SOFT_CONTROLS)}>
      <div>
      {/* 左上角全站同一个「返回」：从我的论文点进来的退回去（列表还在原来的位置），直接打开的回我的论文；
          电脑上右边接面包屑「我的论文 › 论文题目 › 开题报告」 */}
      <BackLink title={title} crumbs={quick ? undefined : [{ label: title, onSelect: openHome }, { label: viewLabel }]} />
      {/* 题目占满一行（右边只留「⋯」），学校专业和“怎么看”的切换在第二行左右两头（2026-10-14：以前切换挤在题目右边，
          1280 宽时题目也被挤成两行） */}
      <header className="space-y-2.5">
        <div className="flex items-start gap-3">
          {/* 题目点一下就能改（一抹灰的悬停、一枚淡淡的笔）；没题目时是灰字，下面就是「先定题目」 */}
          <h1 className="min-w-0 flex-1 text-2xl font-semibold leading-tight tracking-tight sm:text-display-sm">
            {titleMissing ? (
              <span className="text-muted-foreground">{title}</span>
            ) : (
              <button
                type="button"
                onClick={() => setEditTitle(true)}
                className="group -mx-1.5 rounded-lg px-1.5 text-left transition-colors hover:bg-[oklch(0_0_0/0.04)] dark:hover:bg-[oklch(1_0_0/0.06)]"
                title="改题目"
                data-testid="title-edit"
              >
                {title}
                <PenLine className="ml-2 inline size-4 align-[0.1em] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />
              </button>
            )}
          </h1>
          <MoreMenu
            label="论文的更多操作"
            items={[
              { key: "title", label: titleMissing ? "填写题目" : "改题目", icon: Type, onSelect: openTitle },
              { key: "meta", label: "改学校 / 专业", icon: School, onSelect: openMeta },
              ...(!quick ? [{ key: "plan", label: "调整要做的步骤", icon: ListChecks, onSelect: () => setPlanOpen(true) }] : []),
              // 第九十九批：这篇做不做问卷（“问卷与数据”这一步开 / 关）
              ...(data.questionnaire && !quick ? [{
                key: "questionnaire", label: data.questionnaire.enabled ? "这篇不做问卷" : "这篇要做问卷调查", icon: LayoutList,
                onSelect: () => toggleQuestionnaire.mutate(!data.questionnaire?.enabled), disabled: toggleQuestionnaire.isPending,
              }] : []),
              { key: "sep", separator: true },
              { key: "delete", label: "删除论文", icon: Trash2, destructive: true, onSelect: () => setConfirmDelete(true) },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2 text-body-sm text-muted-foreground">
            {data.school && <SchoolCrest school={data.school} className="size-6 text-micro" />}
            <span className="min-w-0">{meta || "还没填学校和专业"}</span>
            {upgradable && <Badge variant="secondary" className="h-5" data-testid="edition-badge">普通版</Badge>}
            {data.final_version && <Badge variant="success" className="h-5">已定终版</Badge>}
            <MemoryChip project={data} />
            {/* 菜单点完就收起来了：问卷开关在改的时候这里说一句（审计 F2） */}
            <WaitLine active={toggleQuestionnaire.isPending} label={toggleQuestionnaire.variables ? "正在打开“问卷与数据”…" : "正在关掉“问卷与数据”…"} />
          </div>
          {/* 按环节看 / 时间线 / 对话：一个小切换（一键全出的结果页没有，进度和修改都在一页上）；和论文生成页的做法切换一个样子：
              淡磨砂轨道 + 一抹灰的选中项 */}
          {chatRoute ? (
            // 普通版：「升级到高级版」（开通卡就地浮出，开通后自动进工作台；一键全出的结果页也有）；后台关了工作台的回退：一个去对话的文字链接。
            // 修改记录是这一页自己的另一种看法，挨着放
            <div className="flex shrink-0 items-center gap-3">
              {upgradable ? <UpgradeButton project={data} /> : (
                <TextButton tone="default" onClick={() => navigate(chatPath(data.id))} data-testid="open-chat">
                  <MessageCircle />
                  和助手对话
                </TextButton>
              )}
              {!quick && (
                <TextButton
                  tone={view === "timeline" ? "default" : "muted"}
                  aria-pressed={view === "timeline"}
                  onClick={() => { setView(view === "timeline" ? "stages" : "timeline"); setFocus(null); }}
                  data-testid="timeline-toggle"
                >
                  <History />
                  修改记录
                </TextButton>
              )}
            </div>
          ) : !quick && <Segmented<UnitView>
            ariaLabel="怎么看这篇论文"
            value={view}
            onChange={(key) => { setView(key); setFocus(null); }}
            variant="tint"
            className="glass-menu glass-flat shrink-0 rounded-full"
            optionClassName="h-8 rounded-full px-2.5 sm:px-3"
            options={VIEW_TABS.map(([key, label, Icon]) => ({
              value: key,
              title: label,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Icon className="size-3.5" />
                  <span className="hidden sm:inline">{label}</span>
                </span>
              ),
            }))}
          />}
        </div>
      </header>
      </div>
      {titleMissing && <TitlePrompt project={data} focusSignal={titleFocus} onNeedMajor={openMeta} />}
      {!titleMissing && <TitleDialog project={data} open={editTitle} onOpenChange={setEditTitle} onNeedMajor={openMeta} />}
      <Dialog
        open={editMeta}
        onOpenChange={setEditMeta}
        title="这篇论文的学校和专业"
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="meta-school">学校</Label>
            <SchoolPicker id="meta-school" value={metaSchool} onChange={setMetaSchool} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="meta-major">专业</Label>
            <MajorPicker id="meta-major" value={metaMajor} onChange={setMetaMajor} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditMeta(false)}>取消</Button>
            <Button loading={saveMeta.isPending} onClick={() => saveMeta.mutate()}>保存</Button>
          </div>
        </div>
      </Dialog>
      <DeleteProjectDialog projectId={data.id} open={confirmDelete} onOpenChange={setConfirmDelete} />

      <StagePlanDialog project={data} open={showOnboarding && !quick} onDone={() => setOnboarding({ project: data.id, open: false })} />
      <StagePlanDialog project={data} open={planOpen && !quick} mode="edit" onDone={() => setPlanOpen(false)} />

      {quick ? (
        <QuickView project={data} onChanged={changed} />
      ) : (
      <>
      <StepTrack
        ariaLabel="论文的步骤"
        items={withQuestionnaireStep(stageSteps(data.stages), data.questionnaire)}
        active={view === "stages" ? (questionnaireOpen ? QUESTIONNAIRE_STEP : stage.kind) : undefined}
        onPick={(kind) => { pickStage(kind); setView("stages"); setFocus(null); }}
      />
      {/* 不需要的步骤收起来了：说一句收了几步，随时能调（2026-10-16 已有 / 需要 / 不需要） */}
      {data.onboarded !== false && (
        <div className="-mt-5 flex items-center justify-end gap-3 text-caption text-muted-foreground" data-testid="plan-adjust">
          {(data.skipped_stages?.length ?? 0) > 0 && <span>{`不需要的 ${data.skipped_stages?.length} 步已收起`}</span>}
          <TextButton onClick={() => setPlanOpen(true)} className="text-caption">
            <ListChecks />
            调整要做的步骤
          </TextButton>
        </div>
      )}

      {/* 专业版做到一半想省事：剩下的几步一键补全（切成一键全出，从当前进度自动跑完） */}
      {data.onboarded !== false && view === "stages" && <CompleteRest project={data} onChanged={changed} onNeedTitle={openTitle} />}

      {view === "chat" && data.advanced && data.advanced.open === false ? (
        // 对话是高级版：这篇没开通就在页签里放开通卡（和整屏对话页同一张；服务端接口也有闸兜底），开通后换成对话
        <div key="chat-gate" className="view-enter">
          <AdvancedGate project={data} access={data.advanced} inline onSteps={() => { setView("stages"); setFocus(null); }} />
        </div>
      ) : view === "chat" ? (
        <div key="chat" className="view-enter">
          <UnitChat
            projectId={data.id}
            opening={opening}
            onOpeningSent={() => clearChatOpening(data.id)}
            onOpenStage={(kind) => {
              const target = visibleStages.some((item) => item.kind === kind) ? kind : defaultKind;
              setView("stages");
              pickStage(target);
              setFocus(kind === "revision" ? { kind: "revision", open: true, nonce: Date.now() } : null);
            }}
          />
        </div>
      ) : view === "timeline" ? (
        <Surface key="timeline" className="view-enter">
          <UnitTimeline project={data} onOpen={openEvent} />
        </Surface>
      ) : questionnaireOpen ? (
        <div key="stage-questionnaire" className="view-enter">
          <QuestionnairePanel projectId={data.id} onRevisionRound={() => pickStage("revision")} />
        </div>
      ) : (
        <div key={`stage-${stage.kind}`} className="view-enter">
          <StagePanel project={data} stage={stage} onSwitch={pickStage} focus={focus} onRevise={reviseStage} onEditTitle={openTitle} />
        </div>
      )}
      {/* 做完了不再替客户跳走：下载完由他自己点去下一环，只是切过去看，不替他开工。
          放在面板外面，修改稿这类有自己面板的环节也有；环节里有一份还在跑时整环节不算 done，不会出现 */}
      {view === "stages" && !questionnaireOpen && stage.status === "done" && nextStage && (
        <div className="-mt-4 flex justify-end">
          <TextButton
            tone="default"
            onClick={() => pickStage(nextStage.kind)}
            title={`只是切到「${nextStage.name}」看看，不会自动开始；这一环的文件随时可以回来下载。`}
          >
            {`下一步：${nextStage.name}`}
            <span aria-hidden>→</span>
          </TextButton>
        </div>
      )}
      </>
      )}
    </div>
    </AdvancedLockProvider>
  );
}
