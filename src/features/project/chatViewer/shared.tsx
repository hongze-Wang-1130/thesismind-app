import { useEffect, useState } from "react";

import { ApiError, requestRaw } from "@/lib/api";
import { Thinking } from "@/components/ui/thinking";
import type { PaletteStyle } from "@/features/draw/PaletteSwatches";

/** 对话文件查看器各个看法共用的类型和小零件（ChatFileViewer 是外壳，每种类型一个文件）。 */

export type Version = { v: number; name: string; ext: string; size: number; at: string; label: string; editor: string };
export type DownloadPart = { part: string; label: string; source: string };
export type ChartSpec = Record<string, unknown> & {
  type?: string;
  title?: string;
  x_label?: string;
  y_label?: string;
  categories?: unknown[];
  series?: Array<Record<string, unknown> & { name?: string; unit?: string; data?: unknown[] }>;
  style_preset?: string;
};
export type Described = {
  source: string;
  id: string;
  name: string;
  ext: string;
  /** preview：没有专门看法的类型，按预览接口给的画（表格前若干行、压缩包清单、读出来的文字、文件信息） */
  viewer: "office" | "pdf" | "image" | "drawio" | "markdown" | "table" | "text" | "code" | "preview" | "download";
  edit: "" | "office" | "drawio" | "chart" | "text";
  /** edit=drawio 时画布里打开是什么：shapes 框、线、字都能单独改；image 只有一整张图（先“转成可编辑的图”） */
  canvas?: "shapes" | "image";
  version: number;
  latest: number;
  caption: string;
  versions: Version[];
  downloads: DownloadPart[];
  preview: string;
  office: { available: boolean } | null;
  /** 论文各步的文档（source=stage）：这一版现成的下载接口、是不是当前版 */
  stage?: { download: string; current: boolean };
  chart?: { spec: ChartSpec; stat: boolean; styles: PaletteStyle[] };
  /** 原样给回的那一份（客户自己传的原件、论文里 / 文件里现在那张图）：看和下载都走这个地址（不垫网格、不盖水印） */
  raw?: string;
  /** 论文里的图 / 文件里的图：改过的这一版换回原处。ready=false 时按钮灰着，reason 是一句为什么 */
  putBack?: { label: string; target: "thesis" | "file"; ready: boolean; reason: string } | null;
};

export function messageOf(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message || fallback;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

/** 带令牌取一个文件成 blob 地址（面板关了就释放）。 */
export function useBlobUrl(path: string | null, init?: RequestInit) {
  const [state, setState] = useState<{ url: string; failed: string }>({ url: "", failed: "" });
  const body = init?.body;
  useEffect(() => {
    if (!path) return;
    let alive = true;
    let objectUrl = "";
    setState({ url: "", failed: "" });
    requestRaw(path, init)
      .then((response) => response.blob())
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (alive) setState({ url: objectUrl, failed: "" });
      })
      .catch((error) => alive && setState({ url: "", failed: messageOf(error, "没取回来，稍后再试") }));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只按地址和请求体重取
  }, [path, body]);
  return state;
}

export function Loading({ label }: { label: string }) {
  return (
    <div className="flex h-full min-h-48 items-center justify-center text-sm text-muted-foreground">
      <Thinking size="sm" label={label} />
    </div>
  );
}

export function Notice({ title, detail, action }: { title: string; detail?: string; action?: React.ReactNode }) {
  return (
    <div className="flex h-full min-h-48 flex-col items-center justify-center gap-2 px-6 text-center">
      <p className="text-sm font-medium">{title}</p>
      {detail && <p className="max-w-md text-body-sm leading-6 text-muted-foreground">{detail}</p>}
      {action}
    </div>
  );
}

export function ZoomButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick}
            className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground">
      {children}
    </button>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-caption text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
