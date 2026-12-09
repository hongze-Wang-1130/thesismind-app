// 技术 / 软件 logo 的构建前脚本：按 scripts/tech-logos/catalog.ts 把用到的图形抽成本地文件，生成映射表。
//
//   cd webapp && node --experimental-strip-types scripts/build-tech-logos.ts            # 全部重做
//   cd webapp && node --experimental-strip-types scripts/build-tech-logos.ts --only=java,mysql
//
// 产物（都提交进仓库；平时的 vite build 不跑这个脚本，也不需要图标包）：
//   src/assets/tech-logos/<id>.svg|png   每个 logo 一个文件（门户里按需懒加载，见 src/lib/techLogoGlyphs.ts）
//   src/lib/techLogos.data.ts            名字 → logo 的映射表（门户禁用词那几个只存哈希）
//   src/lib/techLogos.sources.json       每个 logo 的来源与许可（不被前端 import）
//   src/admin/techLogoHidden.ts          门户只存哈希的那几个的真名（只给管理端图标库）
//
// 做的事：
//   1. 取图形：图标包（@iconify-json/logos、devicon、vscode-icons、skill-icons，simple-icons）按名取；官网取来的、自绘的读
//      scripts/tech-logos/official|drawn/ 下的文件；
//   2. 清洗：去掉注释、title、metadata、脚本、外链、事件属性，<style> 里的类样式写回元素上；id 加前缀占位（页面上每次用都换成
//      独一份，同一页多次出现不串）；图形里不许有字（门户产物要过禁用词扫描）；
//   3. 深色主题：图形里黑色 / 太暗的颜色在深色底上看不见——黑白灰的反过来（黑变白、白变黑），有颜色的提亮，另存一份深色版
//      （.tl-l / .tl-d 两组，CSS 按主题显示一组）；
//   4. 视觉重量归一：用 Edge 把图形画出来，按实际不透明像素的外框重新定 viewBox（不同图标包留白不同），实心方块类的再缩一点，
//      让圆形、方块、细线条的 logo 看着一样大；
//   5. PNG（官网只有位图的）：裁到内容、缩到 96×96 的方图，深色版同样处理。
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CATALOG, GROUPS, HIDDEN_NAMES, type Entry } from "./tech-logos/catalog.ts";
import { techHash, techKey } from "../src/lib/techLogoKey.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const webapp = path.resolve(here, "..");
const require = createRequire(path.join(webapp, "package.json"));
const OUT_DIR = path.join(webapp, "src", "assets", "tech-logos");
const OFFICIAL = path.join(here, "tech-logos", "official");
const DRAWN = path.join(here, "tech-logos", "drawn");

const PACKS: Record<string, { label: string; license: string; url: string }> = {
  logos: { label: "gilbarbara/logos（@iconify-json/logos）", license: "CC0-1.0", url: "https://github.com/gilbarbara/logos" },
  devicon: { label: "Devicon（@iconify-json/devicon）", license: "MIT", url: "https://github.com/devicons/devicon" },
  "vscode-icons": { label: "vscode-icons（@iconify-json/vscode-icons）", license: "MIT", url: "https://github.com/vscode-icons/vscode-icons" },
  "skill-icons": { label: "skill-icons（@iconify-json/skill-icons）", license: "MIT", url: "https://github.com/tandpfun/skill-icons" },
  si: { label: "Simple Icons（simple-icons）", license: "CC0-1.0", url: "https://github.com/simple-icons/simple-icons" },
};

type Kind = "color" | "mono" | "official" | "drawn";
type Raw = { svg?: string; png?: string; kind: Kind; source: string; license: string };

// ───────────────────────── 取图形 ─────────────────────────

const iconSets = new Map<string, { icons: Record<string, IconData>; aliases?: Record<string, { parent: string }>; width?: number; height?: number }>();
type IconData = { body: string; width?: number; height?: number; left?: number; top?: number };

function iconSet(pack: string) {
  let set = iconSets.get(pack);
  if (!set) {
    set = require(`@iconify-json/${pack}/icons.json`);
    iconSets.set(pack, set!);
  }
  return set!;
}

let simpleIcons: Map<string, { title: string; hex: string; path: string }> | null = null;
function simpleIcon(slug: string) {
  if (!simpleIcons) {
    const all = require("simple-icons") as Record<string, { slug?: string; title: string; hex: string; path: string }>;
    simpleIcons = new Map(Object.values(all).filter((icon) => icon && icon.slug).map((icon) => [icon.slug!, icon]));
  }
  const icon = simpleIcons.get(slug);
  if (!icon) throw new Error(`simple-icons 里没有 ${slug}`);
  return icon;
}

