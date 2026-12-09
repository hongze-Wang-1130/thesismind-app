import { useEffect, useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, RotateCcw } from "lucide-react";

import { api, requestRaw, userCancelled } from "@/lib/api";
import { cn } from "@/lib/utils";
import { DocxPreview } from "@/components/DocxPreview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapse } from "@/components/ui/collapse";
import { InfoTip } from "@/components/ui/infotip";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";

/** 学校表单的「填写格式」：生成时填进表里的字用什么字体、字号、行距、段距、缩进、对齐。
 *
 *  系统先把学校的表真填一遍，量出每一栏会填成什么样（“识别到的格式”）；客户觉得不对就在这里改：
 *  上面是全表统一的正文格式，下面按栏目列出来，个别栏目可以单独设。没改的项一律跟学校原表走；
 *  改过的有「已改」标记，随时能恢复识别值。只动格式，不动表里的任何字、表格线和行列。
 *
 *  模板详情页、论文里那一步的抽屉、后台模板库用的是同一个组件。 */

type Line = { rule: "multiple" | "exact" | "at_least"; value?: number; pt?: number };
type Spec = {
  east_asia?: string;
  ascii?: string;
  size_pt?: number;
  size_name?: string;
  bold?: boolean;
  line?: Line;
  before_pt?: number;
  after_pt?: number;
  first_line_chars?: number;
  align?: string;
};
type FieldView = {
  id: string;
  label: string;
  name: string;
  segment: string;
  category: string;
  scope: "body" | "basic";
  references_only: boolean;
  recognized: Spec;
  recognized_text: string;
  measured: boolean;
  override: Spec;
  from_default: string[];
  effective: Spec;
  effective_text: string;
  changed: boolean;
};
type FillFormatView = {
  template_id: string;
  can_edit: boolean;
  is_owner: boolean;
  changed: boolean;
  default: { recognized: Spec; recognized_text: string; mixed: string[]; override: Spec; body_fields: number };
  fields: FieldView[];
  inline_fields: string[];
  choices: { east_asia: string[]; ascii: string[]; sizes: { name: string; pt: number }[]; aligns: string[] };
};

/** 表单里的一份格式：输入框里的原样文字（空 = 没改，跟原表） */
type Draft = {
  east_asia: string;
  ascii: string;
  size: string;
  bold: "" | "yes" | "no";
  line: "" | "1" | "1.5" | "2" | "multiple" | "exact" | "at_least";
  lineValue: string;
  before: string;
  after: string;
  indent: string;
  align: string;
};

const EMPTY: Draft = { east_asia: "", ascii: "", size: "", bold: "", line: "", lineValue: "", before: "", after: "", indent: "", align: "" };
const ALIGN_LABEL: Record<string, string> = { left: "左对齐", center: "居中", right: "右对齐", both: "两端对齐" };
const KEY_LABEL: Record<string, string> = {
  east_asia: "中文字体", ascii: "西文字体", size_pt: "字号", bold: "加粗", line: "行距", before_pt: "段前", after_pt: "段后",
  first_line_chars: "首行缩进", align: "对齐",
};

/** 没改的下拉（显示“原表：…”）和空着的输入框一样是灰字：一眼分得出哪些项改过 */
const KEEP_MUTED = "[&>span:first-child]:text-muted-foreground";

const num = (value: number | undefined) => (value === undefined || value === null ? "" : String(value));

function toDraft(spec: Spec | undefined, sizes: { name: string; pt: number }[]): Draft {
  if (!spec) return { ...EMPTY };
  const line = spec.line;
  let mode: Draft["line"] = "";
  let lineValue = "";
  if (line?.rule === "multiple") {
    const preset = ["1", "1.5", "2"].find((item) => Number(item) === line.value);
    mode = (preset as Draft["line"]) ?? "multiple";
    lineValue = preset ? "" : num(line.value);
  } else if (line) {
    mode = line.rule;
    lineValue = num(line.pt);
  }
  const named = sizes.find((item) => item.pt === spec.size_pt);
  return {
    east_asia: spec.east_asia ?? "",
    ascii: spec.ascii ?? "",
    size: spec.size_pt === undefined ? "" : named ? named.name : String(spec.size_pt),
    bold: spec.bold === undefined ? "" : spec.bold ? "yes" : "no",
    line: mode,
    lineValue,
    before: num(spec.before_pt),
    after: num(spec.after_pt),
    indent: num(spec.first_line_chars),
    align: spec.align ?? "",
  };
}

