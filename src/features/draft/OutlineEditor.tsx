import { useMutation } from "@tanstack/react-query";
import { Plus, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { api, userCancelled } from "@/lib/api";
import { useUploadProgress } from "@/lib/useUpload";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { UploadProgress } from "@/components/ui/upload-progress";

/** 大纲编辑器：系统生成的和客户自带的都在这一个框里改。
 *
 * 客户可以把导师给的大纲整段粘进来，或直接传 Word / PDF / 文本；服务端认出层级、去掉
 * 各种编号（"一、/1./1.1/（一）"），只留语义标题——成稿时编号按所选学校模板统一加回去，
 * 所以粘的是"一、绪论"、模板要"1 绪论"也不用改。识别结果落到同一个可编辑框里。
 *
 * 三级：章 → 节 → 三级标题。正文按这三级写；这里显示的 1 / 1.1 / 1.1.1 只是看层级用的
 * 位置号，不是成稿编号。
 *
 * 界面以大纲本身为主：每一行就是一行字，点上去就能改；"加一节""加三级标题""删除"是行尾的小图标，
 * 悬停（或聚焦到这一行）才出现，触屏上一直淡淡地显示。主按钮那一排由上层通过 footer 给。
 */
/** origin：服务端那一章 / 那一节的原样（写作要点 points、字数 words、emit_heading……）。编辑器只改标题和三级标题，
 *  对象一路展开传下去（改名、删别的、挪位置它都跟着走），保存时原样带回去——不让改一次标题就丢掉每节的要点和字数
 *  （2026-10-04 对账审计 P1-18）。新加的章节没有 origin，按服务端缺省。 */
export type OutlineSection = { title: string; subsections: string[]; origin?: Record<string, unknown> };
export type OutlineChapter = { title: string; sections: OutlineSection[]; origin?: Record<string, unknown> };
export type EditableOutline = { title: string; chapters: OutlineChapter[] };

type ImportReply = {
  outline: { title?: string; chapters?: { title?: string; sections?: { title?: string; subsections?: unknown }[] }[] };
  stats: { chapters: number; sections: number; subsections: number };
};

// 标题开头的编号（"1 "、"1.2 "、"1.2.1"、"第一章 "、"一、"、"（一）"）——服务端存的是语义标题，
// 但老的生成结果里带着号，显示和保存时都去掉，免得和位置号叠成"1 1 绪论"。
const LEADING_NUMBER = /^(?:第[0-9一二三四五六七八九十百]+[章节]|[（(][0-9一二三四五六七八九十]+[)）]|[0-9]+(?:[.．][0-9]+)*[、.．)）]?|[一二三四五六七八九十]+[、.．])[\s　]*/;

export function stripLeadingNumber(text: string): string {
  let value = String(text ?? "").trim();
  let previous = "";
  // 叠了几层就剥几层（"1 1 绪论"）
  while (value && value !== previous) {
    previous = value;
    const next = value.replace(LEADING_NUMBER, "").trim();
    // 剥完什么都不剩说明这个"号"就是标题本身（比如一节叫"5G"），保留
    if (next) value = next;
    else break;
  }
  return value;
}

export function normalizeOutline(raw: unknown, title: string): EditableOutline {
  const value = (raw ?? {}) as ImportReply["outline"];
  return {
    title,
    chapters: (value.chapters ?? []).map((chapter) => ({
      origin: (chapter ?? undefined) as Record<string, unknown> | undefined,
      title: stripLeadingNumber(String(chapter?.title ?? "")),
      sections: (chapter?.sections ?? []).map((section) => ({
        origin: (section ?? undefined) as Record<string, unknown> | undefined,
        title: stripLeadingNumber(String(section?.title ?? "")),
        subsections: Array.isArray(section?.subsections)
          ? (section!.subsections as unknown[])
              .map((item) => stripLeadingNumber(typeof item === "string" ? item : String((item as { title?: string })?.title ?? "")))
              .filter(Boolean)
          : [],
      })),
    })),
  };
}

const ACCEPT = ".docx,.pdf,.txt,.md";

/** footer 拿到的：有没有没保存的改动、正在保存吗、保存一下 */
export type OutlineFooterState = { dirty: boolean; saving: boolean; save: () => Promise<void>; empty: boolean };

