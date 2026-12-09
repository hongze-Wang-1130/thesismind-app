import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, RefreshCw, Undo2, Upload } from "lucide-react";

import { api, API_BASE, ApiError, readSession, userCancelled } from "@/lib/api";
import { downloadFailure } from "@/lib/download";
import { uploadBusyLabel, useUploadProgress } from "@/lib/useUpload";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { UploadProgress } from "@/components/ui/upload-progress";
import { useDownload } from "@/components/ui/use-download";
import { Dialog } from "@/components/ui/dialog";
import type { MoreMenuItem } from "@/components/ui/more-menu";
import { FileCard } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import type { Deliverable, Project } from "@/types";

/** "我已经有了这一步的文件"：上传、下载、撤销，三件事都在这个文件里。
 *
 * 不是每个客户都从任务书开始。任务书导师已经签字的，直接传上来，这一环就算完成，
 * 后面的开题报告、初稿照着它写。这两步的自动生成还没开放，所以上传是眼下把它们
 * 标成"已完成"的唯一途径——按钮要摆在客户一眼能看到的地方。
 */

/** 能用上传的文件顶掉的环节。和后端 projects.UPLOADABLE_STAGES 一致。 */
export const UPLOADABLE_KINDS = ["task_book", "proposal", "lit_review", "draft", "revision"] as const;

export type UploadPayload = {
  source?: string;
  filename?: string;
  text_chars?: number;
  uploaded_at?: string;
};

export function isUploadable(kind: string): boolean {
  return (UPLOADABLE_KINDS as readonly string[]).includes(kind);
}

/** 这个环节如果是客户上传的文件顶上的，返回那条记录。 */
export function uploadedDeliverable(deliverables: Deliverable[]): Deliverable | undefined {
  return deliverables.find((item) => (item.payload as UploadPayload)?.source === "user_upload");
}

const ACCEPT = ".docx,.pdf";

/** 上传任务书 / 开题时服务端先问的那一句（409 upload_role_required）：这是你自己的，还是上一届的样例？ */
type RoleQuestion = { file: File; message: string; hint: string; canUseAsForm: boolean };
/** 上传接口的返回：单元详情；选了“上一届的样例”时多两样（只当学校表格用，这一步不算完成） */
type UploadResult = Project & { upload_role?: string; stage_form?: { template_id: string; name: string } };

function roleQuestion(error: unknown, file: File): RoleQuestion | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const detail = error.detail as { code?: string; message?: string; hint?: string; can_use_as_form?: boolean } | null;
  if (!detail || detail.code !== "upload_role_required") return null;
  return { file, message: detail.message || "这是你自己的，还是上一届的样例？", hint: detail.hint || "", canUseAsForm: Boolean(detail.can_use_as_form) };
}

function acceptable(file: File, wordOnly = false): boolean {
  const name = file.name.toLowerCase();
  return name.endsWith(".docx") || (!wordOnly && name.endsWith(".pdf"));
}

