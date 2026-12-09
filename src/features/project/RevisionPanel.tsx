import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, CircleSlash, Download, FileSearch, History, PenLine, RefreshCw, Undo2, Upload } from "lucide-react";

import { api, userCancelled } from "@/lib/api";
import { downloadBusyLabel, downloadRevision } from "@/lib/download";
import { fmtBJMonthDay } from "@/lib/time";
import { uploadBusyLabel } from "@/lib/useUpload";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MoreMenu } from "@/components/ui/more-menu";
import { LoadError } from "@/components/ui/load-error";
import { IntroTitle } from "@/components/ui/page-intro";
import { Sheet } from "@/components/ui/sheet";
import { ActionBar, FileCard, Surface } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { UploadStageButton, useStageUploader } from "@/features/project/StageUpload";
import { RevisionStudio, type ResultView } from "@/features/project/revision/RevisionStudio";
import { STUDIO_INTRO, revisionPath, versionName } from "@/features/project/revision/shared";
import type { Overview, Round } from "@/features/project/revision/types";
import type { Project, Stage } from "@/types";

/** 修改环节：一条版本线，一轮一版。
 *
 * v0 是初稿（系统生成或客户上传），之后每一版都在**当前版**上改。当前版是一个指针：默认最近完成的一版，
 * 可以"设为当前版"、"撤回到上一版"（新版文件留着，随时改回来）；答辩稿、PPT 没定稿时读的也是它。
 * 卡片上只摆当前版那一张文件卡和一个主按钮"按老师意见修改"：点了在卡片里展开修改面板
 * （RevisionStudio：交意见 → 确认清单 → 修改中 → 看结果）。版本线收进"版本 N ›"抽屉，撤回、上传自己改好的进「⋯」。
 * 任一版可标为定稿。时间线上点"修改 · 第 N 版"会跳到这里、打开它的结果（初稿、上传的版本就在抽屉里点亮）。 */

/** 从别处跳过来要做的事：打开修改面板，或点亮某一版（时间线上点的） */
export type RevisionFocus = { deliverableId?: string; open?: boolean; nonce: number };

