import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, ImageIcon } from "lucide-react";

import { LoadError } from "@/components/ui/load-error";
import { Thinking } from "@/components/ui/thinking";
import { TextButton } from "@/components/ui/text-button";
import { useDownload } from "@/components/ui/use-download";
import { canOpen, openChatFile, type OpenSource } from "@/features/project/chatOpen";
import { fileKind, sizeLabel } from "@/features/project/unitChatBlocks";
import { API_BASE, api, readSession } from "@/lib/api";
import { downloadFigure } from "@/lib/download";
import { fileChipClass } from "@/lib/fileIcons";
import { fmtBJMonthDayTime, parseServerTime } from "@/lib/time";
import { cn } from "@/lib/utils";

/** 右栏「图表」「文件」两页（双入口第 3 期）：这篇论文对话里出现过的图和文件（GET /projects/{id}/chat/library）。
 *  点一张图 / 一个文件就在右栏打开（同一个查看器，能改的照样在线改、存新版本）；下载口径和对话里的卡片一样（图的导出盖水印规矩不变）。
 *  「图表」分三组（2026-12-09）：论文里的图（不用先让助手发）、对话里画的、传上来的 Word / PPT / PDF 里的图；
 *  论文里的、文件里的改完能在查看器里“换回论文 / 换回原文件”。 */

export type LibraryFigure = {
  source: OpenSource;
  id: string;
  caption: string;
  kind: string;
  at: string;
  version: number;
  /** 哪一组：论文里的图 / 对话里画的 / 传上来的文件里的图 */
  group?: "thesis" | "chat" | "file";
  /** 卡片上的预览图（最新一版） */
  thumb?: string;
  /** 文件里的图：哪个文件 */
  file?: string;
  fileId?: string;
};
type LibraryFile = { source: OpenSource; id: string; name: string; size: number; at: string; version: number; label?: string; caption?: string };
export type Library = { figures: LibraryFigure[]; files: { mine: LibraryFile[]; assistant: LibraryFile[] } };

/** 对话有新消息就重取（stamp = 对话记录的条数）。 */
export function useLibrary(projectId: string, stamp: number) {
  return useQuery({
    queryKey: ["chat-library", projectId, stamp],
    queryFn: () => api.get<Library>(`/projects/${projectId}/chat/library`),
    placeholderData: (previous) => previous,
    staleTime: 10_000,
  });
}

export function when(at: string): string {
  const time = parseServerTime(at);
  return time ? fmtBJMonthDayTime(time) : "";
}

