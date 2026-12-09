import { useMutation } from "@tanstack/react-query";
import { Menu } from "@base-ui/react/menu";
import { Check, ChevronDown, CircleAlert, FileText, Plus, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { api } from "@/lib/api";
import { useUploadProgress } from "@/lib/useUpload";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Disclosure } from "@/components/ui/disclosure";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { UploadProgress } from "@/components/ui/upload-progress";
import type {
  EvidenceConflict,
  EvidenceFile,
  FieldEvidence,
  FileRole,
  RecognitionEvidence,
  SchemaField,
  TemplateDetail,
  TemplateMeta,
} from "@/features/templates/templateApi";

/** 第九十八批 F：多份文件合并识别。
 *
 *  上传：学校模板、格式规范、上一届成品一次最多 5 份。列表照访达（Finder）的列表视图：文件图标、文件名，下面一行灰色小字是用途
 *  （一个不起眼的小下拉，默认“自动判断”）、格式和大小。识别结果：每份文件用作什么、凭什么判的；几份对不上的参数用浅底 + 一个
 *  细小的提示图标标出来，用分段控件选；每项参数后面一行小号灰字写“依据哪份文件”。不加彩色标签、不用大色块，层次靠字重和灰度。 */

export const MAX_TEMPLATE_FILES = 5;
const ACCEPT = ".docx,.doc,.pdf";

export type PickedFile = { id: string; file: File; role: FileRole };

const ROLE_OPTIONS: { value: FileRole; label: string }[] = [
  { value: "auto", label: "自动判断用途" },
  { value: "template", label: "学校模板" },
  { value: "spec", label: "格式规范" },
  { value: "sample", label: "上一届成品" },
];

function extOf(name: string): string {
  const match = /\.([A-Za-z0-9]+)$/.exec(name);
  return match ? match[1].toLowerCase() : "";
}