/** 表单 → 发给后端的一份格式（空的项不带；字号可以是“小四”也可以是磅值，后端都认） */
function toPayload(draft: Draft, basic: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (draft.east_asia.trim()) out.east_asia = draft.east_asia.trim();
  if (draft.ascii.trim()) out.ascii = draft.ascii.trim();
  if (draft.size.trim()) out.size_pt = draft.size.trim();
  if (draft.bold) out.bold = draft.bold === "yes";
  if (draft.align) out.align = draft.align;
  if (basic) return out;
  if (draft.line === "1" || draft.line === "1.5" || draft.line === "2") out.line = { rule: "multiple", value: Number(draft.line) };
  else if (draft.line === "multiple" && draft.lineValue.trim()) out.line = { rule: "multiple", value: draft.lineValue.trim() };
  else if ((draft.line === "exact" || draft.line === "at_least") && draft.lineValue.trim()) out.line = { rule: draft.line, pt: draft.lineValue.trim() };
  if (draft.before.trim()) out.before_pt = draft.before.trim();
  if (draft.after.trim()) out.after_pt = draft.after.trim();
  if (draft.indent.trim()) out.first_line_chars = draft.indent.trim();
  return out;
}

const filled = (draft: Draft, basic = false) => Object.keys(toPayload(draft, basic)).length > 0;

function lineText(line: Line | undefined): string {
  if (!line) return "";
  if (line.rule === "exact") return `固定值 ${line.pt} 磅`;
  if (line.rule === "at_least") return `最小值 ${line.pt} 磅`;
  return line.value === 1 ? "单倍行距" : `${line.value} 倍行距`;
}

/** 一格：小标签在上、控件在下 */
function Cell({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block min-w-0 space-y-1", className)}>
      <span className="flex items-center gap-1 text-caption leading-4 text-muted-foreground">
        {label}
        {hint && <InfoTip text={hint} />}
      </span>
      {children}
    </label>
  );
}

