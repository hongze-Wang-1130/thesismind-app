import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { useProfile } from "@/features/account/accountApi";
import { useDebouncedValue } from "@/features/draft/addons";
import { readQuickDraft, writeQuickDraft } from "@/features/draft/quick/quickDraft";
import { RANGES, type Selection, defaultSelection, selectionProblem } from "@/features/draft/quick/quickShared";
import { REFERENCE_DEFAULTS } from "@/features/draft/referenceDefaults";
import { type MethodSelection, type QuickOutline, fetchNewQuote } from "@/features/project/quickApi";
import { type Degree, REF_MAX, type WritePrefs, asDegree, prefsBody } from "@/features/start/writeParams";

/** 写论文页（/projects/new）的一份参数（2026-12-06 入口收拢）：普通版两步、高级版共用同一份，切换版本、来回走步骤都不丢。
 *  存在这个标签页里（quickDraft，sessionStorage）：刷新、去开会员再回来都还在；建好论文就清掉。 */

export type WriteForm = ReturnType<typeof useWriteForm>;

const count = (value: string, high: number) => {
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) ? Math.max(0, Math.min(high, number)) : null;
};

export function useWriteForm() {
  const profile = useProfile();
  const [saved] = useState(readQuickDraft);
  const [title, setTitle] = useState(saved.title ?? "");
  const [major, setMajorRaw] = useState(saved.major ?? "");
  const [majorTouched, setMajorTouched] = useState(Boolean(saved.majorTouched));
  const [school, setSchool] = useState(saved.school ?? "");
  const [range, setRangeRaw] = useState(saved.range || "10-15");
  const [rangeTouched, setRangeTouched] = useState(Boolean(saved.rangeTouched));
  const prefs0: WritePrefs = saved.prefs ?? {};
  const [degree, setDegree] = useState<Degree | "">(prefs0.degree ?? "");
  const [zh, setZh] = useState(prefs0.zh == null ? "" : String(prefs0.zh));
  const [en, setEn] = useState(prefs0.en == null ? "" : String(prefs0.en));
  const [customOn, setCustomOn] = useState(Boolean(prefs0.customOn));
  const [chapters, setChapters] = useState(prefs0.chapters ?? "");
  const [selection, setSelectionRaw] = useState<Selection>(() => saved.selection ?? defaultSelection());
  const [selectionTouched, setSelectionTouched] = useState(Boolean(saved.selectionTouched));
  // 研究方法（问卷 / 实证开关、不用的方法）和自己勾的加项（生成后降 AI 率）：报价、大纲、建论文三处带同一份
  const [methodChoice, setMethodChoice] = useState<MethodSelection | null>(saved.methodChoice ?? null);
  const [outline, setOutline] = useState<QuickOutline | null>(saved.outline ?? null);
  const [outlineFor, setOutlineFor] = useState(saved.outlineFor ?? "");
  const [chatText, setChatText] = useState(saved.chatText ?? "");

  // 专业从个人资料带进来（客户没动过才带）
  const profileMajor = profile.data?.major || "";
  useEffect(() => {
    if (!majorTouched && profileMajor) setMajorRaw(profileMajor);
  }, [profileMajor, majorTouched]);
  const setMajor = (value: string) => {
    setMajorRaw(value);
    setMajorTouched(true);
  };
  const setRange = (value: string) => {
    setRangeRaw(value);
    setRangeTouched(true);
  };
  const setSelection = (next: Selection | ((current: Selection) => Selection)) => {
    setSelectionTouched(true);
    setSelectionRaw(next);
  };

  const shownDegree: Degree = degree || asDegree(profile.data?.degree_level) || "本科";
  const zhCount = count(zh, REF_MAX.zh);
  const enCount = count(en, REF_MAX.en);
  const prefs: WritePrefs = { degree: shownDegree, zh: zhCount, en: enCount, customOn, chapters };
  const extra = prefsBody(prefs);

  useEffect(() => {
    writeQuickDraft({ title, major, majorTouched, school, range, rangeTouched, selection, selectionTouched, outline, outlineFor,
      methodChoice, prefs, chatText });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, major, majorTouched, school, range, rangeTouched, selection, selectionTouched, outline, outlineFor, methodChoice,
    shownDegree, zh, en, customOn, chapters, chatText]);

  // 报价（防抖）：第 1 步只拿它定默认（学校模板的字数档、学校要求的文献综述），不摆价格；第 2 步摆明细
  const quoteInput = useDebouncedValue({ ...extra, title: title.trim(), major: major.trim(), school: school.trim(), word_count_range: range,
    ...(selectionTouched ? { stages: selection } : {}), ...(methodChoice ? { methods: methodChoice } : {}) }, 450);
  const quote = useQuery({
    queryKey: ["quick-quote", quoteInput],
    queryFn: () => fetchNewQuote(quoteInput),
    enabled: Boolean(quoteInput.major && quoteInput.title),
    staleTime: 15 * 1000,
    placeholderData: (previous) => previous,
    meta: { quiet: true },
  });
  const data = quote.data;
  const templateRange = data?.template_targets?.word_count_range || "";
  useEffect(() => {
    if (!rangeTouched && templateRange && RANGES.some((item) => item.value === templateRange)) setRangeRaw(templateRange);
  }, [templateRange, rangeTouched]);
  const defaultsKey = JSON.stringify(data?.catalog?.map((item) => [item.kind, item.default]) ?? []);
  useEffect(() => {
    if (selectionTouched || !data?.catalog?.length) return;
    setSelectionRaw(Object.fromEntries(data.catalog.map((item) => [item.kind, item.default])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultsKey, selectionTouched]);

  // 这份大纲按哪一组输入出的：题目、专业、学校、字数、研究方法、参数表改了要重出（自己勾的加项不改正文，不算）
  const signature = JSON.stringify([title.trim(), major.trim(), school.trim(), range,
    ...(methodChoice ? [{ ...methodChoice, addons: undefined }] : []), ...(Object.keys(extra).length ? [extra] : [])]);
  const outlineFresh = Boolean(outline && outlineFor === signature);

  /** 第 1 步能不能往下走：不行回一句话（和服务端同一套规矩） */
  const problem = (): { message: string; field?: "title" | "major" } | null => {
    if (!title.trim()) return { message: "先写下题目，或者点「帮我出题」。", field: "title" };
    if (!major.trim()) return { message: "选一下专业：大纲和价格都按专业来。", field: "major" };
    if ((zhCount ?? REFERENCE_DEFAULTS.chinese) + (enCount ?? REFERENCE_DEFAULTS.english) < 1) return { message: "文献至少要 1 篇。" };
    if (customOn && !chapters.trim()) return { message: "自定义大纲至少写一章，或者把开关关掉。" };
    const invalid = selectionProblem(selection);
    return invalid ? { message: invalid } : null;
  };

  /** 去掉草稿（建好论文后） */
  const clear = () => writeQuickDraft(null);

  return {
    profile, title, setTitle, major, setMajor, majorTouched, school, setSchool, range, setRange, rangeTouched,
    degree: shownDegree, setDegree, zh, setZh, en, setEn, customOn, setCustomOn, chapters, setChapters,
    selection, setSelection, selectionTouched, methodChoice, setMethodChoice, outline, setOutline, outlineFor, setOutlineFor,
    chatText, setChatText, prefs, extra, quote, data, templateRange, signature, outlineFresh, problem, clear,
  };
}
