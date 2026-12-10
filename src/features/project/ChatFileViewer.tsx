import { useCallback, useState } from "react";
import { Dialog as Base } from "@base-ui/react/dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, ImageUp, Maximize2, Minimize2, PencilLine, X } from "lucide-react";

import { api } from "@/lib/api";
import { downloadFigure } from "@/lib/download";
import { useDownload } from "@/components/ui/use-download";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { MoreMenu } from "@/components/ui/more-menu";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import type { OpenTarget } from "@/features/project/chatOpen";
import { ChartEditor } from "@/features/project/chatViewer/ChartEditor";
import { DrawioEditor } from "@/features/project/chatViewer/DrawioEditor";
import { ImageView } from "@/features/project/chatViewer/ImageView";
import { OfficeView } from "@/features/project/chatViewer/OfficeView";
import { PdfView } from "@/features/project/chatViewer/PdfView";
import { PreviewView } from "@/features/project/chatViewer/PreviewView";
import { TextView } from "@/features/project/chatViewer/TextView";
import { type Described, type DownloadPart, Loading, Notice, messageOf } from "@/features/project/chatViewer/shared";

/** 对话里的文件在线打开的面板（chatOpen.tsx 第一次点“打开”时才加载这一块）。
 *
 *  电脑上从右边滑出一块宽面板（能切全屏），手机上整屏。按后端 unit_chat_open 给的方式打开：
 *  - Word / Excel / PPT：在线 Office 编辑器（可编辑，编辑器里的“保存”或面板上的“保存”都存成新版本）；
 *  - SVG / 结构图：先看大图，“在画布里改”进内嵌画布（框、线、字都是能单独改的图形），存成新版本（.drawio + SVG + PNG）；
 *  - 只有一张图的（文件里的图、没留图源的老图）：按钮是“转成可编辑的图”——先认出框、线、字拆开再进画布，不把一张平图当成能改的；
 *  - 统计图：改数据、标题、坐标轴、配色，同一个渲染器重画，存成新版本；
 *  - PDF：浏览器自带的看法（分页、缩放、能选字）；浏览器显示不了 PDF（多数手机）就逐页图 + 一层能选中复制的文字；
 *  - 图片：大图，滚轮 / 按钮缩放、拖动；
 *  - Markdown / txt / csv / json / 代码：在线看（Markdown 渲染、csv 成表格），txt / md / csv 能改了存新版本。
 *  旧版本都留着：顶上切版本、下载任一版。下载走服务端（导出口径：带图的盖水印或扣一次无水印导出）。
 *  界面上不出现底层编辑器 / 引擎的名字。 */

/** 打开的这一份的状态：哪一版、在不在改、存了新版以后怎么刷新、怎么下载。弹层和工作台右栏共用（双入口第 3 期）。 */
function useViewer(target: OpenTarget) {
  const client = useQueryClient();
  const [version, setVersion] = useState<number | undefined>(target.version);
  const [editing, setEditing] = useState(false);
  const base = `/projects/${target.projectId}/chat/open/${target.source}/${target.id}`;
  const queryKey = ["chat-open", target.projectId, target.source, target.id, version ?? "latest"];
  const described = useQuery({
    queryKey,
    queryFn: () => api.get<Described>(`${base}${version ? `?v=${version}` : ""}`),
    staleTime: 10_000,
  });
  const data = described.data;
  const current = data?.version ?? version ?? 1;

  const saved = useCallback(
    (next: number, stay = false) => {
      toast.success(`已存成第 ${next} 版`, target.source === "stage" ? "已经是这一步的当前版；旧版本都留着。" : "旧版本都留着，可以随时切回去、下载。");
      void client.invalidateQueries({ queryKey: ["chat-open", target.projectId, target.source, target.id] });
      void client.invalidateQueries({ queryKey: ["unit-chat", target.projectId] });
      // 论文各步的文档存了新一版：步骤、版本、右栏的论文页都跟着刷新
      if (target.source === "stage") void client.invalidateQueries({ queryKey: ["project", target.projectId] });
      if (!stay) {
        setEditing(false);
        setVersion(next);
      }
    },
    [client, target.projectId, target.source, target.id],
  );

  // 改过的图换回原处（论文 → 论文的新一版；文件 → 那个文件的新一版）：步骤、成品区、对话、版本都跟着刷新
  const putBack = useMutation({
    mutationFn: () => api.post<{ target: string; label?: string; version?: number }>(`${base}/put-back`, { v: current }),
    onSuccess: (result) => {
      toast.success(result.target === "thesis" ? "已换回论文" : "已换回原文件",
        result.target === "thesis" ? `存成了${result.label || "新的一版"}，旧版都留着。` : `存成了第 ${result.version} 版，旧版都留着。`);
      for (const key of ["chat-library", "project", "unit-chat", "chat-open", "workbench-doc", "timeline"]) {
        void client.invalidateQueries({ queryKey: [key, target.projectId] });
      }
    },
    onError: (error) => toast.error("没换回去", messageOf(error, "稍后再试")),
    meta: { quiet: true },
  });

  const downloads = useDownload();
  const download = (part?: DownloadPart) => {
    if (!data) return;
    const path =
      data.raw && !part
        ? `${data.raw}?download=1` // 原样给回的那一份（自己传的原件、论文里现在那张图）：原样拿回，不盖水印
        : target.source === "stage" && data.stage?.download
          ? data.stage.download
          : `${base}/file?v=${current}${part ? `&part=${encodeURIComponent(part.part)}` : ""}&download=1`;
    const ext = part ? `.${part.part}` : data.ext;
    const stem = data.name.endsWith(data.ext) ? data.name.slice(0, -data.ext.length) : data.name;
    // 按钮转圈、防重复点、下完提示文件名（components/ui/use-download.ts）
    void downloads.run("file", () => downloadFigure(path, `${stem}${ext}`));
  };
  const pick = (value: string) => {
    setEditing(false);
    setVersion(Number(value));
  };
  const versionOptions = (data?.versions ?? []).map((row) => ({ value: String(row.v), label: row.label }));
  const editLabel =
    data?.edit === "drawio" ? (data.canvas === "image" ? "转成可编辑的图" : "在画布里改")
      : data?.edit === "chart" ? "改数据" : data?.edit === "text" ? "修改" : "";
  const subtitle = data
    ? target.source === "stage"
      ? "在线改完自动存成这一步的新一版，旧版本不动"
      : data.putBack && !data.putBack.ready && data.putBack.reason
        ? data.putBack.reason // 换不回去的时候只说一句为什么
        : data.versions.length > 1 ? `共 ${data.versions.length} 个版本 · 改过的都存成新版本，旧版本不动`
          : data.edit || data.viewer === "office" ? "改过会存成新版本，原件不动" : "在线查看"
    : " ";
  return { base, described, data, current, editing, setEditing, saved, putBack, downloads, download, pick, versionOptions, editLabel, subtitle };
}

