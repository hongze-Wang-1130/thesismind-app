import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, FileText, GraduationCap, ImagePlus, Layers, PencilLine, ShieldCheck, Undo2, X } from "lucide-react";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { DocxPreview } from "@/components/DocxPreview";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/infotip";
import { LoadError } from "@/components/ui/load-error";
import { Segmented } from "@/components/ui/segmented";
import { Thinking, ThinkingDots } from "@/components/ui/thinking";
import { toast } from "@/components/ui/toast";
import { ChatFilePane } from "@/features/project/ChatFileViewer";
import { closeChatFile, useOpenTarget, usePaneOpen } from "@/features/project/chatOpen";
import { OutlinePane } from "@/features/project/OutlinePane";
import { paperDocs } from "@/features/project/workbenchDocs";
import { LockMark, useAdvancedLock } from "@/features/workbench/AdvancedLock";
import { CheckPanel, FigurePanel } from "@/features/workbench/ToolPanels";
import { DefenseView } from "@/features/workbench/DefenseView";
import { LibraryPane } from "@/features/workbench/LibraryPane";
import {
  MODE_LABELS, type Selection, type WbApplyResult, type WbBlock, type WbDoc, type WbMode, type WbProposal, errorText, isAdvancedRequired, readSelection,
  useWbDoc, wbPath,
} from "@/features/workbench/workbenchApi";
import { API_BASE, api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { Project } from "@/types";

/** 工作台中间：当前这份文档（第 3 期，2026-12-06）。
 *
 *  - 「文本」视图（默认）：服务端把当前版拆成块排出来，像一页纸；划选一段 → 浮出「改写 / 扩写 / 精简 / 按老师意见改」→
 *    改法以修订显示（删除线是旧文、底色是新文），逐条接受 / 拒绝；接受了的攒着，底下一条「存成新的一版」（复用在线改存版那条路）。
 *  - 「排版」视图：Word 原样预览，能在线编辑（和右栏成品区同一套）。
 *  - 工具条：检查（一致性、写作规范，结果点了跳到那一段）、插图（对话里的图插到点中的那一段后面）、模拟答辩（这一栏换成答辩）。
 *  - 没开通高级版：这些都画出来，点了就地弹开通卡（AdvancedLock），开通后接着做。
 *  对话里点开文件卡片：在这一栏打开（usePaneOpen），左上“返回”回文档。
 *  左栏点「资料」：这一栏换成这篇论文的文件和图表（LibraryPane），点开一项同样在这一栏看，返回回到列表。 */

type Local = WbProposal & { local: "pending" | "accepted" | "rejected" };
type Tool = "" | "check" | "figure";

export type DocHeader = { label: string; versionLabel: string; versionId: string; download: string };

export function DocumentPane({ project, doc, onAsk, onHeader, focusBlock, onOutline, onDefense, defenseOpen, library = false, onLibrary, progress }: {
  project: Project;
  doc: string;
  onAsk: (text: string) => void;
  onHeader?: (info: DocHeader | null) => void;
  /** 左栏目录点了某一块：滚过去（nonce 变了才滚） */
  focusBlock?: { id: string; nonce: number };
  onOutline?: (outline: WbDoc["outline"]) => void;
  onDefense: (open: boolean) => void;
  defenseOpen: boolean;
  /** 「资料」开着：这一栏换成文件 / 图表列表；点开一项在这一栏看，返回回到列表 */
  library?: boolean;
  onLibrary?: (open: boolean) => void;
  /** 「进度」开着：这一栏换成它（一键全出的结果页 / 初稿生成的进度和日志，工作台给） */
  progress?: React.ReactNode;
}) {
  usePaneOpen(true);
  const target = useOpenTarget(project.id);
  const docs = useMemo(() => paperDocs(project), [project]);
  const meta = docs.find((item) => item.key === doc);
  const isOutline = meta?.key === "outline";
  const query = useWbDoc(project.id, doc, Boolean(meta) && !isOutline);
  const data = query.data;
  const [view, setView] = useState<"text" | "layout">("text");
  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState<Tool>("");
  const [cursor, setCursor] = useState("");
  const [flash, setFlash] = useState<{ id: string; nonce: number } | null>(null);
  const { locked, request } = useAdvancedLock();

  const download = data ? (doc === "draft" ? `/projects/${project.id}/revisions/${data.version_id}/file` : `/projects/${project.id}/versions/${data.version_id}/file`) : "";
  useEffect(() => {
    onHeader?.(data ? { label: data.label, versionLabel: data.version_label, versionId: data.version_id, download } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.version_id, data?.label, doc]);
  useEffect(() => {
    onOutline?.(data?.outline ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.version_id, doc]);
  useEffect(() => {
    if (focusBlock) setFlash({ ...focusBlock });
  }, [focusBlock]);
  useEffect(() => {
    setEditing(false);
    setTool("");
    setCursor("");
  }, [doc]);

  const openTool = (next: Tool, label: string, from: Element) => {
    if (tool === next) return setTool("");
    request(label, () => {
      setView("text");
      setTool(next);
    }, from);
  };

  if (target) {
    return (
      <div className="flex h-full min-h-0 flex-col bg-background view-enter">
        <ChatFilePane key={`${target.source}:${target.id}:${target.version ?? ""}`} target={target}
                      leading={<BackButton onClick={closeChatFile} />} />
      </div>
    );
  }
  if (library) return <LibraryPane project={project} onBack={() => onLibrary?.(false)} />;
  if (progress) return <>{progress}</>;
  if (defenseOpen) {
    return <DefenseView project={project} onClose={() => onDefense(false)} onLocate={(block) => { onDefense(false); setFlash({ id: block, nonce: Date.now() }); }} />;
  }
  if (!meta) {
    return (
      <EmptyDoc title="还没有正文" detail="先让助手出个大纲，正文写出来就在这里改。"
                action={<Button className="press" onClick={() => onAsk("帮我写初稿，先出个大纲给我看")}>让助手先出大纲</Button>} />
    );
  }
  if (isOutline && meta.workflowId) {
    return <OutlinePane key={meta.workflowId} workflowId={meta.workflowId} title={project.title} wide />;
  }

  const toolbar = (
    <div className="flex shrink-0 items-center gap-1.5 border-b border-border/60 px-3 py-2 sm:px-4">
      <Segmented<"text" | "layout">
        ariaLabel="怎么看这份文档"
        value={view}
        onChange={(next) => { setView(next); setEditing(false); }}
        variant="tint"
        className="glass-menu glass-flat rounded-full"
        optionClassName="h-7 rounded-full px-3 text-caption"
        options={[{ value: "text", label: "文本" }, { value: "layout", label: "排版" }]}
      />
      <InfoTip text="文本：划选一段就能让助手改，改法以修订显示、逐条接受。排版：Word 原样，能在线编辑。改完都存成新的一版，旧版留着。" />
      <span className="flex-1" />
      {data?.text_view && (
        <>
          <ToolButton icon={ShieldCheck} label="检查" active={tool === "check"} onClick={(el) => openTool("check", "一致性检查", el)} testId="tool-check" />
          {doc === "draft" && <ToolButton icon={ImagePlus} label="插图" active={tool === "figure"} onClick={(el) => openTool("figure", "把图插进论文", el)} testId="tool-figure" />}
          {doc === "draft" && <ToolButton icon={GraduationCap} label="模拟答辩" onClick={(el) => request("模拟答辩", () => onDefense(true), el)} testId="tool-defense" />}
        </>
      )}
    </div>
  );

  let body: React.ReactNode;
  if (query.isLoading) body = <div className="flex h-full items-center justify-center"><Thinking size="sm" label="正在排版" /></div>;
  else if (query.isError || !data) body = <LoadError compact className="m-6" title="这一份没取回来" error={query.error} onRetry={() => void query.refetch()} />;
  else if (view === "layout" || !data.text_view) {
    if (editing && data.ext === ".docx" || (!data.text_view && editing)) {
      body = <ChatFilePane key={`edit:${doc}:${data.version_id}`} target={{ projectId: project.id, source: "stage", id: doc, title: data.label }}
                           leading={<BackButton onClick={() => setEditing(false)} />} />;
    } else if (data.ext === ".docx") {
      body = (
        <div className="relative h-full overflow-y-auto bg-muted/30 p-3 sm:p-6">
          <div className="sticky top-0 z-10 flex justify-end pb-2">
            <Button size="sm" variant="outline" className="press glass-menu" onClick={() => setEditing(true)} data-testid="doc-edit-online">
              <PencilLine /> 在线编辑
            </Button>
          </div>
          <DocxPreview url={`${API_BASE}${download}`} revision={data.version_id} label={`${data.label}预览`} className="mx-auto max-w-[52rem]" />
        </div>
      );
    } else {
      body = <EmptyDoc icon title={`${data.label} · ${data.version_label}`} detail="这种文件在线打开看，PPT 还能直接改。"
                       action={<Button variant="outline" className="press" onClick={() => setEditing(true)}>在线打开</Button>} />;
    }
  } else {
    body = <TextDoc key={`${doc}:${data.version_id}`} project={project} data={data} cursor={cursor} onCursor={setCursor} flash={flash} locked={locked}
                    request={request} />;
  }
  return (
    <div className="relative flex h-full min-h-0 flex-col" data-testid="document-pane">
      {toolbar}
      <div className="relative min-h-0 flex-1 overflow-clip">
        {body}
        {tool === "check" && data && (
          <CheckPanel project={project} doc={doc} onClose={() => setTool("")}
                      onLocate={(item) => setFlash({ id: item.block, nonce: Date.now() })} />
        )}
        {tool === "figure" && data && (
          <FigurePanel project={project} doc={data} cursor={cursor} onClose={() => setTool("")} onAsk={onAsk}
                       onInserted={(block) => setFlash({ id: block, nonce: Date.now() })} />
        )}
      </div>
    </div>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press -ml-1 flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="返回" title="返回" data-testid="pane-back">
      <ChevronLeft className="size-4" />
    </button>
  );
}

function ToolButton({ icon: Icon, label, onClick, active, testId }: {
  icon: typeof Layers; label: string; onClick: (el: Element) => void; active?: boolean; testId?: string;
}) {
  return (
    <button type="button" onClick={(event) => onClick(event.currentTarget)} data-testid={testId} aria-pressed={active}
            className={cn("press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-caption font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                          active && "bg-foreground text-background hover:bg-foreground hover:text-background")}>
      <Icon className="size-3.5" />
      <span className="max-md:hidden">{label}</span>
      <LockMark className="-ml-0.5 text-muted-foreground" />
    </button>
  );
}

function EmptyDoc({ title, detail, action, icon }: { title: string; detail?: string; action?: React.ReactNode; icon?: boolean }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center view-enter" data-testid="doc-empty">
      {icon !== false && <FileText className="size-8 text-muted-foreground/50" strokeWidth={1.5} />}
      <p className="text-body font-medium">{title}</p>
      {detail && <p className="max-w-sm text-body-sm leading-6 text-muted-foreground">{detail}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

// ───────────────────────── 文本视图 ─────────────────────────

const MARK = /⟦\s*(\d{1,3})\s*⟧/g;

function MarkedText({ text, marks }: { text: string; marks?: Record<string, string> }) {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const found of text.matchAll(MARK)) {
    const at = found.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    out.push(
      <span key={at} className="mx-0.5 inline-flex align-baseline">
        <span className="sr-only">{found[0]}</span>
        <span data-skip aria-hidden className="rounded-md bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground">{marks?.[found[1]] || "图片"}</span>
      </span>,
    );
    last = at + found[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

type Busy = { blocks: string[]; label: string } | null;

function TextDoc({ project, data, cursor, onCursor, flash, locked, request }: {
  project: Project;
  data: WbDoc;
  cursor: string;
  onCursor: (id: string) => void;
  flash: { id: string; nonce: number } | null;
  locked: boolean;
  request: ReturnType<typeof useAdvancedLock>["request"];
}) {
  const client = useQueryClient();
  const box = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [proposals, setProposals] = useState<Local[]>([]);
  const [busy, setBusy] = useState<Busy>(null);
  const [hint, setHint] = useState(() => {
    try {
      return !localStorage.getItem("wb-hint-select");
    } catch {
      return false;
    }
  });

  // 跳到某一块：滚到中间、闪一下
  useEffect(() => {
    if (!flash?.id) return;
    const el = box.current?.querySelector<HTMLElement>(`[data-block="${flash.id}"]`);
    const scroller = box.current;
    if (!el || !scroller) return;
    // 只滚文档自己（scrollIntoView 会连外层一起滚，把工具条推出视口）
    const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    scroller.scrollTo({ top: Math.max(0, top - scroller.clientHeight / 2 + el.offsetHeight / 2), behavior: "smooth" });
    el.classList.remove("wb-flash");
    void el.offsetWidth;
    el.classList.add("wb-flash");
    onCursor(flash.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flash?.nonce]);

  const updateSelection = useCallback(() => {
    if (!box.current) return;
    const next = readSelection(box.current);
    setSelection(next);
  }, []);
  useEffect(() => {
    let timer = 0;
    const onChange = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(updateSelection, 120);
    };
    document.addEventListener("selectionchange", onChange);
    return () => {
      document.removeEventListener("selectionchange", onChange);
      window.clearTimeout(timer);
    };
  }, [updateSelection]);

  const rewrite = useMutation({
    mutationFn: (input: { segments: Selection["segments"]; mode: WbMode; note?: string }) =>
      api.post<WbProposal>(wbPath(project.id, "/rewrite"), { doc: data.doc, version_id: data.version_id, ...input }),
    onMutate: (input) => setBusy({ blocks: input.segments.map((s) => s.block), label: MODE_LABELS[input.mode] }),
    onSuccess: (proposal) => {
      setProposals((items) => [...items, { ...proposal, local: "pending" }]);
      if (hint) {
        setHint(false);
        try {
          localStorage.setItem("wb-hint-select", "1");
        } catch {
          /* 存不了下次再提示 */
        }
      }
    },
    onError: (error) => {
      if (isAdvancedRequired(error)) void client.invalidateQueries({ queryKey: ["project", project.id] });
      toast.error("这段没改成", errorText(error));
    },
    onSettled: () => setBusy(null),
    meta: { quiet: true },
  });
  const start = (mode: WbMode, note?: string) => {
    if (!selection) return;
    const picked = selection;
    // 没开通时点「按老师意见改」：先开通，开通后再写意见（不带意见发出去会被拒）
    if (mode === "teacher" && !note) return request("按老师意见改", () => undefined, picked.rect);
    request(`选中${MODE_LABELS[mode]}`, () => {
      window.getSelection()?.removeAllRanges();
      setSelection(null);
      rewrite.mutate({ segments: picked.segments, mode, note });
    }, picked.rect);
  };

  const save = useMutation({
    mutationFn: () => api.post<WbApplyResult>(wbPath(project.id, "/apply"), {
      doc: data.doc, version_id: data.version_id,
      accept: proposals.filter((p) => p.local === "accepted").map((p) => p.id),
      reject: proposals.filter((p) => p.local === "rejected").map((p) => p.id),
    }),
    onSuccess: (result) => {
      toast.success(`已存成${result.version_label || "新的一版"}`, result.failed.length ? `有 ${result.failed.length} 条没对上，原文保留。` : "旧版都留着，随时能换回去。");
      setProposals([]);
      void client.invalidateQueries({ queryKey: ["project", project.id] });
      void client.invalidateQueries({ queryKey: ["workbench-doc", project.id, data.doc] });
    },
    onError: (error) => {
      toast.error("没存上", errorText(error));
      void client.invalidateQueries({ queryKey: ["workbench-doc", project.id, data.doc] });
    },
    meta: { quiet: true },
  });

  const decide = (id: string, local: Local["local"]) => setProposals((items) => items.map((p) => (p.id === id ? { ...p, local } : p)));
  const live = proposals.filter((p) => p.local !== "rejected");
  const pending = proposals.filter((p) => p.local === "pending");
  const accepted = proposals.filter((p) => p.local === "accepted");
  const changed = new Map<string, { proposal: Local; change: WbProposal["changes"][number] }[]>();
  for (const proposal of live) {
    for (const change of proposal.changes) {
      const list = changed.get(change.block) ?? [];
      list.push({ proposal, change });
      changed.set(change.block, list);
    }
  }
  const lastBlockOf = new Map<string, string>();
  for (const proposal of live) lastBlockOf.set(proposal.id, proposal.changes[proposal.changes.length - 1]?.block ?? "");

  // 表格格子按表、行聚在一起排成表；其余逐块
  const groups = useMemo(() => {
    const out: ({ kind: "block"; block: WbBlock } | { kind: "table"; id: string; rows: WbBlock[][] })[] = [];
    for (const block of data.blocks) {
      if (block.kind === "cell" && block.table) {
        const last = out[out.length - 1];
        if (last && last.kind === "table" && last.id === `t${block.table.t}`) {
          const row = last.rows[block.table.r] ?? (last.rows[block.table.r] = []);
          row.push(block);
          continue;
        }
        const rows: WbBlock[][] = [];
        rows[block.table.r] = [block];
        out.push({ kind: "table", id: `t${block.table.t}`, rows });
        continue;
      }
      out.push({ kind: "block", block });
    }
    return out;
  }, [data.blocks]);

  const renderBlock = (block: WbBlock) => {
    const list = changed.get(block.id) ?? [];
    const isBusy = busy?.blocks.includes(block.id);
    const editable = block.editable && !list.length && !isBusy;
    const content = list.length ? <Revised text={block.text} marks={block.marks} items={list} /> : <MarkedText text={block.text} marks={block.marks} />;
    const common = {
      "data-block": block.id,
      "data-length": block.text.length,
      "data-editable": editable ? "1" : "0",
      onClick: () => onCursor(block.id),
      title: !block.editable && block.reason ? block.reason : undefined,
    };
    const actions = live.filter((p) => lastBlockOf.get(p.id) === block.id).map((p) => (
      <RevisionBar key={p.id} proposal={p} onAccept={() => decide(p.id, "accepted")} onReject={() => decide(p.id, "rejected")} onUndo={() => decide(p.id, "pending")} />
    ));
    const cursorCls = cursor === block.id ? "wb-cursor" : "";
    if (block.kind === "heading") {
      const level = block.level ?? 1;
      const cls = level <= 1 ? "mt-12 mb-5 text-heading font-semibold tracking-tight first:mt-0" : level === 2 ? "mt-8 mb-3 text-title font-semibold" : "mt-6 mb-2 text-body-lg font-semibold";
      return (
        <Fragment key={block.id}>
          <div {...common} className={cn("wb-block scroll-mt-24", cls, cursorCls)}><span data-text>{content}</span></div>
          {actions}
        </Fragment>
      );
    }
    if (block.kind === "image" || block.kind === "formula") {
      return (
        <div key={block.id} {...common} className={cn("wb-block my-4 flex justify-center", cursorCls)}>
          <span data-text className="rounded-xl border border-dashed border-border px-4 py-3 text-caption text-muted-foreground"><MarkedText text={block.text} marks={block.marks} /></span>
        </div>
      );
    }
    const caption = /^\s*[图表]\s*\d/.test(block.text);
    return (
      <Fragment key={block.id}>
        <p {...common} className={cn("wb-block relative my-3 text-body-lg leading-8", caption ? "text-center text-body-sm text-muted-foreground" : "indent-[2em]",
                                   !block.editable && !caption && "text-foreground/80", isBusy && "wb-busy", cursorCls)}>
          <span data-text>{content}</span>
          {isBusy && <span className="ml-2 inline-flex items-center gap-1 align-middle text-caption text-muted-foreground indent-0"><ThinkingDots />正在{busy?.label}</span>}
        </p>
        {actions}
      </Fragment>
    );
  };

  return (
    <div className="relative h-full">
      <div ref={box} className="h-full overflow-y-auto bg-muted/30 px-3 py-6 sm:px-8 sm:py-10" data-testid="text-doc"
           onMouseUp={updateSelection} onKeyUp={updateSelection}>
        {hint && !locked && (
          <div className="mx-auto mb-4 flex max-w-[46rem] items-center gap-2 rounded-2xl bg-background/80 px-4 py-2.5 text-caption text-muted-foreground shadow-xs view-enter" data-testid="select-hint">
            <PencilLine className="size-3.5 shrink-0" />
            <span className="flex-1">选中任意一段，就能让助手改写、扩写、精简，或者按老师意见改。</span>
            <button type="button" aria-label="知道了" onClick={() => setHint(false)} className="rounded-full p-1 hover:bg-muted"><X className="size-3.5" /></button>
          </div>
        )}
        <article className="mx-auto max-w-[46rem] rounded-panel bg-card px-6 py-8 shadow-card sm:px-14 sm:py-14 [font-feature-settings:'palt']" lang="zh-CN">
          {groups.map((group) => group.kind === "block" ? renderBlock(group.block) : (
            <div key={group.id} className="my-5 overflow-x-auto">
              <table className="w-full border-collapse text-body-sm">
                <tbody>
                  {group.rows.filter(Boolean).map((row, r) => (
                    <tr key={r} className="border-b border-border/70 first:border-t">
                      {row.map((cell) => {
                        const list = changed.get(cell.id) ?? [];
                        return (
                          <td key={cell.id} data-block={cell.id} data-length={cell.text.length} data-editable={cell.editable && !list.length ? "1" : "0"}
                              onClick={() => onCursor(cell.id)} className={cn("wb-block px-3 py-2 align-top", cursor === cell.id && "wb-cursor")}>
                            <span data-text>{list.length ? <Revised text={cell.text} items={list} /> : cell.text}</span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </article>
        <div className="h-24" />
      </div>
      {selection && !busy && <SelectionMenu selection={selection} locked={locked} onPick={start} onClose={() => setSelection(null)} />}
      {(accepted.length > 0 || pending.length > 0) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4">
          <div className="glass-menu pointer-events-auto flex items-center gap-2 rounded-full border border-border/60 py-1.5 pl-4 pr-1.5 shadow-float [animation:wb-card-in_240ms_var(--ease-apple)_both]"
               data-testid="revision-dock">
            <span className="text-caption text-muted-foreground">
              {pending.length > 0 && <span>{pending.length} 处待定</span>}
              {pending.length > 0 && accepted.length > 0 && <span> · </span>}
              {accepted.length > 0 && <span className="font-medium text-foreground">已接受 {accepted.length} 处</span>}
            </span>
            {pending.length > 0 && (
              <Button size="sm" variant="ghost" className="press" onClick={() => setProposals((items) => items.map((p) => (p.local === "pending" ? { ...p, local: "accepted" } : p)))}
                      data-testid="accept-all">全部接受</Button>
            )}
            <Button size="sm" className="press" disabled={!accepted.length} loading={save.isPending} onClick={() => save.mutate()} data-testid="save-version">
              存成新的一版
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** 一块里的修订：删除线是旧文（算在选区偏移里），底色是新文（data-skip，不算）。接受了的只显示新文。 */
function Revised({ text, marks, items }: { text: string; marks?: Record<string, string>; items: { proposal: Local; change: WbProposal["changes"][number] }[] }) {
  const sorted = [...items].sort((a, b) => a.change.start - b.change.start);
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const { proposal, change } of sorted) {
    if (change.start < at) continue;
    if (change.start > at) out.push(<MarkedText key={`t${at}`} text={text.slice(at, change.start)} marks={marks} />);
    if (proposal.local === "accepted") {
      out.push(<span key={`a${change.start}`} data-skip className="wb-ins-accepted rounded-xs">{change.after}</span>);
    } else {
      change.diff.forEach(([op, piece], n) => {
        if (op === "=") out.push(<span key={`${change.start}-${n}`}>{piece}</span>);
        else if (op === "-") out.push(<del key={`${change.start}-${n}`} className="wb-del">{piece}</del>);
        else out.push(<ins key={`${change.start}-${n}`} data-skip className="wb-ins">{piece}</ins>);
      });
    }
    at = change.end;
  }
  if (at < text.length) out.push(<MarkedText key={`t${at}`} text={text.slice(at)} marks={marks} />);
  return <>{out}</>;
}

function RevisionBar({ proposal, onAccept, onReject, onUndo }: { proposal: Local; onAccept: () => void; onReject: () => void; onUndo: () => void }) {
  if (proposal.local === "accepted") {
    return (
      <div className="-mt-1 mb-3 flex items-center gap-2 text-caption text-muted-foreground [animation:fade-in_200ms_ease-out_both]" data-testid={`rev-${proposal.id}`}>
        <Check className="size-3.5 text-success" /> 已接受「{proposal.label}」
        <button type="button" onClick={onUndo} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 hover:bg-muted hover:text-foreground"><Undo2 className="size-3" />撤销</button>
      </div>
    );
  }
  return (
    <div className="-mt-1 mb-3 flex items-center gap-1.5 [animation:wb-card-in_220ms_var(--ease-apple)_both]" data-testid={`rev-${proposal.id}`}>
      <span className="rounded-full bg-muted px-2 py-0.5 text-2xs font-medium text-muted-foreground">{proposal.label}</span>
      <button type="button" onClick={onAccept} className="press inline-flex h-7 items-center gap-1 rounded-full bg-foreground px-3 text-caption font-medium text-background" data-testid="rev-accept">
        <Check className="size-3.5" />接受
      </button>
      <button type="button" onClick={onReject} className="press inline-flex h-7 items-center gap-1 rounded-full px-3 text-caption text-muted-foreground hover:bg-muted hover:text-foreground" data-testid="rev-reject">
        <X className="size-3.5" />拒绝
      </button>
    </div>
  );
}

/** 选中后浮在选区上方的一排动作（玻璃质感胶囊）。按老师意见改：就地展开一个输入框。 */
function SelectionMenu({ selection, locked, onPick, onClose }: { selection: Selection; locked: boolean; onPick: (mode: WbMode, note?: string) => void; onClose: () => void }) {
  const [teacher, setTeacher] = useState(false);
  const [note, setNote] = useState("");
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  useLayoutEffect(() => {
    const width = menu.current?.offsetWidth ?? 320;
    const rect = selection.rect;
    const left = Math.min(Math.max(rect.left + rect.width / 2 - width / 2, 8), window.innerWidth - width - 8);
    const top = rect.top > 64 ? rect.top - 52 : rect.bottom + 10;
    setPos({ left, top });
  }, [selection, teacher]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const modes: WbMode[] = ["rewrite", "expand", "shorten"];
  return createPortal(
    <div ref={menu} style={pos} onMouseDown={(event) => event.preventDefault()}
         className="glass-menu fixed z-[60] flex items-center gap-0.5 rounded-full border border-border/60 p-1 shadow-float [animation:wb-card-in_180ms_var(--ease-apple)_both]"
         data-testid="selection-menu">
      {teacher ? (
        <form className="flex items-center gap-1" onSubmit={(event) => { event.preventDefault(); if (note.trim().length >= 2) onPick("teacher", note.trim()); }}>
          <input autoFocus value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} placeholder="老师怎么说的？比如“论证不够充分”"
                 onMouseDown={(event) => event.stopPropagation()}
                 className="h-8 w-64 rounded-full bg-background/70 px-3 text-body-sm outline-none placeholder:text-muted-foreground" data-testid="teacher-note" />
          <button type="submit" disabled={note.trim().length < 2} className="press h-8 rounded-full bg-foreground px-3 text-caption font-medium text-background disabled:opacity-40">改</button>
          <button type="button" onClick={() => setTeacher(false)} aria-label="返回" className="rounded-full p-1.5 text-muted-foreground hover:bg-muted"><X className="size-3.5" /></button>
        </form>
      ) : (
        <>
          {modes.map((mode) => (
            <button key={mode} type="button" onClick={() => onPick(mode)} data-testid={`sel-${mode}`}
                    className="press inline-flex h-8 items-center gap-1 rounded-full px-3 text-body-sm font-medium hover:bg-foreground/[0.07]">
              {MODE_LABELS[mode]}
              {locked && <LockMark className="text-muted-foreground" />}
            </button>
          ))}
          <span aria-hidden className="mx-0.5 h-4 w-px bg-border" />
          <button type="button" onClick={() => (locked ? onPick("teacher") : setTeacher(true))} data-testid="sel-teacher"
                  className="press inline-flex h-8 items-center gap-1 rounded-full px-3 text-body-sm font-medium hover:bg-foreground/[0.07]">
            按老师意见改
            {locked && <LockMark className="text-muted-foreground" />}
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}
