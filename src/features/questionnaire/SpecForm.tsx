import { Plus, X } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/infotip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { ActionBar } from "@/components/ui/surface";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { TextButton } from "@/components/ui/text-button";
import type { DesignSpec, SpecDimension } from "@/features/questionnaire/questionnaireApi";
import { chipClass } from "@/lib/segmented";
import { cn } from "@/lib/utils";

/** 出问卷之前客户能定的事（2026-11-06）：调查对象、问卷类型、维度与每个维度的题数（系统按题目先给建议，可增删改）、
 *  现状调查的方向与题数、量表点数、人口学题、开放题、反向题 / 注意力检测题、计划样本量、补充要求。
 *  系统补齐的（样本量依据、知情同意、预调查与分析计划、量表来源）在出好的问卷里给出。卡片材质沿用 Surface，不另起一套。 */

const ROLES: { value: SpecDimension["role"]; label: string }[] = [
  { value: "iv", label: "自变量" },
  { value: "dv", label: "因变量" },
  { value: "item", label: "只描述" },
];

const EMPTY: DesignSpec = {
  respondents: "", kind: "scale", scale_points: 5, dimensions: [], sections: [], survey_questions: 15,
  demographics: ["gender", "age", "education"], open_questions: 1, reverse_items: false, attention_check: true,
  planned_sample: null, requirements: "",
};

function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (value: number) => void; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted/60 px-1 py-0.5 text-body-sm tabular-nums" aria-label={label}>
      <button type="button" className="press size-6 rounded-full text-muted-foreground hover:text-foreground disabled:opacity-40"
        disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`${label}减一`}>−</button>
      <span className="w-6 text-center" data-no-convert>{value}</span>
      <button type="button" className="press size-6 rounded-full text-muted-foreground hover:text-foreground disabled:opacity-40"
        disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`${label}加一`}>+</button>
    </span>
  );
}