type ViewerState = ReturnType<typeof useViewer>;

/** 顶上一排的动作：切版本、改、下载（弹层和右栏一样）。 */
function ViewerActions({ viewer }: { viewer: ViewerState }) {
  const { data, versionOptions, current, editLabel, editing } = viewer;
  return (
    <>
      {versionOptions.length > 1 && (
        <Select size="sm" value={String(current)} onValueChange={viewer.pick} options={versionOptions}
                className="w-auto min-w-[8.5rem] max-sm:hidden" />
      )}
      {data && editLabel && !editing && (
        <Button size="sm" variant="outline" onClick={() => viewer.setEditing(true)}>
          <PencilLine />
          <span className="max-sm:hidden">{editLabel}</span>
        </Button>
      )}
      {data?.putBack && !editing && (
        <Button size="sm" variant="outline" disabled={!data.putBack.ready} loading={viewer.putBack.isPending}
                title={data.putBack.ready ? undefined : data.putBack.reason} onClick={() => viewer.putBack.mutate()}
                data-testid="chat-open-put-back">
          <ImageUp />
          <span className="max-sm:hidden">{data.putBack.label}</span>
        </Button>
      )}
      {data && (
        <MoreMenu
          label="下载"
          items={
            data.downloads.length > 0
              ? data.downloads.map((part) => ({ key: part.part, label: part.label, icon: Download, onSelect: () => viewer.download(part),
                                                 hint: part.source ? "需无水印导出" : undefined }))
              : [{ key: "file", label: "下载", icon: Download, onSelect: () => viewer.download() }]
          }
        >
          {/* 下载中：菜单按钮上的图标换成活动指示器（菜单点完就收起来了，得在这里看得出“在下”） */}
          {viewer.downloads.busy("file") ? <Spinner size="sm" /> : <Download className="size-4" />}
        </MoreMenu>
      )}
    </>
  );
}

/** 手机上切版本放在顶栏下面一行 + 查看 / 编辑区本身。 */
function ViewerContent({ viewer }: { viewer: ViewerState }) {
  const { described, data, versionOptions, current } = viewer;
  return (
    <>
      {versionOptions.length > 1 && (
        <div className="border-b border-border/60 px-3 py-2 sm:hidden">
          <Select size="sm" value={String(current)} onValueChange={viewer.pick} options={versionOptions} className="w-full" />
        </div>
      )}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {described.isLoading ? (
          <Loading label="正在打开" />
        ) : described.isError || !data ? (
          <Notice title="打不开这个文件" detail={messageOf(described.error, "稍后再试，或者先下载到本机。")} />
        ) : (
          <Body
            key={`${data.version}:${viewer.editing ? "edit" : "view"}`}
            data={data}
            base={viewer.base}
            editing={viewer.editing}
            onCancel={() => viewer.setEditing(false)}
            onSaved={viewer.saved}
            onDownload={() => viewer.download()}
          />
        )}
      </div>
    </>
  );
}

