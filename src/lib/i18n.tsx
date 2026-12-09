import { useEffect } from "react";

import { BRAND_CN, BRAND_NAME, BRAND_TAGLINE } from "@/brand";
import { embedDocumentTitle } from "@/lib/embedMode";
import { LOCALES, useLocale, type Locale } from "@/lib/locale";

/** 带品牌名的词条：键和值都按这次出包的站点拼；中性包（没有品牌名）一条都没有 */
function brandEntries(): Record<string, string> {
  if (!BRAND_NAME) return {};
  const name = BRAND_NAME;
  const out: Record<string, string> = {
    [`关于${name}`]: `About ${name}`,
    [`Copyright © 2026 ${name}。保留所有权利。`]: `Copyright © 2026 ${name}. All rights reserved.`,
    [`注册成功，欢迎来到${name}`]: `Welcome to ${name}! Your account is ready.`,
    [`${name}的规则`]: `${name}'s rules`,
    [`如对隐私事项有疑问，请给客服留言联系${name}。`]: `For privacy questions, leave ${name} support a message.`,
    [`${name}按你提供的题目、资料与格式参数，在同一篇论文里生成任务书、开题报告、初稿、修改稿等阶段性文件，并提供目录中列出的其他工具与服务。`]:
      `${name} generates stage files (task book, proposal, first draft, revisions) in one thesis from the title, materials and format parameters you provide, and offers the other tools and services listed in the catalogue.`,
  };
  if (BRAND_CN) out[BRAND_CN] = name;
  if (BRAND_TAGLINE) out[BRAND_TAGLINE] = "Writing assistant";
  return out;
}

/** 英文词典：通用的那份 + 这套包的品牌词条。词典有四百多 KB，只有切到英文时才取（2026-11-12：以前打在首屏脚本里，
 *  看中文的人也要先把它下完）。没取到之前是空的，英文转换在取到之后才装上。 */
let EN: Record<string, string> = {};
let EN_PATTERNS: Array<[RegExp, string | ((nested: (part: string) => string, ...groups: string[]) => string)]> = [];
let englishLoaded = false;

async function loadEnglish(): Promise<void> {
  if (englishLoaded) return;
  const module = await import("@/lib/translations-en");
  EN = { ...brandEntries(), ...module.EN };
  EN_PATTERNS = module.EN_PATTERNS;
  englishLoaded = true;
}

/** 把当前语言落到页面上。
 *
 * 繁体：用 OpenCC 做简→繁转换，整站所有文字（包括服务端目录里的功能名、公告）即时
 * 生效，不用给每个组件加翻译键。英文：按"整段中文 → 英文"的词典替换；词典匹配不到
 * 的再试正则词条（带数字、带变量的模板字串），还匹配不到就按 " · "、"；"、"、" 这些
 * 分隔符拆开逐段查（服务端 join 出来的列表）。都没命中的段落保留原文，不装懂。
 *
 * 实现方式是遍历文本节点和元素属性（placeholder / title / aria-label / alt / aria-valuetext）+
 * MutationObserver 盯新增节点与属性变化：不碰输入框、代码块和标了 data-no-convert
 * 的元素；每个节点记住原文，切回简体时原样还回去。document.title 也一起换。
 */

type Converter = (text: string) => string;

const original = new WeakMap<Text, string>();
const originalAttrs = new WeakMap<Element, Map<string, string>>();
let converter: Converter | null = null;
let observer: MutationObserver | null = null;
let baseTitle: string | null = null;

const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "CODE", "PRE", "NOSCRIPT"]);
// aria-valuetext：进度条念给读屏的那句（“进行中”“3 / 12 段”，components/ui/progress-bar.tsx）也跟着换语言
const ATTRS = ["placeholder", "title", "aria-label", "alt", "aria-valuetext"];
/** 服务端 join 出来的列表按这些分隔符拆开逐段查词典；右边是英文里对应的连接符 */
const SEPARATORS: [string, string][] = [
  [" · ", " · "],
  ["；", "; "],
  ["、", ", "],
  ["：", ": "],
];

function skip(node: Text): boolean {
  const parent = node.parentElement;
  if (!parent) return true;
  if (SKIP.has(parent.tagName)) return true;
  if (parent.closest("[data-no-convert], [contenteditable=true]")) return true;
  return false;
}

function convertNode(node: Text) {
  if (skip(node)) return;
  const source = original.has(node) ? original.get(node)! : node.data;
  if (!original.has(node)) original.set(node, source);
  const next = converter ? converter(source) : source;
  if (node.data !== next) node.data = next;
}

function convertElement(element: Element) {
  if (element.closest("[data-no-convert]")) return;
  for (const attr of ATTRS) {
    if (!element.hasAttribute(attr)) continue;
    let map = originalAttrs.get(element);
    if (!map) {
      map = new Map();
      originalAttrs.set(element, map);
    }
    const current = element.getAttribute(attr) ?? "";
    let source = map.get(attr);
    if (source === undefined) {
      source = current;
      map.set(attr, source);
    }
    const next = converter ? converter(source) : source;
    if (current !== next) element.setAttribute(attr, next);
  }
}

