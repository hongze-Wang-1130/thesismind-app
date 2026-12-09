import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ClipboardType, Download, FileText, ListChecks, ScanText, Sparkles, Upload } from "lucide-react";

import { api, ApiError, userCancelled } from "@/lib/api";
import { downloadFigure } from "@/lib/download";
import { useUploadProgress } from "@/lib/useUpload";
import { fmtBJMonthDayTime } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { PayTag } from "@/features/billing/PayTag";
import { FileDrop } from "@/components/ui/file-drop";
import { useDownload } from "@/components/ui/use-download";
import { MoreMenu } from "@/components/ui/more-menu";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { Dot, TextButton } from "@/components/ui/text-button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { LoadError } from "@/components/ui/load-error";
import { copyText } from "@/features/tools/clipboard";
import { DocReader } from "@/features/rewrite/DocReader";
import { ResultCard, type CardState } from "@/features/rewrite/ResultCard";
import { SelectionBar, type BarAction } from "@/features/rewrite/SelectionBar";
import { SidePanel, type PanelTab, type RunState } from "@/features/rewrite/SidePanel";
import { readSelection, wholeBlock } from "@/features/rewrite/selection";
import {
  API,
  actionLabel,
  displayOrder,
  plainText,
  POLISH_STYLES,
  type BatchReply,
  type Block,
  type DocSummary,
  type DocView,
  type Patch,
  type Proposal,
  type Segment,
} from "@/features/rewrite/types";

/** 段落改写（/tools/paragraph-rewrite，2026-10-11 上线）：照 WPS AI「帮我改」、Word Copilot 的做法——
 *
 *  1. 上传 Word（或粘贴文字）：服务器本地读出全文，排成一页能选字的阅读区；
 *  2. 划选一段（单段内或跨段都行）或点段落左边的「改这一段」，浮出磨砂工具条：润色 ▸、纠错、缩写、扩写、重写、换同义词、续写，
 *     或者写一句想怎么改；结果卡片插在那一段下面，1–3 个候选对照着挑，替换 / 插到下方 / 再换一批 / 放弃；
 *  3. 采纳的每一处进「修改记录」，能逐条撤销；段落左边有“已改”小圆点；
 *  4. 「全文纠错」「全文润色」分批跑完（能中途停），逐条建议卡采纳 / 忽略 / 全部采纳；改过的段不再查；
 *  5. 下载：原格式的 Word（改好的直接写进去），或者修订版（Word 修订标记，老师能逐条接受或拒绝）；粘贴的还能直接复制全文。
 *
 *  论文的编号放在地址里（?doc=…）：刷新、后退都还在；左上角「返回」回到这个工具的最初状态（lib/pageMap.ts）。 */

const ACCEPT = ".docx,.doc,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword,application/pdf";

export function RewriteTool() {
  const [params, setParams] = useSearchParams();
  const docId = params.get("doc") ?? "";
  if (docId) return <Workspace key={docId} docId={docId} onClose={() => setParams({}, { replace: false })} />;
  return <Start onOpen={(id) => setParams({ doc: id })} />;
}

/* ───────────────────────── 开始：上传或粘贴 ───────────────────────── */

