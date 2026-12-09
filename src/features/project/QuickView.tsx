import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, Check, Circle, Download, Eye, PenLine } from "lucide-react";
import { Fragment, useState } from "react";

import { DocxPreview } from "@/components/DocxPreview";
import { GeneratedLabel } from "@/components/GeneratedLabel";
import { LoadingTips, tipTopicsFor } from "@/components/LoadingTips";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Segmented } from "@/components/ui/segmented";
import { Surface, SurfaceHeader } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { useDownload } from "@/components/ui/use-download";
import { ThesisDeaiRow } from "@/features/detection/ThesisDeai";
import { SupportLink } from "@/features/project/DocumentList";
import { useDraftResume } from "@/features/project/DraftResume";
import { UploadStageButton, uploadedDeliverable, useUploadedFile } from "@/features/project/StageUpload";
import { MoreMenu } from "@/components/ui/more-menu";
import { progressDetail, stageProgress } from "@/features/project/documents";
import { STAGE_SHORT } from "@/features/project/stageMeta";
import { RevisionPanel } from "@/features/project/RevisionPanel";
import { useStageRevision } from "@/features/project/revision/StageRevisionPanel";
import { QuestionnairePanel } from "@/features/questionnaire/QuestionnairePanel";
import { QuestionnaireThesisNotice } from "@/features/questionnaire/QuestionnaireThesisNotice";
import { Sheet } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import {
  CHAIN_ORDER,
  QUICK_KINDS,
  SELECTABLE_KINDS,
  STEP_HINTS,
  STEP_NAMES,
  type QuickQuote,
  fetchRedoQuote,
  fetchRemainingQuote,
  redoDownstream,
  resumeQuick,
  switchMode,
  yuanLabel,
} from "@/features/project/quickApi";
import { TopupAction } from "@/features/wallet/TopupAction";
import { useTopupPath } from "@/features/wallet/walletApi";
import { ApiError, userCancelled } from "@/lib/api";
import { BUSY } from "@/lib/busyCopy";
import { downloadDeliverable, downloadThesis } from "@/lib/download";
import { fmtBJMonthDayTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { Deliverable, Project, QuickBlock, Stage } from "@/types";

/** 一键全出的结果页（第九十八批 H）：同一篇论文 mode=quick 时，单元页换成这一页。
 *
 *  参照苹果「设置」「健康」的写法：留白足，层次靠字重和灰度，状态用细小的图标加一句话，不用大色块。
 *  - 顶上一条吸顶的状态条：做到第几步、正在做什么、大概还要多久（可以先关掉页面，做好了照常提醒）、「切换到专业版」；
 *  - 下面五步一行一张：状态、进行中的进度、做好了能下载 / 预览；停在哪一步就在那一行说清楚为什么、怎么办；
 *  - 修改单独一块：选改哪一份（论文 / 任务书 / 开题 / 答辩稿 / PPT），写老师的意见或传批注过的文件，走原来的修改流程；
 *    论文改出新版后问一句“答辩稿和 PPT 要不要按新版重做”，点了才做（照常计费、照常确认）。
 *  磨砂只用在吸顶的状态条（.glass-menu）和分段控件的轨道（glass-menu glass-flat）上，放正文的卡片是实底，保证好读。 */

type StepState = "done" | "running" | "preparing" | "blocked" | "error" | "waiting" | "skipped";

function stageOf(project: Project, kind: string): Stage | undefined {
  return project.stages.find((stage) => stage.kind === kind);
}

function latest(stage: Stage | undefined, status?: string): Deliverable | undefined {
  const items = (stage?.deliverables ?? []).filter((item) => !status || item.status === status);
  return items[items.length - 1];
}

function stepState(project: Project, kind: string): StepState {
  const chain = project.quick;
  const stage = stageOf(project, kind);
  if (chain?.status === "blocked" && chain.block?.kind === kind) return "blocked";
  if (kind === "questionnaire") {
    // 问卷与数据不是交付环节：数据确认了（或先不等数据）就算这一步过了
    const status = project.questionnaire?.status;
    if (status === "ready" || status === "plan") return "done";
    return chain?.status === "running" && chain.current === kind ? "preparing" : "waiting";
  }
  if (!stage) return "waiting";
  if (stage.status === "done") return "done";
  if (stage.status === "skipped") return "skipped";
  if (stage.status === "in_progress") return "running";
  if (stage.status === "error") return chain?.status === "running" && chain.current === kind ? "preparing" : "error";
  if (chain?.status === "running" && chain.current === kind) return "preparing";
  return "waiting";
}

/** 行首的小图标：做好了一个勾，在做的一枚活动指示器（2026-10-14 以前是绿色呼吸点），停下来一个感叹号，没轮到一个空心圆 */
function StepIcon({ state }: { state: StepState }) {
  if (state === "done") return <Check className="check-pop size-4 text-foreground/70" strokeWidth={2.5} />;
  if (state === "running" || state === "preparing") {
    return <Spinner size="sm" className="text-muted-foreground" />;
  }
  if (state === "blocked" || state === "error") return <AlertCircle className="size-4 text-warning" strokeWidth={2} />;
  return <Circle className="size-3.5 text-muted-foreground/40" strokeWidth={2} />;
}

/** 做好了的那一份：下载、能排版成 Word 的点「预览」直接看 */
function DoneActions({ project, kind, item }: { project: Project; kind: string; item: Deliverable }) {
  const [preview, setPreview] = useState(false);
  // 客户自己传的那一份：和分步页同样的规矩，能换一份、能撤销上传（2026-10-29 体检 A12：以前结果页传了就撤不回）
  const own = Boolean(uploadedDeliverable([item]));
  const uploaded = useUploadedFile({ projectId: project.id, kind, stageName: STEP_NAMES[kind] || "文件", item: own ? item : undefined });
  // 下载按钮的忙碌与进度、成功 / 失败提示：全站一份（components/ui/use-download.ts）
  const download = useDownload();
  const go = () =>
    download.run("file", (progress) =>
      kind === "draft" && item.job_id ? downloadThesis(item.job_id, progress) : downloadDeliverable(project.id, item.id, progress));
  const word = kind !== "ppt" && (kind !== "draft" || Boolean(item.job_id));
  if (!item.has_file) return <span className="text-body-sm text-muted-foreground">文件已按保留期删除</span>;
  return (
    <span className="flex shrink-0 items-center gap-3">
      {word && (
        <TextButton onClick={() => setPreview(true)}>
          <Eye />
          预览
        </TextButton>
      )}
      <Button size="sm" variant="outline" className="press rounded-full px-4" loading={download.busy("file")} onClick={() => void go()}>
        <Download />
        {download.label("file", "下载")}
      </Button>
      <Dialog open={preview} onOpenChange={setPreview} title={`${STEP_NAMES[kind]}预览`} wide>
        {preview && (
          <DocxPreview url={`/api/v1/projects/${project.id}/deliverables/${item.id}/file`} revision={item.finished_at || item.id}
            label={`${STEP_NAMES[kind]}预览`} />
        )}
      </Dialog>
      {own && <MoreMenu items={uploaded.menuItems} label={`${STEP_NAMES[kind] || "这一份"}的更多操作`} />}
      {own && uploaded.extras}
    </span>
  );
}

/** 停下来的那一步：为什么、怎么办（按 block.code 给出路） */
function BlockActions({ project, block, onChanged }: { project: Project; block: QuickBlock; onChanged: (data: Project) => void }) {
  const topup = useTopupPath(block.code === "insufficient_balance");
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const resume = useMutation({
    mutationFn: (body: { expected_price_yuan?: string; action?: string }) => resumeQuick(project.id, body),
    onSuccess: (data) => {
      setError("");
      setConfirm(false);
      onChanged(data);
      toast.success("接着做了", "后面的步骤会自动往下做。");
    },
    onError: (caught) => { if (!userCancelled(caught)) setError((caught as Error).message); },
    meta: { quiet: true },
  });
  const toPro = useSwitchToPro(project, onChanged);
  let primary: React.ReactNode = null;
  if (block.code === "price_changed") {
    primary = (
      <Button size="sm" className="press rounded-full px-4" onClick={() => setConfirm(true)}>
        {block.price_yuan ? `按新价 ${yuanLabel(block.price_yuan)} 继续` : "确认后继续"}
      </Button>
    );
  } else if (block.code === "insufficient_balance") {
    primary = (
      <span className="flex flex-wrap items-center gap-3">
        <TopupAction href={topup.href} label={topup.label} className="text-body-sm" />
        <TextButton tone="default" loading={resume.isPending} onClick={() => resume.mutate({})}>已充值，继续</TextButton>
      </span>
    );
  } else if (block.code === "questionnaire_data_needed") {
    primary = <QuestionnaireWait project={project} onResume={(action) => resume.mutate(action ? { action } : {})} busy={resume.isPending} />;
  } else if (block.code === "upload_needed") {
    // 客户说“已有”的那几份还没传（2026-10-16）：就地上传，传好接着做；任务书这类手上其实没有的，点“没有，直接做”
    primary = (
      <span className="flex flex-wrap items-center gap-3" data-testid="quick-upload-needed">
        {(block.upload_kinds ?? []).map((kind) => (
          <UploadStageButton key={kind} projectId={project.id} kind={kind} stageName={kind === "revision" ? "全文" : STEP_NAMES[kind] || "文件"}
            variant="default" className="press rounded-full px-4" onDone={() => resume.mutate({})}>
            {kind === "draft" && block.can_skip === false ? "上传全文" : `上传${STEP_NAMES[kind] || "文件"}`}
          </UploadStageButton>
        ))}
        {block.can_skip && (
          <TextButton loading={resume.isPending} onClick={() => resume.mutate({ action: "skip_upload" })}>没有，直接做</TextButton>
        )}
      </span>
    );
  } else if (block.code === "title_required") {
    // 这一步要按题目写、论文还没题目（2026-10-29）：页面顶上就是「先定题目」，填好再接着做；“重试”没用
    primary = (
      <span className="flex flex-wrap items-center gap-3" data-testid="quick-title-needed">
        <span className="text-body-sm text-muted-foreground">在页面顶上「先定题目」填好题目</span>
        <TextButton tone="default" loading={resume.isPending} disabled={Boolean(project.title_missing)} onClick={() => resume.mutate({})}>
          定好了，继续
        </TextButton>
      </span>
    );
  } else if (block.code !== "draft_failed") {
    primary = (
      <Button size="sm" className="press rounded-full px-4" loading={resume.isPending} onClick={() => resume.mutate({})}>
        重试这一步
      </Button>
    );
  }
  return (
    <div className="space-y-2">
      {primary && (
        <div className="flex flex-wrap items-center gap-3">
          {primary}
          <SupportLink />
        </div>
      )}
      {error && <p className="text-body-sm text-destructive">{error}</p>}
      {toPro.dialog}
      <Dialog open={confirm} onOpenChange={setConfirm} title={`「${STEP_NAMES[block.kind] || "这一步"}」的价格调整了`}
        description="确认后从余额扣这一步的钱，没做成自动退回。">
        <div className="space-y-5">
          <div className="flex items-baseline justify-between rounded-xl bg-secondary/60 px-4 py-3">
            <span className="text-sm text-muted-foreground">现在</span>
            <span className="text-2xl font-semibold tabular-nums" data-no-convert>{yuanLabel(block.price_yuan)}</span>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirm(false)}>先不了</Button>
            <Button loading={resume.isPending} onClick={() => resume.mutate({ expected_price_yuan: block.price_yuan })}>
              {`确认支付 ${yuanLabel(block.price_yuan)}`}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

/** 停在“问卷与数据”：说清楚下一步做什么（复制到问卷星、发放、导出、上传、确认），打开问卷那一页；也可以先不等数据 */
function QuestionnaireWait({ project, onResume, busy }: { project: Project; onResume: (action?: string) => void; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const [skip, setSkip] = useState(false);
  const ready = project.questionnaire?.status === "ready";
  return (
    <span className="flex flex-wrap items-center gap-3">
      {ready ? (
        <Button size="sm" className="press rounded-full px-4" loading={busy} onClick={() => onResume()}>
          数据已确认，接着写初稿
        </Button>
      ) : (
        <Button size="sm" className="press rounded-full px-4" onClick={() => setOpen(true)}>打开问卷与数据</Button>
      )}
      {!ready && <TextButton onClick={() => setSkip(true)}>先不等数据</TextButton>}
      <Sheet open={open} onOpenChange={setOpen} title="问卷与数据" description="出问卷 → 你发放回收 → 上传数据 → 核对确认，确认后初稿按真实数据写。"
        bodyClassName="space-y-6">
        {open && <QuestionnairePanel projectId={project.id} />}
      </Sheet>
      <Dialog open={skip} onOpenChange={setSkip} title="先不等数据，直接写初稿？">
        <div className="space-y-4 text-body-lg leading-7">
          <p>问卷那一章会写成调查方案：调查对象、问卷结构、发放方式和分析方法，<strong>不写任何调查结果</strong>（没有回收的数据，不能写成做过调查）。</p>
          <p className="text-body-sm text-muted-foreground">数据收回来以后，在“问卷与数据”里上传、确认，再点「按新数据修改」：在写好的初稿上把问卷那一章改成调查结果（先列清单给你确认，不另收费）。</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSkip(false)}>再等等</Button>
            <Button loading={busy} onClick={() => { setSkip(false); onResume("skip_data"); }}>先写初稿</Button>
          </div>
        </div>
      </Dialog>
    </span>
  );
}

/** “问卷与数据”这一步过了以后（先不等数据、或数据已确认）：照样能打开——数据收回来了在这里上传、确认，
 *  确认后“按新数据修改”把问卷那一章改成调查结果（2026-10-29 体检 A4：以前一键全出选了先不等数据，之后没地方传数据） */
function QuestionnaireLater({ project }: { project: Project }) {
  const [open, setOpen] = useState(false);
  const plan = project.questionnaire?.status === "plan";
  return (
    <>
      <TextButton onClick={() => setOpen(true)} data-testid="quick-questionnaire-later">{plan ? "上传回收的数据" : "看问卷与数据"}</TextButton>
      <Sheet open={open} onOpenChange={setOpen} title="问卷与数据"
        description="数据收回来后在这里上传、核对、确认；确认后点「按新数据修改」，把问卷那一章改成调查结果。" bodyClassName="space-y-6">
        {open && <QuestionnairePanel projectId={project.id} onRevisionRound={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}

/** 一步一行 */
function StepRow({ project, kind, index, onChanged }: { project: Project; kind: string; index: number; onChanged: (data: Project) => void }) {
  const state = stepState(project, kind);
  const stage = stageOf(project, kind);
  const chain = project.quick;
  const running = latest(stage, "in_progress");
  const done = [...(stage?.deliverables ?? [])].reverse().find((item) => item.status === "done");
  const failed = latest(stage, "error");
  const block = state === "blocked" ? chain?.block ?? null : null;
  // 初稿那一单停下了：从断点接着生成（和专业版初稿卡片同一个组件），接上以后后面的步骤自动接着做
  const draftResume = useDraftResume({
    projectId: project.id,
    item: kind === "draft" && block?.code === "draft_failed" && failed?.job_id ? failed : undefined,
  });
  // 只有初稿报的是真进度（documents.ts stageProgress）：任务书、开题这些是写死的几个节点，不画百分比
  const percent = running ? stageProgress(kind, running.progress) : 0;
  const note = chain?.notes?.[kind] || "";

  let line: React.ReactNode;
  if (state === "done" && kind === "questionnaire") {
    line = project.questionnaire?.status === "plan" ? "先不等数据：问卷那一章写成调查方案"
      : `数据已确认${project.questionnaire?.n_valid ? `：有效问卷 ${project.questionnaire.n_valid} 份` : ""}`;
  } else if (state === "done") {
    // 客户自己传上来的（“已有”那几环）：说“你上传的”，不挂“AI 生成”的标识——那是他自己的文件（专业版同样按来源分开）
    const own = Boolean(done && uploadedDeliverable([done]));
    const when = done?.finished_at ? fmtBJMonthDayTime(done.finished_at) : "";
    line = own ? (when ? `你上传的 · ${when}` : "你上传的") : (
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>{when ? `做好了 · ${when}` : "做好了"}</span>
        <GeneratedLabel />
      </span>
    );
  } else if (state === "running") {
    // 初稿那句具体进度（“正在撰写：3.2 …（9/21）”）照「我的论文」卡片的说法改成“正在写第 3 章（9/21 节）”
    line = running?.client_state === "recovering" ? "中途断了一下，正在接着做"
      : (kind === "draft" ? progressDetail(running?.message) : "") || running?.message || "正在做";
  } else if (state === "preparing") {
    line = note || BUSY.preparing;
  } else if (state === "blocked") {
    line = <span className="text-warning-foreground dark:text-warning">{block?.message || "停下来了"}</span>;
  } else if (state === "error") {
    line = <span className="text-destructive">{failed?.message || "这一步没做成"}</span>;
  } else if (state === "skipped") {
    line = "不需要";
  } else {
    line = STEP_HINTS[kind];
  }
  // 客户说“已有”、还没传（文献综述这类后面没有哪一步等它的，以前一键全出里根本不列出来，没地方传；2026-10-29 体检 A12）：
  // 就地上传，传了就算完成。链正停着等它（别的步骤那一行已经摆了上传按钮）的不重复摆
  const awaiting = Boolean(stage?.awaiting_upload) && state === "waiting";
  const waitedByBlock = chain?.status === "blocked" && Boolean(chain.block?.upload_kinds?.includes(kind));
  if (awaiting) line = "你说已有：传上来就算完成（Word 或 PDF），后面的步骤照着它写";

  return (
    <li className="view-enter relative flex gap-3.5 px-4 py-4 sm:px-5" style={{ animationDelay: `${index * 60}ms` }} data-step={kind} data-state={state}>
      <span className="mt-1 flex size-5 shrink-0 items-center justify-center">
        <StepIcon state={state} />
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <p className={cn("text-body-lg leading-6", state === "waiting" || state === "skipped" ? "text-muted-foreground" : "font-medium")}>
              {STEP_NAMES[kind]}
            </p>
            <div className="text-body-sm leading-5 text-muted-foreground">{line}</div>
          </div>
          {state === "done" && done && <DoneActions project={project} kind={kind} item={done} />}
          {state === "done" && kind === "questionnaire" && <QuestionnaireLater project={project} />}
          {awaiting && !waitedByBlock && (
            <UploadStageButton projectId={project.id} kind={kind} stageName={STEP_NAMES[kind] || "文件"} variant="outline"
              className="press rounded-full px-4" onDone={onChanged}>
              {`上传${STEP_NAMES[kind] || "文件"}`}
            </UploadStageButton>
          )}
          {state === "running" && percent > 0 && (
            <span className="shrink-0 text-body-sm tabular-nums text-muted-foreground" data-no-convert>{`${percent}%`}</span>
          )}
        </div>
        {/* 服务端报了百分比才画进度条、按比例走；还没报（0）就不画（2026-10-14：不定态的那一小截流到最右端像“快好了”），
            行首的指示器已经说明在做 */}
        {state === "running" && percent > 0 && (
          <ProgressBar value={percent} size="sm" label={`${STEP_NAMES[kind]}进度`} />
        )}
        {block && block.code === "draft_failed" && draftResume && (
          <div className="space-y-2">
            {draftResume.status}
            <div className="flex flex-wrap items-center gap-3">{draftResume.primary}{draftResume.extras}</div>
          </div>
        )}
        {block && block.code !== "draft_failed" && <BlockActions project={project} block={block} onChanged={onChanged} />}
      </div>
    </li>
  );
}

/** 切到专业版：先说清楚会怎样，再切 */
function useSwitchToPro(project: Project, onChanged: (data: Project) => void) {
  const [open, setOpen] = useState(false);
  const toPro = useMutation({
    mutationFn: () => switchMode(project.id, "pro"),
    onSuccess: (data) => {
      setOpen(false);
      onChanged(data);
      toast.success("已改成逐步做", "正在做的那一步照常做完，剩下的一步步自己点。");
    },
    onError: (caught) => { if (!userCancelled(caught)) toast.error("没能切换", (caught as Error).message); },
    meta: { quiet: true },
  });
  const current = project.quick?.current ? STEP_NAMES[project.quick.current] : "";
  const runningNow = project.stages.some((stage) => stage.status === "in_progress");
  const dialog = (
    <Dialog open={open} onOpenChange={setOpen} title="改成逐步自己做？">
      <div className="space-y-4 text-body-lg leading-7">
        <p>
          {runningNow && current ? `正在做的「${current}」会照常做完，` : ""}
          之后不再自动往下做，剩下的步骤一步步自己点，文献、大纲、格式都能自己挑。
        </p>
        <p className="text-body-sm text-muted-foreground">已经做好的都在，切换不会丢；随时能再切回一键全出，把剩下的补全。</p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>先不切</Button>
          <Button loading={toPro.isPending} onClick={() => toPro.mutate()}>改成逐步做</Button>
        </div>
      </div>
    </Dialog>
  );
  return { open: () => setOpen(true), dialog };
}

/** 怎么改的那段说明：收进卡片标题旁的 ⓘ（2026-10-14 以前是一段灰字摆在主按钮下面，按钮在上、说明在下，读着反了） */
const DOC_REVISION_INFO = "写下老师的意见，或者把老师批注过的文件传上来；先列出修改清单给你确认，确认了才改，改出新的一版，原来那一版一直留着。";

/** 任务书 / 开题 / 答辩稿 / PPT 按老师意见修改：和分步页同一个修改流程（useStageRevision），点了才展开 */
function DocRevision({ project, stage }: { project: Project; stage: Stage }) {
  const revision = useStageRevision({ project, stage, active: stage.status === "done" });
  return (
    <div className="space-y-4">
      {!revision.studioOpen && (
        <div className="flex flex-wrap items-center gap-3">
          <Button className="press rounded-full px-5" disabled={revision.disabled || !revision.available} onClick={revision.openStudio}>
            <PenLine />
            {`按老师意见改${stage.name}`}
          </Button>
          {revision.lastLabel && (
            <TextButton onClick={revision.openLastResult}>{`上一轮改出了${revision.lastLabel}`}</TextButton>
          )}
        </div>
      )}
      {revision.studio}
    </div>
  );
}

/** 论文改出新版后：答辩稿和 PPT 还是按旧版正文做的，问一句要不要按新版重做（点了才做，照常计费、照常确认） */
function RedoNotice({ project, onChanged }: { project: Project; onChanged: (data: Project) => void }) {
  const revised = stageOf(project, "revision")?.deliverables.some((item) => item.status === "done") ?? false;
  const downstreamDone = ["defense_speech", "ppt"].some((kind) => stageOf(project, kind)?.status === "done");
  const quote = useQuery({
    queryKey: ["quick-redo", project.id, project.updated_at],
    queryFn: () => fetchRedoQuote(project.id),
    enabled: revised && downstreamDone,
  });
  const [confirm, setConfirm] = useState(false);
  const redo = useMutation({
    mutationFn: (expected?: string) => redoDownstream(project.id, quote.data?.kinds ?? [], expected),
    onSuccess: (data) => {
      setConfirm(false);
      onChanged(data);
      toast.success("按新版重做了", "做好了会出现在上面。");
    },
    onError: (caught) => { if (!userCancelled(caught)) toast.error("没能开始", (caught as Error).message); },
    meta: { quiet: true },
  });
  const data = quote.data;
  if (!data || data.kinds.length === 0) return null;
  const names = data.kinds.map((kind) => STEP_NAMES[kind]).join("和");
  const start = () => (data.charge ? setConfirm(true) : redo.mutate(undefined));
  return (
    <div className="view-enter flex flex-wrap items-center gap-3 rounded-2xl bg-muted/60 px-4 py-3.5" data-testid="quick-redo">
      <AlertCircle className="size-4 shrink-0 text-warning" />
      <p className="min-w-0 flex-1 text-body leading-6">{`论文改出了新版，${names}${/[A-Za-z]$/.test(names) ? " " : ""}还是按旧版正文做的，要不要按新版重做？`}</p>
      <Button size="sm" className="press rounded-full px-4" loading={redo.isPending && !confirm} disabled={redo.isPending} onClick={start}>
        {data.charge ? `按新版重做 · ${yuanLabel(data.total_yuan)}` : "按新版重做"}
      </Button>
      <QuoteConfirm quote={data} open={confirm} onOpenChange={setConfirm} title={`按新版重做${names}`} busy={redo.isPending}
        onConfirm={() => redo.mutate(data.total_yuan)} />
    </div>
  );
}

/** 几步一起确认的框：每一步多少、合计、余额；不够给去处 */
export function QuoteConfirm({ quote, open, onOpenChange, title, busy, onConfirm, lead }: {
  quote: QuickQuote;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  busy: boolean;
  onConfirm: () => void;
  lead?: React.ReactNode;
}) {
  const topup = useTopupPath(open && !quote.enough_balance);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} description="每一步开始时从余额扣这一步的钱，没做成的那一步自动退回。">
      <div className="space-y-5">
        {lead}
        <ul className="divide-y divide-border/60">
          {quote.lines.map((line) => (
            <li key={line.kind} className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0">
              <span className="min-w-0">
                <span className="block text-body-lg">{line.name}</span>
                {line.note && <span className="block text-caption leading-5 text-muted-foreground">{line.note}</span>}
              </span>
              <span className="shrink-0 text-body-lg tabular-nums" data-no-convert>
                {line.charge ? yuanLabel(line.price_yuan) : <span className="text-muted-foreground">不收费</span>}
              </span>
            </li>
          ))}
        </ul>
        <div className="flex items-baseline justify-between rounded-xl bg-secondary/60 px-4 py-3">
          <span className="text-sm text-muted-foreground">合计</span>
          <span className="text-2xl font-semibold tabular-nums" data-no-convert>{quote.charge ? yuanLabel(quote.total_yuan) : "免费"}</span>
        </div>
        {quote.charge && <p className="text-sm text-muted-foreground" data-no-convert>{`现在余额 ¥${quote.balance_yuan}。`}</p>}
        {!quote.enough_balance && (
          <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning-foreground dark:text-warning" data-no-convert>
            {`余额不够，还差 ¥${quote.shortfall_yuan}。`}
            <TopupAction href={topup.href} label={topup.label} className="ml-1" onLeave={() => onOpenChange(false)} />
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>先不了</Button>
          <Button loading={busy} disabled={!quote.enough_balance} onClick={onConfirm}>
            {quote.charge ? `确认支付 ${yuanLabel(quote.total_yuan)}` : "确认"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

// 分段控件放短名（全文 / 任务书 / 开题 / 综述 / 答辩稿 / 答辩 PPT），和修改流程“改出全文第 N 版”同一套（stageMeta.ts）
const REVISE_LABELS = STAGE_SHORT;

/** 修改区：选改哪一份 → 那一份的修改流程 */
function ReviseArea({ project, onChanged }: { project: Project; onChanged: (data: Project) => void }) {
  const ready = ["draft", "task_book", "proposal", "lit_review", "defense_speech", "ppt"].filter((kind) => stageOf(project, kind)?.status === "done");
  const [picked, setPicked] = useState<string>("");
  const kind = ready.includes(picked) ? picked : ready[0];
  if (!kind) return null;
  const stage = kind === "draft" ? stageOf(project, "revision") : stageOf(project, kind);
  return (
    <section className="view-enter space-y-4" aria-labelledby="quick-revise-title">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <h2 id="quick-revise-title" className="text-title font-semibold leading-6 tracking-tight">修改</h2>
          <p className="mt-0.5 text-body-sm text-muted-foreground">老师提了意见？选要改哪一份，改出新的一版。</p>
        </div>
        {ready.length > 1 && (
          <Segmented variant="tint" ariaLabel="改哪一份" value={kind} onChange={setPicked} className="glass-menu glass-flat rounded-full"
            optionClassName="rounded-full" options={ready.map((item) => ({ value: item, label: REVISE_LABELS[item] }))} />
        )}
      </div>
      {kind === "draft" && !project.questionnaire?.thesis_update?.pending_round_id && (
        <QuestionnaireThesisNotice projectId={project.id} update={project.questionnaire?.thesis_update} onRound={() => setPicked("draft")} />
      )}
      {kind === "draft" ? (
        stage ? <div key="thesis" className="view-enter"><RevisionPanel project={project} stage={stage} heading="改论文" /></div> : null
      ) : stage ? (
        <Surface key={kind} className="view-enter space-y-4">
          <SurfaceHeader title={`改${stage.name}`} info={DOC_REVISION_INFO} />
          <DocRevision project={project} stage={stage} />
        </Surface>
      ) : null}
      <RedoNotice project={project} onChanged={onChanged} />
    </section>
  );
}

export function QuickView({ project, onChanged }: { project: Project; onChanged: (data: Project) => void }) {
  const chain = project.quick;
  const toPro = useSwitchToPro(project, onChanged);
  const kinds = (chain?.kinds?.length ? chain.kinds : [...QUICK_KINDS]).filter(Boolean);
  // 结果页列全五步（补全进来的论文里，之前在专业版做好的也列出来）；选了问卷的多一步“问卷与数据”
  // 计划里“已有”、还没传的也列出来（就地上传），不然像文献综述这种没有哪一步等它的，结果页上找不到地方传
  const rows = [...CHAIN_ORDER].filter((kind) => kinds.includes(kind)
    || (kind !== "questionnaire" && (stageOf(project, kind)?.status === "done" || Boolean(stageOf(project, kind)?.awaiting_upload))));
  // 进度只算这一套要做的（已有、等你上传的那几份不算进分母）
  const counted = rows.filter((kind) => kinds.includes(kind) || !stageOf(project, kind)?.awaiting_upload);
  const doneCount = counted.filter((kind) => stepState(project, kind) === "done").length;
  const currentStage = chain?.current ? stageOf(project, chain.current) : undefined;
  const currentPercent = chain?.current ? stageProgress(chain.current, latest(currentStage, "in_progress")?.progress) : 0;
  const overall = Math.round(((doneCount + (chain?.status === "running" ? currentPercent / 100 : 0)) / Math.max(1, counted.length)) * 100);
  const currentName = chain?.current ? STEP_NAMES[chain.current] : "";
  // 论文成稿那一单（最新做好的、系统生成的）：降 AI 率版本挂在它上面
  const draftJob = [...(stageOf(project, "draft")?.deliverables ?? [])].reverse().find((item) => item.status === "done" && item.job_id)?.job_id || "";
  const headline = !chain ? "一键全出"
    : chain.status === "done" ? "全部做好了"
      : chain.status === "blocked" ? `停在${STEP_NAMES[chain.block?.kind || ""] || "这一步"}，需要你处理一下`
        : chain.status === "running" ? (currentName ? `正在做${currentName}` : BUSY.starting)
          : "已停下";
  return (
    <div className="space-y-8">
      {/* 吸顶的状态条：做到第几步、还要多久、切到专业版 */}
      <div className="glass-menu view-enter sticky top-[4.25rem] z-10 rounded-2xl px-4 py-3.5 sm:px-5" data-testid="quick-status">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {/* 整页只有这一处是 live region：换到下一步、停下来、做完了念一次 */}
          <p className="min-w-0 text-body-lg font-medium leading-6" role="status">
            <span className="mr-2 text-body-sm font-normal tabular-nums text-muted-foreground" data-no-convert>{`${doneCount}/${counted.length}`}</span>
            {headline}
          </p>
          {chain?.status !== "done" && (
            <TextButton onClick={toPro.open} data-testid="switch-to-pro">改成逐步做</TextButton>
          )}
        </div>
        {/* 总进度 = 做完的步数 + 当前这一步服务端报的百分比，都是真数；停下来的不再流动 */}
        <ProgressBar
          className="mt-2.5"
          size="sm"
          label="一键全出总进度"
          value={chain?.status === "done" ? 100 : overall}
          indeterminate={chain?.status === "running" ? undefined : false}
        />
      </div>
      {chain?.estimate && chain.status === "running" && (
        <p className="-mt-5 px-1 text-body-sm leading-6 text-muted-foreground">{chain.estimate}</p>
      )}
      {/* 一键全出一跑就是几十分钟：和专业版的进度卡一样，等的时候给一条这一步相关的小贴士 */}
      {chain?.status === "running" && (
        <LoadingTips className="-mt-4 px-1" topics={tipTopicsFor(chain.current || "", latest(currentStage, "in_progress")?.message)} />
      )}
      {chain?.status === "done" && (
        <p className="-mt-5 px-1 text-body-sm leading-6 text-muted-foreground">做好的都在下面，点「下载」拿走；老师提了意见就在「修改」里改。</p>
      )}

      <ol className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-card surface-shadow" aria-label="一键全出的步骤">
        {rows.map((kind, index) => (
          <Fragment key={kind}>
            <StepRow project={project} kind={kind} index={index} onChanged={onChanged} />
            {/* 论文做好了：紧跟一行「降 AI 率版本」（下单勾了的看进度 / 下载；没勾的能一键降，另收费） */}
            {kind === "draft" && draftJob && <ThesisDeaiRow jobId={draftJob} />}
          </Fragment>
        ))}
      </ol>
      {chain && (chain.confirmed && Object.values(chain.confirmed).some((value) => value)) && (
        <p className="-mt-5 px-1 text-caption leading-5 text-muted-foreground" data-no-convert>
          {`确认过的合计 ${yuanLabel(chain.total_yuan)}：每一步开始时扣这一步的钱，哪一步没做成退哪一步。`}
        </p>
      )}

      <ReviseArea project={project} onChanged={onChanged} />
      {toPro.dialog}
    </div>
  );
}

/** 专业版分步页上的「一键补全剩下的」：剩下几步的价、确认后切成一键全出，从当前进度自动跑完（做完的、上传的、跳过的不重跑） */
export function CompleteRest({ project, onChanged, onNeedTitle }: {
  project: Project;
  onChanged: (data: Project) => void;
  /** 论文还没题目：剩下的步骤里有要按题目写的，先去定题目（2026-10-29 体检：以前照样开跑，任务书扣钱 → 失败 → 退款） */
  onNeedTitle?: () => void;
}) {
  const [open, setOpen] = useState(false);
  // 只算计划里“需要”的（已有的客户自己传、不需要的收起；老后端没有计划时按以前的五步）
  const remaining = SELECTABLE_KINDS.filter((kind) => {
    const stage = stageOf(project, kind);
    if (!stage) return false;
    const plan = stage.plan ?? ((QUICK_KINDS as readonly string[]).includes(kind) ? "need" : "skip");
    return plan === "need" && stage.status !== "done" && stage.status !== "skipped";
  });
  const quote = useQuery({
    queryKey: ["quick-rest", project.id, project.updated_at],
    queryFn: () => fetchRemainingQuote(project.id),
    enabled: open,
  });
  const [error, setError] = useState("");
  const go = useMutation({
    mutationFn: (expected?: string) => switchMode(project.id, "quick", expected),
    onSuccess: (data) => {
      setOpen(false);
      setError("");
      onChanged(data);
      toast.success("开始一键补全", "剩下的步骤会自动往下做，可以先关掉页面。");
    },
    onError: (caught) => {
      if (userCancelled(caught)) return;
      const detail = (caught instanceof ApiError ? caught.detail : null) as { code?: string } | null;
      if (detail?.code === "price_changed") void quote.refetch();
      setError((caught as Error).message);
    },
    meta: { quiet: true },
  });
  const stop = useMutation({
    mutationFn: () => switchMode(project.id, "pro"),
    onSuccess: (data) => onChanged(data),
  });
  // 已经在自动补全（高级版论文点过「一键补全剩下的」，仍留在工作台）：说一句在做，能停下改成逐步做
  const chain = project.mode === "quick" ? project.quick : null;
  if (chain && (chain.status === "running" || chain.status === "blocked")) {
    return (
      <div className="view-enter flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-muted/50 px-4 py-3" data-testid="complete-rest-running">
        <p className="min-w-0 flex-1 text-body-sm leading-6 text-muted-foreground">
          {chain.status === "blocked" && chain.block?.message ? chain.block.message : "剩下的步骤正在自动往下做，可以先关掉页面。"}
        </p>
        <TextButton tone="default" disabled={stop.isPending} onClick={() => stop.mutate()}>改成逐步做</TextButton>
      </div>
    );
  }
  if (remaining.length === 0) return null;
  const paused = project.quick?.status === "paused";
  // 要按题目写的几步还在剩下的里面、论文还没题目：先定题目，不弹报价
  const needsTitle = Boolean(project.title_missing) && remaining.some((kind) => kind !== "draft");
  if (needsTitle) {
    return (
      <div className="view-enter flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-muted/50 px-4 py-3" data-testid="complete-rest">
        <p className="min-w-0 flex-1 text-body-sm leading-6 text-muted-foreground">
          {`想省事？先定题目，剩下的 ${remaining.length} 步（${remaining.map((kind) => STEP_NAMES[kind]).join("、")}）就能一键补全。`}
        </p>
        {onNeedTitle && <TextButton tone="default" onClick={onNeedTitle}>先定题目</TextButton>}
      </div>
    );
  }
  return (
    <div className="view-enter flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-muted/50 px-4 py-3" data-testid="complete-rest">
      <p className="min-w-0 flex-1 text-body-sm leading-6 text-muted-foreground">
        {paused
          ? "已改成逐步做：正在做的那一步做完后不再自动往下，剩下的步骤自己点；也可以把剩下的一键补全。"
          : `想省事？剩下的 ${remaining.length} 步（${remaining.map((kind) => STEP_NAMES[kind]).join("、")}）可以一键补全。`}
      </p>
      <TextButton tone="default" onClick={() => setOpen(true)}>一键补全剩下的</TextButton>
      {quote.data ? (
        <QuoteConfirm
          quote={quote.data}
          open={open}
          onOpenChange={setOpen}
          title="一键补全剩下的步骤"
          busy={go.isPending}
          onConfirm={() => go.mutate(quote.data?.charge ? quote.data.total_yuan : undefined)}
          lead={
            <div className="space-y-1 text-body-sm leading-6 text-muted-foreground">
              <p>做好的、上传的、跳过的步骤不重做；确认后从现在的进度自动往下做完。{quote.data.estimate}</p>
              {error && <p className="text-destructive">{error}</p>}
            </div>
          }
        />
      ) : (
        <Dialog open={open} onOpenChange={setOpen} title="一键补全剩下的步骤">
          <p className="text-sm text-muted-foreground">{quote.isError ? (quote.error as Error).message : "正在算剩下几步的价格…"}</p>
        </Dialog>
      )}
    </div>
  );
}
