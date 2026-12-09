import { useState } from "react";

import { useFieldExample } from "@/lib/examples";
import { Badge } from "@/components/ui/badge";
import { choiceClass } from "@/components/ui/choice";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ActionBar } from "@/components/ui/surface";
import { Textarea } from "@/components/ui/textarea";
import { MajorPicker } from "@/components/MajorPicker";
import { MethodAdvisor, PRICED_METHOD_KEYS, type MethodChoice, type MethodSummary } from "@/features/draft/MethodAdvisor";
import { offerPrice, savedAddons, useAddonOffers, useDebouncedValue } from "@/features/draft/addons";
import { InfoTip } from "@/components/ui/infotip";
import { useProfile } from "@/features/account/accountApi";
import { WORD_RANGES, DEFAULT_RANGE, rangeOf, field, DEGREE_LEVELS, supportedLevel } from "@/features/draft/wizardFields";
import type { StepProps } from "@/features/draft/steps/StepParts";

/** 初稿向导第 1 步：选题。 */

export function TopicStep({ workflow, save }: StepProps) {
  const draft = workflow.draft || {};
  // 占位字里的例子按学科门类轮换（lib/examples.ts），不再只举计算机 / 会计
  const example = useFieldExample();
  const [title, setTitle] = useState(field(draft, "title", workflow.title));
  const [major, setMajor] = useState(field(draft, "major", workflow.major));
  const [keywords, setKeywords] = useState(field(draft, "keywords", workflow.keywords));
  // 草稿里还没存字数：选的学校模板定了篇幅（照上一届成品）就先选上模板的那一档，否则按默认档
  const [range, setRange] = useState(rangeOf(draft, workflow.template_targets?.word_count_range).id);
  const [requirements, setRequirements] = useState(field(draft, "requirements"));
  // 学历层次：草稿里存过的 > 个人资料里填的 > 本科（2026-10-04 对账审计 P1-17：以前 C 端没地方选，一律按本科）。
  // 方法判定、加项建议、大纲、全文读的都是保存进草稿的这一个值
  const profile = useProfile();
  const [pickedLevel, setPickedLevel] = useState("");
  const level = pickedLevel || supportedLevel(draft.degree_level) || supportedLevel(profile.data?.degree_level) || "本科";
  // 研究方法的选择：默认值由服务端按专业和题目判定，客户可以改。它决定整篇论文的
  // 骨架（要不要问卷章、要不要跑实证），所以放在选题这一步定，而不是等大纲出来再改。
  // 只有问卷 / 实证两项（草稿里的同名布尔字段）：以前另存的 research_methods 服务端不收，也就没有“访谈 / 案例”这两个开关了
  const [methods, setMethods] = useState<MethodChoice>(() => ({
    questionnaire: Boolean(draft?.questionnaire),
    empirical: Boolean(draft?.empirical),
  }));
  // 草稿里已经有这两项（客户选过，或第一次保存时服务端按同一个判定补的默认）：当作选过，判定出来不再覆盖（P1-16）
  const methodsChosen = PRICED_METHOD_KEYS.some((flag) => draft?.[flag] !== undefined && draft?.[flag] !== null);
  // 其余方法里客户选了不用的（2026-11-06，草稿 methods_off；属于论文的向导服务端同步写到论文上）
  const [methodsOff, setMethodsOff] = useState<string[]>(() =>
    Array.isArray(draft?.methods_off) ? (draft.methods_off as unknown[]).map(String) : []);
  const [methodSummary, setMethodSummary] = useState<MethodSummary | null>(null);

  const chosen = WORD_RANGES.find((item) => item.id === range) ?? DEFAULT_RANGE;
  const ready = Boolean(title.trim() && major.trim());

  // 加项（价目第二版）：这个专业能选的附加内容和价。问卷 / 实证的价标在研究方法的开关上；别的加项（以后的程序开发……）
  // 在下面单列成开关。客户还没选过（草稿里没有 addons）时，系统建议默认勾上的先勾上；选过的照草稿，空列表就是一项都不要。
  const offerInput = useDebouncedValue(
    [major, title, requirements, level, String(chosen.words)].join("\u0001"),
  );
  const [offerMajor, offerTitle, offerRequirements, offerLevel, offerWords] = offerInput.split("\u0001");
  const offersQuery = useAddonOffers({
    major: offerMajor,
    title: offerTitle,
    requirements: offerRequirements,
    degreeLevel: offerLevel,
    words: Number(offerWords),
  });
  // 专业还没填 / 没读到价目：undefined（不知道），开关照以前的样子；读到了按价目判断能不能选
  const offers = major.trim() && offersQuery.data && offerMajor === major ? offersQuery.data.items : undefined;
  const extraOffers = (offers ?? []).filter((offer) => !offer.request_flag);
  const [pickedExtras, setPickedExtras] = useState<string[] | null>(() => savedAddons(draft));
  const extras = pickedExtras ?? extraOffers.filter((offer) => offer.preselected).map((offer) => offer.key);
  // 能选、而且适用这篇论文才存 true：综述题的问卷 / 实证不适用（applicable=false），服务端同样关掉、不收
  const flagOffered = (flag: string) =>
    offers === undefined || offers.some((offer) => offer.request_flag === flag && offer.applicable !== false);
  const toggleExtra = (key: string, on: boolean) =>
    setPickedExtras(on ? [...extras.filter((item) => item !== key), key] : extras.filter((item) => item !== key));
  // 保存哪些加项：读到了价目就只存这个专业能选的；没读到又从没选过的不写这个键（服务端按系统建议补）
  const addonsToSave = offers !== undefined
    ? { addons: extras.filter((key) => extraOffers.some((offer) => offer.key === key)) }
    : pickedExtras !== null
      ? { addons: pickedExtras }
      : {};
  const summary = [
    level,
    chosen.label,
    methodSummary ? `${methodSummary.label}${methodSummary.enabled.length ? `（${methodSummary.enabled.join("、")}）` : ""}` : "",
    keywords.trim() ? `关键词 ${keywords.trim()}` : "关键词自动生成",
    requirements.trim() ? "有具体要求" : "",
  ].filter(Boolean).join(" · ");

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="title" className="text-body-sm font-normal text-muted-foreground">题目</Label>
        <Input id="title" value={title} className="h-11 text-body-lg" placeholder={`例如：${example.title}`} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="major" className="text-body-sm font-normal text-muted-foreground">专业</Label>
        <MajorPicker id="major" value={major} onChange={setMajor} />
      </div>

      {/* 加项：要多付钱的东西不收进“更改”里，摆在外面、价格写在旁边（问卷 / 实证的价在研究方法的开关上） */}
      {extraOffers.length > 0 && (
        <div className="space-y-2" data-testid="draft-addons">
          <div className="flex items-center gap-1.5">
            <Label className="text-body-sm font-normal text-muted-foreground">加项</Label>
            <InfoTip text="按专业提供的附加内容：勾上的会一起写进论文、一起交付，价格计入本单；确认页会逐项列出每一项多少钱。不需要可以关掉。" />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {extraOffers.map((offer) => {
              const on = extras.includes(offer.key);
              return (
                <label
                  key={offer.key}
                  htmlFor={`addon-${offer.key}`}
                  className={choiceClass({ active: on, className: "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5" })}
                >
                  <Switch id={`addon-${offer.key}`} checked={on} onCheckedChange={(next) => toggleExtra(offer.key, next)} />
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span className="truncate text-sm font-medium">{offer.name}</span>
                    {offer.suggested && <Badge className="h-4 px-1.5 text-micro font-normal">系统建议</Badge>}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{`+${offerPrice(offer)}`}</span>
                  {offer.description && <InfoTip text={offer.description} />}
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* 字数、关键词、具体要求、研究方法都有默认值：一行摘要，点"修改"才展开 */}
      <Disclosure variant="row" label="更改" summary={summary}>
        <div className="space-y-5">
          <div className="space-y-2">
            <Label className="text-body-sm font-normal text-muted-foreground">学历层次</Label>
            <Segmented ariaLabel="学历层次" value={level} options={DEGREE_LEVELS.map((item) => ({ value: item, label: item }))} onChange={setPickedLevel} />
          </div>
          <div className="space-y-2">
            <Label className="text-body-sm font-normal text-muted-foreground">目标字数</Label>
            <div>
              <Segmented ariaLabel="目标字数" value={range} options={WORD_RANGES.map((item) => ({ value: item.id, label: item.label }))} onChange={setRange} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="keywords" className="text-body-sm font-normal text-muted-foreground">关键词</Label>
            <Input
              id="keywords"
              value={keywords}
              className="bg-background"
              placeholder="选填，逗号分隔；留空会自动生成"
              onChange={(e) => setKeywords(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="requirements" className="text-body-sm font-normal text-muted-foreground">具体要求</Label>
            <Textarea
              id="requirements"
              rows={3}
              value={requirements}
              className="bg-background"
              placeholder="选填：研究方向、研究对象、方法或材料、导师的特殊要求…"
              onChange={(e) => setRequirements(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label className="text-body-sm font-normal text-muted-foreground">研究方法</Label>
            <MethodAdvisor
              major={major}
              title={title}
              requirements={requirements}
              degreeLevel={level}
              value={methods}
              onChange={setMethods}
              onSummary={setMethodSummary}
              offers={offers}
              chosen={methodsChosen}
              off={methodsOff}
              onOffChange={setMethodsOff}
            />
          </div>
        </div>
      </Disclosure>

      <ActionBar
        primary={
          <Button
            loading={save.isPending} disabled={!ready}
            onClick={() =>
              save.mutate({
                draft: {
                  title: title.trim(),
                  major: major.trim(),
                  degree_level: level,
                  keywords: keywords.trim(),
                  requirements: requirements.trim(),
                  word_count_range: chosen.id,
                  word_count_min: chosen.min,
                  word_count_max: chosen.max,
                  word_count: chosen.words,
                  // 这个专业不提供的加项（后台停售 / 不适用）不存成打开：开关已经置灰，存进去确认页只会报“选不了”
                  ...Object.fromEntries(PRICED_METHOD_KEYS.map((flag) => [flag, Boolean(methods[flag]) && flagOffered(flag)])),
                  methods_off: methodsOff,
                  ...addonsToSave,
                },
                step: 2,
              })
            }
          >
            下一步
          </Button>
        }
      >
        {!ready && <span className="text-body-sm text-muted-foreground">先填好题目和专业</span>}
      </ActionBar>
    </div>
  );
}
