import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, CircleSlash, Download, FileSearch, History, RefreshCw, Sparkles, Trash2, Undo2 } from "lucide-react";

import { ApiError, api, userCancelled } from "@/lib/api";
import { downloadBusyLabel, downloadVersionFile } from "@/lib/download";
import { fmtBJMonthDayTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { InfoTip } from "@/components/ui/infotip";
import { MoreMenu } from "@/components/ui/more-menu";
import { Sheet } from "@/components/ui/sheet";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import type { DocVersion, Project, Stage } from "@/types";
import { RevisionResult } from "./revision/RevisionResult";
import type { ResultView } from "./revision/RevisionStudio";
import { versionName as stageVersionName } from "./revision/shared";
import type { Round } from "./revision/types";

/** 每一环的版本与两个指针（当前版 / 定稿），以及"上游已更新"的提示。
 *
 * 任务书、开题、答辩稿、PPT：每次生成、上传都是新的一版，旧版留着能下载、能设回当前版、能删（只是隐藏）。
 * 后面的环节读定稿，没定稿读当前版。初稿线（初稿 + 各版修改稿）的当前版是最近完成的那一版。
 * 版本不铺在卡片上：卡片底部一行"版本 3 ›"，点开侧边抽屉逐版列出。 */

export function versionLabel(item: DocVersion, line: string) {
  if (line === "thesis") return item.version === 0 ? "初稿" : `第 ${item.version} 版修改稿`;
  return `第 ${item.version} 版`;
}

/** 文件卡上的一句版本说明：标题"第 3 版"，小字"按意见修改 · 9月28日 16:20"（字数在完成文案里已经有了）；
 *  定稿不是当前版时补一句后面读哪一版。 */
export function currentVersionMeta(stage: Stage): { title: string; meta: string; note: string } | null {
  const versions = stage.versions;
  const current = versions?.current;
  if (!versions || !current) return null;
  const meta = [current.source_label, current.created_at ? fmtBJMonthDayTime(current.created_at) : ""].filter(Boolean).join(" · ");
  const note = versions.final && versions.final.id !== current.id ? `后面的步骤读终版（${versionLabel(versions.final, versions.line)}）` : "";
  return { title: `${versionLabel(current, versions.line)}${current.final ? " · 终版" : ""}`, meta, note };
}

function VersionDownload({ projectId, item, line }: { projectId: string; item: DocVersion; line: string }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null | undefined>(undefined);
  if (!item.has_file || !item.download) return null;
  return (
    <Button
      size="sm"
      variant="ghost"
      loading={busy}
      onClick={async () => {
        setProgress(undefined);
        setBusy(true);
        try {
          await downloadVersionFile(projectId, item.download, item.filename || `${versionLabel(item, line)}.docx`, setProgress);
        } catch (caught) {
          toast.error("下载失败", (caught as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Download className="size-3.5" />
      {busy ? downloadBusyLabel(progress) : "下载"}
    </Button>
  );
}

/** GET /stages/{kind}/versions/{id}/report：这一版那一轮的改稿报告，round 的形状和修改面板"看结果"一样 */
type VersionReport = { kind: string; version: DocVersion; base: DocVersion | null; round: Round };

/** 回看某一版改了什么（短文档的更早轮次）：复用修改面板的结果页（逐条结果 + 新旧对照滑块 + 下载新旧两版）。 */
function VersionReportDialog({ project, stage, item, onClose, onChanged }: {
  project: Project; stage: Stage; item: DocVersion; onClose: () => void; onChanged: () => void;
}) {
  const query = useQuery({
    queryKey: ["version-report", project.id, stage.kind, item.id],
    queryFn: () => api.get<VersionReport>(`/projects/${project.id}/stages/${stage.kind}/versions/${item.id}/report`),
  });
  const data = query.data;
  const ext = stage.kind === "ppt" ? ".pptx" : ".docx";
  const newLabel = stageVersionName(stage.kind, item.version);
  const baseNumber = data?.round.base?.version;
  const oldLabel = typeof baseNumber === "number" ? stageVersionName(stage.kind, baseNumber) : "上一版";
  const view: ResultView | null = data
    ? {
        round: data.round,
        newLabel,
        oldLabel,
        isFinal: item.final,
        finalizePath: `/projects/${project.id}/stages/${stage.kind}/versions/${item.id}/final`,
        downloads: [
          ...(item.download ? [{ key: "new", label: `下载这一版（${stageVersionName(stage.kind, item.version, true)}）`, path: item.download, filename: `${newLabel}${ext}` }] : []),
          ...(data.base?.download ? [{ key: "old", label: `下载改之前（${stageVersionName(stage.kind, data.base.version, true)}）`, path: data.base.download, filename: `${oldLabel}${ext}` }] : []),
        ],
      }
    : null;
  return (
    <Dialog open onOpenChange={(value) => { if (!value) onClose(); }} title={`${newLabel}改了什么`} description="这一轮每条意见改没改成、改前改后的文字。" wide>
      {query.isLoading && <p className="text-sm text-muted-foreground">正在读这一版的修改报告…</p>}
      {query.error && <p className="text-sm text-destructive">{`没读到修改报告：${(query.error as Error).message}`}</p>}
      {view && <RevisionResult projectId={project.id} stageKind={stage.kind} view={view} onChanged={onChanged} />}
    </Dialog>
  );
}

/** 版本抽屉：卡片上只露一行"版本 N ›"，点开侧边抽屉逐版列出——每版一行（名字、来源、时间），
 *  下载在行尾，设为当前版、标为定稿、看改了什么、删除（隐藏）收进每行的「⋯」。
 *  highlight：从时间线跳过来时要点亮的那一版（版本号或初稿线的交付记录号），自动打开抽屉并滚过去。
 *  open / onOpenChange 可以由外面控制（只有一版时卡片上不放链接，从「⋯」里打开）。 */
export function VersionList({
  project,
  stage,
  highlight,
  open: controlled,
  onOpenChange,
  showTrigger = true,
}: {
  project: Project;
  stage: Stage;
  highlight?: { id: string; nonce: number } | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  showTrigger?: boolean;
}) {
  const client = useQueryClient();
  const versions = stage.versions;
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = (value: boolean) => {
    if (controlled === undefined) setOwn(value);
    onOpenChange?.(value);
  };
  const [lit, setLit] = useState<string | null>(null);
  const rows = useRef(new Map<string, HTMLLIElement>());
  useEffect(() => {
    if (!highlight?.id) return;
    setOpen(true);
    setLit(highlight.id);
    const scroll = window.setTimeout(() => rows.current.get(highlight.id)?.scrollIntoView({ behavior: "smooth", block: "center" }), 260);
    const clear = window.setTimeout(() => setLit(null), 2800);
    return () => {
      window.clearTimeout(scroll);
      window.clearTimeout(clear);
    };
    // setOpen 每次渲染都是新函数；只认这一次跳转
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlight?.id, highlight?.nonce]);
  const [hiding, setHiding] = useState<DocVersion | null>(null);
  const [reportFor, setReportFor] = useState<string | null>(null);
  const thesis = versions?.line === "thesis";
  const refresh = (data?: Project) => {
    if (data) client.setQueryData(["project", project.id], data);
    client.invalidateQueries({ queryKey: ["project", project.id] });
    client.invalidateQueries({ queryKey: ["revisions", project.id] });
    client.invalidateQueries({ queryKey: ["timeline", project.id] });
    client.invalidateQueries({ queryKey: ["stage-revisions", project.id] });
  };
  // 初稿线的当前版也是指针：POST /revisions/{id}/current、撤回到上一版 POST /revisions/withdraw（新版留着，随时改回来）
  const setCurrent = useMutation({
    mutationFn: (item: DocVersion) => api.post<Project>(thesis
      ? `/projects/${project.id}/revisions/${item.id}/current`
      : `/projects/${project.id}/stages/${stage.kind}/versions/${item.id}/current`),
    onSuccess: (data, item) => { refresh(data); toast.success(`已改用${versionLabel(item, versions?.line || "")}`); },
    onError: (error) => { if (!userCancelled(error)) toast.error("没能切换版本", (error as Error).message); },
    meta: { quiet: true },
  });
  const withdraw = useMutation({
    mutationFn: () => api.post<Project>(`/projects/${project.id}/revisions/withdraw`),
    onSuccess: (data) => { refresh(data); toast.success("已退回上一版", "新的那一版还在，随时能改回来。"); },
    onError: (error) => { if (!userCancelled(error)) toast.error("没能撤回", (error as Error).message); },
    meta: { quiet: true },
  });
  const setFinal = useMutation({
    mutationFn: ({ item, on }: { item: DocVersion; on: boolean }) =>
      api.post<Project>(`/projects/${project.id}/stages/${stage.kind}/versions/${item.id}/final`, { final: on }),
    onSuccess: (data, { on }) => { refresh(data); toast.success(on ? "已定为终版" : "已取消终版", on ? "后面的步骤从此读这一版。" : undefined); },
    onError: (error) => { if (!userCancelled(error)) toast.error("没能改终版", (error as Error).message); },
    meta: { quiet: true },
  });
  const hide = useMutation({
    mutationFn: (item: DocVersion) => api.del<Project>(`/projects/${project.id}/stages/${stage.kind}/versions/${item.id}`),
    onSuccess: (data) => { setHiding(null); refresh(data); toast.success("这一版已删除", "文件在后台保留，需要找回可以联系客服。"); },
    onError: (error) => { if (!userCancelled(error)) toast.error("没能删除", (error as Error).message); },
    meta: { quiet: true },
  });
  if (!versions || versions.count === 0) return null;
  const busy = setCurrent.isPending || setFinal.isPending || hide.isPending || withdraw.isPending;
  // 新的在前：当前版后面还有更早的一版，才能撤回
  const currentIndex = versions.items.findIndex((item) => item.id === versions.current?.id);
  const canWithdraw = thesis && currentIndex >= 0 && currentIndex < versions.items.length - 1;
  const finalDiffers = versions.final && versions.current && versions.final.id !== versions.current.id;
  return (
    <>
      {showTrigger && (
        <TextButton onClick={() => setOpen(true)} aria-haspopup="dialog">
          <History />
          {`版本 ${versions.count}`}
          <span aria-hidden>›</span>
        </TextButton>
      )}
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={`${stage.name} · ${versions.count} 版`}
        description={finalDiffers && versions.final ? `后面的步骤读终版（${versionLabel(versions.final, versions.line)}）` : undefined}
      >
        <ol className="-mx-2 space-y-1">
          {versions.items.map((item, index) => (
            <li
              key={item.id}
              ref={(el) => {
                if (el) rows.current.set(item.id, el);
                else rows.current.delete(item.id);
              }}
              className={cn(
                "announce-in flex items-start gap-3 rounded-xl px-2 py-2.5 transition-colors duration-500",
                lit === item.id && "bg-warning/15 ring-1 ring-warning/60",
              )}
              style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
            >
              <span className={cn("mt-2 size-2 shrink-0 rounded-full", item.final ? "bg-success" : item.current ? "bg-foreground" : "bg-foreground/25")} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-body-lg font-medium leading-6">
                  {versionLabel(item, versions.line)}
                  {/* 换了当前版：徽章在新位置轻轻弹一下（rv-pop） */}
                  {item.current && <Badge key={`current-${item.id}`} variant="outline" className="rv-pop h-5">当前版</Badge>}
                  {item.final && <Badge variant="success" className="h-5">终版</Badge>}
                </p>
                <p className="truncate text-body-sm leading-5 text-muted-foreground" title={item.filename || undefined}>
                  {[item.source_label, item.created_at ? fmtBJMonthDayTime(item.created_at) : "", item.filename].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <VersionDownload projectId={project.id} item={item} line={versions.line} />
                <MoreMenu
                  label={`${versionLabel(item, versions.line)}的更多操作`}
                  items={[
                    !thesis && item.has_report && { key: "report", label: "看这一版改了什么", icon: FileSearch, onSelect: () => setReportFor(item.id) },
                    !item.current && { key: "current", label: "用这一版", icon: RefreshCw, disabled: busy, onSelect: () => setCurrent.mutate(item) },
                    item.current && canWithdraw && { key: "withdraw", label: "退回上一版", icon: Undo2, disabled: busy, onSelect: () => withdraw.mutate() },
                    { key: "final", label: item.final ? "取消终版" : "定为终版", icon: item.final ? CircleSlash : BadgeCheck, disabled: busy, onSelect: () => setFinal.mutate({ item, on: !item.final }) },
                    !thesis && { key: "sep", separator: true },
                    !thesis && { key: "hide", label: "删除这一版", icon: Trash2, destructive: true, disabled: busy, onSelect: () => setHiding(item) },
                  ]}
                />
              </div>
            </li>
          ))}
        </ol>
      </Sheet>
      {(() => {
        // 按 id 取列表里的那一版：在报告里标了定稿，徽章和按钮跟着刷新
        const reported = reportFor ? versions.items.find((item) => item.id === reportFor) : undefined;
        return reported ? (
          <VersionReportDialog project={project} stage={stage} item={reported} onClose={() => setReportFor(null)} onChanged={() => refresh()} />
        ) : null;
      })()}
      <Dialog
        open={Boolean(hiding)}
        onOpenChange={(value) => { if (!value) setHiding(null); }}
        title={hiding ? `删除${stage.name}${versionLabel(hiding, versions.line)}？` : ""}
        description="这一版从列表里消失（文件在后台保留）。删的是当前版就回到上一版，删的是终版则终版一并取消。"
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setHiding(null)} disabled={hide.isPending}>先留着</Button>
          <Button variant="destructive" loading={hide.isPending} onClick={() => hiding && hide.mutate(hiding)}>
            删除
          </Button>
        </div>
      </Dialog>
    </>
  );
}

/** "上游已更新"：任务书或开题换了版，这一环已经做出来的那一版是按旧版写的。
 *  初稿线：一键开一轮修改（意见自动写成"按新版开题调整：……"，先给你确认清单）；其余环节：按新版重新生成一版。
 *  一行说清：哪一项变了 + 一个动作 + "不用改"；完整变化和"这一环怎么办"进 ⓘ。 */
export function UpstreamNotice({ project, stage, onRound }: { project: Project; stage: Stage; onRound?: () => void }) {
  const client = useQueryClient();
  const update = stage.upstream_update;
  // 重新生成一版也是一次生成：后台开了按次收费的，按钮上写价、点了先确认，带着确认的价去（价变了服务端不扣、回 409）
  const price = update?.action === "regenerate" && stage.price?.charge ? stage.price.price_yuan : "";
  const [confirming, setConfirming] = useState(false);
  const follow = useMutation({
    mutationFn: () => api.post<{ round?: { id: string }; project?: Project } | Project>(
      `/projects/${project.id}/stages/${stage.kind}/follow-upstream${price ? `?expected_price_yuan=${encodeURIComponent(price)}` : ""}`),
    onSuccess: (data) => {
      const next = (data as { project?: Project }).project ?? (data as Project);
      if (next && (next as Project).stages) client.setQueryData(["project", project.id], next);
      client.invalidateQueries({ queryKey: ["project", project.id] });
      client.invalidateQueries({ queryKey: ["revisions", project.id] });
      client.invalidateQueries({ queryKey: ["timeline", project.id] });
      if ((data as { round?: unknown }).round) {
        toast.success("已按新版列好修改清单", "逐条看一遍，确认后才开始改。");
        onRound?.();
      } else {
        toast.success(`正在按新版重新生成${stage.name}`, "旧的那一版留着，随时能切回去。");
      }
    },
    onError: (error) => {
      if (!userCancelled(error)) toast.error("没能发起", (error as Error).message);
      // 价刚变过（409 price_changed，这一次没扣钱）/ 余额变了：重新读单元，按钮上、确认框里换成现在的价再让客户确认
      // （2026-10-04 对账审计 P2-30，和卡片上“开始生成”同一个做法）
      if (error instanceof ApiError && (error.status === 409 || error.status === 402)) {
        client.invalidateQueries({ queryKey: ["project", project.id] });
      }
    },
    meta: { quiet: true },
  });
  const ack = useMutation({
    mutationFn: () => api.post<Project>(`/projects/${project.id}/stages/${stage.kind}/upstream-ack`),
    onSuccess: (data) => { client.setQueryData(["project", project.id], data); toast.success("好的，这一步先不改"); },
    onError: (error) => { if (!userCancelled(error)) toast.error("没能保存", (error as Error).message); },
    meta: { quiet: true },
  });
  if (!update?.stale) return null;
  const pending = Boolean(update.pending_round_id);
  const first = update.changes[0]?.text || update.message;
  const more = update.changes.length > 1 ? ` 等 ${update.changes.length} 项` : "";
  return (
    <div className="rounded-xl bg-warning/10 px-4 py-3 text-sm ring-1 ring-warning/40 animate-in fade-in slide-in-from-top-2 duration-300">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <Sparkles className="size-4 shrink-0 text-warning" />
          <span className="shrink-0 font-medium">前面的文件改过了</span>
          <span className="min-w-0 truncate text-body-sm text-muted-foreground" title={first}>{`${first}${more}`}</span>
          <InfoTip
            text={
              <span className="block space-y-1">
                {update.changes.map((change) => (
                  <span key={`${change.kind}-${change.version_id || change.deliverable_id}`} className="block">{change.text}</span>
                ))}
                <span className="block text-muted-foreground">{update.note || update.message}</span>
              </span>
            }
          />
        </span>
        <span className="flex shrink-0 items-center gap-3">
          {update.action === "wait" ? (
            <Button size="sm" variant="secondary" disabled>{update.action_label}</Button>
          ) : pending ? (
            onRound ? (
              <Button size="sm" variant="secondary" onClick={() => onRound()}>去确认修改清单</Button>
            ) : (
              <span className="text-body-sm text-muted-foreground">修改清单已列好，就在下面</span>
            )
          ) : (
            <Button size="sm" variant="secondary" loading={follow.isPending} disabled={stage.status === "in_progress"}
              onClick={() => (price ? setConfirming(true) : follow.mutate())}>
              <RefreshCw className="size-3.5" />
              {update.action === "revise" ? "按新版修改" : `${update.action_label}${price ? ` · ¥${price}` : ""}`}
            </Button>
          )}
          {update.action !== "wait" && !pending && (
            <TextButton loading={ack.isPending} onClick={() => ack.mutate()}>不用改</TextButton>
          )}
        </span>
      </div>
      <Dialog open={confirming} onOpenChange={setConfirming} title={`按新版重新生成${stage.name}`}
        description="这一次生成用余额支付；没生成成功会自动退回。旧的那一版留着。">
        <div className="flex items-center justify-between gap-3">
          <span className="text-2xl font-semibold tabular-nums">¥{price}</span>
          <span className="flex gap-2">
            <Button variant="outline" onClick={() => setConfirming(false)}>先不了</Button>
            <Button loading={follow.isPending} onClick={() => { setConfirming(false); follow.mutate(); }}>确认支付 ¥{price}</Button>
          </span>
        </div>
      </Dialog>
    </div>
  );
}