async function downloadStageFile(projectId: string, kind: string, fallback: string): Promise<string> {
  const { token } = readSession();
  const response = await fetch(`${API_BASE}/projects/${projectId}/stages/${kind}/file`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  // 服务端的话（文件已不存在、没有上传过……）原样给客户，401 跳登录（P2-28）
  if (!response.ok) throw await downloadFailure(response, token);
  const disposition = response.headers.get("content-disposition") || "";
  const match = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i);
  let filename = fallback;
  if (match?.[1]) {
    try {
      filename = decodeURIComponent(match[1]);
    } catch {
      filename = match[1];
    }
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // 立刻回收会让某些浏览器拿不到内容，给它一点时间
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return filename;
}

/** 上传的那一套：隐藏的文件框 + 选文件 + 传完刷新单元。按钮、文字链接、「⋯」菜单项都用它，
 *  所以谁来触发都是同一个接口、同一句提示。input 要渲染在页面上（不能放进会关掉的菜单里）。 */
export function useStageUploader({
  projectId,
  kind,
  stageName,
  onDone,
  wordOnly = false,
}: {
  projectId: string;
  kind: string;
  stageName: string;
  onDone?: (project: Project) => void;
  /** 只收 Word：要拿来按意见修改的那一版（PDF 没法在原文件上改，P0-3） */
  wordOnly?: boolean;
}) {
  const client = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  // 任务书 / 开题：文件里的题目对不上、论文还没题目、或是填好的学校表格时，服务端先问是不是上一届的样例（2026-10-06 诊断 R3）。
  // 问的时候什么都没存；学生选了再带 role 重传同一个文件。第一次传带 role=ask（拿不准就先问）：不带 role 是给老的对接方留的，
  // 服务端照以前当成自己的
  const [question, setQuestion] = useState<RoleQuestion | null>(null);
  // 上传进度（2026-12 等待反馈补齐）：50MB 的 Word 慢网要传一两分钟，以前只有“上传中…”，看着像卡住
  const progress = useUploadProgress();

  const upload = useMutation({
    mutationFn: ({ file, role = "ask" }: { file: File; role?: "ask" | "own" | "sample" }) => {
      const form = new FormData();
      form.append("file", file, file.name);
      form.append("role", role);
      return progress.track(file.name, (options) => api.upload<UploadResult>(`/projects/${projectId}/stages/${kind}/upload`, form, options));
    },
    onSuccess: (project, { file }) => {
      setQuestion(null);
      client.setQueryData(["project", projectId], project);
      client.invalidateQueries({ queryKey: ["project", projectId] });
      client.invalidateQueries({ queryKey: ["projects"] });
      if (project.upload_role === "sample") {
        // 上一届的样例：只当学校表格用，这一步不算完成
        client.invalidateQueries({ queryKey: ["stage-forms", projectId] });
        toast.success("已当成学校表格", `${file.name} 只用来学${stageName}的栏目和格式，内容按你的题目重新写。`);
        return;
      }
      toast.success(`${stageName}已上传`, `${file.name} 已读入，后面的步骤会照着它写。`);
      onDone?.(project);
    },
    onError: (error, { file }) => {
      const asked = roleQuestion(error, file);
      if (asked) {
        setQuestion(asked);
        return;
      }
      if (!userCancelled(error)) toast.error(`${stageName}上传失败`, (error as Error).message);
    },
    // 失败自己弹了提示，全局不再另弹一条（P2-16）
    meta: { quiet: true },
  });

  const input = (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={wordOnly ? ".docx" : ACCEPT}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // 选同一个文件再传一次也要触发 change，所以每次都清掉
          event.target.value = "";
          if (!file) return;
          if (!acceptable(file, wordOnly)) {
            toast.error(wordOnly ? "这里要传 Word（.docx）文件：PDF 没法直接按意见改" : "只接受 Word（.docx）或 PDF 文件");
            return;
          }
          upload.mutate({ file });
        }}
      />
      <Dialog
        open={Boolean(question)}
        onOpenChange={(open) => { if (!open && !upload.isPending) setQuestion(null); }}
        title={question?.message ?? ""}
        description={question?.hint}
      >
        <div className="flex flex-wrap justify-end gap-2" data-testid="upload-role-question">
          <Button variant="outline" disabled={upload.isPending} onClick={() => setQuestion(null)}>
            先不传
          </Button>
          {question?.canUseAsForm && (
            <Button variant="outline" loading={upload.isPending && upload.variables?.role === "sample"} disabled={upload.isPending}
              onClick={() => question && upload.mutate({ file: question.file, role: "sample" })}>
              {upload.isPending && upload.variables?.role === "sample" ? uploadBusyLabel(progress) : "是上一届的样例，当学校表格用"}
            </Button>
          )}
          <Button loading={upload.isPending && upload.variables?.role === "own"} disabled={upload.isPending} onClick={() => question && upload.mutate({ file: question.file, role: "own" })}>
            {upload.isPending && upload.variables?.role === "own" ? uploadBusyLabel(progress) : "是我自己的"}
          </Button>
        </div>
      </Dialog>
    </>
  );

  // 从「⋯」菜单里触发的上传（换一份、上传自己改好的版本）：菜单一点就收起来了，进度条摆在 bar 里，由页面放到看得见的地方
  const bar = progress.active ? <UploadProgress upload={progress} className="rounded-xl bg-muted/40 px-4 py-3" /> : null;
  return { input, bar, progress, choose: () => inputRef.current?.click(), pending: upload.isPending };
}