export function OutlineEditor({
  workflowId,
  title,
  value,
  onSave,
  saving,
  toolbarStart,
  footer,
  onImported,
}: {
  workflowId: string;
  title: string;
  /** 服务端当前保存的大纲；为 null 表示还没有 */
  value: EditableOutline | null;
  onSave: (outline: EditableOutline) => Promise<unknown>;
  saving: boolean;
  /** 大纲上方那一行最左边的动作（如「重新生成」），由上层决定 */
  toolbarStart?: ReactNode;
  /** 大纲下面那一排（主按钮：生成 / 保存 / 下一步），由上层按状态给 */
  footer?: (state: OutlineFooterState) => ReactNode;
  /** 换成了客户自己的大纲（粘贴 / 上传识别出来的）：上层据此不再给它挂「AI 生成 · 仅供参考」 */
  onImported?: () => void;
}) {
  const [outline, setOutline] = useState<EditableOutline>(value ?? { title, chapters: [] });
  const [dirty, setDirty] = useState(false);
  const [importing, setImporting] = useState(false);
  const [pasted, setPasted] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  // 服务端那份变了（重新生成 / 别处保存），本地没改动就跟过去
  useEffect(() => {
    if (!dirty && value) setOutline(value);
  }, [value, dirty]);

  const update = (next: EditableOutline) => {
    setOutline(next);
    setDirty(true);
  };

  // 选文件导入时的上传进度（2026-12 收拢，补上一批没接的大纲导入）：文件名 · 已上传 x% · 取消，传完换成“正在识别”
  const progress = useUploadProgress();
  const recognise = useMutation({
    mutationFn: (input: { text?: string; file?: File }) => {
      const form = new FormData();
      form.append("workflow_id", workflowId);
      if (input.file) form.append("file", input.file);
      else form.append("text", input.text ?? "");
      if (input.file) return progress.track(input.file.name, (options) => api.upload<ImportReply>("/preview/outline/import", form, options));
      return api.upload<ImportReply>("/preview/outline/import", form);
    },
    onSuccess: (reply) => {
      update(normalizeOutline(reply.outline, title));
      onImported?.();
      setImporting(false);
      setPasted("");
      toast.success(
        `已识别 ${reply.stats.chapters} 章 ${reply.stats.sections} 节`,
        "编号已去掉，生成全文时按所选模板统一加。不对的地方直接在下面改。",
      );
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没认出来", (error as Error).message); },
    meta: { quiet: true },
  });

  const chapters = outline.chapters;
  const setChapter = (index: number, chapter: OutlineChapter) =>
    update({ ...outline, chapters: chapters.map((item, i) => (i === index ? chapter : item)) });
  const setSection = (ci: number, si: number, section: OutlineSection) =>
    setChapter(ci, { ...chapters[ci], sections: chapters[ci].sections.map((item, i) => (i === si ? section : item)) });
  const save = async () => {
    await onSave(outline);
    setDirty(false);
  };

  return (
    <div className="space-y-4">
      {/* 大纲上方一行小字：从哪来（重新生成 / 用我自己的） */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {toolbarStart}
        <TextButton onClick={() => setImporting((open) => !open)} aria-expanded={importing}>
          <Upload />
          用我自己的大纲
        </TextButton>
        {dirty && <span className="ml-auto text-body-sm text-warning" aria-live="polite">有改动还没保存</span>}
      </div>

      {importing && (
        <div className="space-y-3 rounded-xl bg-muted/50 p-4 animate-in fade-in slide-in-from-top-1 duration-200 motion-reduce:animate-none">
          <Textarea
            rows={6}
            value={pasted}
            className="bg-background"
            placeholder={"把大纲整段粘进来，一行一个标题，编号随意：\n一、绪论\n（一）研究背景\n1. 国内研究现状"}
            onChange={(event) => setPasted(event.target.value)}
          />
          <div className="flex flex-wrap items-center gap-4">
            <Button
              size="sm"
              loading={recognise.isPending && !recognise.variables?.file}
              disabled={!pasted.trim() || recognise.isPending}
              onClick={() => recognise.mutate({ text: pasted })}
            >
              识别粘贴的内容
            </Button>
            <TextButton
              loading={recognise.isPending && Boolean(recognise.variables?.file)}
              disabled={recognise.isPending}
              onClick={() => fileInput.current?.click()}
            >
              或选一个文件（Word / PDF / 文本）
            </TextButton>
            <input
              ref={fileInput}
              type="file"
              accept={ACCEPT}
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) recognise.mutate({ file });
                event.target.value = "";
              }}
            />
          </div>
          <UploadProgress upload={progress} processingLabel="已上传，正在识别…" />
        </div>
      )}

      {chapters.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">还没有大纲：点「生成大纲」让系统按题目和文献起一份，或用自己的。</p>
      ) : (
        <ol className="divide-y divide-border/60">
          {chapters.map((chapter, ci) => (
            <li key={ci} className="py-3 first:pt-0">
              <Row
                label={`${ci + 1}`}
                value={chapter.title}
                placeholder="章标题"
                level={1}
                onChange={(text) => setChapter(ci, { ...chapter, title: text })}
                onAdd={() => setChapter(ci, { ...chapter, sections: [...chapter.sections, { title: "", subsections: [] }] })}
                addLabel="在这一章里加一节"
                onDelete={() => update({ ...outline, chapters: chapters.filter((_, i) => i !== ci) })}
                deleteLabel="删除这一章"
              />
              {chapter.sections.map((section, si) => (
                <div key={si}>
                  <Row
                    label={`${ci + 1}.${si + 1}`}
                    value={section.title}
                    placeholder="节标题"
                    level={2}
                    onChange={(text) => setSection(ci, si, { ...section, title: text })}
                    onAdd={() => setSection(ci, si, { ...section, subsections: [...section.subsections, ""] })}
                    addLabel="在这一节里加三级标题"
                    onDelete={() => setChapter(ci, { ...chapter, sections: chapter.sections.filter((_, i) => i !== si) })}
                    deleteLabel="删除这一节"
                  />
                  {section.subsections.map((sub, ki) => (
                    <Row
                      key={ki}
                      label={`${ci + 1}.${si + 1}.${ki + 1}`}
                      value={sub}
                      placeholder="三级标题"
                      level={3}
                      onChange={(text) => setSection(ci, si, { ...section, subsections: section.subsections.map((item, i) => (i === ki ? text : item)) })}
                      onDelete={() => setSection(ci, si, { ...section, subsections: section.subsections.filter((_, i) => i !== ki) })}
                      deleteLabel="删除这条三级标题"
                    />
                  ))}
                </div>
              ))}
            </li>
          ))}
        </ol>
      )}

      <TextButton onClick={() => update({ ...outline, chapters: [...chapters, { title: "", sections: [] }] })}>
        <Plus />
        加一章
      </TextButton>

      {footer?.({ dirty, saving, save, empty: chapters.length === 0 })}
    </div>
  );
}

