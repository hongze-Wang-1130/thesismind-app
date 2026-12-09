import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Check, FileImage, FileText, FileType2, Plus, ScanLine, Upload, X } from "lucide-react";

import { api, userCancelled } from "@/lib/api";
import { BUSY } from "@/lib/busyCopy";
import { TONE_CHIP, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ActionBar } from "@/components/ui/surface";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { UploadStageButton, isUploadable } from "@/features/project/StageUpload";
import { UploadProgress } from "@/components/ui/upload-progress";
import { useUploadProgress } from "@/lib/useUpload";
import type { Stage } from "@/types";
import { isThesisLine, revisionApi, stagger } from "./shared";
import type { Round, Transcript } from "./types";

/** 修改面板第一步：收意见。
 *
 *  打字框 + 一块识别区：Word / PDF / 截图可以拖进来、粘贴进来或点选。截图一落下就单独走
 *  /feedback/transcribe，识别出的老师原话逐条摆出来给学生改、删、补，点"原话没问题"才算核对过；
 *  核对过的原话作为 transcripts 和文件一起提交，后端就不再重抄一遍、也不会把认错的字当成老师说的。 */

const ACCEPT = ".docx,.pdf,.png,.jpg,.jpeg,.webp,.gif";
const IMAGE_EXT = [".png", ".jpg", ".jpeg", ".webp", ".gif"];
const MAX_BYTES = 25 * 1024 * 1024;

type Dropped = {
  key: string;
  file: File;
  kind: "image" | "docx" | "pdf";
  preview: string;
  transcribing: boolean;
  /** 抄录结果：状态、说明、原话（学生可改） */
  status: string;
  message: string;
  lines: string[];
  confirmed: boolean;
};

function extOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot).toLowerCase() : "";
}

function kindOf(file: File): Dropped["kind"] | null {
  const ext = extOf(file.name);
  if (ext === ".docx") return "docx";
  if (ext === ".pdf") return "pdf";
  if (IMAGE_EXT.includes(ext) || file.type.startsWith("image/")) return "image";
  return null;
}

function sizeLabel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

let pasteCounter = 0;

/** 同名文件（粘贴的截图都叫 image.png）改成不重名：后端按文件名把核对过的原话对回那张图 */
function uniqueFile(file: File, taken: Set<string>): File {
  let name = file.name && file.name !== "image.png" ? file.name : `截图-${++pasteCounter}${extOf(file.name) || ".png"}`;
  if (taken.has(name)) {
    const ext = extOf(name);
    const stem = ext ? name.slice(0, -ext.length) : name;
    let n = 2;
    while (taken.has(`${stem}-${n}${ext}`)) n += 1;
    name = `${stem}-${n}${ext}`;
  }
  return name === file.name ? file : new File([file], name, { type: file.type || "image/png" });
}

