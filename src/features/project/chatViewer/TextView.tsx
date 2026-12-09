import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Save } from "lucide-react";

import { api, requestRaw } from "@/lib/api";
import { Markdown } from "@/components/Markdown";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { type Described, Loading, Notice, messageOf } from "@/features/project/chatViewer/shared";

/** 文本 / Markdown / csv / 代码：在线看（Markdown 渲染、csv 成表格、代码带行号），txt / md / csv 能改了存新版本。 */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  const delimiter = text.split("\n", 1)[0].includes("\t") ? "\t" : ",";
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
      if (rows.length >= 2000) break;
    } else cell += char;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function TextView({ data, base, editing, onCancel, onSaved }: {
  data: Described; base: string; editing: boolean; onCancel: () => void; onSaved: (version: number) => void;
}) {
  const text = useQuery({
    queryKey: ["chat-open-text", base, data.version],
    queryFn: async () => {
      const reply = await requestRaw(`${base}/file?v=${data.version}`);
      // 太长的只给开头一段（服务端截的，响应头里说明）：这时只看不改，免得把半截存成新版本
      return { body: (await reply.text()).replace(/^\ufeff/, ""), clipped: reply.headers.get("X-Export-Truncated") === "1" };
    },
  });
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (text.isLoading) return <Loading label="正在打开" />;
  if (text.isError) return <Notice title="打不开" detail={messageOf(text.error, "先下载到本机看。")} />;
  const content = text.data?.body ?? "";
  const clipped = text.data?.clipped === true;
  if (editing && !clipped) {
    const value = draft ?? content;
    const save = async () => {
      setSaving(true);
      try {
        const reply = await api.post<{ version: number }>(`${base}/text`, { v: data.version, text: value });
        onSaved(reply.version);
      } catch (error) {
        toast.error("没存上", messageOf(error, "稍后再试"));
      } finally {
        setSaving(false);
      }
    };
    return (
      <div className="flex h-full flex-col gap-2 p-3 sm:p-4">
        <Textarea value={value} onChange={(event) => setDraft(event.target.value)} spellCheck={false}
                  className="min-h-0 flex-1 resize-none font-mono text-body-sm leading-6" aria-label="内容" />
        <div className="flex items-center justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={onCancel} disabled={saving}>取消</Button>
          <Button size="sm" onClick={save} loading={saving} disabled={value === content}>
            <Save />
            存成新版本
          </Button>
        </div>
      </div>
    );
  }
  if (data.viewer === "markdown") {
    return (
      <div className="h-full overflow-auto px-5 py-4 sm:px-8">
        <Markdown text={content} className="mx-auto max-w-3xl" />
      </div>
    );
  }
  if (data.viewer === "table") {
    const rows = parseCsv(content);
    const [head, ...body] = rows;
    return (
      <div className="h-full overflow-auto p-3 sm:p-4">
        <table className="min-w-full border-collapse text-body-sm">
          {head && (
            <thead className="sticky top-0 bg-background">
              <tr>{head.map((cell, index) => <th key={index} className="border border-border px-2.5 py-1.5 text-left font-medium">{cell}</th>)}</tr>
            </thead>
          )}
          <tbody>
            {body.map((row, rowIndex) => (
              <tr key={rowIndex} className="even:bg-muted/40">
                {row.map((cell, index) => <td key={index} className="whitespace-nowrap border border-border px-2.5 py-1 tabular-nums">{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length >= 2000 && <p className="mt-2 text-caption text-muted-foreground">只显示前 2000 行，完整的请下载。</p>}
      </div>
    );
  }
  const lines = content.split("\n");
  return (
    <div className="h-full overflow-auto bg-muted/30 p-3 sm:p-4">
      {clipped && <p className="mb-2 text-caption text-muted-foreground">文件太长，这里只显示开头一段；完整的请下载。</p>}
      <pre className="font-mono text-caption leading-6">
        {lines.map((line, index) => (
          <div key={index} className="flex">
            {data.viewer === "code" && <span className="w-10 shrink-0 select-none pr-3 text-right text-muted-foreground/60">{index + 1}</span>}
            <span className="whitespace-pre-wrap break-all">{line || " "}</span>
          </div>
        ))}
      </pre>
    </div>
  );
}