/** 卡片上的预览图：滚到看得见才取（文件里的图可能几十张），版本变了重取。 */
export function Thumb({ projectId, figure }: { projectId: string; figure: LibraryFigure }) {
  const [url, setUrl] = useState("");
  const [seen, setSeen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const path = figure.thumb
    || `/projects/${projectId}/${figure.source === "thesis" ? "chat/thesis-figures" : "chat/figures"}/${figure.id}`;
  useEffect(() => {
    const node = box.current;
    if (seen || !node) return;
    if (typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setSeen(true);
        observer.disconnect();
      }
    }, { rootMargin: "200px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [seen]);
  useEffect(() => {
    if (!seen) return;
    let alive = true;
    let objectUrl = "";
    const { token } = readSession();
    fetch(`${API_BASE}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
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
  }, [seen, path]);
  return (
    <span ref={box} className="flex h-full w-full items-center justify-center">
      {url ? <img src={url} alt={figure.caption} className="h-full w-full object-contain [animation:fade-in_240ms_ease-out_both]" />
        : <ImageIcon className="size-6 text-neutral-300" strokeWidth={1.5} />}
    </span>
  );
}

/** 按组排：论文里的图、对话里画的、每个文件一组（《文件名》里的图）。老接口没有 group 的，论文原图算论文组、别的算对话组。 */
function groupsOf(figures: LibraryFigure[]): { key: string; title: string; rows: LibraryFigure[] }[] {
  const out: { key: string; title: string; rows: LibraryFigure[] }[] = [];
  const find = (key: string, title: string) => {
    let group = out.find((item) => item.key === key);
    if (!group) {
      group = { key, title, rows: [] };
      out.push(group);
    }
    return group;
  };
  for (const figure of figures) {
    const group = figure.group || (figure.source === "thesis" ? "thesis" : "chat");
    if (group === "thesis") find("thesis", "论文里的图").rows.push(figure);
    else if (group === "file") find(`file:${figure.fileId || figure.file}`, `《${figure.file || "文件"}》里的图`).rows.push(figure);
    else find("chat", "对话里画的").rows.push(figure);
  }
  const order = (key: string) => (key === "thesis" ? 0 : key === "chat" ? 1 : 2);
  return out.sort((a, b) => order(a.key) - order(b.key));
}

export function FiguresTab({ projectId, library }: { projectId: string; library: ReturnType<typeof useLibrary> }) {
  if (library.isLoading) return <div className="p-6"><Thinking size="sm" label="正在整理图表" /></div>;
  if (library.isError && !library.data) return <LoadError compact className="m-6" title="图表没取回来" error={library.error} onRetry={() => void library.refetch()} />;
  const figures = library.data?.figures ?? [];
  if (!figures.length) {
    return <Empty title="还没有图" detail="论文里的图、对话里画的图、传上来的文件里的图都会排在这里。" />;
  }
  return (
    <div className="space-y-4 overflow-y-auto p-3 sm:p-4" data-testid="figures-tab">
      {groupsOf(figures).map((group) => (
        <section key={group.key}>
          <p className="truncate px-1 pb-1.5 text-caption font-medium text-muted-foreground">{group.title}</p>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
            {group.rows.map((figure) => (
              <button
                key={`${figure.source}:${figure.id}`}
                type="button"
                onClick={() => openChatFile({ projectId, source: figure.source, id: figure.id, title: figure.caption })}
                className="press group overflow-hidden rounded-xl border border-border/70 bg-card text-left transition-shadow hover:shadow-sm"
              >
                {/* 预览图自带白底网格：容器也用白底 */}
                <span className="flex aspect-[4/3] items-center justify-center bg-white p-2"><Thumb projectId={projectId} figure={figure} /></span>
                <span className="block border-t border-border/60 px-2.5 py-1.5">
                  <span className="block truncate text-caption font-medium">{figure.caption}</span>
                  <span className="block truncate text-2xs text-muted-foreground">
                    {[figure.version > 1 ? `改到第 ${figure.version} 版` : "", when(figure.at)].filter(Boolean).join(" · ") || " "}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** 列表里的一行文件：图标、名字、一行小字，右边「打开」和下载。 */
export function LibraryRow({ name, title, meta, onOpen, onDownload, testId }: {
  /** 文件名（定图标）；title 不给就显示它 */
  name: string;
  title?: string;
  meta: string;
  onOpen?: () => void;
  onDownload?: () => Promise<unknown>;
  testId?: string;
}) {
  const downloads = useDownload();
  const kind = fileKind(name);
  const Icon = kind.icon;
  return (
    <li className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-muted/60" data-testid={testId}>
      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", fileChipClass(name))}><Icon className="size-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-sm font-medium">{title || name}</span>
        <span className="block truncate text-caption text-muted-foreground">{meta}</span>
      </span>
      {onOpen && <TextButton tone="default" onClick={onOpen}>打开</TextButton>}
      {onDownload && (
        <button type="button" onClick={() => void downloads.run("file", onDownload)} disabled={downloads.busy("file")} title="下载" aria-label={`下载 ${title || name}`}
                className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-60">
          <Download className="size-4" />
        </button>
      )}
    </li>
  );
}

function FileRow({ projectId, file, who }: { projectId: string; file: LibraryFile; who: string }) {
  const path = file.source === "file" ? `/projects/${projectId}/chat/attachments/${file.id}`
    : file.source === "upload" && file.version <= 1
      ? `/projects/${projectId}/chat/uploads/${file.id}?download=1` // 自己传的原件：原样拿回，不盖水印
      : `/projects/${projectId}/chat/open/${file.source}/${file.id}/file?v=${file.version}&download=1`;
  return (
    <LibraryRow
      name={file.name}
      meta={[who, file.label, when(file.at), sizeLabel(file.size), file.version > 1 ? `改到第 ${file.version} 版` : ""].filter(Boolean).join(" · ")}
      onOpen={canOpen(file.name) ? () => openChatFile({ projectId, source: file.source, id: file.id, title: file.name }) : undefined}
      onDownload={() => downloadFigure(path, file.name)}
    />
  );
}

export function FilesTab({ projectId, library, lead, side = "左边" }: {
  projectId: string;
  library: ReturnType<typeof useLibrary>;
  /** 排在最前面的一组（工作台「资料」里各步的成稿）：有它就不显示“还没有文件” */
  lead?: React.ReactNode;
  /** 对话在哪一边（提示语里用） */
  side?: string;
}) {
  if (library.isLoading) return <div className="p-6"><Thinking size="sm" label="正在整理文件" /></div>;
  if (library.isError && !library.data) return <LoadError compact className="m-6" title="文件没取回来" error={library.error} onRetry={() => void library.refetch()} />;
  const mine = library.data?.files.mine ?? [];
  const given = library.data?.files.assistant ?? [];
  if (!mine.length && !given.length && !lead) {
    return <Empty title="还没有文件" detail={`把学校模板、老师批注过的稿子拖到${side}的对话里；助手做的表格、文档也会放在这里。`} />;
  }
  return (
    <div className="space-y-4 overflow-y-auto p-3 sm:p-4" data-testid="files-tab">
      {lead}
      {[{ title: "我传的", rows: mine, who: "我传的" }, { title: "助手给的", rows: given, who: "助手给的" }].map((group) =>
        group.rows.length ? (
          <section key={group.title}>
            <p className="px-2 pb-1 text-caption font-medium text-muted-foreground">{group.title}</p>
            <ul>{group.rows.map((file) => <FileRow key={`${file.source}:${file.id}`} projectId={projectId} file={file} who={group.who} />)}</ul>
          </section>
        ) : null,
      )}
      <p className="px-2 text-caption text-muted-foreground">想再传文件，直接拖到{side}的对话里。</p>
    </div>
  );
}

function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1.5 px-8 text-center">
      <p className="text-body font-medium">{title}</p>
      <p className="max-w-xs text-body-sm leading-6 text-muted-foreground">{detail}</p>
    </div>
  );
}
