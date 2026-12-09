import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { Textarea } from "@/components/ui/textarea";
import { TextButton } from "@/components/ui/text-button";
import type { DesignPart, DesignQuestion, QuestionnaireDesign } from "@/features/questionnaire/questionnaireApi";

/** 在线改问卷（2026-11-06）：改标题、卷首语、题干、选项、题型，删题加题；量表维度里改题项、标反向题、删加题项。
 *  保存交给服务端重新规整（PUT …/questionnaire/design）：不问个人信息、来源只认已核验文献、题号重排、样本量建议重算。
 *  改完再复制导入文本或下载 Word，导出的就是改过的这一份。 */

const TYPES: { value: DesignQuestion["type"]; label: string }[] = [
  { value: "single", label: "单选" },
  { value: "multiple", label: "多选" },
  { value: "text", label: "填空" },
];

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function DesignEditor({ open, onOpenChange, design, saving, onSave }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  design: QuestionnaireDesign;
  saving: boolean;
  onSave: (design: QuestionnaireDesign) => void;
}) {
  const [draft, setDraft] = useState<QuestionnaireDesign>(() => clone(design));
  useEffect(() => { if (open) setDraft(clone(design)); }, [open, design]);
  const setPart = (index: number, part: DesignPart) =>
    setDraft((current) => ({ ...current, parts: current.parts.map((item, i) => (i === index ? part : item)) }));
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="修改问卷" description="改好点保存；之后复制的导入文本、下载的 Word 都是改过的这一份。" wide>
      <div className="max-h-[66vh] space-y-5 overflow-y-auto pr-1 text-body">
        <div className="space-y-1.5">
          <Label htmlFor="qe-title">问卷标题</Label>
          <Input id="qe-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="qe-intro">卷首语与知情同意</Label>
          <Textarea id="qe-intro" rows={4} value={draft.intro} onChange={(e) => setDraft({ ...draft, intro: e.target.value })} />
        </div>
        {draft.parts.map((part, partIndex) => (
          <section key={partIndex} className="space-y-2.5 rounded-xl bg-muted/40 p-3">
            <Input className="h-8 font-medium" value={part.title} aria-label="这一部分的标题"
              onChange={(e) => setPart(partIndex, { ...part, title: e.target.value })} />
            {part.type === "scale" ? part.dimensions.map((dim, dimIndex) => (
              <div key={dimIndex} className="space-y-1.5">
                <p className="text-body-sm text-muted-foreground">{`【${dim.name}】${dim.source_text}`}</p>
                {dim.items.map((item, itemIndex) => (
                  <div key={itemIndex} className="flex items-center gap-2">
                    <Input className="h-8 flex-1" value={item.text} aria-label="题项"
                      onChange={(e) => {
                        const next = clone(part);
                        next.dimensions[dimIndex].items[itemIndex].text = e.target.value;
                        setPart(partIndex, next);
                      }} />
                    {!item.attention && (
                      <label className="flex shrink-0 items-center gap-1 text-caption text-muted-foreground">
                        <input type="checkbox" checked={item.reverse} onChange={(e) => {
                          const next = clone(part);
                          next.dimensions[dimIndex].items[itemIndex].reverse = e.target.checked;
                          setPart(partIndex, next);
                        }} />
                        反向
                      </label>
                    )}
                    <button type="button" className="press rounded-full p-1 text-muted-foreground hover:text-destructive" aria-label="删掉这道题项"
                      onClick={() => {
                        const next = clone(part);
                        next.dimensions[dimIndex].items.splice(itemIndex, 1);
                        setPart(partIndex, next);
                      }}>
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                ))}
                {dim.items.length < 7 && (
                  <TextButton onClick={() => {
                    const next = clone(part);
                    next.dimensions[dimIndex].items.push({ id: "", no: 0, text: "", reverse: false, attention: false });
                    setPart(partIndex, next);
                  }}>
                    <Plus />
                    加一道题项
                  </TextButton>
                )}
              </div>
            )) : (
              <>
                {part.questions.map((question, questionIndex) => (
                  <div key={questionIndex} className="space-y-1.5 rounded-lg bg-background p-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Input className="h-8 min-w-[12rem] flex-1" value={question.text} aria-label="题干"
                        onChange={(e) => {
                          const next = clone(part);
                          next.questions[questionIndex].text = e.target.value;
                          setPart(partIndex, next);
                        }} />
                      <Segmented ariaLabel="题型" value={question.type} options={TYPES} onChange={(type) => {
                        const next = clone(part);
                        next.questions[questionIndex].type = type;
                        setPart(partIndex, next);
                      }} />
                      <button type="button" className="press rounded-full p-1 text-muted-foreground hover:text-destructive" aria-label="删掉这道题"
                        onClick={() => {
                          const next = clone(part);
                          next.questions.splice(questionIndex, 1);
                          setPart(partIndex, next);
                        }}>
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    {question.type !== "text" && (
                      <Textarea rows={Math.min(6, Math.max(2, question.options.length))} value={question.options.join("\n")}
                        aria-label="选项（一行一个）" placeholder="选项，一行一个"
                        onChange={(e) => {
                          const next = clone(part);
                          next.questions[questionIndex].options = e.target.value.split("\n");
                          setPart(partIndex, next);
                        }} />
                    )}
                  </div>
                ))}
                <TextButton onClick={() => {
                  const next = clone(part);
                  next.questions.push({ id: "", no: 0, wjx_no: 0, text: "", type: "single", options: ["", ""] });
                  setPart(partIndex, next);
                }}>
                  <Plus />
                  加一道题
                </TextButton>
              </>
            )}
          </section>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-end gap-3">
        <TextButton tone="muted" onClick={() => onOpenChange(false)}>取消</TextButton>
        <Button loading={saving} onClick={() => onSave({
          ...draft,
          parts: draft.parts.map((part) => (part.type === "scale" ? part : {
            ...part, questions: part.questions.map((q) => ({ ...q, options: q.options.map((o) => o.trim()).filter(Boolean) })),
          })),
        })}>保存</Button>
      </div>
    </Dialog>
  );
}
