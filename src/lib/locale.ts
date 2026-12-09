import { useEffect, useState } from "react";

/** 站点语言 / 地区。
 *
 * 三档：简体（中国大陆）、繁體（香港 / 台灣 / 澳門）、English。选择存在 localStorage；
 * 没选过时按浏览器语言猜一个（服务端 /api/v1/region 还会按 IP 给一个建议，见
 * LocaleBanner），猜到和当前不一样就问客户要不要切，不替客户决定。
 */
export type Locale = "zh-CN" | "zh-HK" | "en";

export const LOCALES: { id: Locale; label: string; region: string; htmlLang: string }[] = [
  { id: "zh-CN", label: "简体中文", region: "中国大陆", htmlLang: "zh-CN" },
  { id: "zh-HK", label: "繁體中文", region: "香港 / 台灣 / 澳門", htmlLang: "zh-Hant" },
  { id: "en", label: "English", region: "International", htmlLang: "en" },
];

const KEY = "thesis-locale";
const DISMISS_KEY = "thesis-locale-suggestion-dismissed";
const listeners = new Set<(value: Locale) => void>();

export function isLocale(value: unknown): value is Locale {
  return value === "zh-CN" || value === "zh-HK" || value === "en";
}

export function readLocale(): Locale {
  try {
    const value = localStorage.getItem(KEY);
    if (isLocale(value)) return value;
  } catch {
    /* 私密窗口 */
  }
  return "zh-CN";
}

export function hasChosenLocale(): boolean {
  try {
    return isLocale(localStorage.getItem(KEY));
  } catch {
    return false;
  }
}

export function setLocale(value: Locale) {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    /* 存不下就只在本次会话里有效 */
  }
  listeners.forEach((listener) => listener(value));
}

export function suggestionDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return true;
  }
}

export function dismissSuggestion() {
  try {
    localStorage.setItem(DISMISS_KEY, "1");
  } catch {
    /* 同上 */
  }
}

/** 浏览器语言 → 建议的档 */
export function localeFromLanguage(language: string | undefined | null): Locale | null {
  const tag = String(language || "").toLowerCase();
  if (!tag) return null;
  if (tag.startsWith("zh")) {
    if (/hant|hk|tw|mo/.test(tag)) return "zh-HK";
    return "zh-CN";
  }
  if (tag.startsWith("en")) return "en";
  return null;
}

/** 国家 / 地区代码 → 建议的档（服务端按 IP 判出来的） */
export function localeFromCountry(country: string | undefined | null): Locale | null {
  const code = String(country || "").toUpperCase();
  if (!code) return null;
  if (code === "CN") return "zh-CN";
  if (code === "HK" || code === "TW" || code === "MO") return "zh-HK";
  // 其他地方：英语国家给英文；非英语国家也先给英文（比给他们简体更可能看懂）
  return "en";
}

export function detectLocale(): Locale | null {
  return localeFromLanguage(navigator.language) ?? null;
}

export function useLocale() {
  const [locale, set] = useState<Locale>(readLocale);
  useEffect(() => {
    listeners.add(set);
    return () => {
      listeners.delete(set);
    };
  }, []);
  return { locale, setLocale };
}
