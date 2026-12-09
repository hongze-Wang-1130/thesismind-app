import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, ImagePlus, MapPin, RotateCw, X } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Thinking } from "@/components/ui/thinking";
import { toast } from "@/components/ui/toast";
import { Thumb, type Library, type LibraryFigure } from "@/features/project/LibraryTabs";
import { type WbCheckItem, type WbDoc, errorText, wbPath } from "@/features/workbench/workbenchApi";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { Project } from "@/types";

/** 文档右上角浮出的工具面板（玻璃质感，不遮住整份文档）：一致性检查、把图插进论文。 */

function Panel({ title, onClose, children, testId, action }: { title: string; onClose: () => void; children: React.ReactNode; testId: string; action?: React.ReactNode }) {
  return (
    <aside className="glass-panel absolute right-3 top-3 z-20 flex max-h-[calc(100%-1.5rem)] w-[min(360px,calc(100%-1.5rem))] flex-col rounded-3xl shadow-float [animation:wb-panel-in_260ms_var(--ease-apple)_both] motion-reduce:[animation:none]"
           data-testid={testId}>
      <div className="flex shrink-0 items-center gap-2 px-4 pb-2 pt-3.5">
        <p className="flex-1 text-body font-semibold">{title}</p>
        {action}
        <button type="button" onClick={onClose} aria-label="关闭" className="rounded-full p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"><X className="size-4" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">{children}</div>
    </aside>
  );
}

const SEVERITY_TONE: Record<string, string> = { 必须改: "bg-destructive/10 text-destructive", 建议改: "bg-warning/15 text-warning", 留意: "bg-muted text-muted-foreground" };