export function FeedbackComposer({
  projectId,
  stage,
  baseLabel,
  onSubmitted,
  initialText,
  allowUpload = true,
  extra,
}: {
  projectId: string;
  stage: Stage;
  /** "初稿" / "第 2 版"：这一轮基于哪一版改 */
  baseLabel: string;
  onSubmitted: (round: Round) => void;
  /** 从确认清单「上一步」回来：上一次交的那段文字先填好，改改再交 */
  initialText?: string;
  /** 「上传我自己改好的版本」：还有一轮清单没确认时服务端不收，回来改意见时不摆 */
  allowUpload?: boolean;
  /** 主按钮后面再加的文字动作（「回到确认清单」） */
  extra?: React.ReactNode;
}) {
  const [text, setText] = useState(initialText ?? "");
  const [dropped, setDropped] = useState<Dropped[]>([]);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const previews = useRef<string[]>([]);
  const endpoints = revisionApi(projectId, stage.kind);
  // 学生自己改好的也能直接传成下一版：初稿线传成修改稿，任务书 / 开题传成这一环的新一版（答辩稿、PPT 不收上传）
  const uploadKind = isThesisLine(stage.kind) ? "revision" : isUploadable(stage.kind) ? stage.kind : "";

  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const patch = (key: string, change: Partial<Dropped>) =>
    setDropped((list) => list.map((item) => (item.key === key ? { ...item, ...change } : item)));

  const transcribe = async (item: Dropped) => {
    patch(item.key, { transcribing: true, status: "", message: "" });
    try {
      const form = new FormData();
      form.append("files", item.file, item.file.name);
      const reply = await api.upload<{ transcripts: Transcript[] }>(endpoints.transcribe, form);
      const result = reply.transcripts?.[0];
      patch(item.key, {
        transcribing: false,
        status: result?.status ?? "failed",
        message: result?.message ?? "",
        lines: (result?.lines ?? []).map((line) => line.text),
        confirmed: false,
      });
    } catch (error) {
      patch(item.key, { transcribing: false, status: "failed", message: (error as Error).message || "没能读出这张图，请打字补充" });
    }
  };

  const addFiles = (files: File[]) => {
    const taken = new Set(dropped.map((item) => item.file.name));
    const added: Dropped[] = [];
    for (const raw of files) {
      const kind = kindOf(raw);
      if (!kind) {
        toast.error(`不支持的文件：${raw.name}`, "可以传 Word（.docx）、PDF 或图片");
        continue;
      }
      if (raw.size > MAX_BYTES) {
        toast.error(`${raw.name} 超过 25 MB`);
        continue;
      }
      const file = uniqueFile(raw, taken);
      taken.add(file.name);
      const preview = kind === "image" ? URL.createObjectURL(file) : "";
      if (preview) previews.current.push(preview);
      added.push({ key: `${file.name}-${Date.now()}-${added.length}`, file, kind, preview, transcribing: kind === "image",
        status: "", message: "", lines: [], confirmed: false });
    }
    if (!added.length) return;
    setDropped((list) => [...list, ...added]);
    added.filter((item) => item.kind === "image").forEach((item) => void transcribe(item));
  };

  const remove = (key: string) => {
    setDropped((list) => {
      const gone = list.find((item) => item.key === key);
      if (gone?.preview) URL.revokeObjectURL(gone.preview);
      return list.filter((item) => item.key !== key);
    });
  };

  const images = dropped.filter((item) => item.kind === "image");
  const busyImages = images.filter((item) => item.transcribing).length;
  const emptyImages = images.filter((item) => !item.transcribing && item.lines.every((line) => !line.trim()));
  const unconfirmed = images.filter((item) => !item.transcribing && !item.confirmed && item.lines.some((line) => line.trim()));

  // 带着文件提交时的上传进度（2026-12 等待反馈补齐）：截图、Word 加起来可能几十 MB
  const progress = useUploadProgress();
  const submit = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append("text", text.trim());
      dropped.forEach((item) => form.append("files", item.file, item.file.name));
      const transcripts = images
        .filter((item) => item.confirmed)
        .map((item) => ({ filename: item.file.name, lines: item.lines.map((line) => line.trim()).filter(Boolean) }))
        .filter((item) => item.lines.length);
      if (transcripts.length) form.append("transcripts", JSON.stringify(transcripts));
      if (!dropped.length) return api.upload<{ round: Round }>(endpoints.feedback, form);
      const label = dropped.length === 1 ? dropped[0].file.name : `${dropped[0].file.name} 等 ${dropped.length} 个文件`;
      return progress.track(label, (options) => api.upload<{ round: Round }>(endpoints.feedback, form, options));
    },
    onSuccess: (reply) => {
      setText("");
      dropped.forEach((item) => item.preview && URL.revokeObjectURL(item.preview));
      setDropped([]);
      onSubmitted(reply.round);
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("意见没有提交成功", (error as Error).message); },
    meta: { quiet: true },
  });

  const nothing = !text.trim() && dropped.length === 0;
  const blocked = busyImages > 0 || unconfirmed.length > 0 || emptyImages.length > 0;
  const hint = busyImages
    ? `正在认截图里的字（${busyImages} 张）…`
    : emptyImages.length
      ? "有截图没认出意见：打字补上原话，或者移除这张图"
      : unconfirmed.length
        ? `先核对截图里认出的原话（还有 ${unconfirmed.length} 张），点“原话没问题”`
        : "";

  return (
    <div
      className="space-y-3"
      onPaste={(event) => {
        const files = Array.from(event.clipboardData?.files ?? []);
        if (!files.length) return;
        event.preventDefault();
        addFiles(files);
      }}
    >
      <Textarea
        rows={3}
        value={text}
        disabled={submit.isPending}
        placeholder={`老师怎么说的？打字，或者把聊天记录粘贴进来（这一轮在${baseLabel}上改）`}
        onChange={(event) => setText(event.target.value)}
      />

      {/* 识别区：拖进来、粘贴进来、点选都行 */}
      <div
        role="button"
        tabIndex={0}
        aria-label="添加老师返回的 Word、PDF 或截图"
        onClick={() => input.current?.click()}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            input.current?.click();
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (!dragging) setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          addFiles(Array.from(event.dataTransfer?.files ?? []));
        }}
        data-testid="feedback-dropzone"
        title="也可以 Ctrl+V 粘贴截图，或点这里选文件"
        className={cn(
          "flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-3 text-center text-body-sm transition-all duration-200",
          "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none",
          dragging ? "scale-[1.01] border-foreground/50 bg-secondary shadow-sm" : "text-muted-foreground hover:border-foreground/30 hover:bg-secondary/40",
        )}
      >
        <Upload className={cn("size-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none", dragging && "-translate-y-0.5")} />
        <span className={cn(dragging && "text-foreground")}>
          {dragging ? "松手，放进来识别" : "拖入、粘贴或点此添加：老师批注过的 Word / PDF、聊天截图"}
        </span>
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => {
            addFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </div>

      {dropped.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2" aria-label="识别区里的文件">
          {dropped.map((item) => (
            <DroppedCard
              key={item.key}
              item={item}
              scanning={item.transcribing || (submit.isPending && item.kind !== "image")}
              disabled={submit.isPending}
              onRemove={() => remove(item.key)}
              onRetry={() => void transcribe(item)}
              onLines={(lines) => patch(item.key, { lines })}
              onConfirm={(confirmed) => patch(item.key, { confirmed })}
            />
          ))}
        </ul>
      )}

      {/* 文件还在往上传：文件名 · 已上传 x% · 取消；传完了由下面那句“正在读批注……”接着说 */}
      {progress.active && progress.ratio !== 1 && <UploadProgress upload={progress} className="rounded-xl bg-muted/40 px-4 py-3" />}
      <ActionBar
        primary={
          <Button loading={submit.isPending} disabled={nothing || blocked} onClick={() => submit.mutate()}>
            <ScanLine className="size-3.5" />
            识别成修改清单
          </Button>
        }
      >
        {extra}
        {uploadKind && allowUpload && (
          <UploadStageButton projectId={projectId} kind={uploadKind} stageName={uploadKind === "revision" ? "修改稿" : stage.name} appearance="link">
            上传我自己改好的版本
          </UploadStageButton>
        )}
        {(hint || submit.isPending) && (
          <span className={cn("text-body-sm", submit.isPending ? "text-muted-foreground" : "text-warning")} aria-live="polite">
            {submit.isPending
              ? dropped.some((item) => item.kind !== "image")
                ? "正在读批注、修订、标黄加粗和正文里写的意见，再整理成清单…"
                : "正在整理成修改清单…"
              : hint}
          </span>
        )}
      </ActionBar>
    </div>
  );
}

