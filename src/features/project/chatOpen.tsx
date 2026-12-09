import { Suspense, lazy, useEffect, useState, useSyncExternalStore } from "react";
import { Download, PencilLine } from "lucide-react";

import { API_BASE, api, readSession } from "@/lib/api";
import { downloadFigure } from "@/lib/download";
import { fileChipClass, fileIcon } from "@/lib/fileIcons";
import { cn } from "@/lib/utils";
import { TextButton } from "@/components/ui/text-button";
import { Spinner } from "@/components/ui/spinner";
import { Thinking } from "@/components/ui/thinking";
import { toast } from "@/components/ui/toast";

/** 对话里的文件在线打开（后端 unit_chat_open）：这里只放轻的部分——“打开”的全局开关、改过的版本卡片；
 *  真正的查看 / 编辑面板（在线 Office、画布、统计图编辑、PDF、表格……）在 ChatFileViewer 里，第一次点“打开”才加载。
 *
 *  source：file 助手发的文件 / figure 对话里的图 / thesis 论文里的图（「图表」页列出的能改、能换回论文；对话里发的原图只看）/
 *  upload 学生自己传的文件 / embed 学生传的 Word、PPT、PDF 里的图（能改、能换回那个文件）/
 *  stage 论文各步的文档（id 是哪一步：task_book、proposal……、draft 初稿线；在线改存成这一步的新一版）。
 *
 *  在哪儿打开（双入口第 3 期）：整屏对话页右边有成品区时，“打开”在成品区里（usePaneOpen 挂上了），不弹层；
 *  没有成品区（步骤页里的对话、后台关了成品区）照旧弹层。 */

export type OpenSource = "file" | "figure" | "thesis" | "upload" | "stage" | "embed";
export type OpenTarget = { projectId: string; source: OpenSource; id: string; version?: number; title?: string };

let current: OpenTarget | null = null;
const listeners = new Set<() => void>();

export function openChatFile(target: OpenTarget) {
  current = target;
  listeners.forEach((listener) => listener());
}

export function closeChatFile() {
  current = null;
  listeners.forEach((listener) => listener());
}

/** 现在打开着的那一份（成品区读它）。 */
export function useOpenTarget(projectId: string): OpenTarget | null {
  const target = useSyncExternalStore(subscribe, () => current, () => null);
  return target && target.projectId === projectId ? target : null;
}

// 成品区挂着的时候“打开”交给它（不弹层）：挂上加一、卸下减一
let panes = 0;
const paneListeners = new Set<() => void>();

function subscribePanes(listener: () => void) {
  paneListeners.add(listener);
  return () => {
    paneListeners.delete(listener);
  };
}

