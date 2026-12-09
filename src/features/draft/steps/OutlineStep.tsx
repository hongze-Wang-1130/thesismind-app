import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

import { api, userCancelled } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import { ActionBar } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { InfoTip } from "@/components/ui/infotip";
import { GeneratedLabel } from "@/components/GeneratedLabel";
import { LongWait } from "@/components/ui/long-wait";
import { OutlineEditor, normalizeOutline, stripLeadingNumber } from "@/features/draft/OutlineEditor";
import { toast } from "@/components/ui/toast";
import { wordFields, field, optionalNum } from "@/features/draft/wizardFields";
import { type StepProps, BackStep } from "@/features/draft/steps/StepParts";

/** 初稿向导第 4 步：大纲。 */

/** 大纲预览给的建议图表数。建议值怎么来的（样文统计、专业画像）服务端不再给（代理防爬 2026-10-06），这里只说“系统建议”。 */
type VisualPlan = {
  suggested_figures: number;
  suggested_tables: number;
  minimum_figures: number;
  minimum_tables: number;
  figures: number;
  tables: number;
  max: number;
};

/** "本篇建议 N 图 M 表"：系统按学校模板 / 专业算的建议，客户可以改；低于底线按底线。
 *  默认只是一行摘要"图 26 · 表 14"，点"修改"才出两个数字框。 */
function VisualCountsCard({ draft, save }: { draft: Record<string, unknown>; save: StepProps["save"] }) {
  const plan = (draft.visual_plan ?? {}) as Partial<VisualPlan>;
  const max = plan.max ?? 20;
  const [figures, setFigures] = useState(optionalNum(draft, "figure_count") ?? plan.suggested_figures ?? 0);
  const [tables, setTables] = useState(optionalNum(draft, "table_count") ?? plan.suggested_tables ?? 0);
  const clamp = (value: number, floor: number) => Math.max(floor, Math.min(max, Math.round(Number.isFinite(value) ? value : floor)));
  const commit = (nextFigures: number, nextTables: number) => {
    const f = clamp(nextFigures, plan.minimum_figures ?? 0);
    const t = clamp(nextTables, plan.minimum_tables ?? 0);
    setFigures(f);
    setTables(t);
    // 和建议一样的数不存（存空 = 按系统建议），只有客户改过的才算"客户定的"
    const nextFigureCount = f === (plan.suggested_figures ?? 0) ? null : f;
    const nextTableCount = t === (plan.suggested_tables ?? 0) ? null : t;
    if ((nextFigureCount ?? undefined) !== optionalNum(draft, "figure_count") || (nextTableCount ?? undefined) !== optionalNum(draft, "table_count")) {
      save.mutate({ draft: { figure_count: nextFigureCount, table_count: nextTableCount } });
    }
  };
  const changed = figures !== (plan.suggested_figures ?? 0) || tables !== (plan.suggested_tables ?? 0);
  const basis = "按学校模板 / 专业建议";
  return (
    <Disclosure
      variant="row"
      label="更改"
      summary={
        <span>
          <span className="text-foreground">{`图 ${figures} · 表 ${tables}`}</span>
          {` · ${changed ? "你改过" : basis}`}
        </span>
      }
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <label className="flex items-center gap-1.5">
          <span className="text-muted-foreground">图</span>
          <Input type="number" inputMode="numeric" min={plan.minimum_figures ?? 0} max={max} value={figures} className="h-8 w-16 bg-background text-center" onChange={(event) => setFigures(Number(event.target.value))} onBlur={() => commit(figures, tables)} />
          <span className="text-muted-foreground">张</span>
        </label>
        <label className="flex items-center gap-1.5">
          <span className="text-muted-foreground">表</span>
          <Input type="number" inputMode="numeric" min={plan.minimum_tables ?? 0} max={max} value={tables} className="h-8 w-16 bg-background text-center" onChange={(event) => setTables(Number(event.target.value))} onBlur={() => commit(figures, tables)} />
          <span className="text-muted-foreground">张</span>
        </label>
        <InfoTip text={`系统按你选的学校模板 / 专业算出这篇论文正文里该放几张图、几张表（图包括统计图、分析框架图、UML 图与系统截图）。可以改：生成时就按你定的数配图配表。学校模板有底线时不能低于底线（图 ≥ ${plan.minimum_figures ?? 0}、表 ≥ ${plan.minimum_tables ?? 0}），最多 ${max}。`} />
        {changed && (
          <TextButton onClick={() => commit(plan.suggested_figures ?? 0, plan.suggested_tables ?? 0)}>
            {`改回建议（图 ${plan.suggested_figures ?? 0} · 表 ${plan.suggested_tables ?? 0}）`}
          </TextButton>
        )}
      </div>
    </Disclosure>
  );
}