function sizeText(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** 把选好的文件和用途装进表单：files 按顺序，roles 一一对应（auto = 交给系统判） */
export function appendTemplateFiles(form: FormData, files: PickedFile[]) {
  files.forEach((item) => {
    form.append("files", item.file);
    form.append("roles", item.role);
  });
}

/** 文件图标：访达列表视图那样一个小文档，角上写格式 */
function DocGlyph({ ext }: { ext: string }) {
  return (
    <span className="relative inline-flex size-9 shrink-0 items-center justify-center text-muted-foreground" aria-hidden>
      <FileText className="size-8" strokeWidth={1.1} />
      {ext && (
        <span className="absolute bottom-0.5 rounded-xs bg-background px-0.5 text-micro font-semibold uppercase leading-none tracking-wide">
          {ext}
        </span>
      )}
    </span>
  );
}

/** 用途小下拉：平时只是一行灰字 + ⌄；点开是苹果菜单式的磨砂浮层（.glass-menu，材质在 index.css 统一定，这里不写 backdrop-filter） */
function RoleSelect({ value, onChange, pdf, disabled }: { value: FileRole; onChange: (role: FileRole) => void; pdf: boolean; disabled?: boolean }) {
  // PDF 只读里面写的要求：只能是格式规范（自动判断也会判成它）
  const options = pdf ? ROLE_OPTIONS.filter((item) => item.value === "auto" || item.value === "spec") : ROLE_OPTIONS;
  const current = options.find((item) => item.value === value) ?? options[0];
  return (
    <Menu.Root>
      <Menu.Trigger
        disabled={disabled}
        aria-label={`用途：${current.label}`}
        className="relative inline-flex items-center gap-0.5 rounded text-xs text-muted-foreground outline-none transition-colors after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[''] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[popup-open]:text-foreground disabled:opacity-50"
      >
        {current.label}
        <ChevronDown className="size-3.5" strokeWidth={1.75} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="start" sideOffset={6} className="z-50 outline-none">
          <Menu.Popup className="glass-menu min-w-40 origin-[var(--transform-origin)] rounded-xl p-1 outline-none transition-[opacity,transform] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            {options.map((item) => (
              <Menu.Item
                key={item.value}
                onClick={() => onChange(item.value)}
                className="flex cursor-default select-none items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-body-sm outline-none transition-colors data-[highlighted]:bg-foreground/[0.06]"
              >
                <span>{item.label}</span>
                <Check className={cn("size-3.5", item.value === value ? "text-foreground" : "invisible")} strokeWidth={2} aria-hidden />
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** 选文件：拖进来或点「添加文件」，最多 5 份；每份旁边是它的用途 */
export function TemplateFilesPicker({ files, onChange, disabled }: { files: PickedFile[]; onChange: (files: PickedFile[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const add = (list: FileList | null) => {
    if (!list?.length) return;
    const next = [...files];
    const refused: string[] = [];
    Array.from(list).forEach((file) => {
      if (!["docx", "doc", "pdf"].includes(extOf(file.name))) {
        refused.push(file.name);
        return;
      }
      if (next.some((item) => item.file.name === file.name && item.file.size === file.size)) return;
      if (next.length >= MAX_TEMPLATE_FILES) return;
      next.push({ id: `${file.name}-${file.size}-${file.lastModified}-${next.length}`, file, role: "auto" });
    });
    if (refused.length) toast.info("只收 Word（.docx / .doc）和 PDF", refused.join("、"));
    if (files.length + list.length > MAX_TEMPLATE_FILES) toast.info(`一次最多 ${MAX_TEMPLATE_FILES} 份文件`);
    onChange(next);
  };
  const total = files.reduce((sum, item) => sum + item.file.size, 0);
  return (
    <div
      className={cn("rounded-2xl border border-dashed transition-colors", over ? "border-foreground/40 bg-accent/40" : "border-border")}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        if (!disabled) add(event.dataTransfer.files);
      }}
    >
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        className="hidden"
        onChange={(event) => {
          add(event.target.files);
          event.target.value = "";
        }}
      />
      {files.length === 0 ? (
        <button type="button" disabled={disabled} className="flex w-full flex-col items-center gap-1.5 px-6 py-10 text-center outline-none" onClick={() => input.current?.click()}>
          <FileText className="size-9 text-muted-foreground/70" strokeWidth={1.1} />
          <span className="text-sm">把文件拖到这里，或点这里添加</span>
          <span className="text-xs text-muted-foreground">{`学校模板、格式规范、上一届成品 · Word 或 PDF · 最多 ${MAX_TEMPLATE_FILES} 份`}</span>
        </button>
      ) : (
        <div className="p-1.5">
          <ul className="divide-y divide-border/60">
            {files.map((item) => {
              const ext = extOf(item.file.name);
              return (
                <li key={item.id} className="flex items-center gap-3 px-2.5 py-2">
                  <DocGlyph ext={ext} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body-sm font-medium leading-5">{item.file.name}</p>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <RoleSelect
                        value={item.role}
                        pdf={ext === "pdf"}
                        disabled={disabled}
                        onChange={(role) => onChange(files.map((other) => (other.id === item.id ? { ...other, role } : other)))}
                      />
                      <span aria-hidden className="text-muted-foreground/50">·</span>
                      <span>{sizeText(item.file.size)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="移除这份文件"
                    disabled={disabled}
                    className="relative inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors after:absolute after:-inset-2 after:content-[''] hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    onClick={() => onChange(files.filter((other) => other.id !== item.id))}
                  >
                    <X className="size-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between gap-3 px-2.5 pb-1.5 pt-2">
            {files.length < MAX_TEMPLATE_FILES ? (
              <TextButton disabled={disabled} onClick={() => input.current?.click()}>
                <Plus />
                添加文件
              </TextButton>
            ) : (
              <span className="text-xs text-muted-foreground">{`已经 ${MAX_TEMPLATE_FILES} 份了`}</span>
            )}
            <span className="text-xs text-muted-foreground">{`${files.length} 份 · 共 ${sizeText(total)}`}</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- 识别结果：依据与冲突 ----------

const BASIS_SHORT: Record<string, string> = {
  rule: "写明",
  annotation: "标注",
  measured: "样张",
  majority: "实测",
  median: "几份取中位数",
  inferred: "按正文推定",
};

/** “依据：格式规范（写明）”“依据：上一届成品 1、上一届成品 3（3 份里 2 份）” */
export function evidenceText(item: FieldEvidence | undefined, files: EvidenceFile[]): string {
  if (!item) return "";
  const names = item.files.map((index) => files.find((file) => file.index === index)?.label).filter(Boolean).join("、");
  if (!names) return "";
  const share = item.basis === "majority" && item.of > 1 ? `，${item.of} 份里 ${item.count} 份` : "";
  return `依据：${names}（${BASIS_SHORT[item.basis] ?? item.basisText}${share}）`;
}

/** 参数值给人看：下拉取选项名，开关说是 / 否，数字带单位，部件顺序连成一串 */
export function formatParameterValue(field: SchemaField | undefined, value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  if (field?.type === "switch" || typeof value === "boolean") return value ? "是" : "否";
  const label = (item: unknown) => field?.options?.find((option) => String(option.value) === String(item))?.label ?? String(item);
  if (Array.isArray(value)) return value.map(label).join(" → ");
  if (field?.options?.length) return label(value);
  if (typeof value === "number") return `${value}${field?.unit ? ` ${field.unit}` : ""}`;
  return String(value);
}

function useFieldIndex(meta?: TemplateMeta) {
  return useMemo(() => {
    const index = new Map<string, SchemaField & { section: string }>();
    (meta?.schema.sections ?? []).forEach((section) => section.fields.forEach((field) => index.set(field.key, { ...field, section: section.label })));
    return index;
  }, [meta]);
}

function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function initialChoice(conflict: EvidenceConflict): unknown {
  if (conflict.resolved && conflict.chosen !== undefined) return conflict.chosen;
  if (conflict.current !== undefined) return conflict.current;
  return conflict.value;
}

/** 识别用到的文件：访达式一行一份，灰字写用途和判断依据 */
function EvidenceFiles({ evidence }: { evidence: RecognitionEvidence }) {
  const master = evidence.masterIndex;
  return (
    <ul className="divide-y divide-border/50 rounded-xl bg-foreground/[0.03]">
      {evidence.files.map((file) => {
        // 老模板（一份文件、没有合并记录）没有判断依据：只写用途
        const role = file.roleSource === "client" ? `${file.roleLabel}（你标的）`
          : file.roleReasons.length ? `${file.roleLabel} · 自动判断：${file.roleReasons.join("；")}` : file.roleLabel;
        const extra = master === file.index ? (evidence.mode === "recognized" ? "排版以它为准" : "封面、声明页从这里取") : "";
        return (
          <li key={file.index} className="flex items-center gap-3 px-3 py-2.5">
            <DocGlyph ext={file.ext} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-body-sm leading-5">
                <span className="font-medium">{file.label}</span>
                {file.filename && <span className="text-muted-foreground">{`  ${file.filename}`}</span>}
              </p>
              <p className="text-xs leading-5 text-muted-foreground">{[role, extra, file.used ? `定了 ${file.used} 项参数` : ""].filter(Boolean).join(" · ")}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function ConflictRow({
  conflict, field, choice, onChoose, disabled,
}: {
  conflict: EvidenceConflict;
  field?: SchemaField;
  choice: unknown;
  onChoose: (value: unknown) => void;
  disabled?: boolean;
}) {
  const selected = conflict.options.find((option) => same(option.value, choice)) ?? conflict.options[0];
  return (
    <li className={cn("space-y-2 rounded-xl px-4 py-3", conflict.resolved ? "bg-transparent" : "bg-muted/50")}>
      <div className="flex items-start gap-2">
        {!conflict.resolved && <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-label="几份文件对不上" />}
        <div className="min-w-0">
          <p className="text-body-sm font-medium leading-5">{conflict.label}</p>
          <p className="text-xs leading-5 text-muted-foreground">{conflict.resolved ? "已按你的选择" : conflict.reason}</p>
        </div>
      </div>
      {/* 单选列表：选中的那一行垫一层淡淡的半透明着色 + 勾，不做白底描边投影；每个说法后面小号灰字写来自哪几份文件 */}
      <div role="radiogroup" aria-label={conflict.label} className="space-y-0.5">
        {conflict.options.map((option, index) => {
          const on = option === selected;
          return (
            <button
              key={index}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => onChoose(option.value)}
              className={cn(
                "flex w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left outline-none transition-colors",
                "focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60",
                on ? "bg-foreground/[0.06]" : "hover:bg-foreground/[0.03]",
              )}
            >
              <span className={cn("min-w-0 flex-1 truncate text-body-sm leading-5", on && "font-medium")}>{formatParameterValue(field, option.value)}</span>
              <span className="truncate text-xs leading-5 text-muted-foreground">{option.fileLabels.filter(Boolean).join("、") || option.basisText}</span>
              <Check className={cn("size-3.5 shrink-0", on ? "text-foreground" : "invisible")} strokeWidth={2} aria-hidden />
            </button>
          );
        })}
      </div>
    </li>
  );
}

/** 用几份文件重新识别（参数模板：参数表换成新认出的；全文识别模板：母版不换，只补全核对参数） */
function RerecognizeDialog({ row, open, onOpenChange, onDone }: { row: TemplateDetail; open: boolean; onOpenChange: (open: boolean) => void; onDone: () => void }) {
  const [files, setFiles] = useState<PickedFile[]>([]);
  // 上传进度（2026-12 等待反馈补齐）：传着显示“已上传 x%”，传完才是“正在识别”（识别是一个请求等到底，不能离开页面）
  const progress = useUploadProgress();
  const run = useMutation({
    mutationFn: () => {
      const form = new FormData();
      appendTemplateFiles(form, files);
      const label = files.length > 1 ? `${files.length} 份文件` : "模板文件";
      return progress.track(label, (options) => api.upload<TemplateDetail>(`/templates/${encodeURIComponent(row.id)}/recognition/files`, form, options));
    },
    onSuccess: (detail) => {
      toast.success("已重新识别", (detail.analysis_warnings ?? []).join("；") || undefined);
      setFiles([]);
      onOpenChange(false);
      onDone();
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => { if (!run.isPending) onOpenChange(next); }}
      title="用文件重新识别"
      description={row.mode === "parameters"
        ? "参数表会换成这几份文件认出来的结果，之前手改过的参数会被覆盖。"
        : "这套模板仍按现在的学校模板排版；新传的文件用来补全和核对格式参数。"}
    >
      <div className="space-y-4">
        <TemplateFilesPicker files={files} onChange={setFiles} disabled={run.isPending} />
        <UploadProgress upload={progress} processingLabel="已上传，正在识别…" className="rounded-xl bg-muted/40 px-4 py-3" />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" disabled={run.isPending} onClick={() => onOpenChange(false)}>取消</Button>
          <Button loading={run.isPending} disabled={!files.length} onClick={() => run.mutate()}>开始识别</Button>
        </div>
      </div>
    </Dialog>
  );
}

/** 识别依据卡：用到的文件、对不上的参数（选了保存）、全部参数依据哪份文件（全文识别模板没有参数表，在这里看） */
export function RecognitionEvidenceCard({
  row, evidence, meta, onChanged, notes, showAll,
}: {
  row: TemplateDetail;
  evidence: RecognitionEvidence;
  meta?: TemplateMeta;
  onChanged: () => void;
  /** 识别时的提醒（这次回包里的 analysis_warnings） */
  notes?: string[];
  /** 列出全部参数的依据（全文识别模板用；参数模板在参数表里逐项标） */
  showAll?: boolean;
}) {
  const fields = useFieldIndex(meta);
  const [choices, setChoices] = useState<Record<string, unknown>>({});
  const [rerun, setRerun] = useState(false);
  const save = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      api.post<TemplateDetail>(`/templates/${encodeURIComponent(row.id)}/recognition/conflicts`, { choices: payload }),
    onSuccess: (detail) => {
      setChoices({});
      if (detail.mode === "parameters" && detail.template_status !== "ready") toast.info("已按你的选择保存，模板还差一点才能用", detail.readiness_labels?.join("；") || undefined);
      else toast.success("已按你的选择保存");
      onChanged();
    },
  });
  const conflicts = [...evidence.conflicts].sort((a, b) => Number(a.resolved) - Number(b.resolved));
  const changed = Object.keys(choices).length;
  const grouped = useMemo(() => {
    if (!showAll) return [];
    const sections = new Map<string, { key: string; field?: SchemaField; item: FieldEvidence }[]>();
    (meta?.schema.sections ?? []).forEach((section) => section.fields.forEach((field) => {
      const item = evidence.evidence[field.key];
      if (!item) return;
      sections.set(section.label, [...(sections.get(section.label) ?? []), { key: field.key, field, item }]);
    }));
    return [...sections.entries()];
  }, [showAll, meta, evidence]);
  const counted = Object.keys(evidence.evidence).length;
  return (
    <Card>
      <CardHeader>
        <CardTitle>识别依据</CardTitle>
        <CardDescription>
          {evidence.files.length > 1
            ? `${evidence.files.length} 份文件合起来认的：规范里写明的优先，其次学校模板，再次上一届成品（几份取多数）。`
            : "按这份文件认的；可以再加格式规范或上一届成品一起认，会更准。"}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {(notes ?? []).filter(Boolean).length > 0 && (
          <p className="text-xs leading-5 text-muted-foreground">{(notes ?? []).filter(Boolean).join("；")}</p>
        )}
        <EvidenceFiles evidence={evidence} />

        {conflicts.length > 0 && (
          <section className="space-y-3">
            <div>
              <p className="text-sm font-medium">几份文件对不上的地方</p>
              <p className="text-xs leading-5 text-muted-foreground">
                {evidence.openConflicts > 0 ? `已按优先级先定了，还有 ${evidence.openConflicts} 项请你确认。` : "都已确认，想改可以再选。"}
              </p>
            </div>
            <ul className="space-y-2">
              {conflicts.map((conflict) => (
                <ConflictRow
                  key={conflict.key}
                  conflict={conflict}
                  field={fields.get(conflict.key)}
                  disabled={save.isPending || row.can_edit === false}
                  choice={conflict.key in choices ? choices[conflict.key] : initialChoice(conflict)}
                  onChoose={(value) => setChoices((prev) => {
                    const next = { ...prev };
                    if (same(value, initialChoice(conflict))) delete next[conflict.key];
                    else next[conflict.key] = value;
                    return next;
                  })}
                />
              ))}
            </ul>
            {row.can_edit !== false && (
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  size="sm"
                  loading={save.isPending}
                  disabled={!changed && evidence.openConflicts === 0}
                  onClick={() => {
                    // 看到的就是确认的：还没确认的按页面上现在选着的值一起交上去，改过的已确认项也交
                    const payload: Record<string, unknown> = {};
                    conflicts.forEach((item) => {
                      if (item.key in choices) payload[item.key] = choices[item.key];
                      else if (!item.resolved) payload[item.key] = initialChoice(item);
                    });
                    save.mutate(payload);
                  }}
                >
                  {/* 按钮转圈、字不换；按参数重新生成模板要久一些，才把这件事写出来 */}
                  {save.isPending && row.mode === "parameters" ? "正在保存并重新生成模板…" : changed ? "保存选择" : "就按这样，全部确认"}
                </Button>
                {changed > 0 && <TextButton disabled={save.isPending} onClick={() => setChoices({})}>还原选择</TextButton>}
              </div>
            )}
          </section>
        )}

        {showAll && counted > 0 && (
          <Disclosure label={`看每项参数依据哪份文件（${counted} 项）`}>
            <div className="mt-3 space-y-4">
              {grouped.map(([section, items]) => (
                <div key={section} className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">{section}</p>
                  <ul className="divide-y divide-border/50">
                    {items.map(({ key, field, item }) => (
                      <li key={key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-1.5">
                        <span className="text-body-sm">
                          {field?.group ? <span className="text-muted-foreground">{`${field.group} · `}</span> : null}
                          {field?.label ?? key}
                        </span>
                        <span className="text-right">
                          <span className="text-body-sm font-medium">{formatParameterValue(field, item.value)}</span>
                          <span className="ml-2 text-xs text-muted-foreground">{evidenceText(item, evidence.files)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Disclosure>
        )}

        {row.can_edit !== false && (
          <div>
            <TextButton onClick={() => setRerun(true)}>
              <Plus />
              加文件重新识别
            </TextButton>
            <RerecognizeDialog row={row} open={rerun} onOpenChange={setRerun} onDone={onChanged} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** 参数表里每一项下面那行小号灰字，以及它是不是“几份对不上”的那几项（浅底 + 小图标） */
export type ParameterEvidenceHints = {
  text: (key: string) => string;
  conflicted: (key: string) => boolean;
};

export function parameterEvidenceHints(evidence?: RecognitionEvidence | null): ParameterEvidenceHints | undefined {
  if (!evidence) return undefined;
  const open = new Set(evidence.conflicts.filter((item) => !item.resolved).map((item) => item.key));
  return {
    text: (key) => evidenceText(evidence.evidence[key], evidence.files),
    conflicted: (key) => open.has(key),
  };
}
