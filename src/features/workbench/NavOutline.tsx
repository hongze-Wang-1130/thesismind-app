import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, CornerDownRight, ListPlus, PencilLine, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

import { MoreMenu } from "@/components/ui/more-menu";
import { toast } from "@/components/ui/toast";
import { normalizeOutline, stripLeadingNumber, type EditableOutline } from "@/features/draft/OutlineEditor";
import { useWorkflow } from "@/features/draft/useWorkflow";
import { errorText, useWbDoc, wbPath, type WbDoc } from "@/features/workbench/workbenchApi";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/** 左栏目录：挂在它所属的那一步下面（论文正文 / 任务书 / 开题报告……各是各的），三级全列、每章每节能收起；
 *  悬停出「⋯」：改名、后面加一节、加小节、删除——改完存成这一份的新一版，对话里同步补一句（2026-12-09 用户：
 *  “目录应该放到具体的地方……这个目录可以编辑，对应会自动同步到已经有的文件里或者对话记忆里”）。
 *  初稿还没写出来时这里是「大纲」（向导里那一份），改了存回大纲，写初稿按它来。 */

export type NavItem = { id: string; level: number; text: string };
export type NavOp = "rename" | "add_after" | "add_child" | "delete";

// 和后端 workbench_outline._NUMBER 同一套：2.1 / 第3章 / 一、 / （一） / 1、 / 1.
const NUMBER = /^\s*(第\s*[0-9一二三四五六七八九十百]+\s*[章节]|\d+(?:[.．]\d+)+|[（(][一二三四五六七八九十]+[）)]|[一二三四五六七八九十]+、|\d+[、.．](?!\d)|\d+(?=[\s　]))[\s　]*/;
const titleOnly = (text: string) => text.replace(NUMBER, "").trim() || text.trim();

const OP_TEXT: Record<NavOp, string> = { rename: "改名", add_after: "后面加一节", add_child: "加小节", delete: "删除这一节" };

export type NavOutlineModel = {
  items: NavItem[];
  editable: boolean;
  allow: (item: NavItem, op: NavOp) => boolean;
  run: (item: NavItem, op: NavOp, text: string) => Promise<boolean>;
};

/** 一份 Word（论文正文、任务书、开题报告……）的目录：标题来自中间文本视图那一份（同一个查询），改动走工作台的 /heading。 */
export function useDocOutline(projectId: string, doc: string, outline: WbDoc["outline"]): NavOutlineModel {
  const client = useQueryClient();
  const query = useWbDoc(projectId, doc, Boolean(doc) && doc !== "outline");
  const data = query.data;
  return {
    items: outline,
    editable: Boolean(data?.text_view),
    allow: (item, op) => {
      if (op === "rename") return true;
      if (op === "add_child") return item.level < 3 && (item.level > 1 || doc !== "draft" || NUMBER.test(item.text));
      return item.level > 1 || doc !== "draft";          // 论文整章加删会让后面的图表编号整体挪：不在这里做（任务书、开题的“一、二、”可以）
    },
    run: async (item, op, text) => {
      if (!data) return false;
      try {
        const saved = await api.post<{ version_label?: string; unchanged?: boolean }>(wbPath(projectId, "/heading"), {
          doc, version_id: data.version_id, block: item.id, action: op, text,
        });
        if (!saved.unchanged) {
          toast.success("目录已更新", saved.version_label ? `存成了${saved.version_label}` : undefined);
          void client.invalidateQueries({ queryKey: ["workbench-doc", projectId, doc] });
          void client.invalidateQueries({ queryKey: ["project", projectId] });
          void client.invalidateQueries({ queryKey: ["unit-chat", projectId] });
        }
        return true;
      } catch (error) {
        toast.error("没改成", errorText(error));
        void client.invalidateQueries({ queryKey: ["workbench-doc", projectId, doc] });
        return false;
      }
    },
  };
}

