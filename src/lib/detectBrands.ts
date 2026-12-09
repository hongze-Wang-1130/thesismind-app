import type { Tone } from "./tones.ts";

/** 检测系统的标识对照表（components/DetectMark.tsx 画；查重复率的版本卡、查 AIGC 率 / 降重 / 降 AI 率的检测系统都用）。
 *
 *  用户 2026-12-06 看了 23 张只有三行灰字的版本卡：“一眼看过去全是字，能不能加一点官方的图或者 logo 什么的”。
 *  我们没有这些系统的商标授权，所以**不放对方的 logo 图形**：每家是一块自己画的字标——圆角色块 + 系统名的首字 / 简称。
 *  颜色用站内点缀色（index.css 的 --tint-*，亮暗各一套）里挑一档，只为“这几家互相分得开”，不是对方的标准色值。
 *
 *  - 认法：接口给的系统名或编号（“知网”“cnki”“中国知网”都行）抹掉空格、转小写后看包含哪个别名；
 *  - 系统清单以接口为准，这里不是白名单：没登记的系统画灰色首字徽标（和技术 logo 认不出时同一个样子），照样能选；
 *  - 这个文件只放数据和纯函数（不写 JSX）。加一家：在 BRANDS 里加一行（后端 backend/detection/marks.py 的 BRANDS 同步加，测试逐行对）。
 *
 *  2026-12-06 同日老板看了别的平台：要像人家那样放各系统的标识图。接口不带图标地址、我们也不去别家取图，所以做成后台上传：
 *  「资料库 → 检测系统标识」按系统传一张图，前台有图显示图（lib/detectMarks.ts 取清单）、没图还是这里的字标。
 *  图按 detectMarkKey 认系统：登记过的是品牌编号，没登记的是抹掉标点的名字——后端 marks.mark_key 是同一个算法。 */

export type DetectBrand = {
  /** 稳定的编号（data-brand，测试和样式用） */
  id: string;
  /** 色块上写的字：一个汉字，或一两个拉丁字母 */
  mark: string;
  tone: Tone;
  /** 色块上画图标而不是字（“通用”） */
  generic?: boolean;
};

const BRANDS: Array<DetectBrand & { aliases: string[] }> = [
  { id: "cnki", mark: "知", tone: "blue", aliases: ["cnki", "知网"] },
  { id: "cqvip", mark: "维", tone: "orange", aliases: ["cqvip", "维普"] },
  { id: "wanfang", mark: "万", tone: "indigo", aliases: ["wanfang", "万方"] },
  { id: "paperpass", mark: "PP", tone: "green", aliases: ["paperpass"] },
  { id: "paperyy", mark: "YY", tone: "purple", aliases: ["paperyy"] },
  { id: "paperred", mark: "PR", tone: "red", aliases: ["paperred"] },
  { id: "turnitin", mark: "Tn", tone: "teal", aliases: ["turnitin"] },
  { id: "gezida", mark: "格", tone: "yellow", aliases: ["gezida", "格子达"] },
  { id: "daya", mark: "雅", tone: "red", aliases: ["daya", "大雅"] },
  { id: "zhuque", mark: "朱", tone: "pink", aliases: ["zhuque", "朱雀"] },
  { id: "zerogpt", mark: "Z", tone: "teal", aliases: ["zerogpt"] },
  { id: "bigan", mark: "笔", tone: "green", aliases: ["bigan", "笔杆"] },
  { id: "huachen", mark: "华", tone: "purple", aliases: ["huachen", "华宸"] },
  { id: "generic", mark: "通", tone: "gray", generic: true, aliases: ["generic", "通用"] },
];

function normalize(name: string): string {
  return String(name ?? "").normalize("NFKC").toLowerCase().replace(/[\s\-_·.]/g, "");
}

/** 没登记的系统：色块上写首个字母（大写）或首个汉字 */
function initialOf(name: string): string {
  const text = String(name ?? "").normalize("NFKC").trim();
  const cjk = text.match(/[一-鿿]/u);
  const latin = text.match(/[A-Za-z0-9]/);
  if (latin && (!cjk || (latin.index ?? 0) < (cjk.index ?? 0))) return latin[0].toUpperCase();
  return cjk ? cjk[0] : "?";
}

/** 系统名（或编号）→ 标识。认不出的回灰色首字徽标，不报错 */
export function detectBrand(name: string): DetectBrand {
  const key = normalize(name);
  if (key) {
    for (const brand of BRANDS) {
      if (brand.aliases.some((alias) => key.includes(alias))) {
        return { id: brand.id, mark: brand.mark, tone: brand.tone, generic: brand.generic };
      }
    }
  }
  return { id: "unknown", mark: initialOf(name), tone: "gray" };
}

/** 标识图按什么编号存取：登记过的系统是品牌编号（cnki），没登记的是抹掉标点、转小写的名字（“源文鉴”）；认不出回空串 */
export function detectMarkKey(name: string): string {
  const brand = detectBrand(name);
  if (brand.id !== "unknown") return brand.id;
  return normalize(name).replace(/[^0-9a-z一-鿿]/gu, "").slice(0, 40);
}

// ── 类别：查重 / AIGC / 论文智评各一个记号（色点 + 小图标），接口给什么类别名就显示什么 ─────────────

export type DetectKind = "plagiarism" | "aigc" | "review" | "other";

export const DETECT_KIND_TONE: Record<DetectKind, Tone> = { plagiarism: "blue", aigc: "purple", review: "green", other: "gray" };

export function detectKind(category: string): DetectKind {
  const text = normalize(category);
  if (text.includes("aigc")) return "aigc";
  if (text.includes("智评") || text.includes("评审") || text.includes("评阅")) return "review";
  if (text.includes("查重") || text.includes("重复") || text.includes("相似")) return "plagiarism";
  return "other";
}

// ── 适用人群：从版本名里认（“知网大学生版”→ 本专科），认不出就不出标签 ─────────────────────────
// 只是卡片上的一枚小标签，方便扫读；能不能选、怎么计价都不看它。版本名本身照接口原样显示。

const AUDIENCES: Array<[RegExp, string]> = [
  [/高职|高专|专科/, "专科"],
  [/本科/, "本科"],
  [/大学生/, "本专科"],
  [/研究生|硕博|硕士|博士/, "硕博"],
  [/职称/, "职称"],
  [/期刊|编辑部/, "期刊"],
  [/作业/, "课程作业"],
  [/科研/, "科研"],
  [/专著/, "专著"],
];

export function audienceOf(versionName: string): string {
  const text = String(versionName ?? "");
  return AUDIENCES.find(([pattern]) => pattern.test(text))?.[1] ?? "";
}