function walk(root: Node) {
  if (root.nodeType === Node.ELEMENT_NODE) convertElement(root as Element);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let current = walker.nextNode();
  while (current) {
    if (current.nodeType === Node.TEXT_NODE) convertNode(current as Text);
    else convertElement(current as Element);
    current = walker.nextNode();
  }
}

// ── 英文 ─────────────────────────────────────────────────────────────────────

/** 一段中文 → 英文；查不到返回 null。depth 防止正则词条回填时无限递归。 */
function lookup(text: string, depth: number): string | null {
  const key = text.replace(/\s+/g, " ");
  const hit = EN[key];
  if (hit !== undefined) return hit;
  if (depth > 3) return null;
  const nested = (part: string) => lookup(part.trim(), depth + 1) ?? part;
  for (const [pattern, replacement] of EN_PATTERNS) {
    pattern.lastIndex = 0;
    const match = pattern.exec(key);
    if (!match) continue;
    return typeof replacement === "string" ? key.replace(pattern, replacement) : replacement(nested, ...match.slice(1));
  }
  for (const [separator, joiner] of SEPARATORS) {
    if (!key.includes(separator)) continue;
    let changed = false;
    const parts = key.split(separator).map((part) => {
      const found = lookup(part.trim(), depth + 1);
      if (found === null) return part;
      changed = true;
      return part.replace(part.trim(), found);
    });
    if (changed) return parts.join(joiner);
  }
  return null;
}

async function englishConverter(): Promise<Converter> {
  await loadEnglish();
  return (text) => {
    const trimmed = text.trim();
    if (!trimmed || !/[一-鿿]/.test(trimmed)) return text;
    const hit = lookup(trimmed, 0);
    if (hit === null) return text;
    // 保留前后空白，免得把两个相邻的词粘在一起
    return text.replace(trimmed, hit);
  };
}

async function traditionalConverter(): Promise<Converter> {
  const mod = await import("opencc-js");
  const convert = mod.Converter({ from: "cn", to: "hk" });
  return (text) => convert(text);
}

/** 不在 DOM 里的文字（window.confirm、下载文件名）也按当前语言转一下 */
export function tr(text: string): string {
  return converter ? converter(text) : text;
}

function applyTitle(locale: Locale) {
  // 白标嵌入：标签页标题是代理的名字（专名，不翻译），不能被换回平台名
  const embedTitle = embedDocumentTitle();
  if (embedTitle !== null) {
    document.title = embedTitle;
    return;
  }
  if (baseTitle === null) baseTitle = document.title;
  if (locale === "en") document.title = BRAND_NAME;
  else document.title = converter ? converter(baseTitle) : baseTitle;
}

async function install(locale: Locale) {
  observer?.disconnect();
  observer = null;
  if (locale === "zh-CN") {
    converter = null;
    walk(document.body); // 把之前改过的文字还回原文
    applyTitle(locale);
    return;
  }
  converter = locale === "en" ? await englishConverter() : await traditionalConverter();
  walk(document.body);
  applyTitle(locale);
  observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "characterData" && record.target.nodeType === Node.TEXT_NODE) {
        const node = record.target as Text;
        // React 改了文字：这是新的原文，不是我们改的
        if (original.get(node) !== node.data && converter && converter(original.get(node) ?? "") !== node.data) {
          original.set(node, node.data);
          convertNode(node);
        }
      } else if (record.type === "attributes" && record.attributeName) {
        const element = record.target as Element;
        const attr = record.attributeName;
        const value = element.getAttribute(attr);
        const map = originalAttrs.get(element);
        const source = map?.get(attr);
        if (value === null) {
          map?.delete(attr);
        } else if (source === undefined || (value !== source && converter && converter(source) !== value)) {
          // React 换了属性值：记成新的原文再转
          if (map) map.set(attr, value);
          else originalAttrs.set(element, new Map([[attr, value]]));
          convertElement(element);
        }
      }
      record.addedNodes.forEach((added) => {
        if (added.nodeType === Node.TEXT_NODE) convertNode(added as Text);
        else if (added.nodeType === Node.ELEMENT_NODE) walk(added);
      });
    }
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRS,
  });
}

/** 挂在 App 最外层：当前语言一变，就重新落到页面上 */
export function I18nProvider({ children }: { children: React.ReactNode }) {
  const { locale } = useLocale();
  useEffect(() => {
    document.documentElement.lang = LOCALES.find((item) => item.id === locale)?.htmlLang ?? "zh-CN";
    let cancelled = false;
    install(locale).catch(() => {
      // 转换库加载失败就保持原文，页面照常能用
      if (!cancelled) converter = null;
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);
  return <>{children}</>;
}
