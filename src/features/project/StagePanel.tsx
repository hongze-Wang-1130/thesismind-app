import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AlertTriangle, Download, FileSearch, History, PenLine, RefreshCw, Upload } from "lucide-react";

import { ApiError, api, notOpenYet, userCancelled } from "@/lib/api";
import { stageProgress } from "@/features/project/documents";
import { GeneratedLabel } from "@/components/GeneratedLabel";
import type { Project, Stage } from "@/types";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { LoadingTips, tipTopicsFor } from "@/components/LoadingTips";
import { InfoTip } from "@/components/ui/infotip";
import { MoreMenu, type MoreMenuItem } from "@/components/ui/more-menu";
import { ProgressStatus } from "@/components/ui/progress-status";
import { ActionBar, FileCard, Surface, SurfaceHeader } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { DraftWizard } from "@/features/draft/DraftWizard";
import { RevisionPanel } from "@/features/project/RevisionPanel";
import { useStageRevision } from "@/features/project/revision/StageRevisionPanel";
import { DOCUMENT_KINDS } from "@/features/project/revision/shared";
import { usePptOptions } from "@/features/project/PptOptions";
import { useStageFormPicker } from "@/features/project/StageFormPanel";
import { UpstreamNotice, VersionList, currentVersionMeta } from "@/features/project/StageVersions";
import { DraftOrderRecord } from "@/features/project/UnitTimeline";
import { SupportLink } from "@/features/project/DocumentList";
import { useDraftResume } from "@/features/project/DraftResume";
import { SettingsChangedNotice, TitleChangedNotice } from "@/features/project/TitleEditor";
import { QuestionnaireThesisNotice } from "@/features/questionnaire/QuestionnaireThesisNotice";
import { ReferralNudge } from "@/features/promoter/ReferralEntry";
import { TopupAction } from "@/features/wallet/TopupAction";
import { useTopupPath, useWalletBalance } from "@/features/wallet/walletApi";
import { downloadBusyLabel } from "@/lib/download";
import { fmtBJMonthDayTime } from "@/lib/time";
import { uploadBusyLabel } from "@/lib/useUpload";
import { UploadStageButton, isUploadable, uploadedDeliverable, useStageUploader, useUploadedFile } from "@/features/project/StageUpload";
import { useDeliverableDownload, DownloadDeliverableButton, DownloadThesisButton } from "@/features/project/DeliverableDownloads";
import { ThesisDeaiPanel } from "@/features/detection/ThesisDeai";

/** 论文单元页当前环节的主卡（页面见 pages/ProjectDetailPage.tsx）。 */

/** 从时间线或别的卡片跳过来：打开哪一环、点亮哪一版、要不要直接打开修改面板。nonce 每次跳转都换，同一版点两次也会再点亮。 */
export type JumpFocus = { kind: string; deliverableId?: string; versionKey?: string; open?: boolean; nonce: number };

