import { FileUp } from "lucide-react";

import { ProgressBar } from "@/components/ui/progress-bar";
import { Spinner } from "@/components/ui/spinner";
import { TextButton } from "@/components/ui/text-button";
import { BUSY } from "@/lib/busyCopy";
import type { UploadState } from "@/lib/useUpload";
import { cn } from "@/lib/utils";

/** 上传中的那一块（2026-12 等待反馈补齐，审计 P0-1 / 规范 §2.4 “上传”一档）：文件名 + 真实百分比（按字节算）+ 进度条 + 取消。
 *  字节传完了（ratio = 1）换成“已上传，正在 X…”、进度条走不定态、不能再取消——服务端在读文件 / 识别，这一段没有真实进度，不编。
 *  FileDrop 传了 upload 时框里就是这一块；不用 FileDrop 的上传（论文步骤里的上传、导师意见、模板、学校表单）直接摆它。 */
export function UploadProgress({
  upload,
  processingLabel = "已上传，正在读文件…",
  className,
}: {
  upload: Pick<UploadState, "active" | "ratio" | "fileName" | "cancel">;
  /** 字节传完、服务端在处理时那句 */
  processingLabel?: string;
  className?: string;
}) {
  if (!upload.active) return null;
  const sent = upload.ratio === 1;
  const percent = upload.ratio === null ? null : Math.round(upload.ratio * 100);
  return (
    <div data-slot="upload-progress" className={cn("w-full text-left", className)}>
      <div className="flex items-center gap-2 text-body-sm leading-5">
        {sent ? <Spinner size="sm" className="shrink-0 text-muted-foreground" /> : <FileUp className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />}
        <span className="min-w-0 flex-1 truncate font-medium" title={upload.fileName}>
          {upload.fileName || "文件"}
        </span>
        <span role="status" className="shrink-0 tabular-nums text-muted-foreground">
          {sent ? processingLabel : !percent ? BUSY.uploading : `已上传 ${percent}%`}
        </span>
        {!sent && (
          <TextButton tone="danger" onClick={upload.cancel}>
            取消
          </TextButton>
        )}
      </div>
      <ProgressBar
        className="mt-2"
        size="sm"
        label={`上传 ${upload.fileName || "文件"}`}
        value={sent ? null : percent}
        indeterminate={sent || undefined}
      />
    </div>
  );
}