/** 初稿写出来以前的「大纲」：向导里那一份（章 / 节 / 小节，编号自动排），改了存回向导；已经下单写初稿就只看。 */
export function useWorkflowOutline(projectId: string, workflowId: string, title: string): NavOutlineModel {
  const client = useQueryClient();
  const { workflow, save } = useWorkflow(workflowId);
  const outline = useMemo(() => (workflow?.outline ? normalizeOutline(workflow.outline, title) : null), [workflow?.outline, title]);
  const items = useMemo<NavItem[]>(() => {
    const out: NavItem[] = [];
    (outline?.chapters ?? []).forEach((chapter, ci) => {
      out.push({ id: `c${ci}`, level: 1, text: `第${ci + 1}章 ${stripLeadingNumber(chapter.title)}` });
      chapter.sections.forEach((section, si) => {
        out.push({ id: `c${ci}s${si}`, level: 2, text: `${ci + 1}.${si + 1} ${section.title}` });
        section.subsections.forEach((sub, ki) => out.push({ id: `c${ci}s${si}k${ki}`, level: 3, text: `${ci + 1}.${si + 1}.${ki + 1} ${sub}` }));
      });
    });
    return out;
  }, [outline]);
  return {
    items,
    editable: Boolean(workflow) && !workflow?.job_id && Boolean(outline),
    allow: (item, op) => op !== "add_child" || item.level < 3,
    run: async (item, op, text) => {
      if (!outline) return false;
      const next: EditableOutline = structuredClone(outline);
      const [, c, s, k] = /^c(\d+)(?:s(\d+))?(?:k(\d+))?$/.exec(item.id) ?? [];
      const ci = Number(c);
      const si = s === undefined ? -1 : Number(s);
      const ki = k === undefined ? -1 : Number(k);
      const chapter = next.chapters[ci];
      if (!chapter) return false;
      const clean = stripLeadingNumber(text);
      if (ki >= 0) {
        const subs = chapter.sections[si].subsections;
        if (op === "rename") subs[ki] = clean;
        else if (op === "add_after") subs.splice(ki + 1, 0, clean);
        else if (op === "delete") subs.splice(ki, 1);
      } else if (si >= 0) {
        const sections = chapter.sections;
        if (op === "rename") sections[si] = { ...sections[si], title: clean };
        else if (op === "add_after") sections.splice(si + 1, 0, { title: clean, subsections: [] });
        else if (op === "add_child") sections[si].subsections.push(clean);
        else if (op === "delete") sections.splice(si, 1);
      } else {
        if (op === "rename") next.chapters[ci] = { ...chapter, title: clean };
        else if (op === "add_after") next.chapters.splice(ci + 1, 0, { title: clean, sections: [] });
        else if (op === "add_child") chapter.sections.push({ title: clean, subsections: [] });
        else if (op === "delete") next.chapters.splice(ci, 1);
      }
      try {
        await save.mutateAsync({ outline: next });
        toast.success("大纲已更新", "写初稿按这一份来");
        void client.invalidateQueries({ queryKey: ["unit-chat", projectId] });
        return true;
      } catch (error) {
        toast.error("没改成", errorText(error));
        return false;
      }
    },
  };
}