function Row({
  label, value, placeholder, onChange, onDelete, deleteLabel, onAdd, addLabel, level,
}: {
  label: string; value: string; placeholder: string; onChange: (text: string) => void;
  onDelete: () => void; deleteLabel: string; onAdd?: () => void; addLabel?: string; level: 1 | 2 | 3;
}) {
  return (
    <div
      className={cn(
        "group flex items-center gap-2 rounded-lg transition-colors hover:bg-muted/50 focus-within:bg-muted/50",
        level === 2 && "pl-5 sm:pl-6",
        level === 3 && "pl-10 sm:pl-12",
      )}
    >
      <span className={cn("w-9 shrink-0 text-right tabular-nums text-muted-foreground", level === 1 ? "text-body-sm" : "text-xs")} data-no-convert>{label}</span>
      <input
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        className={cn(
          "min-w-0 flex-1 rounded-md bg-transparent px-1.5 outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring/40",
          level === 1 && "h-9 text-body-lg font-medium",
          level === 2 && "h-8 text-sm",
          level === 3 && "h-7 text-body-sm text-foreground/85",
        )}
        onChange={(event) => onChange(event.target.value)}
      />
      {/* 行尾小图标：悬停 / 聚焦这一行才出来；触屏没有悬停，就一直淡淡地显示 */}
      <span className="flex shrink-0 items-center opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-60">
        {onAdd && (
          <button
            type="button"
            aria-label={addLabel}
            title={addLabel}
            onClick={onAdd}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Plus className="size-3.5" />
          </button>
        )}
        <button
          type="button"
          aria-label={deleteLabel}
          title={deleteLabel}
          onClick={onDelete}
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-destructive"
        >
          <Trash2 className="size-3.5" />
        </button>
      </span>
    </div>
  );
}