function SpecForm({ value, onChange, recognized, choices, basic, disabled, keepWord = "原表" }: {
  value: Draft;
  onChange: (next: Draft) => void;
  /** 识别到的（或上一层给的）值：放在空着的输入框里当提示 */
  recognized: Spec;
  choices: FillFormatView["choices"];
  basic?: boolean;
  disabled?: boolean;
  /** 空着的项前面那两个字：全表默认是“原表”，单个栏目是“不单设”（不单独设就跟全表默认，全表也没改才跟原表） */
  keepWord?: string;
}) {
  const listId = useId();
  const set = (patch: Partial<Draft>) => onChange({ ...value, ...patch });
  const recognizedSize = recognized.size_pt === undefined ? "" : (choices.sizes.find((item) => item.pt === recognized.size_pt)?.name ?? `${recognized.size_pt} 磅`);
  const asIs = (text: string) => (text ? `${keepWord}：${text}` : keepWord === "原表" ? "跟原表" : "不单设");
  const needsValue = value.line === "multiple" || value.line === "exact" || value.line === "at_least";
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3">
      <Cell label="中文字体" hint="从清单里选，也可以直接填字体名（如“方正小标宋简体”）。填什么就原样写进文档，电脑上没装这个字体时 Word 会用别的字体代替。">
        <Input list={`${listId}-ea`} value={value.east_asia} disabled={disabled} maxLength={40} placeholder={asIs(recognized.east_asia ?? "")} onChange={(event) => set({ east_asia: event.target.value })} />
        <datalist id={`${listId}-ea`}>{choices.east_asia.map((item) => <option key={item} value={item} />)}</datalist>
      </Cell>
      <Cell label="西文字体" hint="英文字母和数字用的字体。">
        <Input list={`${listId}-as`} value={value.ascii} disabled={disabled} maxLength={40} placeholder={asIs(recognized.ascii ?? "")} onChange={(event) => set({ ascii: event.target.value })} />
        <datalist id={`${listId}-as`}>{choices.ascii.map((item) => <option key={item} value={item} />)}</datalist>
      </Cell>
      <Cell label="字号" hint="可以填“小四”“五号”，也可以直接填磅值（如 12、10.5）。">
        <Input list={`${listId}-sz`} value={value.size} disabled={disabled} maxLength={8} placeholder={asIs(recognizedSize)} onChange={(event) => set({ size: event.target.value })} />
        <datalist id={`${listId}-sz`}>{choices.sizes.map((item) => <option key={item.name} value={item.name}>{`${item.pt} 磅`}</option>)}</datalist>
      </Cell>
      {!basic && (
        <Cell label="行距" className={needsValue ? "col-span-2 sm:col-span-1" : undefined}>
          <div className="flex gap-1.5">
            <Select
              size="sm"
              className={cn("min-w-0 flex-1", !value.line && KEEP_MUTED)}
              value={value.line || "keep"}
              disabled={disabled}
              onValueChange={(next) => set({ line: (next === "keep" ? "" : next) as Draft["line"], lineValue: "" })}
              options={[
                { value: "keep", label: asIs(lineText(recognized.line)) },
                { value: "1", label: "单倍" },
                { value: "1.5", label: "1.5 倍" },
                { value: "2", label: "2 倍" },
                { value: "multiple", label: "多倍…" },
                { value: "exact", label: "固定值…" },
                { value: "at_least", label: "最小值…" },
              ]}
            />
            {needsValue && (
              <Input
                className="w-20 shrink-0"
                inputMode="decimal"
                value={value.lineValue}
                disabled={disabled}
                maxLength={6}
                aria-label={value.line === "multiple" ? "行距倍数" : "行距磅值"}
                placeholder={value.line === "multiple" ? "倍" : "磅"}
                onChange={(event) => set({ lineValue: event.target.value })}
              />
            )}
          </div>
        </Cell>
      )}
      {!basic && (
        <>
          <Cell label="段前（磅）">
            <Input inputMode="decimal" value={value.before} disabled={disabled} maxLength={6} placeholder={asIs(num(recognized.before_pt))} onChange={(event) => set({ before: event.target.value })} />
          </Cell>
          <Cell label="段后（磅）">
            <Input inputMode="decimal" value={value.after} disabled={disabled} maxLength={6} placeholder={asIs(num(recognized.after_pt))} onChange={(event) => set({ after: event.target.value })} />
          </Cell>
          <Cell label="首行缩进（字符）" hint="填 2 就是开头空两格，填 0 就是不缩进。参考文献条目的缩进照原表，不跟这一项。">
            <Input inputMode="decimal" value={value.indent} disabled={disabled} maxLength={4} placeholder={asIs(num(recognized.first_line_chars))} onChange={(event) => set({ indent: event.target.value })} />
          </Cell>
        </>
      )}
      <Cell label="对齐">
        <Select
          size="sm"
          className={value.align ? undefined : KEEP_MUTED}
          value={value.align || "keep"}
          disabled={disabled}
          onValueChange={(next) => set({ align: next === "keep" ? "" : next })}
          options={[{ value: "keep", label: asIs(ALIGN_LABEL[recognized.align ?? ""] ?? "") }, ...choices.aligns.map((item) => ({ value: item, label: ALIGN_LABEL[item] ?? item }))]}
        />
      </Cell>
      <Cell label="加粗">
        <Select
          size="sm"
          className={value.bold ? undefined : KEEP_MUTED}
          value={value.bold || "keep"}
          disabled={disabled}
          onValueChange={(next) => set({ bold: (next === "keep" ? "" : next) as Draft["bold"] })}
          options={[{ value: "keep", label: asIs(recognized.bold === undefined ? "" : recognized.bold ? "加粗" : "不加粗") }, { value: "yes", label: "加粗" }, { value: "no", label: "不加粗" }]}
        />
      </Cell>
    </div>
  );
}

export function fillFormatKey(templateId: string) {
  return ["stage-form-fill-format", templateId];
}

/** 用示例文字填一遍的效果：浏览器里直接排出来看，也可以下载。只有能改这套表单的人看得到（接口同一条线）。 */
export function FillFormatSample({ templateId, revision, token, className }: { templateId: string; revision: string; token?: string; className?: string }) {
  const path = `/api/v1/stage-forms/templates/${encodeURIComponent(templateId)}/fill-format/sample.docx`;
  const download = useMutation({
    mutationFn: async () => {
      const response = await requestRaw(path);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "填写格式示例.docx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没有下载成", (error as Error).message); },
    meta: { quiet: true },
  });
  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-1 text-sm font-medium">
          示例填写
          <InfoTip text="用示例文字把这张表填一遍，看字体、字号、行距填出来的样子。示例文字是虚构的，仅供体验，不是你的论文内容。保存格式后这里会跟着更新。" />
        </p>
        <Button size="sm" variant="outline" loading={download.isPending} onClick={() => download.mutate()}>
          <Download className="size-4" />
          下载看看
        </Button>
      </div>
      <DocxPreview url={path} revision={revision} token={token} label="示例填写" />
    </div>
  );
}

