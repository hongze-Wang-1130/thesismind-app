import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Folder } from "lucide-react";

import { api } from "@/lib/api";
import { fileChipClass, fileIcon } from "@/lib/fileIcons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FileGlyph } from "@/components/ui/icon-chip";
import { Loading, Notice, messageOf } from "@/features/project/chatViewer/shared";

/** 没有专门看法的文件在线看什么（后端 chat_file_preview 给结构化的内容，这里只管画）：
 *  表格 / 数据文件看每张表的前若干行，压缩包看里面的清单，老版 Word / WPS / PPT 看读出来的文字，
 *  真看不了的（CAJ、rar……）给文件信息 + 下载——不白屏、不报错。
 *  内容一律当文字画（不拼 HTML），文件名和内容里的尖括号不会变成标签。 */

type Sheet = { name: string; columns: string[]; rows: string[][]; total_rows: number };
type Entry = { name: string; size: number; dir: boolean };
export type Preview = {
  name: string;
  size: number;
  label: string;
  family: string;
  kind: "table" | "archive" | "text" | "info";
  note?: string;
  sheets?: Sheet[];
  entries?: Entry[];
  total?: number;
  unpacked?: number;
  text?: string;
  truncated?: boolean;
};

export function sizeText(bytes: number): string {
  if (!(bytes > 0)) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function PreviewView({ path, version, lead, onDownload }: {
  /** 预览接口的地址（客户：…/chat/open/<来源>/<id>/preview；后台另有一条） */
  path: string;
  version?: number;
  /** 顶上先说的一句（在线编辑用不了时：“这里先看内容”） */
  lead?: string;
  onDownload?: () => void;
}) {
  const preview = useQuery({
    queryKey: ["chat-open-preview", path, version ?? "latest"],
    queryFn: () => api.get<Preview>(`${path}${version ? `?v=${version}` : ""}`),
    staleTime: 60_000,
  });
  if (preview.isLoading) return <Loading label="正在打开" />;
  if (preview.isError || !preview.data) {
    return (
      <Notice title="在线看不了" detail={messageOf(preview.error, "可以先下载到本机看。")}
              action={onDownload && <DownloadButton onClick={onDownload} />} />
    );
  }
  return <PreviewBody data={preview.data} lead={lead} onDownload={onDownload} />;
}

function DownloadButton({ onClick }: { onClick: () => void }) {
  return (
    <Button size="sm" className="mt-2" onClick={onClick}>
      <Download />
      下载
    </Button>
  );
}

/** 画一份预览（客户的查看器和后台看对话共用）。 */
export function PreviewBody({ data, lead, onDownload }: { data: Preview; lead?: string; onDownload?: () => void }) {
  const note = [lead, data.note].filter(Boolean).join(" · ");
  if (data.kind === "info") return <InfoCard data={data} note={note} onDownload={onDownload} />;
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="chat-file-preview" data-kind={data.kind}>
      {note && <p className="border-b border-border/60 px-4 py-1.5 text-caption text-muted-foreground">{note}</p>}
      <div className="min-h-0 flex-1">
        {data.kind === "table" && <Tables sheets={data.sheets ?? []} />}
        {data.kind === "archive" && <Entries data={data} />}
        {data.kind === "text" && (
          <div className="h-full overflow-auto px-5 py-4 sm:px-8">
            <p className="mx-auto max-w-3xl whitespace-pre-wrap break-words text-body leading-7">{data.text}</p>
            {data.truncated && <p className="mx-auto mt-3 max-w-3xl text-caption text-muted-foreground">后面还有，完整的请下载。</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function InfoCard({ data, note, onDownload }: { data: Preview; note: string; onDownload?: () => void }) {
  const Icon = fileIcon(data.name);
  return (
    <div className="flex h-full min-h-48 flex-col items-center justify-center gap-2 px-6 text-center" data-testid="chat-file-preview" data-kind="info">
      <span aria-hidden className={cn("flex size-14 items-center justify-center rounded-2xl", fileChipClass(data.name))}>
        <Icon className="size-7" strokeWidth={1.5} />
      </span>
      <p className="mt-1 max-w-md break-all text-body font-medium">{data.name}</p>
      <p className="text-caption text-muted-foreground">{data.label} · {sizeText(data.size)}</p>
      {note && <p className="max-w-md text-body-sm leading-6 text-muted-foreground">{note}</p>}
      {onDownload && <DownloadButton onClick={onDownload} />}
    </div>
  );
}

function Tables({ sheets }: { sheets: Sheet[] }) {
  const [active, setActive] = useState(0);
  const sheet = sheets[Math.min(active, sheets.length - 1)];
  if (!sheet) return <Notice title="表里没有内容" />;
  return (
    <div className="flex h-full min-h-0 flex-col">
      {sheets.length > 1 && (
        <div className="flex gap-1 overflow-x-auto border-b border-border/60 px-3 py-1.5" role="tablist" aria-label="工作表">
          {sheets.map((item, index) => (
            <button key={`${item.name}:${index}`} type="button" role="tab" aria-selected={index === active} onClick={() => setActive(index)}
                    className={cn("shrink-0 rounded-full px-3 py-1 text-caption transition-colors",
                                  index === active ? "bg-foreground/[0.08] font-medium text-foreground" : "text-muted-foreground hover:bg-foreground/[0.04]")}>
              {item.name || `表 ${index + 1}`}
            </button>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-auto p-3 sm:p-4">
        <table className="min-w-full border-collapse text-body-sm">
          <thead className="sticky top-0 bg-background">
            <tr>
              {sheet.columns.map((cell, index) => (
                <th key={index} className="whitespace-nowrap border border-border px-2.5 py-1.5 text-left font-medium">{String(cell ?? "")}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="even:bg-muted/40">
                {row.map((cell, index) => (
                  <td key={index} className="max-w-[28rem] truncate whitespace-nowrap border border-border px-2.5 py-1 tabular-nums" title={String(cell ?? "")}>{String(cell ?? "")}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-caption text-muted-foreground">
          {sheet.total_rows > sheet.rows.length ? `共 ${sheet.total_rows} 行，这里显示前 ${sheet.rows.length} 行` : `共 ${sheet.total_rows} 行`}
        </p>
      </div>
    </div>
  );
}

function Entries({ data }: { data: Preview }) {
  const entries = data.entries ?? [];
  if (entries.length === 0) return <Notice title="压缩包是空的" />;
  return (
    <div className="h-full overflow-auto px-3 py-2 sm:px-4">
      <p className="px-1 py-1.5 text-caption text-muted-foreground">
        共 {data.total ?? entries.length} 项{data.unpacked ? ` · 解开约 ${sizeText(data.unpacked)}` : ""}
      </p>
      <ul className="divide-y divide-border/60">
        {entries.map((entry, index) => (
          <li key={`${entry.name}:${index}`} className="flex items-center gap-2 px-1 py-1.5 text-body-sm">
            {entry.dir ? <Folder aria-hidden className="size-3.5 shrink-0 text-muted-foreground" /> : <FileGlyph name={entry.name} />}
            <span className="min-w-0 flex-1 break-all">{entry.name}</span>
            {!entry.dir && <span className="shrink-0 text-caption tabular-nums text-muted-foreground">{sizeText(entry.size)}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
