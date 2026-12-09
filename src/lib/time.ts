/** 系统的时间口径：一律按北京时间（Asia/Shanghai，UTC+8）给人看，不随浏览器所在时区变。
 *
 * 系统面向中国用户，但浏览器可能在任何时区（运营在加州，看到的也得是北京时间）。以前各页
 * `new Date(v)` + getHours()/toLocaleString：后端给的无时区串被当成浏览器本地时间，北京浏览器
 * 显示早 8 小时，加州浏览器显示成加州时间。
 *
 * 解析规则（parseServerTime）：带时区的（Z / +08:00 / +00:00）按自身；不带时区的一律当 UTC
 * ——库里存的就是无时区 UTC，老接口也是这么输出的。
 *
 * 显示按北京时间：中国自 1991 年起不用夏令时，固定 UTC+8，所以日历拆分用固定偏移算，结果不依赖
 * 浏览器的时区数据；要本地化长格式时再用 Intl.DateTimeFormat（强制 timeZone: Asia/Shanghai）。
 */

export const BJ_TIME_ZONE = "Asia/Shanghai";
const BJ_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 结尾带 Z 或 ±HH:MM / ±HHMM / ±HH 的算"带时区"。 */
const HAS_ZONE = /(?:[zZ]|[+-]\d{2}(?::?\d{2})?)$/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const pad = (value: number) => String(value).padStart(2, "0");

/** 服务端时间 → Date。带时区按自身；不带时区一律当 UTC；空 / 非法 → null。 */
export function parseServerTime(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  let text = String(value).trim();
  if (!text) return null;
  if (DATE_ONLY.test(text)) {
    text = `${text}T00:00:00Z`;
  } else {
    // "2026-09-27 12:00:00.123456" 这类：空格换 T，小数秒截到毫秒（有的浏览器不认 6 位）
    text = text.replace(/^(\d{4}-\d{2}-\d{2}) (?=\d)/, "$1T").replace(/(\.\d{3})\d+/, "$1");
    if (!HAS_ZONE.test(text)) text = `${text}Z`;
  }
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

export type BJParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

/** 拆成北京时间的年月日时分秒（month 从 1 起）。 */
export function bjParts(value: unknown): BJParts | null {
  const date = parseServerTime(value);
  if (!date) return null;
  const shifted = new Date(date.getTime() + BJ_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
  };
}

/** 现在的北京年月日时分秒。 */
export function bjNowParts(): BJParts {
  return bjParts(Date.now()) as BJParts;
}

/** 按北京时间格式化。默认 "YYYY-MM-DD HH:mm"；给了 opts 就交给 Intl（强制 Asia/Shanghai）。空 / 非法 → ""。 */
export function fmtBJ(value: unknown, opts?: Intl.DateTimeFormatOptions): string {
  const date = parseServerTime(value);
  if (!date) return "";
  if (opts) return new Intl.DateTimeFormat("zh-CN", { ...opts, timeZone: BJ_TIME_ZONE }).format(date);
  const p = bjParts(date) as BJParts;
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
}

/** "YYYY-MM-DD"（北京日期）。 */
export function fmtBJDate(value: unknown): string {
  const p = bjParts(value);
  return p ? `${p.year}-${pad(p.month)}-${pad(p.day)}` : "";
}

/** "YYYY-MM-DD HH:mm:ss"（北京时间）。 */
export function fmtBJSeconds(value: unknown): string {
  const p = bjParts(value);
  return p ? `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}` : "";
}

/** 全站日期一种写法（2026-10-14，用户：“全系统前端检查这种不协调的地方都统一改了”）：以前同一屏里有“10月13日 09:35”
 *  “2026-10-13 09:35”“2026-10-13”三种。现在：完整的时间是 "2026-10-12 21:40"（fmtBJ）；列表、卡片里的短写法照它省掉
 *  年份——今年的写 "10-12" / "10-12 21:40"，往年的照样带年份，不让人猜是哪一年。 */
function shortDay(p: BJParts): string {
  const day = `${pad(p.month)}-${pad(p.day)}`;
  return p.year === bjNowParts().year ? day : `${p.year}-${day}`;
}

/** 列表里的日期："10-12"（今年）/ "2025-10-12"（往年），北京日期。 */
export function fmtBJMonthDay(value: unknown): string {
  const p = bjParts(value);
  return p ? shortDay(p) : "";
}

/** 列表里的时间："10-12 21:40"（今年）/ "2025-10-12 21:40"（往年），北京时间。 */
export function fmtBJMonthDayTime(value: unknown): string {
  const p = bjParts(value);
  return p ? `${shortDay(p)} ${pad(p.hour)}:${pad(p.minute)}` : "";
}

/** "23:30"（北京时间）。 */
export function fmtBJTime(value: unknown): string {
  const p = bjParts(value);
  return p ? `${pad(p.hour)}:${pad(p.minute)}` : "";
}

/** 北京"今天"的 "YYYY-MM-DD"——和后端按北京日期统计的键对齐。 */
export function bjTodayKey(): string {
  return fmtBJDate(Date.now());
}

/** 把 "YYYY-MM-DD" 前后挪 N 天（纯日历运算，与时区无关）。非法 → ""。 */
export function shiftDayKey(key: string, days: number): string {
  if (!DATE_ONLY.test(key)) return "";
  const base = Date.parse(`${key}T00:00:00Z`);
  if (Number.isNaN(base)) return "";
  const shifted = new Date(base + days * DAY_MS);
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/** datetime-local 输入框的值（"YYYY-MM-DDTHH:mm"）按北京时间解读 → "YYYY-MM-DDTHH:mm:00+08:00"。空 / 非法 → null。 */
export function bjLocalInputToIso(value: string | null | undefined): string | null {
  const text = String(value || "").trim();
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (!match) return null;
  const iso = `${match[1]}T${match[2]}:${match[3]}:${match[4] || "00"}+08:00`;
  return parseServerTime(iso) ? iso : null;
}

/** 服务端时间 → datetime-local 输入框的值（北京时间 "YYYY-MM-DDTHH:mm"）。空 / 非法 → ""。 */
export function isoToBjLocalInput(value: unknown): string {
  const p = bjParts(value);
  return p ? `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}` : "";
}
