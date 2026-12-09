// 技术 logo 覆盖检查：盘点要认得的名字，逐个看认成了哪个 logo、来源是哪一类。
//
//   cd webapp && node --experimental-strip-types scripts/check-tech-logos.ts          # 只打汇总和仍缺的
//   cd webapp && node --experimental-strip-types scripts/check-tech-logos.ts --list   # 每个名字一行
//
// 盘点的名字：
//   - 后端源码里按文本读（不 import 后端）：capstone_capabilities.py 各交付物的 software=(…)；capstone_stack.py 的 BACKENDS / FRONTENDS /
//     DATABASES，以及附加能力 EXTRAS 里写明了技术的（Redis 缓存、Excel 导入导出、支付宝沙箱、ECharts……）；capstone_home.py 各门类卡上的默认 logo；
//   - scripts/tech-logos/inventory.ts：各专业毕设常见的软件 / 语言 / 框架 / 数据库 / 工具，以及成品商城线上已填过的名字；
//   - 门户禁用词那几个（catalog.ts 的 HIDDEN_NAMES）：映射表里只有哈希，这里按真名再认一遍，确认客户写了照样显示 logo。
// 来源分四类：官方彩色（开放许可图标包的彩色官方图形）/ 官方单色（Simple Icons）/ 官网取来 / 自绘。目标“仍缺 0”。
// 另外核对：映射表文件和图形文件一一对应、门户代码（src/ 下除 admin/）里没有禁用词表里的名字。退出码：全认得 0，否则 1。
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { findTechLogo, techLogoDefs, TECH_LOGO_GROUPS, type TechLogoKind } from "../src/lib/techLogos.ts";
import { CATALOG, GROUPS, HIDDEN_NAMES } from "./tech-logos/catalog.ts";
import { INVENTORY } from "./tech-logos/inventory.ts";

const here = dirname(fileURLToPath(import.meta.url));
const webapp = resolve(here, "..");
const backend = resolve(webapp, "..", "backend");

