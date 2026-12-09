import { useState } from "react";
import { PencilLine } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Thinking } from "@/components/ui/thinking";
import { toast } from "@/components/ui/toast";
import { OutlineEditor, normalizeOutline, stripLeadingNumber } from "@/features/draft/OutlineEditor";
import { useWorkflow } from "@/features/draft/useWorkflow";

/** 右栏「论文」页签：初稿还没写出来时看大纲（双入口第 3 期）。大纲存在初稿向导里（GET /thesis-workflows/{id}），
 *  在线改用向导里同一个大纲编辑器、同一个保存（PATCH /thesis-workflows/{id}）；已经下单写初稿了就只看不改。 */
export function OutlinePane({ workflowId, title, wide, switcher }: { workflowId: string; title: string; wide: boolean; switcher?: React.ReactNode }) {
  const { workflow, isLoading, save } = useWorkflow(workflowId);
  const [editing, setEditing] = useState(false);
  const stored = workflow?.outline ? normalizeOutline(workflow.outline, title) : null;
  const chapters = stored?.chapters ?? [];
  const editable = wide && Boolean(workflow) && !workflow?.job_id;
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="outline-pane">
      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2 sm:px-4">
        {switcher ?? <span className="text-body font-semibold">大纲</span>}
        <span className="flex-1" />
        {editable && !editing && chapters.length > 0 && (
          <Button size="sm" variant="outline" className="press rounded-full" onClick={() => setEditing(true)} data-testid="outline-edit">
            <PencilLine />
            在线编辑
          </Button>
        )}
        {editing && <Button size="sm" variant="ghost" className="rounded-full" onClick={() => setEditing(false)}>收起编辑</Button>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto bg-muted/30 p-3 sm:p-5">
        {isLoading ? (
          <Thinking size="sm" label="正在取大纲" />
        ) : editing && workflow ? (
          <div className="mx-auto max-w-[46rem] rounded-2xl border border-border/60 bg-card p-4">
            <OutlineEditor
              workflowId={workflowId}
              title={title}
              value={stored}
              saving={save.isPending}
              onSave={async (outline) => {
                await save.mutateAsync({ outline });
                toast.success("大纲已保存", "写初稿时按这一份来。");
              }}
              footer={({ dirty, saving, save: saveOutline }) => (
                <div className="flex justify-end pt-3">
                  <Button disabled={!dirty} loading={saving} onClick={() => void saveOutline()}>保存大纲</Button>
                </div>
              )}
            />
          </div>
        ) : chapters.length === 0 ? (
          <p className="py-16 text-center text-body-sm text-muted-foreground">大纲还没出来，可以对助手说“先出个大纲”。</p>
        ) : (
          // 纸面：白纸黑字（深色模式下压暗一档，仍是纸）
          <article className="mx-auto max-w-[46rem] rounded-sm bg-white px-8 py-7 text-body leading-7 text-neutral-900 shadow-sm dark:bg-neutral-200">
            <h2 className="mb-4 text-center text-title font-semibold">{title || "大纲"}</h2>
            {chapters.map((chapter, ci) => (
              <section key={ci} className="mb-3">
                <h3 className="font-semibold">第{ci + 1}章 {stripLeadingNumber(chapter.title)}</h3>
                {chapter.sections.map((section, si) => (
                  <div key={si} className="pl-6">
                    <p>{ci + 1}.{si + 1} {section.title}</p>
                    {section.subsections.map((sub, ki) => (
                      <p key={ki} className="pl-6 text-neutral-700">{ci + 1}.{si + 1}.{ki + 1} {sub}</p>
                    ))}
                  </div>
                ))}
              </section>
            ))}
          </article>
        )}
      </div>
    </div>
  );
}