function rawOf(entry: Entry): Raw | null {
  const [prefix, ...rest] = entry.src.split(":");
  const name = rest.join(":");
  if (prefix === "si") {
    const icon = simpleIcon(name);
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#${icon.hex}" d="${icon.path}"/></svg>`,
      kind: "mono", source: `${PACKS.si.label}：${name}`, license: PACKS.si.license,
    };
  }
  if (prefix in PACKS) {
    const set = iconSet(prefix);
    let data = set.icons[name];
    if (!data && set.aliases?.[name]) data = set.icons[set.aliases[name].parent];
    if (!data) throw new Error(`${prefix} 里没有 ${name}`);
    const width = data.width ?? set.width ?? 16;
    const height = data.height ?? set.height ?? 16;
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${data.left ?? 0} ${data.top ?? 0} ${width} ${height}">${data.body}</svg>`,
      kind: "color", source: `${PACKS[prefix].label}：${name}`, license: PACKS[prefix].license,
    };
  }
  if (prefix === "official" || prefix === "drawn") {
    const file = path.join(prefix === "official" ? OFFICIAL : DRAWN, name);
    if (!fs.existsSync(file)) return null;
    const kind: Kind = prefix === "official" ? "official" : "drawn";
    const license = prefix === "official" ? "商标归权利人所有，仅作指示性使用（标明这个软件 / 技术）" : "自绘（照官方配色与形状特征）";
    const source = prefix === "official" ? `官网：${entry.url ?? ""}` : `自绘${entry.url ? `，参照 ${entry.url}` : ""}`;
    if (name.endsWith(".png")) return { png: file, kind, source, license };
    return { svg: fs.readFileSync(file, "utf-8"), kind, source, license };
  }
  throw new Error(`${entry.id}：看不懂的来源 ${entry.src}`);
}

// ───────────────────────── 清洗 ─────────────────────────

const PRESENTATION = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "fill-rule", "clip-rule", "opacity", "fill-opacity", "stroke-opacity", "color", "style"];

function attrsOf(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const match of tag.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) out[match[1]] = match[3] ?? match[4] ?? "";
  return out;
}

/** <style> 里的 .类{…} 写回带这个类的元素的 style（Illustrator 导出的 SVG 常这样） */
function inlineClassStyles(svg: string): string {
  const rules = new Map<string, string>();
  svg = svg.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (_all, css: string) => {
    // 有的官网图里夹着按明暗主题切换的 @media（里头只是 :root { filter: none }，不影响图形），去掉
    const text = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!\[CDATA\[|\]\]>/g, "")
      .replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, "");
    for (const match of text.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      for (const selector of match[1].split(",")) {
        const name = selector.trim();
        if (!/^\.[\w-]+$/.test(name)) throw new Error(`<style> 里有处理不了的选择器：${name}`);
        rules.set(name.slice(1), (rules.get(name.slice(1)) ?? "") + match[2].trim().replace(/;?$/, ";"));
      }
    }
    return "";
  });
  if (!rules.size) return svg;
  return svg.replace(/<([\w:-]+)([^>]*?)\sclass\s*=\s*"([^"]*)"([^>]*)>/g, (_all, tag: string, before: string, classes: string, after: string) => {
    const css = classes.split(/\s+/).map((name) => rules.get(name) ?? "").join("");
    const rest = `${before}${after}`;
    const style = rest.match(/\sstyle\s*=\s*"([^"]*)"/);
    if (style) return `<${tag}${rest.replace(style[0], ` style="${css}${style[1]}"`)}>`;
    return `<${tag}${before} style="${css}"${after}>`;
  });
}