export function SpecForm({ initial, presets, busy, onSubmit, onCancel }: {
  initial?: DesignSpec | null;
  presets: { key: string; label: string; text: string }[];
  busy: boolean;
  onSubmit: (spec: DesignSpec) => void;
  onCancel?: () => void;
}) {
  const [spec, setSpec] = useState<DesignSpec>(() => ({ ...EMPTY, ...(initial ?? {}),
    kind: initial?.kind === "status" ? "status" : initial?.kind === "scale" || initial?.dimensions?.length ? "scale" : "status" }));
  const [section, setSection] = useState("");
  const patch = (next: Partial<DesignSpec>) => setSpec((current) => ({ ...current, ...next }));
  const scale = spec.kind !== "status";
  const setDim = (index: number, next: Partial<SpecDimension>) =>
    patch({ dimensions: spec.dimensions.map((dim, i) => (i === index ? { ...dim, ...next } : dim)) });
  const items = spec.dimensions.reduce((sum, dim) => sum + dim.items, 0);
  const noDims = scale && !spec.dimensions.some((dim) => dim.name.trim());
  const addSection = () => {
    const text = section.trim();
    if (text && !spec.sections.includes(text) && spec.sections.length < 6) patch({ sections: [...spec.sections, text] });
    setSection("");
  };
  return (
    <div className="space-y-5">
      {initial?.why && <p className="text-body-sm leading-6 text-muted-foreground">{`系统建议：${initial.why}。下面的都可以改。`}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="q-respondents">调查对象</Label>
          <Input id="q-respondents" value={spec.respondents} placeholder="例如 在校本科生、社区 60 岁以上居民"
            onChange={(e) => patch({ respondents: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label className="flex items-center gap-1.5">
            问卷类型
            <InfoTip text="量表型：研究变量之间的影响或关系，用李克特量表测各维度，再做信效度、相关、回归。现状调查型：了解现状、问题与需求，以单选 / 多选题为主，出每题的比例和图。" />
          </Label>
          <Segmented ariaLabel="问卷类型" value={scale ? "scale" : "status"} onChange={(kind) => patch({ kind })}
            options={[{ value: "scale", label: "量表型" }, { value: "status", label: "现状调查型" }]} />
        </div>
      </div>

      {scale ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="flex items-center gap-1.5">
              {`维度与题数（共 ${items} 道量表题）`}
              <InfoTip text="维度就是研究框架里的变量。做回归的把影响因素标“自变量”、被影响的标“因变量”；每个维度 3～7 道题，常见是 3～5 道。量表来源只从这篇论文已核验的文献里挑，挑不到就如实写“根据本研究的研究内容设计”。" />
            </Label>
            <Segmented ariaLabel="量表点数" value={String(spec.scale_points)} onChange={(value) => patch({ scale_points: Number(value) })}
              options={[{ value: "5", label: "5 点量表" }, { value: "7", label: "7 点量表" }]} />
          </div>
          <ul className="space-y-2">
            {spec.dimensions.map((dim, index) => (
              <li key={index} className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 px-3 py-2">
                <Input className="h-8 min-w-[8rem] flex-1" value={dim.name} placeholder="维度名，例如 感知有用性" aria-label="维度名"
                  onChange={(e) => setDim(index, { name: e.target.value })} />
                <Segmented ariaLabel="变量角色" value={dim.role} onChange={(role) => setDim(index, { role })} options={ROLES} />
                <Stepper label="题数" value={dim.items} min={3} max={7} onChange={(value) => setDim(index, { items: value })} />
                <button type="button" className="press rounded-full p-1 text-muted-foreground hover:text-foreground" aria-label="删掉这个维度"
                  onClick={() => patch({ dimensions: spec.dimensions.filter((_, i) => i !== index) })}>
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          {spec.dimensions.length < 8 && (
            <TextButton onClick={() => patch({ dimensions: [...spec.dimensions, { name: "", role: "iv", items: 4 }] })}>
              <Plus />
              加一个维度
            </TextButton>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          <Label className="flex items-center gap-1.5">
            调查方向与题数
            <InfoTip text="按研究内容分几个部分，每部分出单选 / 多选题；题干一题只问一件事，选项互斥、覆盖完整。" />
          </Label>
          <div className="flex flex-wrap gap-1.5">
            {spec.sections.map((item) => (
              <button key={item} type="button" className={chipClass({ active: true })}
                onClick={() => patch({ sections: spec.sections.filter((value) => value !== item) })} aria-label={`去掉「${item}」`}>
                {item}
                <X className="ml-1 size-3" />
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input className="h-8 max-w-xs" value={section} placeholder="加一个方向，例如 使用习惯" onChange={(e) => setSection(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSection(); } }} />
            <TextButton onClick={addSection} disabled={!section.trim()}>加上</TextButton>
            <span className="ml-auto flex items-center gap-2 text-body-sm text-muted-foreground">
              调查题
              <Stepper label="调查题数" value={spec.survey_questions || 15} min={6} max={30} onChange={(value) => patch({ survey_questions: value })} />
              道
            </span>
          </div>
        </div>
      )}

      <div className="space-y-2">
        <Label className="flex items-center gap-1.5">
          基本信息题
          <InfoTip text="样本特征表和差异检验（按性别、年级等分组比较）要用。问卷是匿名的：不问姓名、手机号、学号、身份证号、详细住址。" />
        </Label>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((item) => {
            const on = spec.demographics.includes(item.key);
            return (
              <button key={item.key} type="button" aria-pressed={on} title={item.text} className={chipClass({ active: on })}
                onClick={() => patch({ demographics: on ? spec.demographics.filter((key) => key !== item.key) : [...spec.demographics, item.key] })}>
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>开放题</Label>
          <Segmented ariaLabel="开放题数" value={String(spec.open_questions)} onChange={(value) => patch({ open_questions: Number(value) })}
            options={[{ value: "0", label: "不要" }, { value: "1", label: "1 道" }, { value: "2", label: "2 道" }]} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="q-planned" className="flex items-center gap-1.5">
            计划回收（份）
            <InfoTip text="不知道就空着：出好问卷后系统按题项数和分析方法给出样本量建议与依据，少于建议的会提醒。" />
          </Label>
          <Input id="q-planned" inputMode="numeric" value={spec.planned_sample ?? ""} placeholder="例如 300"
            onChange={(e) => { const digits = e.target.value.replace(/[^\d]/g, ""); patch({ planned_sample: digits ? Number(digits) : null }); }} />
        </div>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-2 text-body">
        {scale && (
          <label className="flex items-center gap-2">
            <Switch checked={spec.reverse_items} onCheckedChange={(on) => patch({ reverse_items: on })} />
            加反向题（每个维度最多 1 道）
          </label>
        )}
        <label className="flex items-center gap-2">
          <Switch checked={spec.attention_check} onCheckedChange={(on) => patch({ attention_check: on })} />
          加 1 道注意力检测题
          <InfoTip text="例如“本题请选择‘同意’”：没按要求选的答卷在分析时作为无效问卷剔除，剔除份数如实写进论文。" />
        </label>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="q-requirements">还有什么要求（可空）</Label>
        <Textarea id="q-requirements" rows={2} value={spec.requirements ?? ""} placeholder="例如 导师要求参考某某量表、题目要口语化、加一道关于使用频率的题"
          onChange={(e) => patch({ requirements: e.target.value })} />
      </div>

      <ActionBar primary={<Button loading={busy} disabled={noDims} onClick={() => onSubmit({ ...spec, dimensions: spec.dimensions.filter((dim) => dim.name.trim()) })}>出问卷</Button>}>
        {noDims && <span className="text-body-sm text-muted-foreground">量表型至少要一个维度</span>}
        {onCancel && <TextButton tone="muted" onClick={onCancel}>取消</TextButton>}
      </ActionBar>
    </div>
  );
}

/** 出好的问卷里系统补齐的专业要素：样本量建议与依据、预调查与分析计划（都是计划，不是结果） */
export function DesignPlan({ sample, plan }: {
  sample?: { minimum: number; recommended: number; distribute: number; basis: string[]; warning: string } | null;
  plan?: { pretest: string; steps: string[] } | null;
}) {
  if (!sample && !plan) return null;
  return (
    <div className="space-y-3 rounded-xl bg-muted/45 p-4 text-body-sm leading-6">
      {sample && (
        <div className="space-y-1">
          <p className="text-body font-medium">
            {`样本量：至少 ${sample.minimum} 份有效问卷，建议 ${sample.recommended} 份，按有效率约 85% 发放约 ${sample.distribute} 份`}
          </p>
          <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
            {sample.basis.map((line) => <li key={line}>{line}</li>)}
          </ul>
          {sample.warning && <p className={cn("text-warning-foreground dark:text-warning")}>{sample.warning}</p>}
          <p className="text-muted-foreground">
            自己发不够的：可以用问卷星、见数（Credamo）等平台的付费样本服务，按条件向真实受访者发放；系统不会替任何人填问卷。
          </p>
        </div>
      )}
      {plan && (
        <div className="space-y-1">
          <p className="font-medium">预调查与分析计划</p>
          <p className="text-muted-foreground">{plan.pretest}</p>
          <ol className="list-decimal space-y-0.5 pl-5 text-muted-foreground">
            {plan.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        </div>
      )}
    </div>
  );
}