/** 成品区挂上：之后对话里点“打开”都在成品区里开。 */
export function usePaneOpen(active: boolean) {
  useEffect(() => {
    if (!active) return;
    panes += 1;
    paneListeners.forEach((listener) => listener());
    return () => {
      panes -= 1;
      paneListeners.forEach((listener) => listener());
    };
  }, [active]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const ChatFileViewer = lazy(async () => ({ default: (await import("@/features/project/ChatFileViewer")).ChatFileViewer }));

/** 放在对话组件里一次：有文件被“打开”时把面板挂出来。 */
export function ChatOpenHost({ projectId }: { projectId: string }) {
  const target = useSyncExternalStore(subscribe, () => current, () => null);
  const inPane = useSyncExternalStore(subscribePanes, () => panes > 0, () => false);
  useEffect(() => () => closeChatFile(), []);
  if (!target || target.projectId !== projectId || inPane) return null;
  return (
    <Suspense fallback={null}>
      <ChatFileViewer key={`${target.source}:${target.id}`} target={target} onClose={closeChatFile} />
    </Suspense>
  );
}

/** 有专门看法的文件类型（在线编辑、分页、大图、表格、代码）。 */
const OPENABLE = /\.(docx?|docm|dotx|odt|rtf|xlsx?|xlsm|ods|pptx?|ppsx?|potx?|pps|pot|odp|pdf|png|jpe?g|webp|gif|bmp|svg|drawio|md|txt|log|csv|tsv|json|py|js|ts|tsx|jsx|html|css|tex|bib|r|m|sql|ya?ml|xml|ini|toml|sh|bat|java|c|cpp|h|go|rs)$/i;

/** 对话里的文件都能点开：没有专门看法的由查看器按预览接口画（表格前若干行、压缩包清单、读出来的文字），
 *  真看不了的也给文件信息 + 下载，不再有点不开的卡片。 */
export function canOpen(name: string): boolean {
  return Boolean((name || "").trim());
}

/** 编辑方式的小字：卡片上让人一眼知道“点开能改”。 */
export function editHint(name: string): string {
  const lower = (name || "").toLowerCase();
  if (/\.(docx?|odt|rtf|xlsx?|ods|pptx?|odp|ppsx?)$/.test(lower)) return "可在线编辑";
  if (/\.(svg|drawio)$/.test(lower)) return "可在画布里改";
  if (/\.(md|txt|csv)$/.test(lower)) return "可在线修改";
  if (OPENABLE.test(lower) || /\.(zip|tar|tgz|gz|sav|dta|wps|ipynb|tsv)$/.test(lower)) return "在线查看";
  return "";
}

/** “你改过的版本”卡片（对话里存版本时补的那一条）：图显示这一版的预览，文件是一张卡片；都能打开、下载。 */
export function EditedVersionBlock({
  projectId,
  file,
}: {
  projectId: string;
  file: { id: string; name: string; size?: number; source?: string; version?: number; image?: boolean };
}) {
  const source = (file.source || "file") as OpenSource;
  const version = file.version || 1;
  const base = `/projects/${projectId}/chat/open/${source}/${file.id}`;
  const [url, setUrl] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!file.image) return;
    let alive = true;
    let objectUrl = "";
    const { token } = readSession();
    fetch(`${API_BASE}${base}/file?v=${version}&part=png`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(String(response.status)))))
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (alive) setUrl(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [base, version, file.image]);
  const open = () => openChatFile({ projectId, source, id: file.id, version, title: file.name });
  const save = () => {
    if (saving) return;
    setSaving(true);
    // 论文各步的文档：下这一版现成的下载接口（交给学校的文件，不走对话文件的导出口）
    const path = source === "stage"
      ? api.get<{ stage?: { download: string } }>(`${base}?v=${version}`).then((reply) => reply.stage?.download || `${base}/file?v=${version}&download=1`)
      : Promise.resolve(`${base}/file?v=${version}&download=1`);
    path.then((url) => downloadFigure(url, file.name))
      .catch((error: Error) => toast.error("下载失败", error.message))
      .finally(() => setSaving(false));
  };
  if (file.image) {
    return (
      <figure className="w-full min-w-[16rem] overflow-hidden rounded-xl border border-border bg-background">
        <button type="button" onClick={open} className="block w-full bg-white" aria-label={`打开 ${file.name}`}>
          {url ? (
            <img src={url} alt={file.name} className="block max-h-[420px] w-full object-contain [animation:fade-in_240ms_ease-out_both]" />
          ) : (
            <span className="flex h-32 items-center justify-center text-caption text-muted-foreground">
              <Thinking size="sm" label="正在取图" />
            </span>
          )}
        </button>
        <figcaption className="flex items-center justify-between gap-2 border-t border-border/60 px-3 py-2 text-caption text-muted-foreground">
          <span className="min-w-0 truncate">{file.name}</span>
          <span className="flex shrink-0 items-center gap-3">
            <TextButton onClick={open}>
              <PencilLine />
              打开
            </TextButton>
            <TextButton loading={saving} onClick={save}>
              <Download />
              下载
            </TextButton>
          </span>
        </figcaption>
      </figure>
    );
  }
  return (
    <FileCard name={file.name} meta={`第 ${version} 版 · 你改过的`} onOpen={open} onDownload={save} downloading={saving} />
  );
}

/** 文件卡片：点卡片打开，右边的下载按钮下载。打不开的类型整张卡片就是下载。 */
export function FileCard({
  name,
  meta,
  onOpen,
  onDownload,
  downloading,
  icon,
  className,
}: {
  name: string;
  meta: string;
  onOpen?: () => void;
  onDownload: () => void;
  downloading?: boolean;
  /** 按文件类型的图标（不给是通用的文件图标） */
  icon?: React.ReactNode;
  className?: string;
}) {
  const openable = Boolean(onOpen) && canOpen(name);
  const FallbackIcon = fileIcon(name);
  const hint = openable ? editHint(name) : "";
  return (
    <div
      className={cn(
        "flex w-full min-w-[16rem] max-w-sm items-center gap-1 rounded-xl border border-border bg-background pr-1.5 text-foreground transition-colors hover:bg-muted/60",
        className,
      )}
    >
      <button
        type="button"
        onClick={openable ? onOpen : onDownload}
        disabled={!openable && downloading}
        className="press flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-left disabled:opacity-70"
        aria-label={openable ? `打开 ${name}` : `下载 ${name}`}
      >
        {/* 文件类型的点缀色（Word 蓝、Excel 绿、PPT 橙、PDF 红、图片紫，lib/fileIcons.ts） */}
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", fileChipClass(name))}>
          {icon ?? <FallbackIcon className="size-4" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body-sm font-medium">{name}</span>
          <span className="block truncate text-caption text-muted-foreground">{[meta, hint].filter(Boolean).join(" · ")}</span>
        </span>
      </button>
      <button
        type="button"
        onClick={onDownload}
        disabled={downloading}
        aria-label={downloading ? `正在下载 ${name}` : `下载 ${name}`}
        title="下载"
        className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-60"
      >
        {/* 只放转圈：这格只有 36px 宽，放“下载中”三个字会被挤成竖排（2026-11-28 用户截图） */}
        {downloading ? <Spinner size="sm" label="下载中" /> : <Download className="size-4" />}
      </button>
    </div>
  );
}