function quoted(text: string): string[] {
  return [...text.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

const capabilities = readFileSync(resolve(backend, "capstone", "capstone_capabilities.py"), "utf-8");
const software = [...capabilities.matchAll(/software=\(([^)]*)\)/g)].flatMap((match) => quoted(match[1]));

const stack = readFileSync(resolve(backend, "capstone", "capstone_stack.py"), "utf-8");
const stackLabels: string[] = [];
for (const name of ["BACKENDS", "FRONTENDS", "DATABASES"]) {
  const block = stack.match(new RegExp(`${name}[^=]*=\\s*\\(([\\s\\S]*?)\\n\\)`));
  if (!block) throw new Error(`capstone_stack.py 里没找到 ${name}`);
  for (const match of block[1].matchAll(/_o\("[^"]+",\s*"([^"]+)"/g)) stackLabels.push(match[1]);
}
// 附加能力：选项本身是功能（推荐算法、地图定位……，页面上按编号画通用图标），只盘点名字或说明里写明了的技术
const addons = stack.match(/EXTRAS[^=]*=\s*\(([\s\S]*?)\n\)/);
if (!addons) throw new Error("capstone_stack.py 里没找到 EXTRAS");
const ADDON_TECH = /Redis|Excel|ECharts|支付宝|Elasticsearch|OpenCV|YOLO|WebSocket/;
const addonTech: string[] = [];
for (const match of addons[1].matchAll(/_o\("[^"]+",\s*"([^"]+)",\s*"([^"]+)"/g)) {
  for (const text of [match[1], match[2]]) {
    const hit = text.match(ADDON_TECH);
    if (hit) addonTech.push(hit[0] === "支付宝" ? "支付宝沙箱" : hit[0]);
  }
}

const home = readFileSync(resolve(backend, "capstone", "capstone_home.py"), "utf-8");
const homeLogos = [...home.matchAll(/^\s*Category\([\s\S]*?\)\),?$/gm)].flatMap((match) => {
  const tuples = [...match[0].matchAll(/\(([^()]*)\)/g)].map((item) => quoted(item[1]));
  return tuples.at(-1) ?? [];
});

const sources: [string, string[]][] = [
  ["能力表 · 常用软件", software],
  ["选技术栈 · 后端 / 前端 / 数据库", stackLabels],
  ["选技术栈 · 附加能力里的技术", addonTech],
  ["毕业设计首页 · 门类 logo", homeLogos],
  ...Object.entries(INVENTORY).map(([group, names]): [string, string[]] => [`盘点 · ${group}`, names]),
];

const KIND_LABEL: Record<TechLogoKind, string> = { color: "官方彩色", mono: "官方单色", official: "官网取来", drawn: "自绘" };
const list = process.argv.includes("--list");
const names = [...new Set(sources.flatMap(([, items]) => items))];
const rows = names.map((name) => {
  const def = findTechLogo(name);
  return { name, def, kind: def ? KIND_LABEL[def.kind] : "仍缺" };
});
// 门户禁用词那几个：按真名认一遍（映射表里只有哈希）
const hiddenRows = Object.values(HIDDEN_NAMES).flatMap(({ title, aliases }) => [title, ...aliases]).map((name) => ({ name, def: findTechLogo(name) }));

if (list) {
  for (const [label, items] of sources) {
    console.log(`\n## ${label}（${items.length}）`);
    for (const name of [...new Set(items)]) {
      const def = findTechLogo(name);
      console.log(`  ${name}\t→ ${def ? `${KIND_LABEL[def.kind]}：${def.title || "（名字只存哈希）"}` : "仍缺（字母徽标）"}`);
    }
  }
}

const count = (label: string) => rows.filter((row) => row.kind === label).length;
const missing = rows.filter((row) => !row.def);
console.log(`\n盘点名字共 ${rows.length} 个：官方彩色 ${count("官方彩色")}，官方单色 ${count("官方单色")}，官网取来 ${count("官网取来")}，自绘 ${count("自绘")}，仍缺 ${missing.length}`);
const defs = techLogoDefs();
const byKind = (kind: TechLogoKind) => defs.filter((def) => def.kind === kind).length;
console.log(`映射表里 ${defs.length} 个 logo：官方彩色 ${byKind("color")}，官方单色 ${byKind("mono")}，官网取来 ${byKind("official")}，自绘 ${byKind("drawn")}`);
console.log(`门户只存哈希的写法 ${hiddenRows.length} 个：认出 ${hiddenRows.filter((row) => row.def).length}`);

const problems: string[] = [];
if (missing.length) problems.push(`仍缺：${missing.map((row) => row.name).join("、")}`);
const hiddenMissing = hiddenRows.filter((row) => !row.def);
if (hiddenMissing.length) problems.push(`只存哈希的没认出：${hiddenMissing.map((row) => row.name).join("、")}`);
// 分组名两边一致
if (GROUPS.map(([, label]) => label).join("|") !== TECH_LOGO_GROUPS.join("|")) problems.push("catalog.ts 的 GROUPS 和 lib/techLogos.ts 的 TECH_LOGO_GROUPS 对不上");
// 映射表和图形文件一一对应（生成后有没有漏提交）
const files = new Set(readdirSync(resolve(webapp, "src", "assets", "tech-logos")));
for (const def of defs) {
  if (!files.has(`${def.file}.${def.png ? "png" : "svg"}`)) problems.push(`缺图形文件：${def.file}`);
  if (def.png && def.dark && !files.has(`${def.file}.dark.png`)) problems.push(`缺深色版：${def.file}.dark.png`);
}
if (defs.length !== CATALOG.length) problems.push(`映射表 ${defs.length} 个、目录 ${CATALOG.length} 个：没重新生成？`);
// 门户会打包的 logo 文件（映射表、认名字的代码、图形）里不许出现只存哈希的那几个名字（发版扫描还会再扫一遍产物）
const lib = resolve(webapp, "src", "lib");
const shipped = [
  ...["techLogos.ts", "techLogos.data.ts", "techLogoKey.ts", "techLogoGlyphs.ts"].map((name) => resolve(lib, name)),
  ...[...files].filter((name) => name.endsWith(".svg")).map((name) => resolve(webapp, "src", "assets", "tech-logos", name)),
];
const hiddenNames = Object.values(HIDDEN_NAMES).flatMap(({ title, aliases }) => [title, ...aliases])
  .map((name) => name.toLowerCase()).filter((name) => /^[a-z][a-z0-9 ]{2,}$/.test(name));
for (const file of shipped) {
  const text = readFileSync(file, "utf-8").toLowerCase().replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
  for (const name of hiddenNames) if (text.includes(name)) problems.push(`门户会打包的文件里出现了“${name}”：${file}`);
}

if (problems.length) {
  for (const problem of problems) console.log(`!! ${problem}`);
  process.exit(1);
}
console.log("覆盖检查通过 ✓");