export function StagePanel({
  project,
  stage,
  onSwitch,
  focus,
  onRevise,
  onEditTitle,
}: {
  project: Project;
  stage: Stage;
  onSwitch?: (kind: string) => void;
  focus?: JumpFocus | null;
  /** 这一环能按意见修改时，卡片上的"修改"按钮 */
  onRevise?: () => void;
  /** 没题目挡着时“去填题目”：滚到顶上的「先定题目」、把光标放进去（2026-10-29） */
  onEditTitle?: () => void;
}) {
  const mine = focus && focus.kind === stage.kind ? focus : null;
  const isDocument = (DOCUMENT_KINDS as readonly string[]).includes(stage.kind);
  const client = useQueryClient();
  const [notice, setNotice] = useState("");
  const [versionsOpen, setVersionsOpen] = useState(false);

  const open = useMutation({
    // 答辩 PPT 可以带 {payload: {pages, ratio}}（"更多设置"里改过才带）；其余环节和以前一样不带请求体。
    // 后台开了按次收费的环节另带 expected_price_yuan（客户在确认框里看到的价），价变了服务端不扣钱、回 409
    mutationFn: (body?: { payload?: Record<string, unknown>; expected_price_yuan?: string }) =>
      api.post<Project>(`/projects/${project.id}/stages/${stage.kind}`, body),
    onSuccess: (data) => {
      setNotice("");
      client.setQueryData(["project", project.id], data);
    },
    onError: (error) => {
      // 付费确认框里点了“先不用了”：客户自己取消的，不当失败摆出来（P2-16）
      if (userCancelled(error)) return;
      const pending = notOpenYet(error);
      setNotice(pending ? pending.message : (error as Error).message);
      // 价刚变过：重新读单元，按钮上换成新价
      if ((error as ApiError).status === 409) client.invalidateQueries({ queryKey: ["project", project.id] });
    },
    // 失败的话摆在卡片上（notice），全局不再另弹一条（P2-16）
    meta: { quiet: true },
  });
  // 这一环生成一次的价（后台开了收费才有）；有价就先弹确认框，确认了才开工、开工即扣
  const price = stage.price?.charge ? stage.price.price_yuan : "";
  const [confirmStart, setConfirmStart] = useState(false);
  // 确认框里像小工具的那个框一样摆余额：不够就先拦下、给出路（预存代理找代理，在线支付没开通找客服）
  const balance = useWalletBalance(confirmStart && Boolean(price));
  const topup = useTopupPath(confirmStart && Boolean(price));
  const balanceYuan = balance.data ?? null;
  const shortfall = price && balanceYuan !== null ? Math.max(0, Number(price) - Number(balanceYuan)) : 0;
  const shortOfMoney = shortfall > 0.0001;

  const running = stage.deliverables.find((item) => item.status === "in_progress");
  // 生成完成的那一份：有任务号就能下载成稿；失败的那一份要把原因摆出来
  // 初稿挂任务号；任务书 / 开题报告 / 答辩稿的文件直接挂在交付记录上
  // 短文档挂着当前版的也算做完了：文件过了保留期被清掉（has_file 为假）时照样摆出来，下载那里如实说“已按保留期删除”
  const finished = [...stage.deliverables].reverse().find((item) => item.status === "done" && (item.job_id || item.has_file || item.current_version_id));
  const failed = [...stage.deliverables].reverse().find((item) => item.status === "error");
  // 重新生成失败、仍用上一版（stage_documents → unit_versions.fall_back_to_current 记在交付记录 payload 上）
  const regenerateFailed = finished
    ? ((finished.payload as { regenerate_failed?: { version?: number; reason?: string } } | null)?.regenerate_failed ?? null)
    : null;
  const uploaded = uploadedDeliverable(stage.deliverables);
  const uploadable = isUploadable(stage.kind);
  // 初稿这一环开工后就是那个向导本身，不要再让客户多点一层"进入"；
  // 但客户把自己的初稿传上来了，这一环就算完成，不再摆向导。
  const wizard = stage.kind === "draft" && !uploaded
    ? stage.deliverables.find((item) => item.workflow_id && !item.job_id)
    : undefined;
  const regular = !wizard?.workflow_id && stage.kind !== "revision";

  // 这几样的状态都挂在卡片上（hook 每次都调，按条件决定摆不摆）
  const revision = useStageRevision({
    project,
    stage,
    focusVersionId: mine?.versionKey ? { id: mine.versionKey, nonce: mine.nonce } : null,
    // 任务书 / 开题 / 答辩稿 / PPT：卡片上"按老师意见修改"，在卡片里展开同一个修改面板
    active: regular && !running && isDocument,
  });
  const uploadedFile = useUploadedFile({ projectId: project.id, kind: stage.kind, stageName: stage.name, item: regular ? uploaded : undefined, primary: !revision.studioOpen });
  const uploader = useStageUploader({ projectId: project.id, kind: stage.kind, stageName: stage.name });
  // 任务书 / 开题报告：用学校表单（照原表填）还是通用排版。上传顶掉的、正在生成的不摆
  const forms = useStageFormPicker({
    projectId: project.id,
    kind: stage.kind,
    active: regular && (stage.kind === "task_book" || stage.kind === "proposal" || stage.kind === "lit_review") && !uploaded && !running
      && !stage.awaiting_upload,
  });
  const extraDownload = useDeliverableDownload(project.id, finished?.id ?? "");
  // 初稿那一单停下了：从断点续跑或找客服（DraftResume）。通用的"重试"只是再开一次这一环，任务原样停着
  const draftFailure = useDraftResume({
    projectId: project.id,
    item: stage.kind === "draft" && !running && !uploaded && failed?.job_id ? failed : undefined,
  });
  // 答辩 PPT：页数、比例、模板收在"更多设置"里，不点就全自动；还没做出来时摆着，做完了从「⋯」点"换模板 / 页数再做一版"才摆
  const [pptAgain, setPptAgain] = useState(false);
  const ppt = usePptOptions({
    project,
    stage,
    active: regular && stage.kind === "ppt" && !running && !uploaded
      && (stage.status === "not_started" || stage.status === "error" || pptAgain),
  });
  if (pptAgain && running) setPptAgain(false);

  if (wizard?.workflow_id) {
    // 第九十九批：做问卷、数据还没确认就下初稿——先说清楚问卷章会写成调查方案
    const surveyPending = Boolean(project.questionnaire?.enabled) && !["ready", "plan"].includes(project.questionnaire?.status || "");
    return (
      <div className="space-y-4">
        {surveyPending && stage.status === "not_started" && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-warning/10 px-4 py-3 text-body-sm leading-6">
            <span className="min-w-0 flex-1">
              问卷数据还没确认：现在写初稿，问卷章只写调查方案。
            </span>
            {onSwitch && <TextButton tone="default" onClick={() => onSwitch("questionnaire")}>去问卷与数据</TextButton>}
          </div>
        )}
        <DraftWizard workflowId={wizard.workflow_id} project={{ id: project.id, school: project.school, major: project.major }} />
      </div>
    );
  }
  if (stage.kind === "revision") {
    return (
      <div className="space-y-4">
        <UpstreamNotice project={project} stage={stage} />
        <RevisionPanel project={project} stage={stage} focus={mine} />
      </div>
    );
  }

  const versionCount = stage.versions?.count ?? 0;
  const done = !running && Boolean(finished);
  const canStart = !uploaded && !running && (stage.status !== "done" || stage.repeatable);
  const blocked = stage.blocked_by.length > 0;
  const baseLabel = stage.status === "not_started"
    ? (stage.kind === "draft" ? "开始写初稿" : stage.kind === "ppt" ? "生成答辩 PPT" : "开始生成")
    : stage.status === "done" ? "再做一次" : stage.status === "error" ? "重试" : "继续";
  const startLabel = price ? `${baseLabel} · ¥${price}` : baseLabel;
  const launch = () => {
    const body = stage.kind === "ppt" ? ppt.body : undefined;
    open.mutate(price ? { ...(body ?? {}), expected_price_yuan: price } : body);
  };
  const start = () => (price ? setConfirmStart(true) : launch());
  // 自动生成没开放的环节，"上传"是唯一能把它标成完成的办法：这时上传就是主按钮；客户说“已有”、还没传的也是（2026-10-16）
  const awaitingUpload = Boolean(stage.awaiting_upload) && !uploaded && !running;
  const uploadIsPrimary = (uploadable && stage.status === "not_started" && !stage.available && !uploaded) || awaitingUpload;
  // 文件卡上的版本说明：短文档按"当前版"说；初稿线的当前版可能已经是修改稿，初稿卡片只说初稿自己
  const versionMeta = stage.kind === "draft"
    ? (finished?.finished_at ? { title: "", meta: `系统生成 · ${fmtBJMonthDayTime(finished.finished_at)}`, note: "" } : null)
    : currentVersionMeta(stage);
  // 这份文件是不是系统生成的：是就在文件卡上带法定标识「AI 生成 · 仅供参考」（GeneratedLabel）；学生自己上传的那一版不带
  const generatedFile = stage.kind === "draft" || stage.versions?.current?.source !== "user_upload";
  // 初稿：卡片上点"修改"切到修改环节（交意见 → 确认清单 → 改出新的一版）
  const draftRevise = !running && stage.status === "done" && onRevise && stage.kind === "draft";

  // 主按钮：一张卡只有一个实心的
  let primary: React.ReactNode = null;
  if (uploaded) {
    primary = uploadedFile.download;
  } else if (done && finished && pptAgain && stage.kind === "ppt") {
    // 换了模板 / 页数：这一刻的主按钮是"再做一版"，下载退成描边按钮
    primary = (
      <Button loading={open.isPending} disabled={blocked || !stage.available} onClick={start}>
        按新设置再做一版
      </Button>
    );
  } else if (done && finished) {
    primary = finished.job_id
      ? <DownloadThesisButton jobId={finished.job_id} hasFile={finished.has_file} title={finished.title} />
      : <DownloadDeliverableButton projectId={project.id} deliverableId={finished.id} hasFile={finished.has_file} title={finished.title} primary={!revision.studioOpen} />;
  } else if (uploadIsPrimary) {
    primary = (
      <Button loading={uploader.pending} onClick={uploader.choose}>
        <Upload className="size-4" />
        {uploader.pending ? uploadBusyLabel(uploader.progress) : `上传${stage.name}`}
      </Button>
    );
  } else if (draftFailure) {
    primary = draftFailure.primary;
  } else if (canStart && stage.status !== "done" && stage.plan !== "have") {
    primary = (
      <Button loading={open.isPending} disabled={blocked || !stage.available} onClick={start}>
        {startLabel}
      </Button>
    );
  }

  const menuItems: (MoreMenuItem | false)[] = [
    ...uploadedFile.menuItems,
    // 上传顶掉的那一环，交付记录上还挂着同一份文件：按单元命名另存一份
    Boolean(uploaded && finished?.has_file) && {
      key: "download-named",
      label: extraDownload.busy ? downloadBusyLabel(extraDownload.progress) : "按论文题目命名下载",
      icon: Download,
      disabled: extraDownload.busy,
      onSelect: () => void extraDownload.run(),
    },
    // 可重复的环节做完了还能"再做一次"：次要动作，收进「⋯」；答辩 PPT 先摆出页数 / 模板再做
    Boolean(canStart && stage.status === "done" && stage.kind !== "ppt") && { key: "again", label: startLabel, icon: RefreshCw, disabled: open.isPending || blocked || !stage.available, onSelect: start },
    Boolean(stage.kind === "ppt" && done && !uploaded && !pptAgain) && {
      key: "ppt-again", label: "换模板 / 页数再做一版", icon: RefreshCw, disabled: blocked || !stage.available, onSelect: () => setPptAgain(true),
    },
    revision.available && Boolean(revision.lastLabel) && !revision.studioOpen && {
      key: "last-round", label: `上一轮改了什么（${revision.lastLabel}）`, icon: FileSearch, onSelect: revision.openLastResult,
    },
    // 做完了，学校表单不占卡片：收进「⋯」
    ...(done ? forms.menuItems : []),
    versionCount === 1 && { key: "versions", label: "历史版本与终版", icon: History, onSelect: () => setVersionsOpen(true) },
  ];

  const status = (() => {
    if (running) {
      return (
        <ProgressStatus
          label={running.message || "生成中"}
          // 只有初稿、修改报的是真进度；任务书、开题、答辩稿这些是写死的几个节点，不报百分比（documents.ts stageProgress）
          meta={stageProgress(stage.kind, running.progress) ? `${stageProgress(stage.kind, running.progress)}%` : undefined}
          value={stageProgress(stage.kind, running.progress) || null}
          // 等的这几分钟顺便讲讲写作常识和系统能做什么，像游戏加载页的攻略——直接摆在进度条下面，按这一步挑着讲
          details={<LoadingTips topics={tipTopicsFor(stage.kind, running.message)} />}
        />
      );
    }
    if (uploaded) return uploadedFile.card;
    if (done && finished) {
      const name = versionMeta?.title ? `${stage.name} · ${versionMeta.title}` : finished.title || stage.name;
      // 重新生成没成时交付记录上的话就是那句失败，下面的黄条已经说了，这里不再重复
      const message = regenerateFailed ? "" : finished.message;
      return (
        <div className="space-y-2">
          <FileCard
            name={name}
            meta={
              <>
                {/* 状态那句和“谁生成 · 什么时候”并成一行（2026-10-14：以前各占一行，文件卡里四行小字） */}
                <span className="block truncate" title={message || undefined}>{[message, versionMeta?.meta].filter(Boolean).join(" · ")}</span>
                {generatedFile && (
                  <span className="block">
                    <GeneratedLabel />
                  </span>
                )}
              </>
            }
          />
          {versionMeta?.note && <p className="px-1 text-body-sm text-muted-foreground">{versionMeta.note}</p>}
          {/* 论文成稿（初稿 / 修改稿）：降 AI 率版本（下单时选的加项、或一键降），在原稿下面另列 */}
          {finished.job_id && <ThesisDeaiPanel jobId={finished.job_id} />}
        </div>
      );
    }
    // “请先上传：初稿”（客户说已有、还没传）或“请先完成：初稿”；只把开头的“请先”换成“先”、“先上传：初稿”这种短句去掉冒号
    // （2026-10-29 体检 A13：以前一律删第一个冒号，“……任务书写：请先上传任务书”被删成“……任务书写请先上传任务书”）
    const hint = stage.blocked_hint || "";
    const blockedText = hint
      ? /^请先[^：，。]{1,6}：/.test(hint) ? hint.replace(/^请先/, "先").replace("：", "") : hint
      : `先完成${stage.blocked_by.join("、")}`;
    const blockedLine = blocked ? (
      stage.blocked_action === "title" ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-lg text-muted-foreground" data-testid="blocked-title">
          <span>{`先定题目：${stage.name}按题目写`}</span>
          {onEditTitle && <TextButton tone="default" onClick={onEditTitle}>去填题目</TextButton>}
        </p>
      ) : <p className="text-body-lg text-muted-foreground">{blockedText}</p>
    ) : null;
    if (draftFailure) return draftFailure.status;
    if (failed) {
      return (
        <div className="space-y-1">
          <p className="text-body-lg text-destructive">{failed.message || "生成失败，请重试"}</p>
          {blockedLine}
        </div>
      );
    }
    if (blocked) return blockedLine;
    if (awaitingUpload) {
      return (
        <p className="text-body-lg text-muted-foreground" data-testid="awaiting-upload">
          {`已有${stage.name}：上传即完成。`}
        </p>
      );
    }
    if (stage.plan === "have" && !uploadable && stage.status === "not_started") {
      return <p className="text-body-lg text-muted-foreground">{`已有${stage.name}，这一步不用做。`}</p>;
    }
    if (!stage.available) return <p className="text-body-lg text-muted-foreground">{uploadable ? "自动生成即将上线，可以先上传已有的" : "即将上线"}</p>;
    // 开题不再非要先有任务书（2026-10-06）：没有任务书时提一句，有的话一起传上来
    const taskBook = project.stages.find((item) => item.kind === "task_book");
    if (stage.kind === "proposal" && stage.status === "not_started" && taskBook && taskBook.status !== "done" && taskBook.plan !== "skip") {
      return (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body-lg text-muted-foreground" data-testid="proposal-task-book-hint">
          <span>有任务书的话一起传上来，前后会更一致</span>
          <UploadStageButton projectId={project.id} kind="task_book" stageName="任务书" appearance="link">上传任务书</UploadStageButton>
        </p>
      );
    }
    return null;
  })();

  return (
    <Surface className="space-y-5 animate-in fade-in slide-in-from-bottom-1 duration-200 motion-reduce:animate-none">
      {uploader.input}
      {uploadedFile.extras}
      {ppt.input}
      <SurfaceHeader
        title={stage.name}
        info={stage.summary}
        actions={<MoreMenu items={menuItems} label={`${stage.name}的更多操作`} />}
      />

      {/* 任务书 / 开题换了版：这一环已做出来的那一版是按旧版写的。初稿线开一轮修改，其余重新生成一版 */}
      <UpstreamNotice project={project} stage={stage} onRound={() => onSwitch?.("revision")} />

      {/* 问卷数据是初稿写好以后才确认的（先不等数据、写成了调查方案，或换过数据）：按新数据修改，走修改线（2026-10-29 体检 A4） */}
      {/* 在“修改稿”这一步、清单已经列好：清单就在下面，不再重复提示 */}
      {(stage.kind === "draft" || (stage.kind === "revision" && !project.questionnaire?.thesis_update?.pending_round_id))
        && !running && (
        <QuestionnaireThesisNotice projectId={project.id} update={project.questionnaire?.thesis_update}
          onRound={() => onSwitch?.("revision")} />
      )}

      {/* 题目改过了：这一份是按旧题目写的。不作废、不另扣钱；短文档按新题目重新生成（照常确认价），初稿去修改里改（2026-10-29） */}
      {!running && stage.title_change && !uploaded && (
        <TitleChangedNotice
          was={stage.title_change.was}
          now={project.title}
          action={
            stage.kind === "draft"
              ? onRevise && <TextButton tone="default" onClick={onRevise}>去修改里改题目</TextButton>
              : <TextButton tone="default" loading={open.isPending} disabled={blocked || !stage.available} onClick={start}>
                {price ? `按新题目重新生成 · ¥${price}` : "按新题目重新生成"}
              </TextButton>
          }
        />
      )}

      {/* 专业 / 学校 / 格式模板改过了：这一份是按旧的做的。同样只提示，不作废、不另扣钱（2026-10-29 体检 A8）；
          题目那条已经给了“重新生成”的就不再重复按钮 */}
      {!running && stage.settings_change && stage.settings_change.length > 0 && !uploaded && (
        <SettingsChangedNotice
          changes={stage.settings_change}
          stageName={stage.name}
          action={
            stage.kind === "draft"
              ? !stage.settings_change.every((change) => change.field === "format_preset_id") && onRevise
                && <TextButton tone="default" onClick={onRevise}>去修改里改</TextButton>
              : !stage.title_change && (
                <TextButton tone="default" loading={open.isPending} disabled={blocked || !stage.available} onClick={start}>
                  {price ? `按现在的设置重新生成 · ¥${price}` : "按现在的设置重新生成"}
                </TextButton>
              )
          }
        />
      )}

      {status}

      {/* 初稿是一单生成的：这一单的步骤和记录就摆在这里（下单 → 生成过程 → 完成），修改那一步收起了也看得到（2026-11-29） */}
      {stage.kind === "draft" && !uploaded && stage.deliverables.some((item) => item.job_id) && <DraftOrderRecord project={project} />}

      {/* 重新生成没成：照旧用上一版（能下载、下游不被挡），按钮照常能再试 */}
      {!running && regenerateFailed && (
        <div className="flex items-center gap-2 rounded-xl bg-warning/10 px-4 py-3 text-sm ring-1 ring-warning/40 animate-in fade-in slide-in-from-top-1 duration-300 motion-reduce:animate-none" data-testid="regenerate-failed">
          <AlertTriangle className="size-4 shrink-0 text-warning" />
          <span className="min-w-0 flex-1 font-medium">{`重新生成失败，仍用第 ${regenerateFailed.version ?? "?"} 版`}</span>
          <InfoTip
            text={
              <span className="block space-y-1">
                {regenerateFailed.reason && <span className="block">{regenerateFailed.reason}</span>}
                <span className="block text-muted-foreground">这一版照常能用，可以再试一次。</span>
              </span>
            }
          />
        </div>
      )}

      {/* 生成前能定的都是一行摘要，点了才展开：任务书 / 开题的学校表单，答辩 PPT 的页数、比例、老师的模板 */}
      {!done && forms.row}
      {ppt.panel}

      {(primary || revision.available || draftRevise || versionCount > 1 || (uploadable && stage.status === "not_started" && !uploaded && !uploadIsPrimary)
        || (awaitingUpload && canStart)) && (
        <ActionBar primary={primary}>
          {draftFailure?.extras}
          {/* 这一步没生成成功（初稿那一单另有 draftFailure）：重试旁就地放一个“联系客服”（2026-10-09） */}
          {failed && stage.status === "error" && !draftFailure && !running && !uploaded && !done && <SupportLink />}
          {revision.available && !revision.studioOpen && (
            <span className="inline-flex items-center gap-1.5">
              <TextButton disabled={revision.disabled} onClick={revision.openStudio} data-testid="stage-revise">
                <PenLine />
                按老师意见修改
              </TextButton>
              <InfoTip text={revision.info} />
            </span>
          )}
          {draftRevise && (
            <span className="inline-flex items-center gap-1.5">
              <TextButton onClick={onRevise} data-testid="stage-revise">
                <PenLine />
                {`按老师意见修改${stage.name}`}
              </TextButton>
              <InfoTip text="把老师的意见（打字、聊天截图、批注过的 Word）交上来，系统列出修改清单给你确认，再在这一版上改出新的一版；这一版一直保留。" />
            </span>
          )}
          {pptAgain && stage.kind === "ppt" && done && finished && (
            <>
              <DownloadDeliverableButton projectId={project.id} deliverableId={finished.id} hasFile={finished.has_file} title={finished.title} primary={false} />
              <TextButton onClick={() => setPptAgain(false)}>先不做了</TextButton>
            </>
          )}
          {versionCount > 1 && (
            <TextButton onClick={() => setVersionsOpen(true)} aria-haspopup="dialog">
              <History />
              {`版本 ${versionCount}`}
              <span aria-hidden>›</span>
            </TextButton>
          )}
          {uploadable && stage.status === "not_started" && !uploaded && !uploadIsPrimary && (
            // 手上已经有这一步的文件：传上来就算完成
            <TextButton loading={uploader.pending} onClick={uploader.choose}>
              <Upload />
              {uploader.pending ? uploadBusyLabel(uploader.progress) : `已有${stage.name}？上传`}
            </TextButton>
          )}
        </ActionBar>
      )}

      {notice && <p className="text-body-sm text-muted-foreground">{notice}</p>}

      {/* 按次收费的环节：开工前先确认价格（开工即从余额扣，没生成成功自动退回） */}
      <Dialog
        open={confirmStart}
        onOpenChange={setConfirmStart}
        title={`${baseLabel}「${stage.name}」`}
        description="这一次生成用余额支付；没生成成功会自动退回。"
      >
        <div className="space-y-5">
          <div className="flex items-baseline justify-between rounded-xl bg-secondary/60 px-4 py-3">
            <span className="text-sm text-muted-foreground">这一次</span>
            <span className="text-2xl font-semibold tabular-nums">¥{price}</span>
          </div>
          <p className="text-sm text-muted-foreground" data-no-convert>
            {balanceYuan !== null ? `现在余额 ¥${balanceYuan}。` : balance.isLoading ? "正在查余额…" : ""}
          </p>
          {shortOfMoney && (
            <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning-foreground dark:text-warning" data-no-convert>
              {`余额不够这一次，还差 ¥${shortfall.toFixed(2)}。`}
              <TopupAction href={topup.href} label={topup.label} className="ml-1" onLeave={() => setConfirmStart(false)} />
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmStart(false)}>
              先不了
            </Button>
            <Button
              loading={open.isPending}
              disabled={shortOfMoney}
              onClick={() => {
                setConfirmStart(false);
                launch();
              }}
            >
              确认支付 ¥{price}
            </Button>
          </div>
        </div>
      </Dialog>
      {/* 论文那一单生成完成：顺手推荐给好友（邀请有礼；嵌入模式、代理名下的账号、管理员不显示） */}
      {stage.kind === "draft" && done && finished?.job_id && !uploaded && <ReferralNudge />}

      {/* 做完了学校表单收进「⋯」，表单上认出的问题照样摆出来 */}
      {done && forms.warnings}
      {forms.sheets}

      {/* 每一版都留着：下载、设回当前版、标定稿、删除（只是隐藏）——都在"版本 N ›"抽屉里（只有一版时从「⋯」打开） */}
      <VersionList
        project={project}
        stage={stage}
        highlight={mine?.versionKey ? { id: mine.versionKey, nonce: mine.nonce } : null}
        open={versionsOpen}
        onOpenChange={setVersionsOpen}
        showTrigger={false}
      />

      {revision.studio}
    </Surface>
  );
}
