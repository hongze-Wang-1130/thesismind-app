import { Upload } from "lucide-react";
import { useRef, useState } from "react";

import { Spinner } from "@/components/ui/spinner";
import { ActionError } from "@/components/ui/action-feedback";
import { UploadProgress } from "@/components/ui/upload-progress";
import type { UploadState } from "@/lib/useUpload";
import { cn } from "@/lib/utils";

/** 选文件的那一块：虚线圆角框，一枚上传图标 + 一句“选择什么文件” + 一行很淡的格式说明；点一下选文件，也能把文件拖进来。
 *
 *  2026-10-14 收拢（用户：“全系统前端检查这种不协调的地方都统一改了”）：统计分析、问卷分析以前直接摆浏览器原生的
 *  「选择文件 未选择文件」，没有样式；答辩稿、段落改写、文献格式统一各写了一份虚线框，大小、字号各不一样。现在都用这一个。
 *  busy 时框里换成指示器 + busyLabel，不能再点。
 *
 *  2026-12 等待反馈补齐（审计 P0-1）：传了 upload（lib/useUpload.ts 的 useUploadProgress）时，传的过程中框里换成
 *  “文件名 · 已上传 x% · 取消”+ 进度条，字节传完换成 busyLabel（“已上传，正在识别…”）；传了 error（这次上传 / 识别的错误）
 *  框下面留一行“没有成功：原因 · 重试”，重试就把刚才那个文件再交给 onFiles 一次。 */
export function FileDrop({
  label,
  hint,
  accept,
  multiple = false,
  disabled = false,
  busy = false,
  busyLabel,
  onFiles,
  upload,
  error,
  onRetry,
  className,
}: {
  /** 主说明：“选择数据表（Excel 或 CSV）” */
  label: React.ReactNode;
  /** 很淡的一行：格式、大小上限 */
  hint?: React.ReactNode;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  busy?: boolean;
  /** 忙的时候框里那句（“正在解析…”）；不给就用 label */
  busyLabel?: React.ReactNode;
  onFiles: (files: File[]) => void;
  /** 上传进度（useUploadProgress 的返回值）：给了就在框里画进度条 */
  upload?: UploadState;
  /** 这次上传 / 识别的错误（mutation.error）：框下面留一行，带重试 */
  error?: unknown;
  /** 重试做什么：不给就把刚才那批文件原样再交给 onFiles（一次传几个、前面的已经传上的，由页面给只重传没传上的） */
  onRetry?: () => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const last = useRef<File[]>([]);
  const [over, setOver] = useState(false);
  const off = disabled || busy || Boolean(upload?.active);
  const emit = (files: File[]) => {
    last.current = files;
    onFiles(files);
  };
  if (upload?.active) {
    return (
      <div
        data-slot="file-drop"
        aria-busy
        className={cn("flex w-full flex-col items-center justify-center rounded-xl border border-dashed px-4 py-7", className)}
      >
        <UploadProgress
          upload={upload}
          processingLabel={typeof busyLabel === "string" ? busyLabel : undefined}
          className="max-w-md"
        />
      </div>
    );
  }
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        tabIndex={-1}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) emit(files);
        }}
      />
      <button
        type="button"
        data-slot="file-drop"
        disabled={off}
        aria-busy={busy || undefined}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          if (off) return;
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          if (off) return;
          const files = Array.from(event.dataTransfer.files ?? []);
          if (files.length) emit(multiple ? files : files.slice(0, 1));
        }}
        className={cn(
          "press flex w-full flex-col items-center gap-1.5 rounded-xl border border-dashed px-4 py-7 text-center outline-none transition-colors",
          "hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default disabled:hover:bg-transparent",
          over && "border-foreground/40 bg-muted/50",
          disabled && !busy && "opacity-60",
          className,
        )}
      >
        {busy ? <Spinner size="md" className="text-muted-foreground" /> : <Upload className="size-5 text-muted-foreground" strokeWidth={1.75} />}
        <span className="text-body-lg font-medium leading-6">{busy ? busyLabel ?? label : label}</span>
        {hint && <span className="text-body-sm leading-5 text-muted-foreground">{hint}</span>}
      </button>
      {error != null && !busy && (
        <ActionError
          className="mt-2"
          error={error}
          onRetry={disabled ? undefined : onRetry ?? (last.current.length ? () => onFiles(last.current) : undefined)}
        />
      )}
    </>
  );
}