/** 上传按钮。点了直接弹文件选择框，选完就传，成功后刷新单元。appearance="link" 是一行小字链接。 */
export function UploadStageButton({
  projectId,
  kind,
  stageName,
  children,
  variant = "outline",
  size = "sm",
  appearance = "button",
  className,
  onDone,
}: {
  projectId: string;
  kind: string;
  stageName: string;
  children?: React.ReactNode;
  variant?: "default" | "outline" | "secondary" | "ghost";
  size?: "sm" | "default";
  appearance?: "button" | "link";
  className?: string;
  onDone?: (project: Project) => void;
}) {
  const uploader = useStageUploader({ projectId, kind, stageName, onDone });
  // 传着的时候按钮上写真实进度（已上传 42% → 正在读文件…），旁边能取消
  const label = uploader.pending ? uploadBusyLabel(uploader.progress) : children ?? `上传${stageName}`;
  const cancel = uploader.progress.active && uploader.progress.ratio !== 1 && (
    <TextButton tone="danger" onClick={uploader.progress.cancel}>
      取消
    </TextButton>
  );

  return (
    <>
      {uploader.input}
      {appearance === "link" ? (
        <TextButton loading={uploader.pending} onClick={uploader.choose} className={className}>
          {label}
        </TextButton>
      ) : (
        <Button type="button" size={size} variant={variant} loading={uploader.pending} onClick={uploader.choose} className={className}>
          <Upload className="size-4" />
          {label}
        </Button>
      )}
      {cancel}
    </>
  );
}

/** 已上传的那一环：文件卡（来自哪个文件、多少字）+ 下载原件；换一份、撤销上传进卡片的「⋯」。
 *
 *  返回四样给环节卡片摆：card 放正文里，download 是主按钮（放进卡片的主按钮位），
 *  menuItems 并进卡片右上角的「⋯」，extras 是隐藏的文件框和撤销确认框。 */
export function useUploadedFile({
  projectId,
  kind,
  stageName,
  item,
  primary = true,
}: {
  projectId: string;
  kind: string;
  stageName: string;
  item: Deliverable | undefined;
  /** 下载原件是不是这张卡上唯一的实心主按钮（改稿面板开着时让位） */
  primary?: boolean;
}) {
  const client = useQueryClient();
  const payload = (item?.payload ?? {}) as UploadPayload;
  const [confirming, setConfirming] = useState(false);
  const downloads = useDownload();
  const downloading = downloads.busy("original");
  const replace = useStageUploader({ projectId, kind, stageName });

  const withdraw = useMutation({
    mutationFn: () => api.del<Project>(`/projects/${projectId}/stages/${kind}/upload`),
    onSuccess: (project) => {
      setConfirming(false);
      client.setQueryData(["project", projectId], project);
      client.invalidateQueries({ queryKey: ["project", projectId] });
      client.invalidateQueries({ queryKey: ["projects"] });
      toast.success(`已撤销${stageName}的上传`, "后面的步骤不再读这一份；之前还有别的版就回到了上一版。");
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("撤销失败", (error as Error).message); },
    meta: { quiet: true },
  });

  const filename = payload.filename || `${stageName}文件`;
  const chars = payload.text_chars ?? 0;

  if (!item) return { card: null, download: null, menuItems: [] as MoreMenuItem[], extras: null };

  const card = (
    <>
      <FileCard
        name={<span className="break-all">{filename}</span>}
        meta={["你上传的", chars > 0 ? `约 ${chars.toLocaleString()} 字` : ""].filter(Boolean).join(" · ")}
      />
      {/* 「⋯」里点了“换一份”：传的进度摆在文件卡下面 */}
      {replace.bar}
    </>
  );
  const download = (
    <Button
      variant={primary ? "default" : "outline"}
      loading={downloading}
      onClick={() => void downloads.run("original", () => downloadStageFile(projectId, kind, filename))}
    >
      <Download className="size-4" />
      下载原件
    </Button>
  );

  const menuItems: MoreMenuItem[] = [
    { key: "replace-upload", label: replace.pending ? uploadBusyLabel(replace.progress) : "换一份", icon: RefreshCw, disabled: replace.pending, onSelect: replace.choose },
    { key: "withdraw-upload", label: "撤销上传", icon: Undo2, destructive: true, onSelect: () => setConfirming(true) },
  ];

  const extras = (
    <>
      {replace.input}
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`撤销${stageName}的上传？`}
        description="撤回这一份上传：之前还有别的版就回到上一版，没有就回到未开始；后面的步骤不再读它，还没下单的初稿大纲会作废。文件在后台保留，需要找回可以联系客服。"
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirming(false)} disabled={withdraw.isPending}>
            先不撤
          </Button>
          <Button variant="destructive" onClick={() => withdraw.mutate()} loading={withdraw.isPending}>
            撤销
          </Button>
        </div>
      </Dialog>
    </>
  );

  return { card, download, menuItems, extras };
}
