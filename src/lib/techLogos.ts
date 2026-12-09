import { TECH_LOGO_HASHED, TECH_LOGO_ROWS } from "./techLogos.data.ts";
import { techHash, techKey } from "./techLogoKey.ts";

/** 技术 / 软件 logo 的映射表（components/TechLogo.tsx 画，客户端和管理端共用）。
 *
 *  用户 10-16：“找一下 logo 或者绘制一套，让客户能一眼看出来要的东西”；10-21：“尽量多一点，能使用官方的用官方的，没有就去截图或者
 *  自己绘制”。表本身由 scripts/build-tech-logos.ts 按 scripts/tech-logos/catalog.ts 生成（techLogos.data.ts），图形是
 *  src/assets/tech-logos/ 下每个 logo 一个文件，按需懒加载（lib/techLogoGlyphs.ts）。来源与许可见 techLogos.sources.json。
 *  - 名字怎么写都认：大小写、空格、横线、全角括号、乱码问号都抹掉再比；带版本号（Spring Boot 3、MySQL 5.7、YOLOv8）、带括号说明
 *    （Node.js（Express））、“A + B”组合（Vue 3 + Element Plus 取第一个）、后面跟中文（uni-app 小程序）的，依次退一步再认；
 *  - 门户发版禁用词（deploy/scan_partner_bundle.py）里的那几个名字只存哈希：写了照样认得出，前端代码里看不到名字；
 *  - 认不出来的不报错，调用方画统一的字母徽标。
 *
 *  这个文件只放数据和纯函数（不写 JSX），webapp/scripts/check-tech-logos.ts 直接拿它查覆盖。前端只经 components/TechLogo.tsx 的
 *  动态 import 用它（别在别处静态 import）：这样它单独成一块，只在要画 logo 的页面第一次用到时才下载，不进首屏的包。 */

export type TechLogoKind = "color" | "mono" | "official" | "drawn";

export type TechLogoDef = {
  /** 图形文件名（src/assets/tech-logos/<file>.svg|png） */
  file: string;
  /** 规范名；名字只存哈希的那几个是空串（调用方显示客户写的名字） */
  title: string;
  /** 分组（TECH_LOGO_GROUPS 的序号） */
  group: number;
  /** 来源：官方彩色（开放许可图标包）/ 官方单色（Simple Icons）/ 官网取来 / 自绘 */
  kind: TechLogoKind;
  /** 图形是 PNG（官网只有位图的，或细节特别多的） */
  png: boolean;
  /** 有深色主题版（黑 / 太暗的部分反白或提亮） */
  dark: boolean;
  aliases: readonly string[];
};

/** 分组名（顺序和 scripts/tech-logos/catalog.ts 的 GROUPS 一致；管理端图标库用） */
export const TECH_LOGO_GROUPS = [
  "开发工具", "编程语言", "框架与前端", "数据库与中间件", "部署与协作", "数据与算法", "电子电气与控制", "机械与仿真",
  "土木建筑与地理", "设计", "影视动画与游戏", "数学建模与统计", "音乐", "办公与文档", "平台与服务",
] as const;

const KINDS: Record<string, TechLogoKind> = { c: "color", m: "mono", o: "official", d: "drawn" };

const DEFS: TechLogoDef[] = TECH_LOGO_ROWS.map(([file, title, group, flags, aliases]) => ({
  file, title, group, kind: KINDS[flags[0]] ?? "drawn", png: flags.includes("p"), dark: flags.includes("k"), aliases,
}));

const INDEX: Map<string, TechLogoDef> = (() => {
  const map = new Map<string, TechLogoDef>();
  for (const def of DEFS) {
    for (const alias of [def.title, ...def.aliases]) {
      const key = techKey(alias);
      if (key && !map.has(key)) map.set(key, def);
    }
  }
  return map;
})();

const CJK_TAIL = /\s*[一-鿿]+$/u;
const CJK_HEAD = /^[一-鿿]+\s*/u;
const VERSION_TAIL = /\s*v?\d+(\.\d+)*\s*$/i;

/** 一个名字依次退一步的几种写法：原名 → 去括号说明 → “A + B”拆开取各段 → 每段去版本号 / 去前后中文 */
function candidates(raw: string): string[] {
  const text = raw.normalize("NFKC").replace(/[?？�]+/g, " ").trim();
  const out = [text];
  const bare = text.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  out.push(bare);
  for (const part of bare.split(/\s*\+\s*|\s+\/\s+|、|\s+&\s+/)) {
    const piece = part.trim();
    if (!piece) continue;
    const noVersion = piece.replace(VERSION_TAIL, "").trim();
    const noTail = noVersion.replace(CJK_TAIL, "").trim();
    out.push(piece, noVersion, noTail, noTail.replace(VERSION_TAIL, "").trim(), noVersion.replace(CJK_HEAD, "").trim());
  }
  return [...new Set(out.filter(Boolean))];
}

function lookup(candidate: string): TechLogoDef | null {
  const key = techKey(candidate);
  if (!key) return null;
  const plain = INDEX.get(key);
  if (plain) return plain;
  const hashed = TECH_LOGO_HASHED[techHash(key)];
  return hashed === undefined ? null : DEFS[hashed];
}

const cache = new Map<string, TechLogoDef | null>();

/** 认这个名字：认出来给 logo，认不出来给 null（调用方画字母徽标） */
export function findTechLogo(name: string): TechLogoDef | null {
  const raw = String(name ?? "");
  const hit = cache.get(raw);
  if (hit !== undefined) return hit;
  let found: TechLogoDef | null = null;
  for (const candidate of candidates(raw)) {
    found = lookup(candidate);
    if (found) break;
  }
  cache.set(raw, found);
  return found;
}

/** 映射表里的全部 logo（覆盖检查脚本、管理端图标库用） */
export function techLogoDefs(): readonly TechLogoDef[] {
  return DEFS;
}

/** 名字里像乱码的地方（问号、替换符）：管理端填名字时提示 */
export function looksGarbled(name: string): boolean {
  return /[?？�]/.test(String(name ?? ""));
}