export function CheckPanel({ project, doc, onClose, onLocate }: { project: Project; doc: string; onClose: () => void; onLocate: (item: WbCheckItem) => void }) {
  const check = useMutation({
    mutationFn: () => api.post<{ items: WbCheckItem[]; compared: string[] }>(wbPath(project.id, "/check"), { doc }),
    meta: { quiet: true },
  });
  useEffect(() => {
    check.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const items = check.data?.items ?? [];
  const groups = Array.from(new Set(items.map((item) => item.group)));
  return (
    <Panel title="检查" onClose={onClose} testId="check-panel"
           action={check.data ? <button type="button" onClick={() => check.mutate()} aria-label="重新检查" className="rounded-full p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"><RotateCw className="size-3.5" /></button> : null}>
      {check.isPending ? (
        <div className="px-3 py-6"><Thinking size="sm" label="正在对照各部分" /></div>
      ) : check.isError ? (
        <p className="px-3 py-4 text-body-sm text-destructive">{errorText(check.error)}</p>
      ) : !items.length ? (
        <div className="px-3 py-6 text-center">
          <p className="text-body font-medium">没发现对不上的地方</p>
          {check.data?.compared.length ? <p className="mt-1 text-caption text-muted-foreground">对照了：{check.data.compared.join("、")}</p> : null}
        </div>
      ) : (
        groups.map((group) => (
          <section key={group} className="mt-1">
            <p className="px-3 pb-1 pt-2 text-2xs font-medium uppercase tracking-wide text-muted-foreground">{group} · {items.filter((i) => i.group === group).length}</p>
            <ul>
              {items.filter((item) => item.group === group).map((item) => {
                const canGo = Boolean(item.block) && item.doc === doc;
                return (
                  <li key={item.id}>
                    <button type="button" disabled={!canGo} onClick={() => onLocate(item)} data-testid={`check-${item.id}`}
                            className={cn("flex w-full items-start gap-2 rounded-2xl px-3 py-2.5 text-left transition-colors", canGo ? "hover:bg-foreground/[0.05]" : "cursor-default")}>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          {item.severity && <span className={cn("rounded-full px-1.5 py-px text-2xs font-medium", SEVERITY_TONE[item.severity] ?? "bg-muted")}>{item.severity}</span>}
                          {item.title && <span className="truncate text-caption font-medium">{item.title}</span>}
                        </span>
                        <span className="mt-0.5 block text-body-sm leading-6">{item.detail}</span>
                        {item.advice && <span className="mt-0.5 block text-caption text-muted-foreground">{item.advice}</span>}
                      </span>
                      {canGo && <MapPin className="mt-1 size-3.5 shrink-0 text-muted-foreground" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </Panel>
  );
}

export function FigurePanel({ project, doc, cursor, onClose, onAsk, onInserted }: {
  project: Project; doc: WbDoc; cursor: string; onClose: () => void; onAsk: (text: string) => void; onInserted: (block: string) => void;
}) {
  const client = useQueryClient();
  const library = useQuery({ queryKey: ["chat-library", project.id, "workbench"], queryFn: () => api.get<Library>(`/projects/${project.id}/chat/library`) });
  const [picked, setPicked] = useState<LibraryFigure | null>(null);
  const at = doc.blocks.find((block) => block.id === cursor);
  const insert = useMutation({
    mutationFn: (figure: LibraryFigure) => api.post<{ caption: string; version_label: string }>(wbPath(project.id, "/figure"), {
      doc: doc.doc, version_id: doc.version_id, after: cursor, source: figure.source, id: figure.id,
    }),
    onSuccess: (result) => {
      toast.success(`已插入「${result.caption}」`, `存成了${result.version_label || "新的一版"}`);
      void client.invalidateQueries({ queryKey: ["project", project.id] });
      void client.invalidateQueries({ queryKey: ["workbench-doc", project.id, doc.doc] });
      onInserted(cursor);
      onClose();
    },
    onError: (error) => toast.error("没插进去", errorText(error)),
    meta: { quiet: true },
  });
  // 能插进论文的：对话里画的、传上来的文件里的图（论文里的图本来就在论文里，不再列）
  const figures = (library.data?.figures ?? []).filter((figure) => figure.source === "figure" || figure.source === "embed");
  return (
    <Panel title="插图" onClose={onClose} testId="figure-panel">
      <p className="flex items-center gap-1.5 px-3 pb-2 text-caption text-muted-foreground">
        <MapPin className="size-3.5 shrink-0" />
        {at ? <span className="truncate">插在「{at.text.slice(0, 18)}{at.text.length > 18 ? "…" : ""}」后面</span> : <span>先在文档里点一下要插在哪一段后面</span>}
      </p>
      {library.isLoading ? (
        <div className="px-3 py-6"><Thinking size="sm" label="正在找对话里的图" /></div>
      ) : !figures.length ? (
        <div className="px-3 py-6 text-center">
          <p className="text-body font-medium">还没有能插的图</p>
          <p className="mt-1 text-caption text-muted-foreground">让助手按论文里的数据画一张，画好回这里插。</p>
          <Button size="sm" variant="outline" className="press mt-3" onClick={() => onAsk("按论文里已有的数据画一张图，我要插到正文里")}>让助手画一张</Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 px-1">
          {figures.map((figure) => (
            <button key={`${figure.source}:${figure.id}`} type="button" onClick={() => setPicked(figure)}
                    className={cn("press overflow-hidden rounded-2xl border bg-card text-left transition-shadow", picked?.id === figure.id ? "border-foreground ring-2 ring-foreground/15" : "border-border/70 hover:shadow-sm")}>
              <span className="flex aspect-[4/3] items-center justify-center bg-white p-1.5"><Thumb projectId={project.id} figure={figure} /></span>
              <span className="block truncate border-t border-border/60 px-2 py-1 text-caption">{figure.caption}</span>
            </button>
          ))}
        </div>
      )}
      {figures.length > 0 && (
        <div className="sticky bottom-0 mt-3 px-1">
          <Button className="press w-full" disabled={!picked || !at} loading={insert.isPending} onClick={() => picked && insert.mutate(picked)} data-testid="figure-insert">
            <ImagePlus /> 插入到当前位置 <ChevronRight className="-mr-1" />
          </Button>
        </div>
      )}
    </Panel>
  );
}
