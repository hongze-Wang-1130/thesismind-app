import { isFramed } from "@/lib/embedMode";

/** 代理品牌的纯函数部分：地址校验、字段清洗、主色按对比度校正、无 logo 时的字标、iframe 来源判断。
 *  客户端嵌入模式（lib/embed.tsx）和管理端的品牌编辑预览（admin/AgentWhiteLabel.tsx）共用，不依赖 React。
 *  字段见 docs/white_label_embed.md §3。 */

export type EmbedContact = { text: string; qr_url: string; url: string };

/** 代理那边能用哪些功能（后台「代理可用的功能」，品牌接口的 features）；lib/partnerFeatures.tsx 用它决定入口。 */
export type PartnerFeatureKey = "thesis" | "tools" | "capstone_auto" | "works" | "capstone_handoff";
export type PartnerFeatures = Record<PartnerFeatureKey, boolean>;
export const FEATURE_KEYS: readonly PartnerFeatureKey[] = ["thesis", "tools", "capstone_auto", "works", "capstone_handoff"];

/** 品牌回包里的 features 洗一遍：不认识的键丢掉、缺的键当关（专人对接默认就是关的）。 */
export function normalizeFeatures(raw: unknown): PartnerFeatures | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const out = { thesis: false, tools: false, capstone_auto: false, works: false, capstone_handoff: false };
  for (const key of FEATURE_KEYS) out[key] = value[key] === true;
  return out;
}

export type EmbedBrand = {
  name: string;
  logo_url: string;
  primary_color: string;
  contact: EmbedContact;
  legal_url: string;
  /** null = 不知道（还没拿到品牌）；[] = 代理一个来源域名都没登记 */
  allowed_origins: string[] | null;
  billing_mode: string;
  /** null = 不知道（老回包、还没拿到）：毕业设计先不露出来 */
  features: PartnerFeatures | null;
};

// ── 地址校验：品牌里的地址都是代理填的，进页面前再守一道（后端也只收 https）────────────────

/** 链接（客服页、服务条款、回到代理网站）：只认 https。javascript: 之类一律不要。 */
export function safeLink(value: unknown): string {
  const text = String(value ?? "").trim();
  if (!text) return "";
  try {
    return new URL(text).protocol === "https:" ? text : "";
  } catch {
    return "";
  }
}

/** 图片（logo、二维码）：https，或者我们自己站内的相对地址（file_store 走 /api/…）。 */
export function safeImage(value: unknown): string {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (text.startsWith("/") && !text.startsWith("//")) return text;
  return safeLink(text);
}

export function normalizeOrigin(value: string): string {
  return value.trim().replace(/\/+$/, "").toLowerCase();
}

function cleanText(value: unknown, limit = 200): string {
  return String(value ?? "").trim().slice(0, limit);
}

/** 后端给什么都先洗一遍：字段缺了、类型不对都当空，不让一个坏字段把页面弄白。
 *  previous 是上一次知道的品牌：这次没给的来源域名、计费模式沿用它。 */
export function normalizeBrand(raw: unknown, previous: EmbedBrand | null = null): EmbedBrand | null {
  if (!raw || typeof raw !== "object") return previous;
  const value = raw as Record<string, unknown>;
  const contact = (value.contact && typeof value.contact === "object" ? value.contact : {}) as Record<string, unknown>;
  const origins = Array.isArray(value.allowed_origins)
    ? value.allowed_origins.map((item) => normalizeOrigin(String(item ?? ""))).filter(Boolean)
    : (previous?.allowed_origins ?? null);
  const color = cleanText(value.primary_color, 7);
  return {
    name: cleanText(value.name, 40) || previous?.name || "",
    logo_url: safeImage(value.logo_url),
    primary_color: /^#[0-9a-fA-F]{6}$/.test(color) ? color.toLowerCase() : "",
    contact: {
      text: cleanText(contact.text, 500),
      qr_url: safeImage(contact.qr_url),
      url: safeLink(contact.url),
    },
    legal_url: safeLink(value.legal_url),
    allowed_origins: origins,
    billing_mode: cleanText(value.billing_mode, 16) || previous?.billing_mode || "",
    features: normalizeFeatures(value.features) ?? previous?.features ?? null,
  };
}

// ── 主色：代理给一个 #rrggbb，按对比度校正成浅色 / 深色两套 ─────────────────────────────

type Rgb = [number, number, number];
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
/** 主色按钮上的深色字（index.css 的 oklch(0.205 0 0)）。它比深色背景 oklch(0.145 0 0) ≈ #0a0a0a 略亮，
 *  所以主色和它的对比度够了，和深色背景的对比度也一定够。 */
