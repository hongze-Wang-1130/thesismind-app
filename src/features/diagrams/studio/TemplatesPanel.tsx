import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { api } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import type { TemplateLibrary, TemplateRow } from "@/features/diagrams/diagramApi";

/** 绘图工作台左栏：模板面板。 */

export function TemplatesPanel({ onReplace, onMerge }: { onReplace: (xml: string, label: string) => void; onMerge: (xml: string, label: string) => void }) {
  const library = useQuery({ queryKey: ["diagram-templates"], queryFn: () => api.get<TemplateLibrary>("/diagrams/templates") });
  const [busy, setBusy] = useState("");
  const use = async (row: TemplateRow, merge: boolean) => {
    setBusy(row.id);
    try {
      const detail = await api.get<TemplateRow & { xml: string }>(`/diagrams/templates/${encodeURIComponent(row.id)}`);
      (merge ? onMerge : onReplace)(detail.xml, `模板「${row.title}」`);
    } catch (error) {
      toast.error("取模板失败", (error as Error).message);
    } finally {
      setBusy("");
    }
  };
  const groups: Array<[string, TemplateRow[]]> = [
    ["系统模板", library.data?.system ?? []],
    ["大家共享的", library.data?.shared ?? []],
    ["我的模板", library.data?.mine ?? []],
  ];
  if (library.isLoading) return <p className="text-xs text-muted-foreground">正在读取模板…</p>;
  return (
    <div className="space-y-4">
      {groups.map(([label, rows]) => (
        <div key={label} className="space-y-1.5">
          <div className="text-xs font-medium text-muted-foreground">{label}</div>
          {rows.length === 0 ? (
            <p className="text-xs text-muted-foreground/70">暂无</p>
          ) : rows.map((row) => (
            <div key={row.id} className="rounded-lg border bg-background p-2 text-sm">
              <div className="truncate font-medium" title={row.title}>{row.title}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                {row.category && <Badge variant="outline">{row.category}</Badge>}
                <span>{row.creator_label}</span>
              </div>
              <div className="mt-1.5 flex gap-2 text-xs">
                <button type="button" disabled={busy === row.id} className="text-foreground underline-offset-4 hover:underline" onClick={() => void use(row, false)}>替换当前图</button>
                <button type="button" disabled={busy === row.id} className="text-muted-foreground underline-offset-4 hover:underline" onClick={() => void use(row, true)}>并入当前图</button>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// ---------- AI 面板 ----------