function sanitize(svg: string, entry: Entry): { inner: string; viewBox: number[]; rootAttrs: string } {
  let text = svg.replace(/<\?xml[\s\S]*?\?>/g, "").replace(/<!DOCTYPE[\s\S]*?>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
  text = inlineClassStyles(text);
  for (const tag of ["title", "desc", "metadata", "sodipodi:namedview", "script", "foreignObject"]) {
    if (tag === "script" || tag === "foreignObject") {
      if (new RegExp(`<${tag}[\\s>]`, "i").test(text)) throw new Error(`${entry.id}：图形里有 <${tag}>`);
    }
    text = text.replace(new RegExp(`<${tag}[^>]*?/>`, "gi"), "").replace(new RegExp(`<${tag}[\\s\\S]*?</${tag}>`, "gi"), "");
  }
  if (/<text[\s>]/i.test(text) && !entry.src.startsWith("drawn:")) throw new Error(`${entry.id}：图形里有 <text>（要转成路径）`);
  if (/\son\w+\s*=/i.test(text)) throw new Error(`${entry.id}：图形里有事件属性`);
  if (/(?:xlink:)?href\s*=\s*"(?!#)/i.test(text)) throw new Error(`${entry.id}：图形里有外链`);
  // 编辑器留下的属性和命名空间
  text = text.replace(/\s(?:inkscape|sodipodi|xmlns:\w+|data-[\w-]+|xml:space|class|version|enable-background)(?::[\w-]+)?\s*=\s*("[^"]*"|'[^']*')/g, (all) =>
    /xmlns:xlink/.test(all) ? all : "");
  const root = text.match(/<svg\b([^>]*)>/i);
  if (!root) throw new Error(`${entry.id}：不是 SVG`);
  const attrs = attrsOf(root[1]);
  const inner = text.slice(text.indexOf(root[0]) + root[0].length, text.lastIndexOf("</svg>"));
  let viewBox = (attrs.viewBox ?? "").split(/[\s,]+/).map(Number).filter((value) => !Number.isNaN(value));
  if (viewBox.length !== 4) viewBox = [0, 0, Number.parseFloat(attrs.width ?? "24"), Number.parseFloat(attrs.height ?? "24")];
  // 根上的上色属性挪到外层 <g>（没写 fill 的图形默认黑色，写明白，深色主题才能换）
  const kept = PRESENTATION.filter((name) => attrs[name] !== undefined).map((name) => `${name}="${attrs[name]}"`);
  if (attrs.fill === undefined && !/fill\s*:/.test(attrs.style ?? "")) kept.unshift('fill="#000000"');
  return { inner: inner.trim(), viewBox, rootAttrs: kept.join(" ") };
}

/** id 加前缀占位：页面上每用一次换成独一份（components/TechLogo.tsx），深色那组再多一层 */
function prefixIds(text: string, prefix: string): string {
  return text
    .replace(/\sid\s*=\s*"([^"]+)"/g, (_all, id: string) => ` id="${prefix}${id}"`)
    .replace(/url\(\s*#([^)\s]+)\s*\)/g, (_all, id: string) => `url(#${prefix}${id})`)
    .replace(/((?:xlink:)?href)\s*=\s*"#([^"]+)"/g, (_all, attr: string, id: string) => `${attr}="#${prefix}${id}"`);
}

// ───────────────────────── 颜色与深色版 ─────────────────────────

type Rgb = [number, number, number];
const NAMED: Record<string, string> = { white: "#ffffff", black: "#000000", red: "#ff0000", green: "#008000", blue: "#0000ff", gray: "#808080", grey: "#808080", yellow: "#ffff00", orange: "#ffa500" };

function parseColor(value: string): Rgb | null {
  const text = value.trim().toLowerCase();
  const hex = (NAMED[text] ?? text).match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hex) {
    const full = hex[1].length === 3 ? [...hex[1]].map((char) => char + char).join("") : hex[1];
    return [0, 2, 4].map((at) => Number.parseInt(full.slice(at, at + 2), 16) / 255) as Rgb;
  }
  const rgb = text.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
  if (rgb) return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255];
  return null;
}

const hexOf = (rgb: Rgb) => `#${rgb.map((channel) => Math.round(Math.min(1, Math.max(0, channel)) * 255).toString(16).padStart(2, "0")).join("")}`;
function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const chroma = (rgb: Rgb) => Math.max(...rgb) - Math.min(...rgb);
const mix = (rgb: Rgb, target: number, t: number): Rgb => rgb.map((channel) => channel + (target - channel) * t) as Rgb;
/** 深色主题的卡片底（oklch 0.205 ≈ #171717） */
const DARK_BG = luminance([0.09, 0.09, 0.09]);
const NEUTRAL = 0.1;
/** 和深色底的对比度低于这个算“看不清”（MySQL 海豚那种深青色 2.1 也算） */
const TOO_DARK = 2.4;
/** 太暗的颜色提亮到和深色底的对比度到这个数（细线条的 logo 也看得清） */
const LIGHTEN_TO = 4.5;
/** 细线条的（MySQL 海豚这种，实心像素不到两成）提得更亮些，16px 下才看得清 */
const THIN_LIGHTEN_TO = 7;