export function NavOutline({ model, onJump }: { model: NavOutlineModel; onJump?: (id: string) => void }) {
  const { items, editable, allow, run } = model;
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [editing, setEditing] = useState<{ id: string; op: NavOp } | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  // 收起的章 / 节：它下面更深的条目不显示
  const visible = useMemo(() => {
    const out: { item: NavItem; parent: boolean }[] = [];
    let hideBelow = Infinity;
    items.forEach((item, index) => {
      if (item.level <= hideBelow) hideBelow = Infinity;
      if (item.level > hideBelow) return;
      const parent = (items[index + 1]?.level ?? 0) > item.level;
      out.push({ item, parent });
      if (parent && collapsed.has(item.id)) hideBelow = item.level;
    });
    return out;
  }, [items, collapsed]);

  if (!items.length) return null;

  const start = (item: NavItem, op: NavOp) => {
    setEditing({ id: item.id, op });
    setDraft(op === "rename" ? titleOnly(item.text) : "");
  };
  const submit = async (item: NavItem) => {
    if (!editing || busy) return;
    const text = draft.trim();
    if (editing.op !== "delete" && !text) return;
    setBusy(true);
    const ok = await run(item, editing.op, text);
    setBusy(false);
    if (ok) setEditing(null);
  };
  const indent = (level: number) => ({ paddingLeft: `${(Math.min(level, 3) - 1) * 12}px` });

  return (
    <ul className="mb-1 mt-0.5 border-l border-border/70 pl-1.5 ml-[18px]" data-testid="nav-outline">
      {visible.map(({ item, parent }) => {
        const open = !collapsed.has(item.id);
        const here = editing?.id === item.id ? editing.op : null;
        return (
          <li key={item.id} className="group/toc" style={indent(item.level)}>
            <div className="flex items-center gap-0.5">
              {parent ? (
                <button type="button" aria-label={open ? "收起" : "展开"} aria-expanded={open}
                        onClick={() => setCollapsed((prev) => { const next = new Set(prev); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; })}
                        className="flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground/70 hover:text-foreground">
                  <ChevronRight className={cn("size-3 transition-transform duration-150", open && "rotate-90")} strokeWidth={2.2} />
                </button>
              ) : <span className="size-4 shrink-0" />}
              {here === "rename" ? (
                <InlineInput value={draft} onChange={setDraft} busy={busy} onSubmit={() => void submit(item)} onCancel={() => setEditing(null)}
                             placeholder="新标题" />
              ) : (
                <button type="button" onClick={() => onJump?.(item.id)} title={item.text}
                        className={cn("min-w-0 flex-1 truncate rounded-md py-[3px] pr-1 text-left transition-colors hover:bg-foreground/[0.05]",
                                      item.level <= 1 ? "text-body-sm font-medium text-foreground"
                                        : item.level === 2 ? "text-body-sm text-foreground/75" : "text-[12.5px] text-foreground/60")}>
                  {item.text}
                </button>
              )}
              {editable && !here && (
                <MoreMenu label={`改「${item.text}」`} align="start"
                          className="size-6 opacity-0 transition-opacity group-hover/toc:opacity-100 focus-visible:opacity-100 data-[popup-open]:opacity-100 max-lg:opacity-100 [&_svg]:size-3.5"
                          items={[
                            { key: "rename", label: OP_TEXT.rename, icon: PencilLine, onSelect: () => start(item, "rename") },
                            allow(item, "add_after") && { key: "after", label: OP_TEXT.add_after, icon: ListPlus, onSelect: () => start(item, "add_after") },
                            allow(item, "add_child") && { key: "child", label: OP_TEXT.add_child, icon: CornerDownRight, onSelect: () => start(item, "add_child") },
                            allow(item, "delete") && { key: "sep", separator: true },
                            allow(item, "delete") && { key: "delete", label: OP_TEXT.delete, icon: Trash2, destructive: true, onSelect: () => start(item, "delete") },
                          ]} />
              )}
            </div>
            {(here === "add_after" || here === "add_child") && (
              <div className="flex items-center gap-0.5 py-0.5" style={here === "add_child" ? { paddingLeft: 12 } : undefined}>
                <span className="size-4 shrink-0" />
                <InlineInput value={draft} onChange={setDraft} busy={busy} onSubmit={() => void submit(item)} onCancel={() => setEditing(null)}
                             placeholder={here === "add_child" ? "小节标题" : "新一节的标题"} />
              </div>
            )}
            {here === "delete" && (
              <div className="my-1 ml-4 rounded-lg bg-destructive/[0.06] px-2.5 py-2 text-2xs text-foreground" data-testid="nav-outline-delete">
                <p>删掉这一节和下面的内容？旧版还在修改记录里。</p>
                <div className="mt-1.5 flex gap-1.5">
                  <button type="button" disabled={busy} onClick={() => void submit(item)}
                          className="press rounded-full bg-destructive px-2.5 py-0.5 text-2xs font-medium text-white disabled:opacity-50">
                    {busy ? "正在删" : "删除"}
                  </button>
                  <button type="button" onClick={() => setEditing(null)} className="rounded-full px-2.5 py-0.5 text-2xs text-muted-foreground hover:text-foreground">
                    取消
                  </button>
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function InlineInput({ value, onChange, onSubmit, onCancel, busy, placeholder }: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  busy: boolean;
  placeholder: string;
}) {
  return (
    <input
      autoFocus
      value={value}
      disabled={busy}
      maxLength={60}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); onSubmit(); }
        if (event.key === "Escape") { event.preventDefault(); onCancel(); }
      }}
      onBlur={() => { if (!busy && !value.trim()) onCancel(); }}
      className="min-w-0 flex-1 rounded-md border border-ring/40 bg-background px-1.5 py-[2px] text-body-sm outline-none ring-[3px] ring-ring/20 disabled:opacity-60"
      data-testid="nav-outline-input"
    />
  );
}