export function OutlineStep({ workflow, save, back }: StepProps) {
  const client = useQueryClient();
  const draft = workflow.draft || {};
  const title = field(draft, "title", workflow.title);
  const stored = workflow.outline ? normalizeOutline(workflow.outline, title) : null;
  const [startedAt, setStartedAt] = useState<number | null>(null);
  // 这一页里换成了客户自己的大纲：不挂「AI 生成 · 仅供参考」（系统生成的才挂；重新生成一份又挂上）
  const [ownOutline, setOwnOutline] = useState(false);

  // 服务端生成完会把大纲存进工作流。以前这里成功后什么都不做，页面上的大纲不会变，
  // 客户以为卡住了；连接断了服务端可能也已经存好——两种情况都重新拉一次工作流。
  const build = useMutation({
    mutationFn: () =>
      api.post<{ visual_plan?: VisualPlan }>("/preview/outline", {
        workflow_id: workflow.workflow_id,
        title,
        major: field(draft, "major", workflow.major),
        keywords: field(draft, "keywords", workflow.keywords),
        requirements: field(draft, "requirements"),
        format_preset_id: field(draft, "format_preset_id", workflow.format_preset_id),
        ...wordFields(draft),
        figure_count: optionalNum(draft, "figure_count"),
        table_count: optionalNum(draft, "table_count"),
      }),
    onMutate: () => setStartedAt(Date.now()),
    onSuccess: async (reply) => {
      setOwnOutline(false);
      await client.invalidateQueries({ queryKey: ["workflow", workflow.workflow_id] });
      // 系统按模板 / 专业算出"本篇建议几图几表"，存进草稿给下面的卡片显示。建议数不写进 figure_count / table_count：
      // 那两格只存客户自己改过的数，没改就按生成时的系统建议（以前建议数被存成"客户定的"，建议算错时就冻结下来了）
      const plan = reply?.visual_plan;
      if (plan && (plan.figures || plan.tables || plan.suggested_figures || plan.suggested_tables)) {
        save.mutate({ draft: { visual_plan: plan } });
      }
      toast.success("大纲已生成", "可以直接改，改完保存。");
    },
    onError: async (error) => {
      await client.invalidateQueries({ queryKey: ["workflow", workflow.workflow_id] });
      if (!userCancelled(error)) toast.error("大纲没生成出来", (error as Error).message);
    },
    onSettled: () => setStartedAt(null),
    meta: { quiet: true },
  });

  // 生成中每 8 秒顺手拉一次工作流：服务端存好了就先显示出来（已用几秒由等待卡自己数）
  useEffect(() => {
    if (startedAt === null) return;
    const timer = window.setInterval(() => client.invalidateQueries({ queryKey: ["workflow", workflow.workflow_id] }), 8000);
    return () => window.clearInterval(timer);
  }, [startedAt, client, workflow.workflow_id]);

  const hasOutline = (stored?.chapters.length ?? 0) > 0;
  const empirical = Boolean(draft.empirical) || /财务|绩效|盈利|现金流|上市公司|股份|集团|公司/.test(title);
  const next = () => save.mutate({ step: 5 });

  return (
    <div className="space-y-5">
      {build.isPending && (
        // 以前进度条按 8 + 0.9 × 秒数涨、文字按 20 秒 / 60 秒换一句，都是按时间编的（2026-10-13 改）：服务端不报中间进度，
        // 这里只说在做什么（10-15 起不报已用几秒、一般要多久）；正常就要 1–3 分钟，过了 3 分钟才说“比平时久一些”
        <LongWait
          art="outline"
          title="正在列大纲"
          startedAt={startedAt}
          detail={`读题目、文献和学校模板，起章节结构，再细化各节要点${empirical ? "；实证题目还要核对财报数据，会久一些" : ""}。生成在服务器上进行，切到别的步骤也不会中断。`}
          slowAfter={180}
          tips={["outline"]}
        />
      )}
      {hasOutline && draft.visual_plan ? <VisualCountsCard draft={draft} save={save} /> : null}
      <OutlineEditor
        workflowId={workflow.workflow_id}
        title={title}
        value={stored}
        saving={save.isPending}
        onImported={() => setOwnOutline(true)}
        toolbarStart={
          hasOutline ? (
            <>
              <TextButton loading={build.isPending} onClick={() => build.mutate()}>
                <RefreshCw />
                重新生成
              </TextButton>
              {!ownOutline && <GeneratedLabel />}
            </>
          ) : null
        }
        footer={({ dirty, saving, save: saveOutline }) => (
          <ActionBar
            back={<BackStep onBack={back} disabled={save.isPending || saving} />}
            primary={
              !hasOutline && !dirty ? (
                <Button loading={build.isPending} onClick={() => build.mutate()}>
                  生成大纲
                </Button>
              ) : dirty ? (
                <Button loading={saving} onClick={() => void saveOutline()}>
                  保存大纲
                </Button>
              ) : (
                <Button loading={save.isPending} disabled={!hasOutline} onClick={next}>下一步</Button>
              )
            }
          >
            {/* 有没保存的改动时，"下一步"让位成文字链接：先保存再走 */}
            {dirty && hasOutline && (
              <TextButton loading={save.isPending} onClick={next}>下一步（不保存改动）</TextButton>
            )}
            {/* 粘进来的大纲还没保存、服务端也还没有大纲：照样能让系统生成一份 */}
            {dirty && !hasOutline && (
              <TextButton loading={build.isPending} onClick={() => build.mutate()}>
                生成大纲
              </TextButton>
            )}
          </ActionBar>
        )}
        onSave={async (outline) => {
          // 大纲的题目必须和草稿一致，服务端按这个把它归到当前任务。
          // 只换客户改了的标题：每一章 / 每一节服务端那份的其余字段（写作要点 points、字数 words、emit_heading……）原样带回去，
          // 摘要和关键词也照旧（编辑器里改不了它们）。以前只发标题结构，保存一次每节的要点和字数就全丢了，生成时按缺省
          // 800 字一节、每节都出标题（2026-10-04 对账审计 P1-18）
          const raw = (workflow.outline ?? {}) as { abstract_cn?: unknown; keywords?: unknown };
          const rest = (origin: Record<string, unknown> | undefined, drop: string[]) =>
            Object.fromEntries(Object.entries(origin ?? {}).filter(([key]) => !drop.includes(key)));
          await save.mutateAsync({
            outline: {
              title,
              abstract_cn: typeof raw.abstract_cn === "string" ? raw.abstract_cn : "",
              keywords: Array.isArray(raw.keywords) ? raw.keywords : [],
              chapters: outline.chapters
                .filter((chapter) => chapter.title.trim())
                .map((chapter) => ({
                  ...rest(chapter.origin, ["title", "sections"]),
                  title: stripLeadingNumber(chapter.title),
                  sections: chapter.sections
                    .filter((section) => section.title.trim())
                    .map((section) => ({
                      ...rest(section.origin, ["title", "subsections"]),
                      title: stripLeadingNumber(section.title),
                      subsections: section.subsections.map(stripLeadingNumber).filter(Boolean),
                    })),
                })),
            },
          });
          toast.success("大纲已保存", "正文按它写；生成全文时编号按所选模板统一。");
        }}
      />
    </div>
  );
}