/** 工作台右栏里打开（不弹层，双入口第 3 期）：一行标题 + 动作，下面是同一个查看 / 编辑区。leading 是标题左边的东西（“← 返回”）。 */
export function ChatFilePane({ target, leading, trailing }: { target: OpenTarget; leading?: React.ReactNode; trailing?: React.ReactNode }) {
  const viewer = useViewer(target);
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="chat-file-pane">
      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2 sm:px-4">
        {leading}
        <div className="min-w-0 flex-1">
          <p className="truncate text-body font-semibold">{viewer.data?.name || target.title || "打开文件"}</p>
          <p className="truncate text-caption text-muted-foreground">{viewer.subtitle}</p>
        </div>
        <ViewerActions viewer={viewer} />
        {trailing}
      </div>
      <ViewerContent viewer={viewer} />
    </div>
  );
}

export function ChatFileViewer({ target, onClose }: { target: OpenTarget; onClose: () => void }) {
  const [fullscreen, setFullscreen] = useState(false);
  const viewer = useViewer(target);

  return (
    <Base.Root open onOpenChange={(open) => !open && onClose()}>
      <Base.Portal>
        <Base.Backdrop className="glass-scrim fixed inset-0 z-40 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Base.Popup
          className={cn(
            "glass-panel fixed z-50 flex flex-col overflow-hidden outline-none",
            "inset-0 rounded-none",
            // 居中弹出（2026-11-28 用户：“能不能不要从右边出来感觉怪怪的”）：轻微放大淡入，不再从右侧滑出
            fullscreen
              ? "sm:inset-3 sm:rounded-3xl"
              : "sm:inset-y-6 sm:left-1/2 sm:right-auto sm:w-[min(1120px,calc(100vw-3rem))] sm:-translate-x-1/2 sm:rounded-3xl",
            "transition-[transform,opacity,scale] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 data-[ending-style]:scale-[0.97] data-[starting-style]:scale-[0.97]",
          )}
        >
          <header className="flex items-center gap-2 border-b border-border/60 px-3 py-2.5 sm:px-4">
            <div className="min-w-0 flex-1">
              <Base.Title className="truncate text-body-lg font-semibold">{viewer.data?.name || target.title || "打开文件"}</Base.Title>
              <Base.Description className="truncate text-caption text-muted-foreground">{viewer.subtitle}</Base.Description>
            </div>
            <ViewerActions viewer={viewer} />
            <button
              type="button"
              onClick={() => setFullscreen((value) => !value)}
              className="hidden size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:flex"
              aria-label={fullscreen ? "退出全屏" : "全屏"}
              title={fullscreen ? "退出全屏" : "全屏"}
            >
              {fullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </button>
            <Base.Close className="flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground" aria-label="关闭">
              <X className="size-4" />
            </Base.Close>
          </header>
          <ViewerContent viewer={viewer} />
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}

function Body({
  data,
  base,
  editing,
  onCancel,
  onSaved,
  onDownload,
}: {
  data: Described;
  base: string;
  editing: boolean;
  onCancel: () => void;
  onSaved: (version: number, stay?: boolean) => void;
  onDownload: () => void;
}) {
  const preview = (lead?: string) => <PreviewView path={`${base}/preview`} version={data.version} lead={lead} onDownload={onDownload} />;
  if (data.viewer === "office") return <OfficeView data={data} base={base} onSaved={onSaved} fallback={preview} />;
  if (editing && data.edit === "drawio") {
    return <DrawioEditor data={data} base={base} rebuild={data.canvas === "image"} onCancel={onCancel} onSaved={onSaved} />;
  }
  if (editing && data.edit === "chart") return <ChartEditor data={data} base={base} onCancel={onCancel} onSaved={onSaved} />;
  if (data.viewer === "image" || data.viewer === "drawio") {
    const path = data.raw || `${base}/file?v=${data.version}&part=${encodeURIComponent(data.preview)}`;
    return <ImageView path={path} alt={data.caption || data.name} />;
  }
  if (data.viewer === "pdf") return <PdfView data={data} base={base} />;
  if (data.viewer === "markdown" || data.viewer === "table" || data.viewer === "text" || data.viewer === "code") {
    return <TextView data={data} base={base} editing={editing && data.edit === "text"} onCancel={onCancel} onSaved={onSaved} />;
  }
  // 其余的（表格、数据文件、压缩包、老版 Word / WPS、看不了的类型）：按预览接口给的画，真看不了也有文件信息 + 下载
  return preview();
}
