import { useEffect, useState } from "react";

/** 日 / 夜 / 自动（按本机时间：晚 7 点到早 7 点深色）。
 *
 * 主题只是 html 上有没有 .dark 这个类（index.css 里两套令牌就靠它切换），所以整站
 * 所有用令牌的地方都自动跟着变。选择存在 localStorage，index.html / admin.html 里有
 * 一段内联脚本在 React 起来之前就把类加上，刷新时不会先白一下再变黑。
 */
export type ThemePreference = "light" | "dark" | "system";

const KEY = "thesis-theme";
const listeners = new Set<(value: ThemePreference) => void>();

export function readTheme(): ThemePreference {
  try {
    const value = localStorage.getItem(KEY);
    if (value === "light" || value === "dark" || value === "system") return value;
  } catch {
    /* 私密窗口或禁用了站点数据 */
  }
  return "system";
}

// 「自动」按客户本机时间判断，不看操作系统的深浅色设置：晚 7 点到早 7 点深色。
// 和 index.html / admin.html 里那段内联脚本是同一条规则，改要一起改。
export const DARK_FROM_HOUR = 19;
export const DARK_UNTIL_HOUR = 7;

function systemDark(now: Date = new Date()): boolean {
  const hour = now.getHours();
  return hour >= DARK_FROM_HOUR || hour < DARK_UNTIL_HOUR;
}

export function resolvedDark(preference: ThemePreference = readTheme()): boolean {
  return preference === "dark" || (preference === "system" && systemDark());
}

export function applyTheme(preference: ThemePreference = readTheme()) {
  const root = document.documentElement;
  root.classList.toggle("dark", resolvedDark(preference));
  root.style.colorScheme = resolvedDark(preference) ? "dark" : "light";
}

export function setTheme(preference: ThemePreference) {
  try {
    localStorage.setItem(KEY, preference);
  } catch {
    /* 存不下就只在本次会话里有效 */
  }
  applyTheme(preference);
  listeners.forEach((listener) => listener(preference));
}

// 「自动」档每分钟看一眼时间，到点就切；放模块级，不管页面上有没有日夜按钮都生效。
if (typeof window !== "undefined") {
  let lastDark = resolvedDark();
  window.setInterval(() => {
    if (readTheme() !== "system") return;
    const dark = systemDark();
    if (dark === lastDark) return;
    lastDark = dark;
    applyTheme("system");
    listeners.forEach((listener) => listener("system"));
  }, 60 * 1000);
}

/** 当前偏好；「自动」档到点切换时这里也跟着变 */
export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>(readTheme);
  const [dark, setDark] = useState<boolean>(() => resolvedDark());

  useEffect(() => {
    const onChange = (value: ThemePreference) => {
      setPreference(value);
      setDark(resolvedDark(value));
    };
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  return { preference, dark, setTheme };
}