const NEAR_BLACK: Rgb = [23, 23, 23];

function parseHex(hex: string): Rgb | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return match ? [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)] : null;
}

function toHex(rgb: Rgb): string {
  return `#${rgb.map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;
}

function luminance([r, g, b]: Rgb): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function mix(from: Rgb, to: Rgb, amount: number): Rgb {
  return from.map((part, index) => part + (to[index] - part) * amount) as Rgb;
}

/** 往 toward 方向一点点挪，直到和背景的对比度够 4.5（正文级）；本来就够就原样用。 */
function readableOn(color: Rgb, background: Rgb, toward: Rgb): Rgb {
  for (let step = 0; step <= 20; step += 1) {
    const candidate = mix(color, toward, step / 20);
    if (contrast(candidate, background) >= 4.5) return candidate;
  }
  return toward;
}

/** 主色上的字：白和近黑里挑对比度高的那个。 */
function textOn(color: Rgb): Rgb {
  return contrast(color, WHITE) >= contrast(color, NEAR_BLACK) ? WHITE : NEAR_BLACK;
}

export type BrandPalette = { light: string; lightText: string; dark: string; darkText: string };

/** 代理主色校正后的两套，颜色不合法返回 null：
 *  浅色主题压暗到和白底对比度够（按钮上的白字也就够了）；深色主题提亮到和近黑的字对比度够——
 *  近黑比深色背景亮一点，对它够了，对背景也就够了。中间调的颜色（青、橙）两头都要挪一点。 */
export function brandPalette(hex: string): BrandPalette | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const light = readableOn(rgb, WHITE, BLACK);
  const dark = readableOn(rgb, NEAR_BLACK, WHITE);
  return { light: toHex(light), lightText: toHex(textOn(light)), dark: toHex(dark), darkText: toHex(textOn(dark)) };
}

/** 覆盖 --primary 的样式。选择器比 index.css 的 :root / .dark 多一级，插在哪儿都盖得住。 */
export function brandThemeCss(hex: string): string {
  const palette = brandPalette(hex);
  if (!palette) return "";
  return [
    `:root:root{--primary:${palette.light};--primary-foreground:${palette.lightText};--ring:${palette.light};}`,
    `:root.dark{--primary:${palette.dark};--primary-foreground:${palette.darkText};--ring:${palette.dark};}`,
  ].join("\n");
}

function escapeXml(text: string): string {
  return text.replace(/[<>&"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** 没有 logo 时用名字的第一个字做一个圆角方块（favicon 用），颜色用主色——不能露出平台自己的标识。 */
export function letterMarkDataUrl(name: string, color: string): string {
  const fill = parseHex(color) ? color : "#3f3f46";
  const fg = toHex(textOn(parseHex(fill) ?? [63, 63, 70]));
  const letter = escapeXml(Array.from(name.trim())[0] || "·");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${fill}"/>` +
    `<text x="16" y="22" font-size="18" text-anchor="middle" fill="${fg}" font-family="PingFang SC,Microsoft YaHei,Arial,sans-serif">${letter}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// ── iframe 来源软校验 ───────────────────────────────────────────────────────────────────

export type FrameVerdict = "top" | "allowed" | "blocked" | "unknown";

/** 有 location.ancestorOrigins 的浏览器（Chrome、Safari）：最外层页面的来源必须是代理登记过的域名之一
 *  （或我们自己）。顶层打开（独立链接）一律放行；Firefox 没有这个属性，只能靠 nginx 的 frame-ancestors。
 *  allowed 为 null 表示还不知道代理登记了哪些域名。 */
export function frameVerdict(allowed: string[] | null): FrameVerdict {
  if (!isFramed()) return "top";
  const ancestors = (window.location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
  if (!ancestors) return "allowed";
  if (ancestors.length === 0) return "top";
  if (allowed === null) return "unknown";
  const topOrigin = normalizeOrigin(ancestors[ancestors.length - 1] || "");
  const ok = new Set([...allowed.map(normalizeOrigin), normalizeOrigin(window.location.origin)]);
  return ok.has(topOrigin) ? "allowed" : "blocked";
}

// ── 充值指向代理 ────────────────────────────────────────────────────────────────────────

/** "联系某某充值"：嵌入模式下充值、客服都指向代理的联系卡片（个人中心 #topup）。 */
export function topUpLabel(name: string): string {
  return name ? `联系${name}充值` : "联系客服充值";
}

/** 个人中心里那张代理联系卡片的地址（站内路由路径）。 */
export const TOPUP_ROUTE = "/account#topup";