function Start({ onOpen }: { onOpen: (id: string) => void }) {
  const [mode, setMode] = useState<"upload" | "paste">("upload");
  const [text, setText] = useState("");
  const qc = useQueryClient();
  const recent = useQuery({ queryKey: ["rewrite-docs"], queryFn: () => api.get<{ items: DocSummary[] }>(`${API}/docs`) });

  const opened = (doc: DocView) => {
    qc.setQueryData(["rewrite-doc", doc.id], doc);
    qc.invalidateQueries({ queryKey: ["rewrite-docs"] });
    onOpen(doc.id);
  };
  // 上传进度（文件名 · 已上传 x% · 取消）：FileDrop 里画（2026-12 等待反馈补齐；50MB 的 Word 慢网要传一两分钟）
  const progress = useUploadProgress();
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file, file.name);
      return progress.track(file.name, (options) => api.upload<DocView>(`${API}/upload`, form, options));
    },
    onSuccess: opened,
    onError: (error) => { if (!userCancelled(error)) toast.error("没有读出来", (error as Error).message); },
    meta: { quiet: true },
  });
  const paste = useMutation({
    mutationFn: () => api.post<DocView>(`${API}/paste`, { text }),
    onSuccess: opened,
    onError: (error) => { if (!userCancelled(error)) toast.error("没有开始", (error as Error).message); },
    meta: { quiet: true },
  });
  const hide = useMutation({
    mutationFn: (id: string) => api.del(`${API}/docs/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rewrite-docs"] });
      toast.success("已从列表里删除");
    },
    onError: (error) => toast.error("没有删掉", (error as Error).message),
    meta: { quiet: true },
  });

  const pick = (file: File | undefined | null) => {
    if (!file) return;
    if (/\.pdf$/i.test(file.name)) {
      toast.info("PDF 暂时不支持", "请先用 Word 或 WPS 把 PDF 转成 Word（.docx）再上传");
      return;
    }
    if (!/\.docx?$/i.test(file.name)) {
      toast.info("只接受 Word 文件", "请上传 .docx（老版 .doc 也可以）");
      return;
    }
    upload.mutate(file);
  };
  const count = text.replace(/\s+/g, "").length;

  return (
    <div className="space-y-6">
      <Surface className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented<"upload" | "paste">
            variant="tint"
            className="glass-menu glass-flat"
            ariaLabel="怎么给出要改的文字"
            value={mode}
            onChange={setMode}
            options={[{ value: "upload", label: "上传 Word" }, { value: "paste", label: "粘贴文字" }]}
          />
          <p className="text-body-sm text-muted-foreground">选中哪里改哪里，改完下载原格式的 Word</p>
        </div>
        {mode === "upload" ? (
          <>
            {/* 选文件那一块和别的工具同一个（components/ui/file-drop.tsx）：传的时候框里是进度条，没成功留一行能重试 */}
            <FileDrop
              accept={ACCEPT}
              label="选择论文（Word），或拖到这里"
              hint=".docx / .doc，最大 50 MB"
              busy={upload.isPending}
              busyLabel="已上传，正在读全文…"
              onFiles={([file]) => pick(file)}
              upload={progress}
              error={upload.error}
              className="py-10"
            />
          </>
        ) : (
          <div className="space-y-3">
            <Textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="把要改的文字粘贴到这里，一段或几段都行"
              className="min-h-52 text-body-lg leading-7"
              maxLength={60000}
            />
            <div className="flex items-center gap-3">
              <Button loading={paste.isPending} disabled={count < 2} onClick={() => paste.mutate()}>
                <ClipboardType className="size-4" />
                开始修改
                <PayTag product="paragraph-rewrite" />
              </Button>
              <span className="text-body-sm tabular-nums text-muted-foreground">{count} 字</span>
            </div>
          </div>
        )}
      </Surface>

      {recent.data?.items?.length ? (
        <section className="space-y-2">
          <h2 className="px-1 text-body-sm font-medium text-muted-foreground">最近改过的（保留 30 天）</h2>
          <ul className="divide-y divide-border/60 rounded-2xl border border-border/70 bg-card">
            {recent.data.items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                <FileText className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen(item.id)}>
                  <span className="block truncate text-body font-medium">{item.title || item.file_name || "粘贴的文字"}</span>
                  <span className="flex flex-wrap items-center gap-1.5 text-caption text-muted-foreground">
                    {item.kind === "paste" ? "粘贴的文字" : "上传的 Word"}
                    <Dot />
                    {item.edits ? `改了 ${item.edits} 处` : "还没改"}
                    <Dot />
                    {fmtBJMonthDayTime(item.updated_at)}
                  </span>
                </button>
                <TextButton onClick={() => onOpen(item.id)}>打开</TextButton>
                <TextButton tone="danger" loading={hide.isPending && hide.variables === item.id} disabled={hide.isPending} onClick={() => hide.mutate(item.id)}>删除</TextButton>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/* ───────────────────────── 工作区 ───────────────────────── */

type Pending = { segments: Segment[]; act: BarAction; card: CardState };
type Bar = { segments: Segment[]; rect: DOMRect | null; chars: number; pinned: boolean };

function useCoarse(): boolean {
  const query = "(pointer: coarse), (max-width: 639px)";
  const [coarse, setCoarse] = useState(() => typeof window !== "undefined" && window.matchMedia?.(query).matches);
  useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) return;
    const update = () => setCoarse(media.matches);
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);
  return Boolean(coarse);
}

function errorDetail(error: unknown): { code: string; message: string } {
  if (error instanceof ApiError) {
    const detail = error.detail as { code?: string; message?: string } | string | null;
    if (detail && typeof detail === "object") return { code: String(detail.code || ""), message: String(detail.message || error.message) };
    return { code: "", message: error.message };
  }
  return { code: "", message: (error as Error)?.message || "请稍后再试" };
}

function Workspace({ docId, onClose }: { docId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const key = useMemo(() => ["rewrite-doc", docId], [docId]);
  const query = useQuery({ queryKey: key, queryFn: () => api.get<DocView>(`${API}/docs/${docId}`), staleTime: Infinity, retry: 1 });
  const doc = query.data;
  const order = useMemo(() => (doc ? displayOrder(doc.blocks, doc.inserted) : []), [doc]);
  const orderRef = useRef(order);
  orderRef.current = order;
  const coarse = useCoarse();
  const navigate = useNavigate();

  const rootRef = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<Bar | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  pendingRef.current = pending;
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<PanelTab>("edits");
  const [sheet, setSheet] = useState(false);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [revealId, setRevealId] = useState<string | null>(null);
  const [run, setRun] = useState<RunState | null>(null);
  const stopRef = useRef(false);

  const update = useCallback((fn: (old: DocView) => DocView) => {
    qc.setQueryData<DocView>(key, (old) => (old ? fn(old) : old));
  }, [qc, key]);

  const applyPatch = useCallback((patch: Patch, dropSuggestions: string[] = []) => {
    const changed = new Map(patch.blocks.map((b) => [b.id, b]));
    update((old) => ({
      ...old,
      blocks: old.blocks.map((b) => changed.get(b.id) ?? b),
      inserted: patch.inserted ?? old.inserted,
      edits: patch.edits ?? old.edits,
      done: patch.done ?? old.done,
      suggestions: dropSuggestions.length ? old.suggestions.filter((s) => !dropSuggestions.includes(s.id)) : old.suggestions,
    }));
    qc.invalidateQueries({ queryKey: ["rewrite-docs"] });
  }, [update, qc]);

  /* ── 选区 → 工具条 ── */
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !doc) return;
    let timer = 0;
    const read = () => {
      if (pendingRef.current) return;
      const active = document.activeElement;
      if (active && active.closest?.("[data-rw-bar]")) return;            // 正在工具条的输入框里写要求
      const picked = readSelection(root, orderRef.current);
      setBar((current) => (picked ? { ...picked, pinned: false } : current?.pinned ? current : null));
    };
    const soon = () => window.setTimeout(read, 0);
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(read, 220);
    };
    const onScroll = () => {
      setBar((current) => {
        if (!current) return current;
        if (current.pinned) {
          // 「改这一段」：工具条跟着那一段走
          const el = root.querySelector<HTMLElement>(`[data-block="${current.segments[0]?.block}"]`);
          return el ? { ...current, rect: el.getBoundingClientRect() } : current;
        }
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return current;
        return { ...current, rect: selection.getRangeAt(0).getBoundingClientRect() };
      });
    };
    document.addEventListener("selectionchange", later);
    root.addEventListener("mouseup", soon);
    root.addEventListener("keyup", soon);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", later);
      root.removeEventListener("mouseup", soon);
      root.removeEventListener("keyup", soon);
      window.removeEventListener("scroll", onScroll);
    };
  }, [doc]);

  // Esc 收起工具条
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setBar(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onWhole = useCallback((block: Block) => {
    if (pendingRef.current) return;
    window.getSelection()?.removeAllRanges();
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-block="${block.id}"]`);
    setBar({ segments: wholeBlock(block), rect: el?.getBoundingClientRect() ?? null, chars: block.text.length, pinned: true });
  }, []);

  // 手机上点一下段落（没选字）就是“改这一段”
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !coarse) return;
    const onClick = (event: MouseEvent) => {
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) return;
      const el = (event.target as HTMLElement).closest<HTMLElement>("[data-block]");
      const block = orderRef.current.find((b) => b.id === el?.dataset.block);
      if (block?.editable) onWhole(block);
    };
    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, [coarse, onWhole, doc]);

  /* ── 跳到某一段并闪一下 ── */
  const jump = useCallback((blockId: string) => {
    setSheet(false);
    setRevealId(blockId);
  }, []);
  useEffect(() => {
    if (!revealId) return;
    let tries = 0;
    let timer = 0;
    const go = () => {
      const el = rootRef.current?.querySelector<HTMLElement>(`[data-block="${revealId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setFlashId(revealId);
        window.setTimeout(() => setFlashId((current) => (current === revealId ? null : current)), 1700);
        setRevealId(null);
        return;
      }
      if (tries++ < 20) timer = window.setTimeout(go, 80);
    };
    go();
    return () => window.clearTimeout(timer);
  }, [revealId]);

  /* ── 选中就改 ── */
  const runAction = useCallback(async (segments: Segment[], act: BarAction, again?: string) => {
    setBar(null);
    window.getSelection()?.removeAllRanges();
    const label = actionLabel(act.action, act.style);
    setPending({ segments, act, card: { kind: "loading", label } });
    try {
      const proposal = await api.post<Proposal>(`${API}/docs/${docId}/rewrite`, {
        segments, action: act.action, style: act.style, instruction: act.instruction, again,
      });
      setPending({ segments: proposal.segments, act, card: { kind: "ready", proposal } });
    } catch (error) {
      if (userCancelled(error)) {
        setPending(null);
        return;
      }
      const { code, message } = errorDetail(error);
      if (error instanceof ApiError && error.status === 422) {
        setPending({ segments, act, card: { kind: "failed", label, message, retry: code !== "nothing_to_fix" } });
        return;
      }
      setPending(null);
      toast.error("这次没有改成", message);
    }
  }, [docId]);

  const closeCard = useCallback(() => {
    const current = pendingRef.current;
    if (current?.card.kind === "ready") {
      api.post(`${API}/docs/${docId}/dismiss`, { proposals: [current.card.proposal.id] }).catch(() => undefined);
    }
    setPending(null);
  }, [docId]);

  const acceptCandidate = useCallback(async (candidateId: string, mode: "replace" | "insert") => {
    const current = pendingRef.current;
    if (!current || current.card.kind !== "ready") return;
    setBusy(true);
    try {
      const patch = await api.post<Patch>(`${API}/docs/${docId}/accept`, {
        proposal: current.card.proposal.id, candidate: candidateId, mode,
      });
      applyPatch(patch);
      setPending(null);
      const target = mode === "insert" ? patch.edit?.blocks[patch.edit.blocks.length - 1] : patch.edit?.blocks[0];
      if (target) setFlashId(target);
      toast.success(mode === "insert" ? "已插到下方" : "已替换", "在「修改记录」里可以撤销");
    } catch (error) {
      const { code, message } = errorDetail(error);
      toast.error("没有改上", message);
      if (code === "proposal_stale" || code === "proposal_missing") setPending(null);
    } finally {
      setBusy(false);
    }
  }, [docId, applyPatch]);

  const undo = useCallback(async (editId: string) => {
    setBusy(true);
    try {
      const patch = await api.post<Patch>(`${API}/docs/${docId}/edits/${editId}/undo`, {});
      applyPatch(patch);
      toast.success("已撤销");
    } catch (error) {
      toast.error("没有撤销", errorDetail(error).message);
    } finally {
      setBusy(false);
    }
  }, [docId, applyPatch]);

  /* ── 全文建议 ── */
  const acceptSuggestion = useCallback(async (proposal: Proposal) => {
    setBusy(true);
    try {
      const patch = await api.post<Patch>(`${API}/docs/${docId}/accept`, {
        proposal: proposal.id, candidate: proposal.candidates[0]?.id, mode: "replace",
      });
      applyPatch(patch, [proposal.id]);
    } catch (error) {
      const { code, message } = errorDetail(error);
      if (code === "proposal_stale" || code === "proposal_missing" || code === "proposal_used") {
        update((old) => ({ ...old, suggestions: old.suggestions.filter((s) => s.id !== proposal.id) }));
        toast.info("这条建议用不上了", message);
      } else {
        toast.error("没有改上", message);
      }
    } finally {
      setBusy(false);
    }
  }, [docId, applyPatch, update]);

  const dismissSuggestion = useCallback((proposal: Proposal) => {
    update((old) => ({ ...old, suggestions: old.suggestions.filter((s) => s.id !== proposal.id) }));
    api.post(`${API}/docs/${docId}/dismiss`, { proposals: [proposal.id] }).catch(() => undefined);
  }, [docId, update]);

  const acceptAll = useCallback(async () => {
    const ids = (qc.getQueryData<DocView>(key)?.suggestions ?? []).map((s) => s.id);
    if (!ids.length) return;
    setBusy(true);
    try {
      const patch = await api.post<Patch>(`${API}/docs/${docId}/accept-all`, { proposals: ids });
      applyPatch(patch, [...(patch.accepted ?? []), ...(patch.skipped ?? []).map((s) => s.proposal)]);
      const skipped = patch.skipped?.length ?? 0;
      toast.success(`采纳了 ${patch.accepted?.length ?? 0} 条`, skipped ? `${skipped} 条所在的段后来改过，用不上了` : "在「修改记录」里可以逐条撤销");
    } catch (error) {
      toast.error("没有改上", errorDetail(error).message);
    } finally {
      setBusy(false);
    }
  }, [qc, key, docId, applyPatch]);

  const startRun = useCallback(async (op: "proofread" | "polish", style = "quick") => {
    const current = qc.getQueryData<DocView>(key);
    if (!current || run?.running) return;
    const done = new Set(current.done[op] ?? []);
    const queue = orderRef.current.filter((b) => b.editable && b.kind !== "heading" && b.kind !== "toc" && b.kind !== "inserted"
      && !b.changed && !done.has(b.id) && !(op === "polish" && b.kind === "cell"));
    const label = op === "proofread" ? "全文纠错" : `全文润色 · ${POLISH_STYLES.find((s) => s.id === style)?.label ?? "快速润色"}`;
    setTab("suggestions");
    if (!queue.length) {
      toast.info(op === "proofread" ? "全文都查过了" : "全文都润色过了", "改过的段和查过的段不会再查");
      return;
    }
    const budget = current.limits.batch_max_chars[op];
    const batches: Block[][] = [];
    let chunk: Block[] = [];
    let size = 0;
    for (const block of queue) {
      if (chunk.length && (size + block.text.length > budget || chunk.length >= current.limits.batch_max_blocks)) {
        batches.push(chunk);
        chunk = [];
        size = 0;
      }
      chunk.push(block);
      size += block.text.length;
    }
    if (chunk.length) batches.push(chunk);
    stopRef.current = false;
    let checked = 0;
    let kept = 0;
    setRun({ op, label, done: 0, total: queue.length, running: true });
    for (const batch of batches) {
      if (stopRef.current) break;
      try {
        const reply = await api.post<BatchReply>(`${API}/docs/${docId}/batch`, { op, style, blocks: batch.map((b) => b.id) });
        checked += batch.length;
        kept += reply.kept.length;
        update((old) => ({
          ...old,
          done: reply.done ?? old.done,
          suggestions: [...old.suggestions, ...reply.suggestions.filter((s) => !old.suggestions.some((o) => o.id === s.id))],
        }));
        setRun((state) => state && {
          ...state, done: Math.min(state.total, checked),
          message: kept ? `有 ${kept} 段没改好，原文保留` : undefined,
        });
      } catch (error) {
        if (!userCancelled(error)) toast.error(`${label}停下了`, errorDetail(error).message);
        setRun((state) => state && { ...state, running: false, stopped: true });
        return;
      }
    }
    setRun((state) => state && { ...state, running: false, stopped: stopRef.current, done: stopRef.current ? state.done : state.total });
  }, [qc, key, run?.running, docId, update]);

  /* ── 下载、复制 ── */
  // 导出 Word 要服务端现排一遍：按钮转圈、防重复点、下完提示文件名（components/ui/use-download.ts）
  const downloads = useDownload();
  const runDownload = downloads.run;
  const download = useCallback((mode: "clean" | "tracked") => {
    const title = (doc?.title || "论文").replace(/[\\/:*?"<>|\s]+/g, "").slice(0, 40) || "论文";
    void runDownload(mode, () => downloadFigure(`${API}/docs/${docId}/export?mode=${mode}`, `${title}-${mode === "tracked" ? "修订版" : "修改后"}.docx`));
  }, [doc?.title, docId, runDownload]);

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72 rounded-xl" />
        <Skeleton className="h-[60vh] rounded-2xl" />
      </div>
    );
  }
  if (query.isError || !doc) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return missing ? (
      <Surface className="space-y-3 text-center">
        <p className="text-body-lg">这份论文找不到了，可能已过 30 天被清理。</p>
        <Button variant="outline" onClick={onClose}>重新上传</Button>
      </Surface>
    ) : (
      <LoadError error={query.error} onRetry={() => query.refetch()} />
    );
  }

  const activeEdits = doc.edits.filter((e) => e.status === "active").length;
  // 老师开着修订改过、还没接受或拒绝的段不能在这里改（改了修订就乱了）：多的时候在顶上说一声，不让人以为是坏了
  const tracked = doc.blocks.filter((b) => !b.editable && (b.reason ?? "").includes("修订")).length;
  const mark = pending?.segments ?? (bar?.pinned ? bar.segments : null);
  const lastBlock = pending ? pending.segments[pending.segments.length - 1]?.block ?? null : null;
  const card = pending ? (
    <ResultCard
      key={pending.card.kind === "ready" ? pending.card.proposal.id : pending.card.kind}
      state={pending.card}
      busy={busy}
      onAccept={acceptCandidate}
      onAgain={() => {
        const again = pending.card.kind === "ready" ? pending.card.proposal.id : undefined;
        runAction(pending.segments, pending.act, again);
      }}
      onClose={closeCard}
    />
  ) : null;
  const panel = (
    <SidePanel
      tab={tab}
      onTab={setTab}
      edits={doc.edits}
      suggestions={doc.suggestions}
      run={run}
      busy={busy}
      onStop={() => { stopRef.current = true; }}
      onUndo={undo}
      onJump={jump}
      onAccept={acceptSuggestion}
      onDismiss={dismissSuggestion}
      onAcceptAll={acceptAll}
    />
  );

  return (
    <div className="space-y-4">
      <div className="glass-menu glass-flat sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-2xl px-3 py-2">
        <div className="min-w-0 flex-1 px-1">
          <p className="truncate text-body font-medium">{doc.title || doc.file_name || "粘贴的文字"}</p>
          <p className="truncate text-caption text-muted-foreground">
            {doc.kind === "paste" ? "粘贴的文字" : doc.converted ? "老版 .doc 已转成 .docx" : "上传的 Word"}
            {" · "}
            {activeEdits ? `已改 ${activeEdits} 处` : "选中文字就能改"}
          </p>
        </div>
        <Button size="sm" variant="ghost" disabled={Boolean(run?.running)} onClick={() => startRun("proofread")}>
          <ScanText className="size-3.5" />
          全文纠错
        </Button>
        <MoreMenu
          label="全文润色"
          align="end"
          className="size-auto h-8 gap-1.5 rounded-md px-3 text-sm font-medium text-foreground hover:bg-accent"
          items={POLISH_STYLES.filter((s) => s.id !== "concise").map((s) => ({
            key: s.id,
            label: s.label,
            onSelect: () => startRun("polish", s.id),
            disabled: Boolean(run?.running),
          }))}
        >
          <Sparkles className="size-3.5" />
          全文润色
        </MoreMenu>
        <Button size="sm" loading={downloads.busy("clean")} onClick={() => download("clean")}>
          <Download className="size-3.5" />
          下载 Word
        </Button>
        <MoreMenu
          items={[
            { key: "tracked", label: downloads.busy("tracked") ? "正在导出修订版…" : "下载修订版（老师可逐条接受）", icon: Download, onSelect: () => download("tracked"), disabled: downloads.busy("tracked") },
            { key: "copy", label: "复制全文", icon: ClipboardType,
              onSelect: () => copyText(order.map((b) => plainText(b.text)).filter(Boolean).join("\n"), "已复制全文") },
            { key: "sep", separator: true },
            { key: "new", label: "换一份论文", icon: Upload, onSelect: () => navigate("/tools/paragraph-rewrite") },
          ]}
        />
        <Button size="sm" variant="outline" className="lg:hidden" onClick={() => setSheet(true)}>
          <ListChecks className="size-3.5" />
          {run?.running ? `${run.done}/${run.total}` : doc.suggestions.length ? `建议 ${doc.suggestions.length}` : `记录 ${activeEdits}`}
        </Button>
      </div>

      {tracked > 0 && (
        <p className="px-1 text-body-sm text-muted-foreground">
          有 {tracked} 段带着还没处理的修订（字是灰的），这几段先在 Word 或 WPS 里接受或拒绝修订、再上传才能改；别的段照常改。
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <article className="rounded-2xl border border-border/70 bg-card px-5 py-8 surface-shadow sm:px-14 sm:py-12">
          <DocReader
            order={order}
            pending={mark}
            flashId={flashId}
            card={card}
            cardAfter={lastBlock}
            onWhole={onWhole}
            revealId={revealId}
            rootRef={rootRef}
          />
        </article>
        <aside className="hidden lg:block">
          <div className="sticky top-36 max-h-[calc(100vh-10rem)] overflow-y-auto pb-6 pr-1">{panel}</div>
        </aside>
      </div>

      {bar && !pending && (
        <div data-rw-bar="">
          <SelectionBar
            rect={bar.rect}
            docked={coarse}
            chars={bar.chars}
            limit={doc.limits.selection_max_chars}
            instructionLimit={doc.limits.instruction_max_chars}
            onAction={(act) => runAction(bar.segments, act)}
            onClose={() => {
              setBar(null);
              window.getSelection()?.removeAllRanges();
            }}
          />
        </div>
      )}

      <Sheet open={sheet} onOpenChange={setSheet} title="修改记录与全文建议">
        {panel}
      </Sheet>
    </div>
  );
}
