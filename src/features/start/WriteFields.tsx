import { Check, ChevronDown, Lightbulb } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { MajorPicker } from "@/components/MajorPicker";
import { SchoolPicker } from "@/components/SchoolPicker";
import { Collapse } from "@/components/ui/collapse";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { offerPrice, useAddonOffers } from "@/features/draft/addons";
import { INCLUDES, INCLUDE_NAMES, RANGES } from "@/features/draft/quick/quickShared";
import { TopicCandidates, useTopicSuggest } from "@/features/draft/quick/topicSuggest";
import { REFERENCE_DEFAULTS } from "@/features/draft/referenceDefaults";
import { PLAN_LABELS } from "@/features/project/StagePlanDialog";
import { SELECTABLE_KINDS } from "@/features/project/quickApi";
import type { HomeStart } from "@/features/start/startApi";
import type { WriteForm } from "@/features/start/writeForm";
import { DEGREES, type Degree, REF_MAX, fieldLabel, fieldsFor, useFieldMajors, useMajorField } from "@/features/start/writeParams";
import { chipClass } from "@/lib/segmented";
import { TONE_TEXT, stageTone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import type { PlanState } from "@/types";

/** 写论文页（2026-12-06）普通版第 1 步的参数：题目框（帮我出题）、参数表、要哪些文档。参数只放系统真做得到的
 *  （backend/quick_chain.order_prefs 与报价 / 大纲 / 建论文接口）。12-06 用户要“最好不向下翻页”：电脑上两栏、一屏放下。
 *  高级版不用这些（全在对话里说，见 AdvancedStart）。 */

/** 题目框 +「帮我出题」：一行高（字多了自己长到三行），右边是字数和帮我出题。出题要专业，没选专业先提醒 */
export function TitleField({ form, setup, onEnter, onProblem, majorBox }: {
  form: WriteForm;
  setup: HomeStart;
  onEnter?: () => void;
  onProblem: (message: string) => void;
  majorBox: React.RefObject<HTMLDivElement | null>;
}) {
  const topicState = useTopicSuggest({ major: form.major, title: form.title, degree: form.degree, onProblem });
  const majorField = useMajorField(form.major);
  // 示例题目当提示字：按专业所在门类挑一条，没有就随便一条
  const [seed] = useState(() => Math.floor(Math.random() * 1000));
  const example = useMemo(() => {
    const group = setup.examples.find((item) => item.field === majorField.data) ?? setup.examples[seed % Math.max(1, setup.examples.length)];
    return group?.titles.length ? group.titles[seed % group.titles.length] : "";
  }, [setup.examples, majorField.data, seed]);
  const suggest = () => {
    if (!form.major.trim()) {
      onProblem("先选专业，按专业出题。");
      majorBox.current?.querySelector("input")?.focus();
      return;
    }
    topicState.suggest.mutate(topicState.topics.length ? "more" : undefined);
  };
  return (
    <div className="space-y-2">
      <div className="field-lift flex items-start gap-3 rounded-2xl border bg-card py-3 pl-4 pr-2.5">
        <label htmlFor="start-text" className="sr-only">论文题目</label>
        <textarea
          id="start-text"
          rows={1}
          maxLength={100}
          value={form.title}
          placeholder={example ? `论文题目，例如：${example}` : "论文题目"}
          onChange={(event) => { form.setTitle(event.target.value.replace(/\n/g, "")); onProblem(""); }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              onEnter?.();
            }
          }}
          className="block max-h-24 min-h-8 w-full flex-1 resize-none border-0 bg-transparent p-0 text-lead leading-8 outline-none [field-sizing:content] placeholder:text-muted-foreground/60"
        />
        <span className="shrink-0 pt-1.5 text-caption tabular-nums text-muted-foreground/70">{`${form.title.length}/100`}</span>
        <button
          type="button"
          onClick={suggest}
          disabled={topicState.suggest.isPending}
          className="press inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-foreground/[0.05] px-3 text-body-sm text-foreground/80 transition-colors hover:bg-foreground/[0.09] hover:text-foreground disabled:opacity-60"
        >
          <Lightbulb className={cn("size-4 text-tint-yellow", topicState.suggest.isPending && "animate-pulse")} strokeWidth={1.75} />
          {topicState.topics.length ? "换一批" : "帮我出题"}
        </button>
      </div>
      <TopicCandidates state={topicState} title={form.title} onPick={form.setTitle} />
    </div>
  );
}

/** 这篇论文的要求：一格一格的小栏（小标签在上、控件在下），电脑上两列。12-06 用户看了“左标签右控件”的参数表说
 *  和同行的页面太像，改成自己的摆法：左边写这篇论文，右边一张「这一套包含」清单（DocsPicker）带下一步。
 *  学科不再占一整行：专业框旁边「按学科挑」点开才出，点一门摊开这一门的专业，点一个就填进专业框。 */