export function FillFormatEditor({ templateId, token, preview = "none", onSaved, onCopy, copying, className }: {
  templateId: string;
  /** 后台用自己的令牌看示例（客户站不用传） */
  token?: string;
  /** below：保存按钮下面带示例填写；none：示例由外面另摆（模板详情页放在右栏） */
  preview?: "below" | "none";
  onSaved?: () => void;
  /** 别人共享的表单：点「另存为我的」时外面做什么（不给就不摆这个按钮） */
  onCopy?: () => void;
  copying?: boolean;
  className?: string;
}) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: fillFormatKey(templateId),
    queryFn: () => api.get<FillFormatView>(`/stage-forms/templates/${encodeURIComponent(templateId)}/fill-format`),
  });
  const view = query.data;
  const [base, setBase] = useState<Draft>({ ...EMPTY });
  const [own, setOwn] = useState<Record<string, Draft>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState("0");

  // 服务端的值来了（或保存后刷新了）就把表单对齐成它；正在改的时候不覆盖
  useEffect(() => {
    if (!view || dirty) return;
    setBase(toDraft(view.default.override, view.choices.sizes));
    setOwn(Object.fromEntries(view.fields.filter((f) => Object.keys(f.override).length > 0).map((f) => [f.id, toDraft(f.override, view.choices.sizes)])));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在服务端数据变了时对齐
  }, [view]);

  const save = useMutation({
    mutationFn: (payload: { default: Record<string, unknown>; fields: Record<string, Record<string, unknown>> } | null) =>
      api.patch(`/stage-forms/templates/${encodeURIComponent(templateId)}`, { fill_format: payload }),
    onSuccess: async (_data, payload) => {
      setDirty(false);
      await client.invalidateQueries({ queryKey: fillFormatKey(templateId) });
      setSavedAt(String(Date.now()));
      toast.success(payload ? "填写格式已保存" : "已恢复成识别到的格式", "之后生成的按这个格式填；已经生成好的不会变。");
      onSaved?.();
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没有保存", (error as Error).message); },
    meta: { quiet: true },
  });

  if (query.isLoading) return <Skeleton className={cn("h-48", className)} />;
  if (query.error || !view) {
    return <p className={cn("text-body-sm text-muted-foreground", className)}>填写格式暂时读不出来：{(query.error as Error)?.message || "请稍后再试"}</p>;
  }

  const readOnly = !view.can_edit;
  const change = (fn: () => void) => { fn(); setDirty(true); };
  const body = view.fields.filter((f) => f.scope === "body");
  const basics = view.fields.filter((f) => f.scope === "basic");
  const anyChange = filled(base) || Object.entries(own).some(([id, draft]) => filled(draft, view.fields.find((f) => f.id === id)?.scope === "basic"));
  const submit = () => {
    const fields: Record<string, Record<string, unknown>> = {};
    for (const field of view.fields) {
      const draft = own[field.id];
      if (!draft) continue;
      const payload = toPayload(draft, field.scope === "basic");
      if (Object.keys(payload).length > 0) fields[field.id] = payload;
    }
    save.mutate({ default: toPayload(base, false), fields });
  };
  const mixedText = view.default.mixed.map((key) => KEY_LABEL[key] ?? key).join("、");

  const row = (field: FieldView) => {
    const draft = own[field.id];
    const basic = field.scope === "basic";
    const changedOwn = Boolean(draft && filled(draft, basic));
    const fromDefault = !basic && filled(base);
    const isOpen = Boolean(open[field.id]);
    // 展开时空着的输入框里提示的是“不单独设会是什么”：正文栏先看全表默认，再看识别到的
    const inherited: Spec = basic ? field.recognized : { ...field.recognized, ...(view.default.override ?? {}) };
    return (
      <li key={field.id} className="py-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex min-w-0 items-center gap-1.5 text-sm">
              <span className="truncate font-medium">{field.label || field.name}</span>
              {changedOwn ? <Badge variant="default">已改</Badge> : fromDefault ? <Badge variant="secondary">按全表默认</Badge> : null}
            </p>
            <p className="mt-0.5 text-body-sm leading-5 text-muted-foreground">
              {field.changed && field.effective_text !== field.recognized_text ? (
                <>
                  <span className="block text-foreground">{`现在：${field.effective_text}`}</span>
                  <span className="block">{`识别到：${field.recognized_text || "没认出来"}`}</span>
                </>
              ) : (
                <span className="block">{`识别到：${field.recognized_text || "没认出来"}`}</span>
              )}
              {field.references_only && <span className="block">文献条目的缩进、对齐照原表</span>}
            </p>
          </div>
          {!readOnly && (
            <span className="flex shrink-0 items-center gap-3 pt-0.5">
              {changedOwn && (
                <TextButton onClick={() => change(() => setOwn(({ [field.id]: _gone, ...rest }) => rest))}>
                  <RotateCcw />
                  恢复识别值
                </TextButton>
              )}
              <TextButton aria-expanded={isOpen} onClick={() => setOpen({ ...open, [field.id]: !isOpen })}>{isOpen ? "收起" : "单独设置"}</TextButton>
            </span>
          )}
        </div>
        {!readOnly && (
          <Collapse open={isOpen}>
            <div className="mt-2.5 rounded-xl bg-muted/50 p-3">
              <SpecForm
                value={draft ?? EMPTY}
                basic={basic}
                recognized={inherited}
                keepWord="不单设"
                choices={view.choices}
                onChange={(next) => change(() => setOwn({ ...own, [field.id]: next }))}
              />
            </div>
          </Collapse>
        )}
      </li>
    );
  };

  return (
    <div className={cn("space-y-6", className)} data-testid="fill-format-editor">
      {readOnly && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/60 px-4 py-3 text-body-sm leading-5">
          <span className="text-muted-foreground">这是别人共享的表单，格式只能看。想改的话另存一份成你自己的，改的只是你那一份。</span>
          {onCopy && <Button size="sm" loading={copying} onClick={onCopy}>另存为我的再改</Button>}
        </div>
      )}

      <section className="space-y-3">
        <h3 className="flex items-center gap-1.5 text-body-lg font-medium">
          全表统一的正文格式
          <InfoTip text={`管这张表里 ${view.default.body_fields} 个要写正文的栏。空着的项跟学校原表走；个别栏目想不一样，在下面单独设置。题目、姓名这些格子不受这里影响。`} />
        </h3>
        <p className="text-body-sm leading-5 text-muted-foreground">
          {`识别到：${view.default.recognized_text || "没认出来"}`}
          {mixedText && `。各栏的${mixedText}不完全一样，想统一就在这里填上`}
        </p>
        <SpecForm value={base} disabled={readOnly} recognized={view.default.recognized} choices={view.choices} onChange={(next) => change(() => setBase(next))} />
      </section>

      {body.length > 0 && (
        <section className="space-y-1">
          <h3 className="text-body-lg font-medium">正文栏</h3>
          <ul className="divide-y divide-border/60">{body.map(row)}</ul>
        </section>
      )}
      {basics.length > 0 && (
        <section className="space-y-1">
          <h3 className="flex items-center gap-1.5 text-body-lg font-medium">
            题目、姓名等格子
            <InfoTip text={`这些格子只有一行字，可以改字体、字号、加粗和对齐。${view.inline_fields.length > 0 ? `和栏目名写在同一行里的（如「${view.inline_fields[0]}」）格式跟着原表走，不单独设。` : ""}`} />
          </h3>
          <ul className="divide-y divide-border/60">{basics.map(row)}</ul>
        </section>
      )}

      {!readOnly && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <Button loading={save.isPending} disabled={!dirty} onClick={submit}>保存填写格式</Button>
            {(view.changed || anyChange) && (
              <TextButton
                disabled={save.isPending}
                onClick={() => {
                  setBase({ ...EMPTY });
                  setOwn({});
                  save.mutate(null);
                }}
              >
                <RotateCcw />
                全部恢复识别值
              </TextButton>
            )}
            {dirty && <span className="text-body-sm text-muted-foreground">有改动还没保存</span>}
          </div>
          <p className="text-body-sm leading-5 text-muted-foreground">
            只改字的格式，表里的文字、表格线和行列都不动。改完只对之后的生成生效：已经生成好的任务书、开题报告不会自动变，想按新格式出就在那一步重新生成一份。
          </p>
        </div>
      )}

      {preview === "below" && view.can_edit && <FillFormatSample templateId={templateId} revision={savedAt} token={token} />}
    </div>
  );
}