const COLOR_ATTR = /(\s(?:fill|stroke|stop-color|color|flood-color)\s*=\s*")([^"]*)(")/g;
const COLOR_CSS = /((?:^|[;\s"])(?:fill|stroke|stop-color|color|flood-color)\s*:\s*)([^;"]+)/g;

function mapColors(text: string, map: (value: string) => string): string {
  const paint = (part: string) => part
    .replace(COLOR_ATTR, (_all, head: string, value: string, tail: string) => `${head}${map(value)}${tail}`)
    .replace(/\sstyle\s*=\s*"([^"]*)"/g, (_all, css: string) => ` style="${css.replace(COLOR_CSS, (_m, head: string, value: string) => `${head}${map(value)}`)}"`);
  // <mask> 里的黑白是“遮多少”，不是颜色：原样留着（Next.js 的圆就是靠白色遮罩显出来的）
  return text.split(/(<mask\b[\s\S]*?<\/mask>)/g).map((part) => (part.startsWith("<mask") ? part : paint(part))).join("");
}

function colorsIn(text: string): Rgb[] {
  const out: Rgb[] = [];
  mapColors(text, (value) => {
    const rgb = parseColor(value);
    if (rgb) out.push(rgb);
    return value;
  });
  return out;
}

/** 深色主题下每种颜色换成什么；不用换返回 null。黑白灰：有看不见的黑 / 深灰就把黑白灰整体反过来；有颜色但太暗的提亮 */
function darkMapper(colors: Rgb[], lightenTo = LIGHTEN_TO): ((value: string) => string) | null {
  const tooDark = (rgb: Rgb) => contrast(luminance(rgb), DARK_BG) < TOO_DARK;
  const neutralDark = colors.some((rgb) => chroma(rgb) < NEUTRAL && tooDark(rgb));
  const colorDark = colors.some((rgb) => chroma(rgb) >= NEUTRAL && tooDark(rgb));
  if (!neutralDark && !colorDark) return null;
  return (value) => {
    const rgb = parseColor(value);
    if (!rgb) return value;
    if (chroma(rgb) < NEUTRAL) return neutralDark ? hexOf(rgb.map((channel) => 1 - channel * 0.94) as Rgb) : value;
    if (!tooDark(rgb)) return value;
    let light = rgb;
    for (let step = 0; step < 30 && contrast(luminance(light), DARK_BG) < lightenTo; step += 1) light = mix(light, 1, 0.06);
    return hexOf(light);
  };
}

/** 浅色主题：整张图都是白 / 近白（白底上看不见）时换成深灰 */
function lightMapper(colors: Rgb[]): ((value: string) => string) | null {
  if (!colors.length || colors.some((rgb) => contrast(luminance(rgb), 1) >= 1.4)) return null;
  return (value) => {
    const rgb = parseColor(value);
    return rgb && chroma(rgb) < NEUTRAL ? "#1f1f1f" : value;
  };
}

// ───────────────────────── 量外框（Edge 画出来数像素）─────────────────────────

type Measure = { x: number; y: number; w: number; h: number; coverage: number; edgeDark: number };

/** 实心程度 → 内容占格子的比例：稀疏的线条 / 字形占满，实心方块缩到 0.82，实心圆 0.88 左右 */
function fillRatio(coverage: number, aspect: number): number {
  if (aspect > 1.6 || aspect < 1 / 1.6) return 1;
  return Math.min(1, Math.max(0.82, 1 - 0.36 * (coverage - 0.45)));
}

// ───────────────────────── 主流程 ─────────────────────────

const args = process.argv.slice(2);
const only = new Set(args.filter((arg) => arg.startsWith("--only=")).flatMap((arg) => arg.slice(7).split(",")));

type Built = { entry: Entry; raw: Raw; file: string; dark: boolean; size?: number };

async function main() {
  const { chromium } = require("@playwright/test") as typeof import("@playwright/test");
  fs.mkdirSync(OUT_DIR, { recursive: true });
  // 检查目录本身：id 唯一、写法不重复
  const seenIds = new Set<string>();
  const seenKeys = new Map<string, string>();
  for (const entry of CATALOG) {
    if (seenIds.has(entry.id)) throw new Error(`id 重复：${entry.id}`);
    seenIds.add(entry.id);
    const names = entry.hidden ? [HIDDEN_NAMES[entry.id].title, ...HIDDEN_NAMES[entry.id].aliases] : [entry.title, ...(entry.aliases ?? [])];
    if (entry.hidden && !HIDDEN_NAMES[entry.id]) throw new Error(`${entry.id} 没写真名`);
    for (const name of names) {
      const key = techKey(name);
      const owner = seenKeys.get(key);
      if (owner && owner !== entry.id) throw new Error(`写法“${name}”同时属于 ${owner} 和 ${entry.id}`);
      seenKeys.set(key, entry.id);
    }
  }

  const browser = await chromium.launch({ channel: "msedge" });
  const page = await browser.newPage();
  await page.setContent("<!doctype html><canvas id=c></canvas>");

  const built: Built[] = [];
  const missing: Entry[] = [];
  for (const entry of CATALOG) {
    const raw = rawOf(entry);
    if (!raw) {
      missing.push(entry);
      continue;
    }
    if (only.size && !only.has(entry.id)) {
      const existing = ["svg", "png"].map((ext) => path.join(OUT_DIR, `${entry.id}.${ext}`)).find((file) => fs.existsSync(file));
      if (existing) {
        built.push({ entry, raw, file: path.basename(existing), dark: fs.existsSync(path.join(OUT_DIR, `${entry.id}.dark.png`)) || /class="tl-d"/.test(fs.readFileSync(existing, "utf-8")) });
        continue;
      }
    }
    for (const ext of ["svg", "png", "dark.png"]) fs.rmSync(path.join(OUT_DIR, `${entry.id}.${ext}`), { force: true });
    if (raw.png) {
      const result = await processPng(page, raw.png, entry);
      fs.writeFileSync(path.join(OUT_DIR, `${entry.id}.png`), result.light);
      if (result.dark) fs.writeFileSync(path.join(OUT_DIR, `${entry.id}.dark.png`), result.dark);
      built.push({ entry, raw, file: `${entry.id}.png`, dark: Boolean(result.dark), size: result.light.length });
      continue;
    }
    const { inner, viewBox, rootAttrs } = sanitize(raw.svg!, entry);
    let light = `<g ${rootAttrs}>${inner}</g>`;
    const colors = colorsIn(light);
    const fixLight = lightMapper(colors);
    if (fixLight) light = mapColors(light, fixLight);
    const measure = await measureSvg(page, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${viewBox.join(" ")}">${light}</svg>`, viewBox);
    // 轮廓（外沿一圈像素）有四分之一以上在深色底上看不见，才出深色版；黑色只是里头的字 / 细节（外面有彩色框）的保持原样
    const toDark = entry.dark === "keep" || measure.edgeDark < 0.25 ? null : darkMapper(colorsIn(light), measure.coverage < 0.22 ? THIN_LIGHTEN_TO : LIGHTEN_TO);
    const side = Math.max(measure.w, measure.h) / fillRatio(measure.coverage, measure.w / measure.h);
    const cx = measure.x + measure.w / 2;
    const cy = measure.y + measure.h / 2;
    const box = [cx - side / 2, cy - side / 2, side, side].map((value) => Number(value.toFixed(3)));
    const lightBody = minify(roundPaths(light, side));
    const darkBody = toDark ? minify(roundPaths(mapColors(light, toDark), side)) : "";
    const head = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${box.join(" ")}">`;
    const body = toDark
      ? `<g class="tl-l">${prefixIds(lightBody, "__tl__")}</g><g class="tl-d">${prefixIds(darkBody, "__tl__d")}</g>`
      : prefixIds(lightBody, "__tl__");
    const out = `${head}${body}</svg>\n`;
    if (out.length > RASTER_ABOVE) {
      // 细节特别多的（几十 KB 的松鼠、大象）：16—20px 下看不出差别，画成 96px 的 PNG，省流量
      const light96 = await rasterize(page, `${head}${prefixIds(lightBody, "a")}</svg>`);
      const dark96 = toDark ? await rasterize(page, `${head}${prefixIds(darkBody, "a")}</svg>`) : null;
      fs.writeFileSync(path.join(OUT_DIR, `${entry.id}.png`), light96);
      if (dark96) fs.writeFileSync(path.join(OUT_DIR, `${entry.id}.dark.png`), dark96);
      built.push({ entry, raw, file: `${entry.id}.png`, dark: Boolean(dark96), size: light96.length });
      continue;
    }
    fs.writeFileSync(path.join(OUT_DIR, `${entry.id}.svg`), out);
    built.push({ entry, raw, file: `${entry.id}.svg`, dark: Boolean(toDark), size: out.length });
  }
  await browser.close();

  // 删掉目录里不再有的旧文件
  const keep = new Set(built.flatMap((item) => [item.file, `${item.entry.id}.dark.png`]));
  for (const file of fs.readdirSync(OUT_DIR)) if (!keep.has(file) && !file.startsWith("LICENSE")) fs.rmSync(path.join(OUT_DIR, file));

  writeData(built);
  writeSources(built, missing);
  writeHidden(built);
  const total = built.reduce((sum, item) => sum + (item.size ?? fs.statSync(path.join(OUT_DIR, item.file)).size), 0);
  console.log(`生成 ${built.length} 个 logo（图形共 ${(total / 1024).toFixed(1)} KB），深色版 ${built.filter((item) => item.dark).length} 个`);
  if (missing.length) console.log(`还缺原件（${missing.length}）：${missing.map((entry) => `${entry.title || entry.id}（${entry.src}）`).join("、")}`);
}

/** 超过这么大的 SVG 画成 PNG */
const RASTER_ABOVE = 20_000;

/** 路径坐标的小数位：按格子大小留够 96px 下不走样的精度（格子 ≥100 留两位，否则三位）。
 *  路径按命令逐个解析再写回（圆弧的两个标志位是单个 0/1，紧凑写法“a1 1 0 01.5.5”不能当普通数字切） */
function roundPaths(text: string, side: number): string {
  const digits = side >= 100 ? 2 : 3;
  const fmt = (value: number) => {
    const fixed = value.toFixed(digits).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
    return fixed === "-0" ? "0" : fixed;
  };
  const join = (numbers: string[]) => numbers.reduce((out, item, index) => (index && !item.startsWith("-") ? `${out} ${item}` : `${out}${item}`), "");
  const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;
  const roundPath = (d: string): string => {
    let at = 0;
    let out = "";
    let command = "";
    let index = 0;
    let numbers: string[] = [];
    const flush = () => {
      out += join(numbers);
      numbers = [];
    };
    while (at < d.length) {
      const char = d[at];
      if (/[\s,]/.test(char)) {
        at += 1;
        continue;
      }
      if (/[MmLlHhVvCcSsQqTtAaZz]/.test(char)) {
        flush();
        command = char;
        index = 0;
        out += char;
        at += 1;
        continue;
      }
      if ((command === "A" || command === "a") && (index % 7 === 3 || index % 7 === 4) && (char === "0" || char === "1")) {
        numbers.push(char);
        index += 1;
        at += 1;
        continue;
      }
      const match = d.slice(at).match(NUMBER);
      if (!match) throw new Error(`看不懂的路径：…${d.slice(at, at + 20)}`);
      numbers.push(fmt(Number(match[0])));
      index += 1;
      at += match[0].length;
    }
    flush();
    return out;
  };
  const roundList = (value: string) => join((value.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? []).map((item) => fmt(Number(item))));
  return text
    .replace(/\sd\s*=\s*"([^"]*)"/g, (_all, value: string) => ` d="${roundPath(value)}"`)
    .replace(/\spoints\s*=\s*"([^"]*)"/g, (_all, value: string) => ` points="${roundList(value)}"`);
}

