/** 题目字数：档位、自定义范围的校验、数法。和 backend/title_length.py 是同一套，改了两边一起改。
 *
 *  服务端是准：范围外的题目它直接筛掉，回包里每个题目带 char_count；这里只管表单（选档、校验输入、拼请求），
 *  以及后端还没发版的那几分钟里回包没有 char_count 时自己数一下来显示。 */

export type LengthPreset = "default" | "short" | "medium" | "long" | "custom";

export const LENGTH_BOUNDS = { min: 6, max: 40 } as const;
/** 最多至少比最少多 2 个字：太窄了凑不齐候选题目 */
export const LENGTH_MIN_SPAN = 2;
export const LENGTH_PRESETS: Record<Exclude<LengthPreset, "custom">, { min: number; max: number }> = {
  default: { min: 12, max: 25 },
  short: { min: 10, max: 15 },
  medium: { min: 15, max: 20 },
  long: { min: 20, max: 25 },
};

export const LENGTH_OPTIONS: { value: LengthPreset; label: string }[] = [
  { value: "default", label: "默认 12–25 字" },
  { value: "short", label: "短 10–15" },
  { value: "medium", label: "中 15–20" },
  { value: "long", label: "长 20–25" },
  { value: "custom", label: "自定义" },
];

export const LENGTH_RULE_TIP =
  "汉字一个算 1 个字，一个英文单词或一串数字算 1 个字（SPSS、COVID-19、STM32 都算 1 个字），标点和空格不算；有副标题的连副标题一起算。" +
  "多数学校要求题目一般不超过 25 字，具体以学校的要求为准。字数范围是硬性的：不在范围里的题目不会给你。";

/** 自定义范围有什么问题（空串 = 没问题）。话术和服务端 400 的一致。 */
export function lengthProblem(minText: string, maxText: string): string {
  const min = Number(minText);
  const max = Number(maxText);
  if (!minText.trim() || !maxText.trim() || !Number.isInteger(min) || !Number.isInteger(max)) return "请填最少和最多字数（整数）";
  if (min < LENGTH_BOUNDS.min || max > LENGTH_BOUNDS.max || max < LENGTH_BOUNDS.min || min > LENGTH_BOUNDS.max) {
    return `题目字数要在 ${LENGTH_BOUNDS.min}–${LENGTH_BOUNDS.max} 字之间`;
  }
  if (min > max) return "最少字数不能比最多字数还多";
  if (max - min < LENGTH_MIN_SPAN) return `最多要比最少多 ${LENGTH_MIN_SPAN} 个字以上（例如 18–20 字）`;
  return "";
}

/** 请求里带的字数参数：默认档也明说 title_length=default（服务端按 12–25 字；一个字数参数都不带的老调用不按字数筛，
 *  见 backend/main._topic_length_given），档位传 title_length，自定义传两头。 */
export function lengthRequest(preset: LengthPreset, minText: string, maxText: string): Record<string, string | number> {
  if (preset === "default") return { title_length: "default" };
  if (preset === "custom") return { title_min_chars: Number(minText), title_max_chars: Number(maxText) };
  return { title_length: preset };
}

/** 历史记录里存的条件 → 表单该选哪一档（"用这次的条件再生成"）。 */
export function lengthChoiceOf(input: { title_length?: string; title_min_chars?: number; title_max_chars?: number }): {
  preset: LengthPreset;
  min: number;
  max: number;
} {
  const min = Number(input.title_min_chars) || LENGTH_PRESETS.default.min;
  const max = Number(input.title_max_chars) || LENGTH_PRESETS.default.max;
  const named = Object.entries(LENGTH_PRESETS).find(([, range]) => range.min === min && range.max === max);
  return { preset: (named?.[0] as LengthPreset | undefined) ?? "custom", min, max };
}

const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const ALNUM = /[\p{L}\p{N}]/u;

/** 题目字数（数法同服务端 title_length.count）：汉字一个算 1 个，连在一起的英文 / 数字整串算 1 个，标点空格不算。 */
export function countTitleChars(title: string): number {
  let total = 0;
  let inWord = false;
  for (const ch of (title || "").normalize("NFKC")) {
    if (!ALNUM.test(ch)) {
      inWord = false;
    } else if (WIDE.test(ch)) {
      total += 1;
      inWord = false;
    } else if (!inWord) {
      total += 1;
      inWord = true;
    }
  }
  return total;
}
