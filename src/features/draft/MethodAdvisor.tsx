/** 研究方法建议：填完专业（甚至还没填题目）就先给判断。
 *
 * 为什么放在选题这一步：要不要做问卷、要不要跑实证，决定的是**整篇论文的骨架**——
 * 提纲、图表、要准备的数据全跟着它走。等到第四步大纲出来再改，等于重做。
 *
 * 判断不按专业套模板，按研究对象的真实性质来：护理专业研究"生活质量"照样要发问卷，
 * 计算机研究"检测算法"就不该发。所以每一条都带一句给客户看的理由（收在 ⓘ 里）。
 *
 * 页面上只露一行判断（"系统设计与实现型 · 按这个专业最常见的做法"）和几个开关；
 * 用到哪些方法、章节大致怎样、会生成哪些图表、系统里的哪些功能，收在"看看会生成什么"里。
 * onSummary 把这一行判断报给外面，好在"更多设置"收起时的摘要里显示。
 *
 * 问卷、实证两个开关同时是收费加项（价目第二版，2026-10-03）：offers 是这个专业能选的加项。给了 offers 时，
 * 开关旁边标上价；这个专业不提供的（后台停售 / 不适用）开关置灰、关掉；默认开不开再看价目里的勾选方式——
 * 「系统建议时默认勾上」的按判断开，「客户自己勾」的默认关，由客户自己打开。
 *
 * 2026-11-06：其余方法（案例分析、比较研究、SWOT……）也能逐个选「不用」（off / onOffChange）：服务端回包里每个方法带
 * choice——locked（文献研究法这类关不掉）、questionnaire / empirical（跟着上面两个开关）、toggle（可以单独不用）、
 * unavailable（落不了地，不给打开：访谈、实验要本人做、要交材料，开关一开就会诱导编造）。想用别的方法写进具体要求。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import type { AddonOffer } from "@/features/draft/addons";
import { offerPrice } from "@/features/draft/addons";
import { api } from "@/lib/api";
import { PARTNER_MODE } from "@/lib/embedMode";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { choiceClass } from "@/components/ui/choice";
import { Disclosure } from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/infotip";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";

export type MethodChoice = Record<string, boolean>;

type Method = {
  id: string;
  name: string;
  summary: string;
  level: "required" | "recommended" | "optional" | "discouraged";
  levelLabel: string;
  reason: string;
  evidenceLabel: string;
  caution: string;
  /** 客户怎么选（老接口没有：当作只能看） */
  choice?: "locked" | "questionnaire" | "empirical" | "toggle" | "unavailable";
  off?: boolean;
};

type Tool = { id: string; name: string; status: "ready" | "assisted" | "handoff"; hint: string };

type Option = {
  key: string;
  label: string;
  hint: string;
  default: boolean;
  level: Method["level"];
  levelLabel: string;
  reason: string;
  /** 综述题（研究进展、文献综述……）的问卷 / 实证是 false：开关置灰、关着，ⓘ 里说明为什么 */
  applicable?: boolean;
  notApplicableReason?: string;
};

export type MethodSuggestion = {
  /** review = 综述（服务端 review_genre 判定）；老接口没有这个字段 */
  genre?: string;
  genreLabel?: string;
  disciplineLabel: string;
  profileLabel: string;
  why: string;
  matchedTitle: boolean;
  questionnaire: boolean;
  empirical: boolean;
  methods: Method[];
  tools: Tool[];
  sections: string[];
  chapters: { title: string; sections: string[] }[];
  assets: { kind: string; name: string; chart: string }[];
  assetCount: number;
  options: Option[];
  notes: string[];
};

/** 收起时摘要里那一句：方法类型 + 打开了哪些开关 */
export type MethodSummary = { label: string; enabled: string[] };

/** 开关里同时是收费加项的那几个（草稿里的 empirical / questionnaire） */
export const PRICED_METHOD_KEYS = ["questionnaire", "empirical"];