/** 版本线上一版的下载按钮。和初稿、任务书的下载按钮一样边收边报进度、忙时不能再点。每一版各记各的状态。 */
function DownloadVersionButton({ projectId, round, variant = "ghost", label = "下载" }: { projectId: string; round: Round; variant?: "ghost" | "outline"; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null | undefined>(undefined);
  return (
    <Button
      size="sm"
      variant={variant}
      loading={busy}
      onClick={async () => {
        setProgress(undefined);
        setBusy(true);
        try {
          // 上传的 PDF 版本按 .pdf 存，别给它安一个 .docx 的名字
          await downloadRevision(projectId, round.id, `${round.title || "修改稿"}.${round.file_ext || "docx"}`, setProgress);
        } catch (caught) {
          toast.error("下载失败", (caught as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Download className="size-3.5" />
      {busy ? downloadBusyLabel(progress) : label}
    </Button>
  );
}

function roundSource(round: Round) {
  return round.source === "user_upload" ? "你上传的" : round.version === 0 ? "系统生成" : "系统修改";
}

export function RevisionPanel({ project, stage, focus, heading = "修改" }: {
  project: Project;
  stage: Stage;
  focus?: RevisionFocus | null;
  /** 卡片标题：分步页上是「修改」；一键全出结果页的修改区里写“改论文”（第九十八批 H） */
  heading?: React.ReactNode;
}) {
  const client = useQueryClient();
  const path = revisionPath(project.id, stage.kind);
  const overview = useQuery({
    queryKey: ["revisions", project.id],
    queryFn: () => api.get<Overview>(path),
    // 改稿中两三秒拉一次：缩略图上的逐条、逐段进度要跟得上
    refetchInterval: (query) => (query.state.data?.pending?.status === "in_progress" ? 2500 : false),
  });
  const [open, setOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [resultId, setResultId] = useState<string | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  const rows = useRef(new Map<string, HTMLLIElement>());
  const uploader = useStageUploader({ projectId: project.id, kind: "revision", stageName: "修改稿" });
  // 当前版不是 Word（上传的 PDF）时的出路：传一份 Word 版，作为新的一版接着改（P0-3）
  const wordUploader = useStageUploader({ projectId: project.id, kind: "revision", stageName: "Word 版", wordOnly: true });

  const refresh = (data?: Project) => {
    if (data && (data as Project).stages) client.setQueryData(["project", project.id], data);
    client.invalidateQueries({ queryKey: ["revisions", project.id] });
    client.invalidateQueries({ queryKey: ["project", project.id] });
    client.invalidateQueries({ queryKey: ["timeline", project.id] });
  };

  const finalize = useMutation({
    mutationFn: ({ round, on }: { round: Round; on: boolean }) => api.post<Project>(`${path}/${round.id}/finalize`, { final: on }),
    onSuccess: (data, { on }) => { toast.success(on ? "已定为终版" : "已取消终版"); refresh(data); },
    onError: (error) => { if (!userCancelled(error)) toast.error("没能改终版", (error as Error).message); },
    meta: { quiet: true },
  });
  // 当前版指针：设为当前版 / 撤回到上一版。新版的文件和记录都留着，随时改回来
  const setCurrent = useMutation({
    mutationFn: (round: Round) => api.post<Project>(`${path}/${round.id}/current`),
    onSuccess: (data, round) => {
      toast.success(`当前版改为${versionName(stage.kind, round.version)}`, "下一轮修改、答辩稿和答辩 PPT 都以它为准。");
      refresh(data);
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没能切换当前版", (error as Error).message); },
    meta: { quiet: true },
  });
  const withdraw = useMutation({
    mutationFn: () => api.post<Project>(`${path}/withdraw`),
    onSuccess: (data) => {
      toast.success("已退回上一版", "新的那一版还在，随时能改回来。");
      refresh(data);
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没能撤回", (error as Error).message); },
    meta: { quiet: true },
  });

  const versions = overview.data?.versions ?? [];
  const pending = overview.data?.pending ?? null;
  // 当前版读后端的指针（stage.versions.current / latest_id / pointer_set）；取不到就当最新一版
  const pointer = stage.versions;
  const currentId = pointer?.current?.id || versions[versions.length - 1]?.id || "";
  const latestId = pointer?.latest_id || versions[versions.length - 1]?.id || "";
  const pointerSet = Boolean(pointer?.pointer_set) && currentId !== latestId;
  const currentIndex = versions.findIndex((round) => round.id === currentId);
  const current = currentIndex >= 0 ? versions[currentIndex] : undefined;
  // 按意见修改只能在 Word 原文件上改（2026-10-04 对账审计 P0-3）：当前版是上传的 PDF 时，不让客户交了意见、
  // 确认了清单才在后台失败——先说清楚，给“上传 Word 版”的出路。格式读不出来（老接口）的照旧放行，服务端还会再拦一次
  const currentExt = current?.has_file ? (current.file_ext || "") : "";
  const notWord = Boolean(currentExt) && currentExt !== "docx";
  const studioOpen = (open && !notWord) || Boolean(pending) || Boolean(resultId);
  const latest = versions.find((round) => round.id === latestId);
  const busy = setCurrent.isPending || withdraw.isPending || finalize.isPending || pending?.status === "in_progress";

  // 从时间线、初稿卡片跳过来
  useEffect(() => {
    if (!focus) return;
    if (focus.open) {
      setOpen(true);
      setResultId(null);
    }
    if (focus.deliverableId) {
      const id = focus.deliverableId;
      setLit(id);
      const round = versions.find((item) => item.id === id);
      if (round && round.version > 0 && round.source !== "user_upload") {
        setResultId(id);
        setOpen(true);
      } else {
        // 初稿、自己上传的那一版没有"改了什么"：打开版本抽屉，把那一行点亮
        setSheetOpen(true);
      }
      window.setTimeout(() => rows.current.get(id)?.scrollIntoView({ behavior: "smooth", block: "center" }), 280);
      const timer = window.setTimeout(() => setLit(null), 2800);
      return () => window.clearTimeout(timer);
    }
    // versions 变了不重跑：只认这一次跳转（nonce）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.nonce, overview.isSuccess]);

  // 结果页：新版、旧版（它所基于的那一版，不一定是版本线上的前一版——撤回过就不是）
  const resultFor = (roundId: string): ResultView | null => {
    const round = versions.find((item) => item.id === roundId);
    if (!round || round.version === 0) return null;
    const previous = versions.find((item) => item.id === round.base?.deliverable_id) ?? null;
    const newLabel = versionName(stage.kind, round.version);
    const oldLabel = versionName(stage.kind, previous?.version ?? round.base?.version);
    return {
      round, newLabel, oldLabel, isFinal: round.final, finalizePath: `${path}/${round.id}/finalize`,
      downloads: [
        ...(round.has_file ? [{ key: "new", label: `下载新版（${newLabel}）`, path: `revisions/${round.id}/file`, filename: `${newLabel}.docx` }] : []),
        ...(previous?.has_file ? [{ key: "old", label: `下载旧版（${oldLabel}）`, path: `revisions/${previous.id}/file`, filename: `${oldLabel}.docx` }] : []),
      ],
    };
  };

  const currentMeta = current
    ? [
        roundSource(current),
        current.finished_at ? fmtBJMonthDay(current.finished_at) : "",
        typeof current.report?.changedParagraphs === "number" ? `改了 ${current.report.changedParagraphs} 段` : "",
      ].filter(Boolean).join(" · ")
    : "";

  return (
    <Surface className="space-y-5">
      {uploader.input}
      {wordUploader.input}
      <div className="flex items-start justify-between gap-3">
        <IntroTitle pageKey="revision-studio" title={heading} intro={STUDIO_INTRO} className="text-xl leading-tight" />
        <div className="-mr-1.5 -mt-1 flex items-center">
          <MoreMenu
            items={[
              currentIndex > 0 && { key: "withdraw", label: "退回上一版", icon: Undo2, disabled: busy, onSelect: () => withdraw.mutate() },
              versions.length > 0 && { key: "upload", label: uploader.pending ? uploadBusyLabel(uploader.progress) : "上传我自己改好的版本", icon: Upload, disabled: uploader.pending, onSelect: uploader.choose },
            ]}
          />
        </div>
      </div>
      {/* 「⋯」里点了“上传我自己改好的版本”：菜单收起来了，进度条摆在标题下面 */}
      {uploader.bar}

      {/* 撤回过：当前版不是最新的一版 */}
      {pointerSet && current && latest && (
        <div key={currentId} className="rv-fly flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-warning/10 px-4 py-3 text-sm ring-1 ring-warning/40" data-testid="pointer-notice">
          <Undo2 className="size-4 shrink-0 text-warning" />
          <span className="min-w-0 flex-1">
            {`当前版是${versionName(stage.kind, current.version)}（撤回过），最新的是${versionName(stage.kind, latest.version)}`}
          </span>
          <TextButton tone="default" loading={setCurrent.isPending} disabled={busy} onClick={() => setCurrent.mutate(latest)} title="下一轮修改、答辩稿和答辩 PPT 都读当前版">
            改回{versionName(stage.kind, latest.version)}
          </TextButton>
        </div>
      )}

      {versions.length > 0 ? (
        <>
          {current && (
            <FileCard
              name={
                <span className="flex items-center gap-1.5">
                  {versionName(stage.kind, current.version)}
                  <Badge variant="outline" className="h-5" data-testid="current-badge">当前版</Badge>
                  {current.final && <Badge variant="success" className="h-5">终版</Badge>}
                </span>
              }
              meta={currentMeta}
              actions={current.has_file ? <DownloadVersionButton projectId={project.id} round={current} variant="outline" /> : undefined}
            />
          )}
          {!studioOpen && notWord && (
            <p className="rounded-lg bg-warning/10 px-3 py-2 text-body-sm text-warning-foreground dark:text-warning" data-testid="revision-needs-word">
              {`这一版是 ${currentExt === "pdf" ? "PDF" : currentExt.toUpperCase()}，没法直接按意见改；请上传 Word 版（.docx）再开始。传上来的 Word 是新的一版，这一份照样留着。`}
            </p>
          )}
          {!studioOpen && (
            <ActionBar
              primary={
                notWord ? (
                  <Button loading={wordUploader.pending} onClick={wordUploader.choose} data-testid="upload-word-version">
                    <Upload className="size-3.5" />
                    {wordUploader.pending ? uploadBusyLabel(wordUploader.progress) : "上传 Word 版"}
                  </Button>
                ) : (
                  <Button onClick={() => setOpen(true)} data-testid="open-revision">
                    <PenLine className="size-3.5" />
                    按老师意见修改
                  </Button>
                )
              }
            >
              <TextButton onClick={() => setSheetOpen(true)} aria-haspopup="dialog">
                <History />
                {`版本 ${versions.length}`}
                <span aria-hidden>›</span>
              </TextButton>
            </ActionBar>
          )}
        </>
      ) : overview.isLoading ? null : overview.isError ? (
        // 修改记录没读到不说“先完成初稿”（2026-10-04 对账审计 P1-12）：已经有初稿的客户照着去传初稿，会把系统初稿换掉
        <LoadError compact title="修改记录没读到" error={overview.error} retrying={overview.isFetching} onRetry={() => void overview.refetch()} />
      ) : (
        <ActionBar primary={<UploadStageButton projectId={project.id} kind="draft" stageName="初稿" variant="default" size="default">上传初稿</UploadStageButton>}>
          <span className="text-body-sm text-muted-foreground">先完成初稿，或上传你的初稿</span>
        </ActionBar>
      )}

      {/* 点"按老师意见修改"：卡片里淡入展开成修改面板 */}
      {studioOpen && versions.length > 0 && (
        <div className="border-t border-border/60 pt-5 animate-in fade-in slide-in-from-top-1 duration-200 motion-reduce:animate-none">
          <RevisionStudio
            project={project}
            stage={stage}
            pending={pending}
            resultFor={resultFor}
            baseLabel={versionName(stage.kind, current?.version)}
            setPending={(round) =>
              client.setQueryData<Overview>(["revisions", project.id], (old) => (old ? { ...old, pending: round } : old))}
            refresh={() => refresh()}
            resultId={resultId}
            onResultChange={setResultId}
            onClose={() => {
              setOpen(false);
              setResultId(null);
            }}
          />
          <div className="mt-5 flex justify-end">
            <TextButton onClick={() => setSheetOpen(true)} aria-haspopup="dialog">
              <History />
              {`版本 ${versions.length}`}
              <span aria-hidden>›</span>
            </TextButton>
          </div>
        </div>
      )}

      {/* 版本线：抽屉里逐版列出，新的在下 */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen} title={`全文 · ${versions.length} 版`} description="下一轮修改、答辩稿和答辩 PPT 都读正在用的这一版">
        <ol className="relative -mx-2 space-y-1" aria-label="历史版本">
          {versions.map((round, index) => {
            const revised = round.version > 0 && round.source !== "user_upload";
            const isCurrent = round.id === currentId;
            return (
              <li
                key={round.id}
                ref={(el) => {
                  if (el) rows.current.set(round.id, el);
                  else rows.current.delete(round.id);
                }}
                className={cn(
                  "announce-in flex items-start gap-3 rounded-xl px-2 py-2.5 transition-colors duration-500",
                  lit === round.id && "bg-warning/15 ring-1 ring-warning/60",
                  resultId === round.id && "bg-secondary",
                  !isCurrent && pointerSet && index > currentIndex && "opacity-70",
                )}
                style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
                data-testid="version-row"
                data-current={isCurrent || undefined}
              >
                {/* 当前版那一格的圆点实心、带一圈；换了当前版就在新位置轻轻弹一下 */}
                <span
                  key={isCurrent ? `current-${currentId}` : "dot"}
                  className={cn(
                    "mt-2 size-2.5 shrink-0 rounded-full",
                    round.final ? "bg-success" : isCurrent ? "rv-pop bg-foreground ring-2 ring-foreground/20" : "bg-foreground/25",
                  )}
                />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-body-lg font-medium leading-6">
                    {versionName(stage.kind, round.version)}
                    {isCurrent && <Badge key={`badge-${currentId}`} variant="outline" className="rv-pop h-5">当前版</Badge>}
                    {round.final && <Badge variant="success" className="h-5">终版</Badge>}
                  </p>
                  <p className="text-body-sm leading-5 text-muted-foreground">
                    {roundSource(round)}
                    {round.finished_at ? ` · ${fmtBJMonthDay(round.finished_at)}` : ""}
                    {typeof round.report?.changedParagraphs === "number" ? ` · 改了 ${round.report.changedParagraphs} 段` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  {round.has_file && <DownloadVersionButton projectId={project.id} round={round} />}
                  <MoreMenu
                    label={`${versionName(stage.kind, round.version)}的更多操作`}
                    items={[
                      revised && { key: "result", label: "看改了什么", icon: FileSearch, onSelect: () => { setResultId(round.id); setOpen(true); setSheetOpen(false); } },
                      !isCurrent && { key: "current", label: "用这一版", icon: RefreshCw, disabled: busy, onSelect: () => setCurrent.mutate(round) },
                      { key: "final", label: round.final ? "取消终版" : "定为终版", icon: round.final ? CircleSlash : BadgeCheck, disabled: busy, onSelect: () => finalize.mutate({ round, on: !round.final }) },
                    ]}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      </Sheet>
    </Surface>
  );
}