async function rasterize(page: import("@playwright/test").Page, svg: string): Promise<Buffer> {
  const url = await page.evaluate(async (svg) => {
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace("<svg ", '<svg width="96" height="96" '))}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 96;
    canvas.height = 96;
    canvas.getContext("2d")!.drawImage(image, 0, 0, 96, 96);
    return canvas.toDataURL("image/png");
  }, svg);
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

function minify(text: string): string {
  return text.replace(/>\s+</g, "><").replace(/\s{2,}/g, " ").replace(/(\d)\.0+(?=[^\d])/g, "$1");
}

async function measureSvg(page: import("@playwright/test").Page, svg: string, viewBox: number[]): Promise<Measure> {
  const [vx, vy, vw, vh] = viewBox;
  const result = await page.evaluate(async ({ svg, vw, vh, darkBg, tooDark }) => {
    const scale = 512 / Math.max(vw, vh);
    const width = Math.max(1, Math.round(vw * scale));
    const height = Math.max(1, Math.round(vh * scale));
    const sized = svg.replace("<svg ", `<svg width="${width}" height="${height}" `);
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized)}`;
    await image.decode();
    const canvas = document.getElementById("c") as HTMLCanvasElement;
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d")!;
    context.clearRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height).data;
    let minX = width, minY = height, maxX = -1, maxY = -1, count = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (pixels[(y * width + x) * 4 + 3] > 24) {
          count += 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    const lum = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    let edge = 0, edgeDark = 0;
    const alpha = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : pixels[(y * width + x) * 4 + 3]);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (alpha(x, y) < 128) continue;
        if (alpha(x - 1, y) >= 128 && alpha(x + 1, y) >= 128 && alpha(x, y - 1) >= 128 && alpha(x, y + 1) >= 128) continue;
        const at = (y * width + x) * 4;
        const L = 0.2126 * lum(pixels[at] / 255) + 0.7152 * lum(pixels[at + 1] / 255) + 0.0722 * lum(pixels[at + 2] / 255);
        edge += 1;
        if ((Math.max(L, darkBg) + 0.05) / (Math.min(L, darkBg) + 0.05) < tooDark) edgeDark += 1;
      }
    }
    return { minX, minY, maxX, maxY, count, scale, edgeDark: edge ? edgeDark / edge : 0 };
  }, { svg, vw, vh, darkBg: DARK_BG, tooDark: TOO_DARK });
  if (result.maxX < 0) throw new Error("图形画出来是空的");
  const side = Math.max(result.maxX - result.minX + 1, result.maxY - result.minY + 1);
  return {
    x: vx + result.minX / result.scale,
    y: vy + result.minY / result.scale,
    w: (result.maxX - result.minX + 1) / result.scale,
    h: (result.maxY - result.minY + 1) / result.scale,
    coverage: result.count / (side * side),
    edgeDark: result.edgeDark,
  };
}

/** PNG：裁到内容、按实心程度留边、缩到 96×96；有看不见的黑 / 深灰就另出一张深色版（黑白灰反过来、太暗的颜色提亮） */
async function processPng(page: import("@playwright/test").Page, file: string, entry: Entry): Promise<{ light: Buffer; dark: Buffer | null }> {
  const dataUrl = `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`;
  const keepDark = entry.dark === "keep";
  const result = await page.evaluate(async ({ dataUrl, keepDark, darkBg, tooDark, lightenTo }) => {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const source = document.createElement("canvas");
    source.width = image.naturalWidth;
    source.height = image.naturalHeight;
    const sctx = source.getContext("2d")!;
    sctx.drawImage(image, 0, 0);
    const pixels = sctx.getImageData(0, 0, source.width, source.height).data;
    let minX = source.width, minY = source.height, maxX = -1, maxY = -1, count = 0;
    for (let y = 0; y < source.height; y += 1) {
      for (let x = 0; x < source.width; x += 1) {
        if (pixels[(y * source.width + x) * 4 + 3] > 24) {
          count += 1;
          minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
      }
    }
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    const side = Math.max(w, h);
    const coverage = count / (side * side);
    const aspect = w / h;
    const ratio = aspect > 1.6 || aspect < 1 / 1.6 ? 1 : Math.min(1, Math.max(0.82, 1 - 0.36 * (coverage - 0.45)));
    const SIZE = 96;
    const out = document.createElement("canvas");
    out.width = SIZE;
    out.height = SIZE;
    const octx = out.getContext("2d")!;
    octx.imageSmoothingQuality = "high";
    const scale = (SIZE * ratio) / side;
    const dw = w * scale;
    const dh = h * scale;
    octx.drawImage(source, minX, minY, w, h, (SIZE - dw) / 2, (SIZE - dh) / 2, dw, dh);
    const light = out.toDataURL("image/png");
    if (keepDark) return { light, dark: null };
    // 深色版
    const lum = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const L = (r: number, g: number, b: number) => 0.2126 * lum(r) + 0.7152 * lum(g) + 0.0722 * lum(b);
    const cr = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const data = octx.getImageData(0, 0, SIZE, SIZE);
    const px = data.data;
    let edge = 0, edgeDark = 0, neutralDark = 0;
    const a = (x: number, y: number) => (x < 0 || y < 0 || x >= SIZE || y >= SIZE ? 0 : px[(y * SIZE + x) * 4 + 3]);
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const i = (y * SIZE + x) * 4;
        if (px[i + 3] < 128) continue;
        const r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255;
        const dark = cr(L(r, g, b), darkBg) < tooDark;
        if (dark && Math.max(r, g, b) - Math.min(r, g, b) < 0.1) neutralDark += 1;
        if (a(x - 1, y) >= 128 && a(x + 1, y) >= 128 && a(x, y - 1) >= 128 && a(x, y + 1) >= 128) continue;
        edge += 1;
        if (dark) edgeDark += 1;
      }
    }
    // 轮廓有四分之一以上在深色底上看不见才出深色版（和 SVG 同一条规矩）
    if (!edge || edgeDark / edge < 0.25) return { light, dark: null };
    const invertNeutral = neutralDark > 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] === 0) continue;
      let r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      if (chroma < 0.1) {
        if (invertNeutral) { r = 1 - r * 0.94; g = 1 - g * 0.94; b = 1 - b * 0.94; }
      } else {
        for (let step = 0; step < 30 && cr(L(r, g, b), darkBg) < lightenTo; step += 1) { r += (1 - r) * 0.06; g += (1 - g) * 0.06; b += (1 - b) * 0.06; }
      }
      px[i] = Math.round(r * 255); px[i + 1] = Math.round(g * 255); px[i + 2] = Math.round(b * 255);
    }
    octx.putImageData(data, 0, 0);
    return { light, dark: out.toDataURL("image/png") };
  }, { dataUrl, keepDark, darkBg: DARK_BG, tooDark: TOO_DARK, lightenTo: LIGHTEN_TO });
  const decode = (url: string) => Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
  return { light: decode(result.light), dark: result.dark ? decode(result.dark) : null };
}

// ───────────────────────── 写产物 ─────────────────────────

const KIND_CODE: Record<Kind, string> = { color: "c", mono: "m", official: "o", drawn: "d" };
const GROUP_IDS = GROUPS.map(([id]) => id);

function writeData(built: Built[]) {
  const rows: string[] = [];
  const hidden: string[] = [];
  built.forEach((item, index) => {
    const { entry } = item;
    const flags = `${KIND_CODE[item.raw.kind]}${item.file.endsWith(".png") ? "p" : ""}${item.dark ? "k" : ""}`;
    if (entry.hidden) {
      const names = HIDDEN_NAMES[entry.id];
      for (const key of new Set([names.title, ...names.aliases].map(techKey))) hidden.push(`${JSON.stringify(techHash(key))}:${index}`);
      rows.push(`[${JSON.stringify(entry.id)},"",${GROUP_IDS.indexOf(entry.group)},${JSON.stringify(flags)},[]]`);
      return;
    }
    rows.push(`[${JSON.stringify(entry.id)},${JSON.stringify(entry.title)},${GROUP_IDS.indexOf(entry.group)},${JSON.stringify(flags)},${JSON.stringify(entry.aliases ?? [])}]`);
  });
  const text = `// 生成文件，别手改：改 scripts/tech-logos/catalog.ts 后跑 node --experimental-strip-types scripts/build-tech-logos.ts
// 每行：[图形文件名, 规范名（空 = 名字只存哈希）, 分组序号, 标记（c 官方彩色 / m 官方单色 / o 官网取来 / d 自绘；p 位图；k 有深色版）, 别的写法]
export type TechLogoRow = readonly [file: string, title: string, group: number, flags: string, aliases: readonly string[]];

export const TECH_LOGO_ROWS: readonly TechLogoRow[] = [
${rows.map((row) => `  ${row},`).join("\n")}
];

/** 名字是门户禁用词的那几个：techHash(techKey(名字)) → 上面第几行 */
export const TECH_LOGO_HASHED: Readonly<Record<string, number>> = {${hidden.join(",")}};
`;
  fs.writeFileSync(path.join(webapp, "src", "lib", "techLogos.data.ts"), text);
}

function writeSources(built: Built[], missing: Entry[]) {
  const list = built.map(({ entry, raw, file }) => ({
    id: entry.id,
    title: entry.hidden ? null : entry.title,
    file: `src/assets/tech-logos/${file}`,
    kind: { color: "官方彩色（开放许可图标包）", mono: "官方单色（开放许可图标包）", official: "官网取来", drawn: "自绘" }[raw.kind],
    source: entry.hidden ? raw.source.replace(/：.*/, "") : raw.source,
    license: raw.license,
    ...(entry.url && !entry.hidden ? { url: entry.url } : {}),
  }));
  const text = JSON.stringify({
    note: "技术 / 软件 logo 的来源与许可（scripts/build-tech-logos.ts 生成）。品牌 logo 只用于标明这个工具 / 技术（指示性使用），商标归各权利人所有；"
      + "图形没改形状和颜色，只按内容框统一了尺寸、深色主题下把黑 / 太暗的部分反白或提亮。title 为 null 的名字是门户禁用词，真名只在管理端。",
    packs: PACKS,
    logos: list,
    missing: missing.map((entry) => ({ id: entry.id, title: entry.title, src: entry.src })),
  }, null, 2);
  fs.writeFileSync(path.join(webapp, "src", "lib", "techLogos.sources.json"), `${text}\n`);
}

function writeHidden(built: Built[]) {
  const rows = built.filter((item) => item.entry.hidden).map(({ entry, raw }) =>
    `  ${JSON.stringify(entry.id)}: { title: ${JSON.stringify(HIDDEN_NAMES[entry.id].title)}, aliases: ${JSON.stringify(HIDDEN_NAMES[entry.id].aliases)}, source: ${JSON.stringify(raw.source)} },`);
  const text = `// 生成文件，别手改（scripts/build-tech-logos.ts）。
// 门户的映射表里这几个只存名字的哈希（名字是门户发版禁用词）；管理端图标库要列出真名，从这里取。只许 src/admin/ 下引用。
export const TECH_LOGO_HIDDEN: Readonly<Record<string, { title: string; aliases: readonly string[]; source: string }>> = {
${rows.join("\n")}
};
`;
  fs.writeFileSync(path.join(webapp, "src", "admin", "techLogoHidden.ts"), text);
}

await main();