// 建议程度靠深浅分（2026-10-14 黑白主题：“建议必做”“能直接用”以前是绿色——那是推荐，不是“做成了”）；红色留给“不建议”，黄色留给要留意的
const LEVEL_STYLE: Record<Method["level"], string> = {
  required: "border-foreground/30 bg-foreground/[0.07] text-foreground",
  recommended: "border-foreground/15 bg-secondary text-foreground",
  optional: "border-foreground/10 bg-transparent text-muted-foreground",
  discouraged: "border-destructive/30 bg-destructive/5 text-destructive",
};

const TOOL_STYLE: Record<Tool["status"], string> = {
  ready: "border-foreground/20 bg-foreground/[0.06] text-foreground",
  assisted: "border-warning/40 bg-warning/10 text-foreground",
  handoff: "border-foreground/15 bg-secondary text-muted-foreground",
};

const TOOL_STATUS_LABEL: Record<Tool["status"], string> = {
  ready: "系统直接做",
  assisted: "系统出图，完整成果另外做",
  handoff: "整套成果另外做",
};

/** 输入停下来再问服务端，边打字边请求既慢又闪。 */
function useDebounced<T>(value: T, delay = 500) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

export function MethodAdvisor({
  major,
  title,
  requirements,
  degreeLevel,
  value,
  onChange,
  onSummary,
  offers,
  chosen = false,
  off,
  onOffChange,
}: {
  major: string;
  title: string;
  requirements?: string;
  degreeLevel?: string;
  value: MethodChoice;
  onChange: (next: MethodChoice) => void;
  onSummary?: (summary: MethodSummary | null) => void;
  /** 这个专业能选的加项（读到了才给；没读到按以前的样子：不标价、默认值照判断） */
  offers?: AddonOffer[];
  /** 草稿里已经存过问卷 / 实证（客户选过，或第一次保存时服务端按同一个判定补的默认）：当作选过，不再拿默认值覆盖 */
  chosen?: boolean;
  /** 客户选了不用的方法 id；不给 onOffChange 时方法列表只读 */
  off?: string[];
  onOffChange?: (off: string[]) => void;
}) {
  const offList = off ?? [];
  const key = useDebounced(`${major}|${title}|${requirements || ""}|${degreeLevel || ""}|${[...offList].sort().join(",")}`);
  const [debMajor, debTitle, debReq, debLevel, debOff] = key.split("|");
  // 客户一旦自己动过开关，就不再被新的判定覆盖——换个说法改了题目，不该把他的选择冲掉。
  const touched = useRef(false);
  const order = useRef<string[]>([]);

  const query = useQuery({
    queryKey: ["method-advice", debMajor, debTitle, debReq, debLevel, debOff],
    enabled: Boolean(debMajor.trim()),
    // 关掉 / 打开一个方法时不闪骨架：先留着上一份
    placeholderData: (previous) => previous,
    queryFn: () =>
      api.get<MethodSuggestion>(
        `/methods/suggest?major=${encodeURIComponent(debMajor)}&title=${encodeURIComponent(debTitle)}` +
          `&requirements=${encodeURIComponent(debReq)}&degree_level=${encodeURIComponent(debLevel)}` +
          (debOff ? `&off=${encodeURIComponent(debOff)}` : "") +
          // 代理分站 / 白标嵌入：工具说明里不带指去「毕业设计」的半句（一期毕业设计不对代理开放）
          (PARTNER_MODE ? "&site=partner" : ""),
      ),
  });

  // 只摆问卷 / 实证两个开关：「做访谈」「做案例分析」勾了也进不了生成（没有交访谈记录、案例材料的通路），服务端已经不给了，
  // 老接口给了也不摆（2026-10-04 对账审计 P1-15）
  const raw = query.data;
  const data = useMemo(
    () => (raw ? { ...raw, options: raw.options.filter((option) => PRICED_METHOD_KEYS.includes(option.key)) } : undefined),
    [raw],
  );
  // 收费的那两个开关对应的加项：没给 offers（没读到）= 不知道价目，按以前的样子；给了就按价目判断能不能选、默认开不开
  const offerFor = (key: string): AddonOffer | null | undefined =>
    offers === undefined || !PRICED_METHOD_KEYS.includes(key) ? undefined : (offers.find((item) => item.request_flag === key) ?? null);
  const offersKey =
    offers === undefined ? "" : offers.map((item) => `${item.request_flag}:${item.mode}:${item.applicable !== false}`).join("|");
  // 这一项对这篇论文适不适用：综述题（研究进展、文献综述、系统综述……）的问卷 / 实证不适用——判定和价目任一方说不适用就算
  const notApplicable = (option: Option): string => {
    const offer = offerFor(option.key);
    if (option.applicable === false) return option.notApplicableReason || option.reason || "";
    if (offer && offer.applicable === false) return offer.not_applicable_reason || "";
    return "";
  };
  const reviewKey = data ? data.options.map((option) => `${option.key}:${notApplicable(option) ? 0 : 1}`).join("|") : "";
  useEffect(() => {
    if (!data) return;
    // 综述题：不适用的开关一律关掉——草稿里存过 true（以前按护理默认勾上的问卷）也关，选过也关（服务端同样不收、不写）
    const off = data.options.filter((option) => notApplicable(option) && value[option.key]);
    if (off.length) {
      onChange({ ...value, ...Object.fromEntries(off.map((option) => [option.key, false])) });
      return;
    }
    // 选过的不覆盖（2026-10-04 对账审计 P1-16）：刷新页面、价目晚到一步、回到第一步，判定一出来就把存过的问卷 / 实证
    // 盖成默认值，客户再点「下一步」就按默认值存了——这两项是收费加项，也是大纲的输入，盖掉了价和大纲都跟着变
    if (touched.current || chosen) return;
    const next: MethodChoice = {};
    for (const option of data.options) {
      const offer = offerFor(option.key);
      // 这个专业不提供的加项不替客户打开；「客户自己勾」的加项默认关；不适用这篇论文的不开
      next[option.key] = notApplicable(option)
        ? false
        : offer === undefined
          ? option.default
          : Boolean(offer && option.default && offer.mode === "recommended");
    }
    onChange(next);
    // onChange 每次渲染都是新函数，放进依赖会来回触发；offersKey 是 offers 里决定默认值的那部分
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, offersKey, chosen, reviewKey]);

  // 摘要：判断出的类型 + 打开的开关（只是给外面显示，不改选择；这个专业不提供的不算）。收费的开关带上价：
  // 「更改」收起时客户也看得到这几项要多付多少
  const enabledLabels = data
    ? data.options
        .filter((o) => value[o.key] && offerFor(o.key) !== null && !notApplicable(o))
        .map((o) => {
          const offer = offerFor(o.key);
          return offer ? `${o.label} +${offerPrice(offer)}` : o.label;
        })
    : [];
  const offLabel = offList.length ? [`不用 ${offList.length} 种方法`] : [];
  const summaryKey = data ? `${data.profileLabel}|${enabledLabels.join("、")}|${offLabel.join("")}` : "";
  useEffect(() => {
    if (!onSummary) return;
    if (!data || !major.trim()) {
      onSummary(null);
      return;
    }
    onSummary({ label: data.profileLabel, enabled: [...enabledLabels, ...offLabel] });
    // 只在判断或开关变了时报一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summaryKey, major]);

  if (!major.trim()) {
    return <p className="text-body-sm text-muted-foreground">填好专业，系统先判断一次：这篇论文该用什么方法、要不要做问卷、会用到系统里的哪些功能。</p>;
  }

  if (query.isLoading || !data) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-3 w-2/3" />
      </div>
    );
  }

  const decided = data.methods.filter((m) => m.level !== "discouraged");
  const avoided = data.methods.filter((m) => m.level === "discouraged");
  const set = (key: string, on: boolean) => {
    touched.current = true;
    onChange({ ...value, [key]: on });
  };
  // 逐个选用 / 不用的方法（问卷 / 实证那两组在上面的开关里）；落不了地的另起一行说明为什么不采用
  // 关掉的方法服务端排到最后（不建议的排后面）：列表按第一次见到的顺序摆，开关一动不跳位置
  for (const method of data.methods) if (!order.current.includes(method.id)) order.current.push(method.id);
  const listed = data.methods
    .filter((m) => m.choice === "locked" || m.choice === "toggle")
    .sort((a, b) => order.current.indexOf(a.id) - order.current.indexOf(b.id));
  const unavailable = data.methods.filter((m) => m.choice === "unavailable" && !m.off);
  const setOff = (id: string, use: boolean) => {
    if (!onOffChange) return;
    onOffChange(use ? offList.filter((item) => item !== id) : [...offList.filter((item) => item !== id), id]);
  };

  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-body-lg font-medium">{data.profileLabel}</span>
        <span className="text-body-sm text-muted-foreground">
          {`${data.disciplineLabel} · ${data.matchedTitle ? "按你的题目判断" : "按这个专业最常见的做法"}`}
        </span>
        <InfoTip
          text={
            <span className="block space-y-1">
              <span className="block">{data.why}</span>
              {data.notes.slice(0, 3).map((note) => (
                <span key={note} className="block text-muted-foreground">{`· ${note}`}</span>
              ))}
            </span>
          }
        />
      </p>

      {data.options.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {data.options.map((option) => {
            const offer = offerFor(option.key);
            // 不适用这篇论文（综述题的问卷 / 实证）：开关置灰、关着，ⓘ 里说明为什么；下单时服务端同样不收
            const reviewReason = notApplicable(option);
            // 这个专业不提供（后台停售 / 不适用）：开关置灰、关着，下单时也不会算进去
            const unavailable = offer === null || Boolean(reviewReason);
            return (
              <label
                key={option.key}
                htmlFor={`method-${option.key}`}
                className={choiceClass({
                  active: !unavailable && Boolean(value[option.key]),
                  disabled: unavailable,
                  className: cn("flex items-center gap-3 rounded-xl px-3 py-2.5", !unavailable && "cursor-pointer"),
                })}
              >
                <Switch
                  id={`method-${option.key}`}
                  checked={!unavailable && Boolean(value[option.key])}
                  disabled={unavailable}
                  onCheckedChange={(on) => set(option.key, on)}
                />
                <span className="flex min-w-0 flex-1 items-center gap-1.5">
                  <span className={cn("truncate text-sm font-medium", unavailable && "text-muted-foreground")}>{option.label}</span>
                  {!unavailable && option.level === "required" && (
                    <Badge className="h-4 px-1.5 text-micro font-normal">建议必做</Badge>
                  )}
                  {!unavailable && option.level === "discouraged" && (
                    <Badge variant="destructive" className="h-4 px-1.5 text-micro font-normal">不建议</Badge>
                  )}
                  {unavailable && (
                    <Badge variant="muted" className="h-4 px-1.5 text-micro font-normal">
                      {reviewReason ? "综述不适用" : "暂不提供"}
                    </Badge>
                  )}
                </span>
                {offer && !reviewReason && (
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{`+${offerPrice(offer)}`}</span>
                )}
                {(reviewReason || option.reason || option.hint) && <InfoTip text={reviewReason || option.reason || option.hint} />}
              </label>
            );
          })}
        </div>
      )}

      {listed.length > 0 && (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-body-sm text-muted-foreground">
            其他研究方法 · 每一项都可以选不用
            <InfoTip text="关掉的方法正文不写、相关的表和图也不出。想用系统没列出的方法，写进「具体要求」，系统会照做。" />
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {listed.map((method) => {
              const locked = method.choice === "locked" || !onOffChange;
              const use = method.choice === "locked" || !offList.includes(method.id);
              return (
                <label
                  key={method.id}
                  htmlFor={`method-use-${method.id}`}
                  className={choiceClass({
                    active: use,
                    className: cn("flex items-center gap-3 rounded-xl px-3 py-2", !locked && "cursor-pointer"),
                  })}
                >
                  <Switch
                    id={`method-use-${method.id}`}
                    checked={use}
                    disabled={locked}
                    onCheckedChange={(on) => setOff(method.id, on)}
                    aria-label={`${method.name}：${use ? "用" : "不用"}`}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm">{method.name}</span>
                  <span className="shrink-0 text-2xs text-muted-foreground">
                    {method.choice === "locked" ? "必用" : use ? method.levelLabel : "不用"}
                  </span>
                  <InfoTip text={method.choice === "locked" ? `${method.summary}（每篇论文都要有，不能关）` : method.reason || method.summary} />
                </label>
              );
            })}
          </div>
          {unavailable.length > 0 && (
            <p className="flex flex-wrap items-center gap-1.5 text-caption text-muted-foreground">
              {`不采用：${unavailable.map((m) => m.name).join("、")}`}
              <InfoTip
                text={
                  <span className="block space-y-1">
                    {unavailable.map((m) => <span key={m.id} className="block">{`${m.name}：${m.reason}`}</span>)}
                  </span>
                }
              />
            </p>
          )}
        </div>
      )}

      <Disclosure label={`看看会生成什么（${data.assetCount} 项图表）`}>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">这篇论文会用到的方法</Label>
            <div className="flex flex-wrap gap-1.5">
              {decided.map((method) => (
                <span
                  key={method.id}
                  title={`${method.levelLabel}：${method.reason}`}
                  className={cn("rounded border px-1.5 py-0.5 text-2xs", LEVEL_STYLE[method.level])}
                >
                  {method.name}
                </span>
              ))}
              {avoided.map((method) => (
                <span
                  key={method.id}
                  title={method.reason}
                  className={cn("rounded border px-1.5 py-0.5 text-2xs line-through", LEVEL_STYLE.discouraged)}
                >
                  {method.name}
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">章节大致会是这样</Label>
            <ol className="space-y-1 text-caption text-muted-foreground">
              {data.chapters.map((chapter, index) => (
                <li key={chapter.title}>
                  <span className="text-foreground">
                    {index + 1}. {chapter.title}
                  </span>
                  {chapter.sections.length > 0 && <span> — {chapter.sections.join("、")}</span>}
                </li>
              ))}
            </ol>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">会生成的表和图</Label>
            <div className="flex flex-wrap gap-1.5">
              {data.assets.slice(0, 14).map((asset) => (
                <span
                  key={asset.name}
                  className="rounded border border-foreground/10 bg-background px-1.5 py-0.5 text-2xs text-muted-foreground"
                >
                  {asset.kind === "figure" ? "图" : "表"}·{asset.name}
                </span>
              ))}
              {data.assets.length > 14 && (
                <span className="px-1 text-2xs text-muted-foreground">
                  另有 {data.assets.length - 14} 项
                </span>
              )}
            </div>
          </div>

          {data.tools.length > 0 && (
            <div className="space-y-1.5">
              <Label className="text-xs">会用到的系统功能</Label>
              <div className="flex flex-wrap items-center gap-1.5">
                {data.tools.map((tool) => (
                  <span
                    key={tool.id}
                    title={`${TOOL_STATUS_LABEL[tool.status]}：${tool.hint}`}
                    className={cn("rounded border px-1.5 py-0.5 text-2xs", TOOL_STYLE[tool.status])}
                  >
                    {tool.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </Disclosure>
    </div>
  );
}