/** 文件类型色：截图紫、PDF 红、Word 蓝（lib/tones.ts） */
const KIND_TONE: Partial<Record<Dropped["kind"], Tone>> = { image: "purple", pdf: "red" };

function FileGlyph({ kind }: { kind: Dropped["kind"] }) {
  const Icon = kind === "image" ? FileImage : kind === "pdf" ? FileType2 : FileText;
  return <Icon className="size-5" />;
}

/** 识别区里的一份文件：落下动画、识别中的扫描线；截图带原话核对 */
function DroppedCard({
  item,
  scanning,
  disabled,
  onRemove,
  onRetry,
  onLines,
  onConfirm,
}: {
  item: Dropped;
  scanning: boolean;
  disabled: boolean;
  onRemove: () => void;
  onRetry: () => void;
  onLines: (lines: string[]) => void;
  onConfirm: (confirmed: boolean) => void;
}) {
  const image = item.kind === "image";
  const failed = image && !item.transcribing && ["failed", "unsupported", "too_large", "empty"].includes(item.status);
  return (
    <li className={cn("rv-drop relative overflow-hidden rounded-xl border bg-card p-3", image && "sm:col-span-2")} data-testid="dropped-file">
      {/* 扫描线：识别中从上往下反复扫 */}
      {scanning && (
        <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <span className="rv-scan absolute inset-x-0 top-0 h-1/3 bg-gradient-to-b from-transparent via-link/20 to-transparent" />
          <span className="rv-scan absolute inset-x-0 top-0 h-px bg-link/60 [animation-delay:0.02s]" />
        </span>
      )}
      <div className="relative flex items-start gap-3">
        {item.preview ? (
          <img src={item.preview} alt="" className="size-12 shrink-0 rounded-lg border object-cover" />
        ) : (
          <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-lg", TONE_CHIP[KIND_TONE[item.kind] ?? "blue"])}>
            <FileGlyph kind={item.kind} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={item.file.name}>{item.file.name}</p>
          <p className="text-xs text-muted-foreground">
            {sizeLabel(item.file.size)}
            {" · "}
            {image
              ? item.transcribing
                ? "正在认图里的字…"
                : item.confirmed
                  ? "原话已核对"
                  : item.message || "请核对原话"
              : scanning
                ? BUSY.recognizing
                : item.kind === "docx"
                  ? "提交后读批注、修订、标记"
                  : "提交后读批注和标注"}
          </p>
        </div>
        <button
          type="button"
          aria-label={`移除 ${item.file.name}`}
          disabled={disabled}
          onClick={onRemove}
          className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
        >
          <X className="size-4" />
        </button>
      </div>

      {image && !item.transcribing && (
        <div className="relative mt-3 space-y-2 border-t pt-3">
          {failed && (
            <p className="flex flex-wrap items-center gap-2 text-xs text-warning">
              {item.message || "没认出来"}
              {item.status === "failed" && (
                <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={onRetry}>
                  再认一次
                </button>
              )}
            </p>
          )}
          {item.lines.length > 0 && (
            <p className="text-xs text-muted-foreground">从截图里认出的老师原话（认错了直接改，不是意见的删掉）：</p>
          )}
          <ol className="space-y-1.5">
            {item.lines.map((line, index) => (
              <li key={index} className="rv-fly flex items-center gap-2" style={stagger(index)}>
                <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                <Input
                  value={line}
                  disabled={disabled || item.confirmed}
                  aria-label={`第 ${index + 1} 条原话`}
                  onChange={(event) => onLines(item.lines.map((value, i) => (i === index ? event.target.value : value)))}
                />
                <button
                  type="button"
                  aria-label={`删掉第 ${index + 1} 条`}
                  disabled={disabled || item.confirmed}
                  onClick={() => onLines(item.lines.filter((_, i) => i !== index))}
                  className="rounded-full p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap items-center gap-2">
            {!item.confirmed && (
              <Button size="sm" variant="ghost" disabled={disabled} onClick={() => onLines([...item.lines, ""])}>
                <Plus className="size-3.5" />
                {item.lines.length ? "补一条" : "我来打字补上"}
              </Button>
            )}
            {item.lines.some((line) => line.trim()) &&
              (item.confirmed ? (
                <Button size="sm" variant="ghost" disabled={disabled} onClick={() => onConfirm(false)}>
                  <Check className="size-3.5 text-success" />
                  已核对 · 再改改
                </Button>
              ) : (
                <Button size="sm" variant="outline" disabled={disabled} onClick={() => onConfirm(true)}>
                  <Check className="size-3.5" />
                  原话没问题
                </Button>
              ))}
          </div>
        </div>
      )}
    </li>
  );
}