export function ParamTable({ form, onProblem, majorBox }: {
  form: WriteForm;
  onProblem: (message: string) => void;
  majorBox: React.RefObject<HTMLDivElement | null>;
}) {
  const majorField = useMajorField(form.major);
  const [field, setField] = useState("");
  const fields = fieldsFor(form.degree);
  const activeField = field && fields.includes(field) ? field : (majorField.data && fields.includes(majorField.data) ? majorField.data : "");
  const [browsing, setBrowsing] = useState(false);
  const fieldMajors = useFieldMajors(browsing ? activeField : "", form.degree);
  // 只看这个专业有没有「生成后降 AI 率」、多少钱：不带题目（不然每敲一个字问一次）
  const offers = useAddonOffers({ major: form.major, title: "" });
  const deaiOffer = (offers.data?.items ?? []).find((item) => (item.key === "deai" || item.capability === "deai") && item.applicable !== false);
  const picked = form.methodChoice?.addons ?? [];
  const deai = picked.includes("deai");
  const setDeai = (on: boolean) => {
    const others = picked.filter((key) => key !== "deai");
    form.setMethodChoice({ ...(form.methodChoice ?? { off: [] }), addons: on ? [...others, "deai"] : others });
  };
  const templateNote = !form.rangeTouched && form.templateRange === form.range ? "按学校模板选好了" : "";
  return (
    <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2" data-testid="write-params">
      <Field label="专业" action={
        <button type="button" onClick={() => setBrowsing((open) => !open)} aria-expanded={browsing}
          className="press inline-flex items-center gap-0.5 text-caption text-muted-foreground transition-colors hover:text-foreground">
          按学科挑
          <ChevronDown className={cn("size-3.5 transition-transform duration-200", browsing && "rotate-180")} />
        </button>
      }>
        <div ref={majorBox}>
          <MajorPicker id="start-major" value={form.major} placeholder="输入专业名的几个字"
            onChange={(value) => { form.setMajor(value); onProblem(""); }} />
        </div>
      </Field>
      <Field label="学校" hint="选填">
        <SchoolPicker id="write-school" value={form.school} onChange={form.setSchool} placeholder="有模板就照它排版" />
      </Field>
      {/* 收着的时候不占一行的间距 */}
      <div className={cn("sm:col-span-2", !browsing && "-my-2")}>
        <Collapse open={browsing}>
          <div className="-mt-1 space-y-2 rounded-2xl bg-muted/40 p-3">
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="学科">
              {fields.map((item) => (
                <button key={item} type="button" role="radio" aria-checked={activeField === item} onClick={() => setField(item)}
                  className={chipClass({ active: activeField === item, outlined: true, className: "min-h-7 bg-card px-2.5" })}>
                  {fieldLabel(item)}
                </button>
              ))}
            </div>
            {Boolean(activeField) && Boolean(fieldMajors.data?.length) && (
              <div className="no-scrollbar flex max-h-[4.75rem] flex-wrap gap-1.5 overflow-y-auto" aria-label={`${fieldLabel(activeField)}的专业`}>
                {(fieldMajors.data ?? []).map((name) => (
                  <button key={name} type="button" onClick={() => { form.setMajor(name); setBrowsing(false); onProblem(""); }}
                    className={chipClass({ active: name === form.major, className: "min-h-6 px-2 text-caption" })} data-no-convert>
                    {name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </Collapse>
      </div>
      <Field label="学历">
        <Segmented<Degree> ariaLabel="学历" value={form.degree} onChange={(next) => form.setDegree(next)}
          options={DEGREES.map((item) => ({ value: item, label: item }))} className="flex w-full" optionClassName="flex-1 px-2" />
      </Field>
      <Field label="字数" hint={templateNote}>
        <Segmented ariaLabel="字数" value={form.range} onChange={form.setRange}
          options={RANGES.map((item) => ({ value: item.value, label: item.short.replace(/字$/, ""), title: item.title }))}
          className="flex w-full" optionClassName="flex-1 whitespace-nowrap px-1.5" />
      </Field>
      <Field label="参考文献">
        <div className="flex h-9 items-center gap-x-4 text-body-sm">
          <NumberField id="write-zh" label="中文" value={form.zh} onChange={form.setZh} placeholder={String(REFERENCE_DEFAULTS.chinese)} max={REF_MAX.zh} />
          <NumberField id="write-en" label="外文" value={form.en} onChange={form.setEn} placeholder={String(REFERENCE_DEFAULTS.english)} max={REF_MAX.en} />
        </div>
      </Field>
      <Field label="更多">
        <div className="flex min-h-9 flex-wrap items-center gap-x-5 gap-y-2 text-body-sm">
          <label htmlFor="write-custom" className="inline-flex cursor-pointer items-center gap-2">
            <Switch id="write-custom" checked={form.customOn} onCheckedChange={form.setCustomOn} />
            <span>自定义大纲</span>
          </label>
          {deaiOffer && (
            <label htmlFor="write-deai" className="inline-flex cursor-pointer items-center gap-2">
              <Switch id="write-deai" checked={deai} onCheckedChange={setDeai} />
              <span>生成后降 AI 率</span>
              <span className="tabular-nums text-muted-foreground">{`+${offerPrice(deaiOffer)}`}</span>
            </label>
          )}
        </div>
      </Field>
      <div className={cn("sm:col-span-2", !form.customOn && "-my-2")}>
        <Collapse open={form.customOn}>
          <textarea
            aria-label="自定义大纲"
            rows={4}
            value={form.chapters}
            maxLength={800}
            onChange={(event) => form.setChapters(event.target.value)}
            placeholder={"每行一章，例如：\n绪论\n相关理论\n现状与问题\n对策建议\n结论"}
            className="block w-full resize-y rounded-xl border bg-card px-3 py-2 text-body-sm leading-6 outline-none transition-shadow focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </Collapse>
      </div>
    </div>
  );
}

/** 「这一套包含」：右边一张清单，一行一份文档。点一行在“要 / 不要”之间切；不要的那行右边一枚小标，点它在“已有 / 不需要”之间切
 *  （不标价；价格在第 2 步）。``footer`` 放下一步按钮 */
export function DocsPicker({ form, onProblem, footer }: { form: WriteForm; onProblem: (message: string) => void; footer?: React.ReactNode }) {
  const { selection } = form;
  const toggle = (kind: string) => {
    onProblem("");
    form.setSelection({ ...selection, [kind]: selection[kind] === "need" ? (kind === "lit_review" ? "skip" : "have") : "need" });
  };
  const setState = (kind: string, state: PlanState) => {
    onProblem("");
    form.setSelection((current) => ({ ...current, [kind]: state }));
  };
  const count = SELECTABLE_KINDS.filter((kind) => selection[kind] === "need").length;
  return (
    <aside className="flex flex-col rounded-2xl bg-muted/45 p-3 ring-1 ring-inset ring-border/50" aria-label="要哪些文档">
      <div className="flex items-baseline justify-between px-1.5 pb-2 pt-0.5">
        <h2 className="text-body-sm font-medium">这一套包含</h2>
        <span className="text-caption tabular-nums text-muted-foreground">{`已选 ${count} 份`}</span>
      </div>
      <ul className="space-y-1" data-testid="quick-includes">
        {SELECTABLE_KINDS.map((kind) => {
          const state: PlanState = selection[kind] ?? "skip";
          const on = state === "need";
          const Icon = INCLUDES[kind].icon;
          return (
            <li key={kind} data-tile={kind} data-state={state}
              className={cn("flex h-10 items-center rounded-xl pr-2.5 transition-[background-color,box-shadow] duration-200", on ? "bg-card shadow-xs" : "bg-transparent")}>
              <button type="button" aria-pressed={on} onClick={() => toggle(kind)}
                title={on ? `不要${INCLUDE_NAMES[kind]}` : `也要${INCLUDE_NAMES[kind]}`}
                className="press flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-xl pl-2.5 text-left text-body-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <Icon className={cn("size-[18px] shrink-0", TONE_TEXT[stageTone(kind)], !on && "opacity-40 grayscale")} strokeWidth={1.7} />
                <span className={cn("min-w-0 flex-1 truncate", on ? "font-medium" : "text-muted-foreground")}>{INCLUDE_NAMES[kind]}</span>
              </button>
              {!on && (
                <button type="button" onClick={() => setState(kind, state === "have" ? "skip" : "have")}
                  title="点一下切换：已有 / 不需要"
                  className="press view-enter mr-2 h-6 whitespace-nowrap rounded-full bg-foreground/[0.06] px-2 text-caption text-muted-foreground transition-colors hover:text-foreground">
                  {/* 后台默认值可能是 none（文献综述），没有对应的字，按“不需要”显示 */}
                  {state === "have" ? PLAN_LABELS.have : PLAN_LABELS.skip}
                </button>
              )}
              <span aria-hidden onClick={() => toggle(kind)}
                className={cn("flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors duration-200",
                  on ? "bg-foreground text-background" : "ring-1 ring-inset ring-border")}>
                {on && <Check className="check-pop size-3" strokeWidth={3.25} />}
              </span>
            </li>
          );
        })}
      </ul>
      {footer && <div className="mt-auto pt-3">{footer}</div>}
    </aside>
  );
}

/** 一格：小标签在上（右边可带一个小动作或一句提示），控件在下 */
function Field({ label, hint, action, children }: { label: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 px-0.5">
        <span className="text-caption font-medium text-muted-foreground">
          {label}
          {hint && <span className="ml-1.5 font-normal text-muted-foreground/70">{hint}</span>}
        </span>
        {action}
      </div>
      {children}
    </div>
  );
}

function NumberField({ id, label, value, onChange, placeholder, max }: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  max: number;
}) {
  return (
    <label htmlFor={id} className="inline-flex items-center gap-2">
      <span className="text-muted-foreground">{label}</span>
      <Input id={id} type="number" inputMode="numeric" min={0} max={max} value={value} placeholder={placeholder}
        onChange={(event) => onChange(event.target.value.replace(/[^\d]/g, "").slice(0, 2))}
        className="h-8 w-14 text-center tabular-nums" />
      <span className="text-muted-foreground">篇</span>
    </label>
  );
}

/** 把焦点挪到专业框（第 1 步缺专业时） */
export function useMajorBox() {
  return useRef<HTMLDivElement>(null);
}
