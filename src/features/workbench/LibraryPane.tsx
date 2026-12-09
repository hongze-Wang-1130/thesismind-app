import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft } from "lucide-react";
import { useState } from "react";

import { Segmented } from "@/components/ui/segmented";
import { openChatFile } from "@/features/project/chatOpen";
import { FiguresTab, FilesTab, LibraryRow, useLibrary, when } from "@/features/project/LibraryTabs";
import { type PaperDoc, openVersion, paperDocs, versionExt, versionFile, versionLabel } from "@/features/project/workbenchDocs";
import { api } from "@/lib/api";
import { downloadFigure } from "@/lib/download";
import { cn } from "@/lib/utils";
import type { Project } from "@/types";

/** 工作台中间一栏的「资料」（2026-12-06，客户：“怎么没有查看文件的地方了”）：这篇论文所有能看的东西排成列表。
 *
 *  文件：各步的成稿（当前版在外面，历史版本点开）、我传的、助手给的；图表：对话里画的图和论文里的图。
 *  点一项在这一栏打开（和对话里点文件卡片同一个查看器，DocumentPane 接着），那里的返回回到这张列表；这里的「返回」回文档。 */
export function LibraryPane({ project, onBack }: { project: Project; onBack: () => void }) {
  const [tab, setTab] = useState<"files" | "figures">("files");
  // 对话记录（和右边同一份缓存）：条数变了，文件 / 图表重取
  const chat = useQuery({ queryKey: ["unit-chat", project.id], queryFn: () => api.get<{ messages: unknown[] }>(`/projects/${project.id}/chat`), enabled: false });
  const library = useLibrary(project.id, chat.data?.messages.length ?? 0);
  const docs = paperDocs(project).filter((doc) => doc.versions.length > 0);
  return (
    <section className="flex h-full min-h-0 flex-col view-enter" data-testid="library-pane" aria-label="资料">
      <div className="flex shrink-0 items-center gap-2 border-b border-border/60 px-2 py-2 sm:px-3">
        <button type="button" onClick={onBack} data-testid="library-back"
                className="press inline-flex h-8 items-center gap-0.5 rounded-full pl-1.5 pr-3 text-body-sm text-muted-foreground hover:bg-muted hover:text-foreground">
          <ChevronLeft className="size-4" />返回
        </button>
        <span className="text-body font-semibold">资料</span>
        <span className="flex-1" />
        <Segmented<"files" | "figures">
          ariaLabel="看哪一类"
          value={tab}
          onChange={setTab}
          variant="tint"
          className="glass-menu glass-flat rounded-full"
          optionClassName="h-7 rounded-full px-3 text-caption"
          options={[{ value: "files", label: "文件" }, { value: "figures", label: "图表" }]}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        {tab === "files" ? (
          <FilesTab projectId={project.id} library={library} side="右边"
                    lead={docs.length > 0 ? (
                      <section data-testid="library-papers">
                        <p className="px-2 pb-1 text-caption font-medium text-muted-foreground">成稿</p>
                        <ul>{docs.map((doc) => <PaperRows key={doc.key} project={project} doc={doc} />)}</ul>
                      </section>
                    ) : undefined} />
        ) : (
          <FiguresTab projectId={project.id} library={library} />
        )}
      </div>
    </section>
  );
}

/** 一步的成稿：当前版一行，旧的收在「历史 n 版」里。 */
function PaperRows({ project, doc }: { project: Project; doc: PaperDoc }) {
  const [open, setOpen] = useState(false);
  const current = doc.current ?? doc.versions[0];
  const older = doc.versions.filter((item) => item.id !== current.id);
  const row = (version: PaperDoc["versions"][number], isCurrent: boolean) => {
    const label = versionLabel(doc, version);
    const name = `${doc.label}（${label}）.${versionExt(version)}`;
    return (
      <LibraryRow
        key={version.id}
        name={name}
        title={isCurrent ? doc.label : `${doc.label} · ${label}`}
        testId={`library-version-${version.id}`}
        meta={[isCurrent ? `${label} · 当前` : "", version.final ? "终版" : "", version.source_label, when(version.created_at ?? "")].filter(Boolean).join(" · ")}
        onOpen={version.has_file ? () => openChatFile({ projectId: project.id, source: "stage", id: doc.key, version: openVersion(doc, version), title: `${doc.label} · ${label}` }) : undefined}
        onDownload={version.has_file ? () => downloadFigure(versionFile(project.id, doc, version), name) : undefined}
      />
    );
  };
  return (
    <>
      {row(current, true)}
      {older.length > 0 && (
        <li>
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} data-testid={`library-history-${doc.key}`}
                  className="ml-14 inline-flex items-center gap-0.5 rounded-full py-0.5 text-caption text-muted-foreground hover:text-foreground">
            历史 {older.length} 版
            <ChevronDown className={cn("size-3 transition-transform duration-200", open && "rotate-180")} />
          </button>
          {open && <ul className="pl-6 [animation:fade-in_200ms_ease-out_both] motion-reduce:[animation:none]">{older.map((item) => row(item, false))}</ul>}
        </li>
      )}
    </>
  );
}
