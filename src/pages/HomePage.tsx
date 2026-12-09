import { ParticleField } from "@/components/ParticleField";
import { useQuery } from "@tanstack/react-query";
import { BookMarked, Check, Presentation, ScanSearch, Sigma, SwatchBook, Wrench, type LucideIcon } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { BRAND_NAME, BRAND_TAGLINE } from "@/brand";
import { Reveal } from "@/components/Reveal";
import { buttonVariants } from "@/components/ui/button";
import { usePublicQuote, wordsLabel, yuanShort } from "@/features/billing/billingApi";
import { useMyDocuments } from "@/features/project/documents";
import { PriceDetails, StartText, useStartHref } from "@/features/start/PriceDetails";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useScrollProgress } from "@/lib/useScrollProgress";
import { productIcon } from "@/components/CatalogMenuItems";
import { IconChip } from "@/components/ui/icon-chip";
import { TONE_CHIP, productTone, stageTone, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { productEntry, type Catalog, type Category, type Product } from "@/types";

/** 首页（2026-10-03 起文案不说 AI，内部词“单元”“环节”也不出现；10-10 起说“论文”、不说“文稿”：一篇论文 = 内部的论文单元）。版式参考苹果官网：通栏的大区块、居中的大标题、一句话副标、"了解更多 ›"，
 * 内容滚到哪亮到哪，底部一条可横滑的功能带。但内容收在 1024px 以内居中，不贴两侧；
 * 大片空白用 SVG 插画（会画线、会浮动）和柔和的渐变底填。
 *
 * 讲的还是那几件事：一篇论文为什么该是一个单元、它记住了什么、文献凭什么真、格式凭
 * 什么不跑偏；然后才是论文之外的功能。正文里的 ¹ ² ³ ⁴ * 对应页脚的脚注（SiteFooter
 * 的 NOTES），编号要对得上。目录来自服务端：哪个功能开了、哪个没开，这里只是照着画。
 */

/** 论文里的几样（2026-10-20 加了文献综述：学校要求单独交才做，tag 写在名字下面；环节按已有 / 需要 / 不需要，不是每篇都七样全做） */
const STAGES: { name: string; note: string; tag?: string; key: string }[] = [
  { name: "任务书", key: "task_book", note: "定题目、方法和篇幅。" },
  { name: "开题报告", key: "proposal", note: "背景、现状、内容与进度。" },
  { name: "文献综述", tag: "按学校要求", key: "lit_review", note: "学校要求才写。" },
  { name: "初稿", key: "draft", note: "按大纲逐节写。" },
  { name: "修改", key: "revision", note: "按导师意见在原文上改。" },
  { name: "答辩稿", key: "defense_speech", note: "陈述稿与可能的提问。" },
  { name: "答辩 PPT", key: "ppt", note: "和答辩稿一套。" },
];

/** “这篇论文的设定”示意（首屏的论文窗口、“记住你的论文”、文献那一块的示例清单）：按门类轮换，每次打开首页随机一篇（2026-10-20，
 *  用户：“你太侧重计算机类的内容了……要做到各种专业平等”——以前固定是一篇会计学）。题目取自线上质检真实跑过的课题
 *  （backend/test_fixtures/reference_pools），示例文献是那几次检索里逐条核验过出处的真实条目——这一块标题写着“不编造任何一条文献”，
 *  示例本身也不能是编的。review：这篇要不要单独交文献综述（时间线、论文窗口里那一格按它显示“需要 / 不需要”）。 */
const HOME_DEMOS = [
  {
    title: "宝钢股份偿债能力分析", meta: "武汉大学 · 会计学 · 本科", subject: "宝钢股份（上市公司）", method: "财务指标分析 + 同行对比",
    refs: "24 篇 · 已查到出处", outline: "5 章 17 节", format: "武汉大学 · 学校模板", review: false,
    references: [["李冰鑫, 李玲丽. 金科股份偿债能力分析[J]. 合作经济与科技, 2024(09): 99-102.", "知网 · 已查到出处"], ["胡红萍. 企业管理策略对偿债能力的影响研究[J]. 全国流通经济, 2023(23): 181-184.", "万方 · 已查到出处"], ["雷东君. 基于企业偿债能力分析的商业模式构建——以新疆天润乳业为例[J]. 全国流通经济, 2025(6): 173-176.", "万方 · 已查到出处"]] as [string, string][],
  },
  {
    title: "老年高血压患者自我管理现状及护理干预研究", meta: "郑州大学 · 护理学 · 本科", subject: "社区老年高血压患者", method: "问卷调查 + 护理干预对照",
    refs: "30 篇 · 已查到出处", outline: "5 章 18 节", format: "郑州大学 · 学校模板", review: true,
    references: [["何晓宁, 黄燕玲, 黎华娇, 等. 护理干预对老年高血压患者血压水平和自我管理疾病能力的影响[J]. 中西医结合心血管病电子杂志, 2020, 8(20): 122-123.", "知网 · 已查到出处"], ["周璐. 综合护理干预对社区高血压患者的效果观察[J]. 吉林医学, 2020, 41(03): 755-756.", "知网 · 已查到出处"], ["徐婷婷. 社区全科医学管理模式对高血压患者血压控制及生活质量的影响[J]. 中国乡村医药, 2024, 31(04): 47-48.", "知网 · 已查到出处"]] as [string, string][],
  },
  {
    title: "幼儿园区域活动中教师指导策略研究", meta: "华中师范大学 · 学前教育 · 本科", subject: "两所公办幼儿园大班的区域活动", method: "观察法 + 教师访谈",
    refs: "22 篇 · 已查到出处", outline: "5 章 16 节", format: "华中师范大学 · 学校模板", review: false,
    references: [["黄亦楠. 幼儿教师如何把握区域活动中现场指导的“度”[J]. 亚太教育, 2023(01): 45-47.", "知网 · 已查到出处"], ["周君花. 谈幼儿园区域活动中教师有效观察的问题和策略[J]. 华夏教师, 2022(15): 52-54.", "知网 · 已查到出处"], ["薛玲. 幼儿园建构区域活动开展过程教师指导有效性研究[J]. 亚太教育, 2022(03): 28-30.", "知网 · 已查到出处"]] as [string, string][],
  },
  {
    title: "地方特色文化在文创产品包装设计中的应用研究", meta: "湖北美术学院 · 视觉传达设计 · 本科", subject: "本地非遗与民俗元素", method: "设计调研 + 案例分析 + 设计实践",
    refs: "20 篇 · 已查到出处", outline: "5 章 15 节", format: "湖北美术学院 · 学校模板", review: false,
    references: [["刘洋, 刘小博. 企业文创产品情感化设计应用与研究[J]. 设计, 2024, 37(12): 51-54.", "知网 · 已查到出处"], ["杨美琪, 徐倩, 吕美. 乡村振兴背景下的地域性农产品包装设计研究——以赣南猕猴桃为例[J]. 设计, 2023, 36(16): 107-109.", "知网 · 已查到出处"], ["李志春, 李日辉, 包长江. 文创产品相关评价研究综述及展望[J]. 包装工程, 2023, 44(10): 95-107.", "知网 · 已查到出处"]] as [string, string][],
  },
  {
    title: "设施番茄主要病虫害绿色防控技术研究", meta: "华中农业大学 · 农学 · 本科", subject: "设施大棚番茄", method: "田间调查 + 防控试验",
    refs: "26 篇 · 已查到出处", outline: "6 章 19 节", format: "华中农业大学 · 学校模板", review: true,
    references: [["贾立新, 汪记阮, 韩群营. 大棚春提早辣椒主要病虫害绿色防控关键技术[J]. 长江蔬菜, 2023(05): 59-61.", "知网 · 已查到出处"], ["胥剑雯, 金刚, 宋幼春. 赤壁市水稻病虫害绿色防控试验示范报告[J]. 湖北植保, 2024(06): 80-82.", "知网 · 已查到出处"], ["李磊, 陈璐, 周丽花, 等. 太仓地区蔬菜斜纹夜蛾科学测报与综合防控技术[J]. 上海蔬菜, 2024(04): 39-41+64.", "知网 · 已查到出处"]] as [string, string][],
  },
];
const DEMO = HOME_DEMOS[Math.floor(Math.random() * HOME_DEMOS.length)];

const MEMORY = [
  ["题目", DEMO.title],
  ["研究对象", DEMO.subject],
  ["研究方法", DEMO.method],
  ["参考文献", DEMO.refs],
  ["大纲", DEMO.outline],
  ["排版格式", DEMO.format],
];

// 文献示例跟着这一篇走（真实条目，见 HOME_DEMOS 的注）
const REFERENCES = DEMO.references;

const FORMAT = [
  ["正文", "宋体 小四 · 1.5 倍行距 · 首行缩进 2 字符"],
  ["一级标题", "黑体 三号 · 居中 · 段前 24 磅"],
  ["页码", "页脚居中 · 正文从 1 起"],
  ["参考文献", "GB/T 7714 · 按引用先后编号"],
];

const STEPS = [
  {
    title: "新建一篇论文",
    body: "题目没定也能开始。",
  },
  {
    title: "定下题目、文献和格式",
    body: "文献查到出处¹，格式按学校定²。",
  },
  {
    title: "生成与修改",
    body: "可以关掉页面³，有意见接着改。",
  },
];

/** 一个学期的节奏。月份是常见安排，各校不同，所以只写"第几个月"。 */
const CYCLE = [
  { month: "第 1 月", name: "选题 · 任务书", note: "定题目、研究问题和方法" },
  { month: "第 2 月", name: "开题报告", note: "文献综述、研究内容、进度安排" },
  { month: "第 3–4 月", name: "初稿", note: "按大纲逐节生成，文献从参考文献清单里引" },
  { month: "第 5 月", name: "修改 · 查重", note: "按导师意见改，交稿前过查重" },
  { month: "第 6 月", name: "答辩", note: "答辩稿 + PPT，和正文一套" },
];

const BARS = [42, 58, 50, 74, 66];
const YEARS = ["2019", "2020", "2021", "2022", "2023"];

/** 底部功能轮播的卡底：五种彩色渐变。2026-10-14 全站统一时一度改成黑灰，10-15 用户："首页的颜色加回来，不要完全黑白的"
 *  ——首页是门面，保留彩色；其余页面照旧黑白 */
const RIBBON_TONES = [
  "from-sky-600 to-indigo-700",
  "from-emerald-600 to-teal-700",
  "from-rose-600 to-orange-600",
  "from-violet-600 to-fuchsia-700",
  "from-amber-500 to-red-600",
  "from-slate-700 to-slate-900",
];

/** 用 --d 给每个子元素自己的入场延迟（见 index.css 的 .a-* / .art-*） */
function delay(ms: number) {
  return { "--d": `${ms}ms` } as React.CSSProperties;
}

/** 内容宽度：1024px 以内居中。比容器窄一档，不贴两侧。 */
function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("mx-auto max-w-5xl px-5 sm:px-8", className)}>{children}</div>;
}

/** 苹果那种"了解更多 ›" */
function More({ to, children, light }: { to: string; children: React.ReactNode; light?: boolean }) {
  return (
    <Link
      to={to}
      className={cn(
        "hit-area inline-flex items-center gap-0.5 text-link hover:underline underline-offset-4",
        light && "text-sky-400",
      )}
    >
      {children}
      <span aria-hidden className="text-[1.15em] leading-none">
        ›
      </span>
    </Link>
  );
}

// ── SVG 插画 ─────────────────────────────────────────────────────────────────

/** 几份文件顺着线汇进同一个单元。
 *
 * 左边五个阶段各有自己的颜色点，连线用同色渐变、带流动的虚线，右边的单元卡是一张带阴影的白卡，四行"同一个…"前面打勾。
 * 线条先画出来，虚线再一直流，卡片轻轻浮着。（10-14 一度改成黑白，10-15 用户要首页的颜色加回来） */
const FLOW_STAGES = [
  { name: "任务书", color: "#0ea5e9" },
  { name: "开题报告", color: "#10b981" },
  { name: "初稿", color: "#f59e0b" },
  { name: "修改", color: "#f43f5e" },
  { name: "答辩", color: "#8b5cf6" },
];

function FlowArt() {
  return (
    <svg viewBox="0 0 800 320" className="mx-auto w-full max-w-3xl text-foreground" aria-hidden>
      <defs>
        {FLOW_STAGES.map((stage, index) => (
          <linearGradient key={stage.name} id={`flow-line-${index}`} x1="0" x2="1">
            <stop offset="0" stopColor={stage.color} stopOpacity="0.85" />
            <stop offset="1" stopColor={stage.color} stopOpacity="0.15" />
          </linearGradient>
        ))}
        <filter id="flow-shadow" x="-20%" y="-20%" width="140%" height="160%">
          <feDropShadow dx="0" dy="10" stdDeviation="12" floodColor="#000" floodOpacity="0.12" />
        </filter>
      </defs>

      {/* 连线：底层实线渐变 + 上层流动虚线 */}
      {FLOW_STAGES.map((stage, index) => {
        const y = 48 + index * 56;
        const d = `M180 ${y} C 330 ${y}, 380 160, 540 160`;
        return (
          <g key={stage.name}>
            <path d={d} fill="none" stroke={`url(#flow-line-${index})`} strokeWidth="2" className="art-draw" style={delay(index * 120)} />
            <path d={d} fill="none" stroke={stage.color} strokeWidth="2" strokeLinecap="round" strokeDasharray="4 14" className="art-flow" style={delay(index * 120 + 900)} />
          </g>
        );
      })}

      {/* 左边五个阶段 */}
      {FLOW_STAGES.map((stage, index) => (
        <g key={stage.name} transform={`translate(40 ${48 + index * 56 - 18})`}>
          <g className="art-float" style={delay(index * 450)}>
            <rect width="140" height="36" rx="18" fill="var(--color-card)" stroke="currentColor" strokeOpacity="0.1" filter="url(#flow-shadow)" />
            <circle cx="20" cy="18" r="6" fill={stage.color} />
            <circle cx="20" cy="18" r="10" fill={stage.color} opacity="0.18" />
            <text x="38" y="22.5" fontSize="13" fontWeight="500" fill="currentColor">
              {stage.name}
            </text>
          </g>
        </g>
      ))}

      {/* 汇入点 */}
      <circle cx="540" cy="160" r="5" fill="currentColor" />
      <circle cx="540" cy="160" r="12" fill="currentColor" opacity="0.1" className="a-pop" style={delay(1200)} />

      {/* 右边的单元卡 */}
      <g transform="translate(556 88)">
        <g className="art-float" style={delay(300)}>
          <rect width="214" height="144" rx="18" fill="var(--color-card)" stroke="currentColor" strokeOpacity="0.1" filter="url(#flow-shadow)" />
          <rect x="0" y="0" width="214" height="44" rx="18" fill="currentColor" opacity="0.04" />
          <rect x="18" y="14" width="16" height="16" rx="4" fill="currentColor" />
          <path d="M23 25 h6 l-6 -8 z" fill="var(--color-card)" />
          <text x="42" y="26" fontSize="13.5" fontWeight="600" fill="currentColor">
            一篇论文
          </text>
          {/* 定位放外层 g、动画放内层 g：.a-rise 动的是 transform，和 translate 定位放同一个元素会互相覆盖 */}
          {["同一个题目", "同一批文献", "同一份大纲", "同一套格式"].map((line, index) => (
            <g key={line} transform={`translate(18 ${62 + index * 20})`}>
              <g className="a-rise" style={delay(600 + index * 120)}>
                <circle cx="6" cy="0" r="6" fill={FLOW_STAGES[index].color} opacity="0.9" />
                <path d="M3 0 l2.2 2.2 L9.5 -2.2" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                <text x="20" y="4" fontSize="11.5" fill="currentColor" opacity="0.72">
                  {line}
                </text>
              </g>
            </g>
          ))}
        </g>
      </g>
    </svg>
  );
}

/** 核验印章：圆圈和对勾会画出来。 */
function SealArt() {
  return (
    <svg viewBox="0 0 120 120" className="mx-auto size-24 text-emerald-400" aria-hidden>
      <circle cx="60" cy="60" r="46" fill="none" stroke="currentColor" strokeWidth="3" className="art-draw" />
      <circle cx="60" cy="60" r="34" fill="currentColor" opacity="0.12" />
      <path
        d="M40 62 L54 76 L82 46"
        fill="none"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="art-draw"
        style={delay(500)}
      />
    </svg>
  );
}

/** 三步之间的虚线，跟着滚动画出来。桌面才显示。 */
function StepsArt() {
  return (
    <svg viewBox="0 0 900 40" className="hidden w-full text-foreground md:block" aria-hidden>
      <path
        d="M150 20 C 300 20, 300 20, 450 20 S 600 20, 750 20"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.3"
        strokeWidth="1.5"
        strokeDasharray="6 6"
        className="art-draw"
      />
      {[150, 450, 750].map((x, index) => (
        <circle key={x} cx={x} cy="20" r="6" fill="var(--color-background)" stroke="currentColor" strokeWidth="1.5" className="a-pop" style={delay(600 + index * 300)} />
      ))}
    </svg>
  );
}

// ── 首屏的"论文单元"示意 ────────────────────────────────────────────────────

function UnitMock() {
  return (
    <div data-hero-card className="mx-auto max-w-3xl overflow-hidden rounded-2xl border bg-card text-left shadow-hero">
      <div className="flex items-center gap-3 border-b px-5 py-3">
        <span className="flex gap-1.5" aria-hidden>
          <i className="size-2.5 rounded-full bg-border" />
          <i className="size-2.5 rounded-full bg-border" />
          <i className="size-2.5 rounded-full bg-border" />
        </span>
        <span className="truncate text-sm font-medium">{`我的论文 · ${DEMO.title}`}</span>
        <span className="ml-auto hidden text-xs text-muted-foreground sm:block">{DEMO.meta}</span>
      </div>
      <div className="grid sm:grid-cols-[1.1fr_1fr]">
        <ol className="space-y-2 p-5 sm:border-r">
          {STAGES.map((stage, index) => {
            const draft = STAGES.findIndex((item) => item.name === "初稿");
            const skipped = stage.key === "lit_review" && !DEMO.review;
            const state = skipped ? "skip" : index < draft ? "done" : index === draft ? "current" : "todo";
            return (
              <li
                key={stage.name}
                className="a-rise flex items-center gap-3 rounded-lg border px-3 py-2"
                style={delay(250 + index * 110)}
              >
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full border text-2xs",
                    state === "done" && "border-transparent bg-primary text-primary-foreground",
                    state === "current" && "border-primary text-primary",
                    (state === "todo" || state === "skip") && "text-muted-foreground",
                    state === "skip" && "border-dashed",
                  )}
                >
                  {state === "done" ? "✓" : state === "skip" ? "–" : index + 1}
                </span>
                <span className={cn("text-sm", (state === "todo" || state === "skip") && "text-muted-foreground")}>{stage.name}</span>
                {state === "current" ? (
                  <span className="ml-auto flex w-28 items-center gap-2">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                      <span className="a-grow block h-full w-[62%] rounded-full bg-primary" style={delay(1000)} />
                    </span>
                    <span className="text-2xs text-muted-foreground">62%</span>
                  </span>
                ) : (
                  <span className="ml-auto text-2xs text-muted-foreground">
                    {state === "done" ? "已完成" : state === "skip" ? "不需要" : "待开始"}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        <div className="p-5">
          <p className="text-xs font-medium text-muted-foreground">这篇论文的设定</p>
          <dl className="mt-3 space-y-2.5">
            {MEMORY.map(([label, value], index) => (
              <div
                key={label}
                className="a-rise flex items-baseline justify-between gap-4 border-b pb-2 text-sm last:border-0"
                style={delay(600 + index * 90)}
              >
                {/* 标签不折行：题目长的时候“题目”两个字曾被挤成上下两行 */}
                <dt className="shrink-0 whitespace-nowrap text-muted-foreground">{label}</dt>
                <dd className="min-w-0 text-right">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}

// ── 滚到哪、亮到哪的六个阶段：居中的横向时间线 ──────────────────────────────

function StageScroller() {
  const holder = useRef<HTMLElement>(null);
  const progress = useScrollProgress(holder);
  const start = useStartHref();
  const reached = Math.min(STAGES.length, Math.round(progress * STAGES.length));
  const finished = reached >= STAGES.length;
  const current = Math.min(reached, STAGES.length - 1);

  return (
    <section ref={holder} id="how" className="relative bg-secondary" style={{ minHeight: "190vh" }}>
      <div className="sticky top-14 flex items-center py-16 lg:min-h-[calc(100vh-3.5rem)]">
        <Container className="w-full text-center">
          <p className="text-sm font-medium text-muted-foreground">从任务书到答辩</p>
          <h2 className="text-balance mt-3 text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
            要做的几样，一条线走完。
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">上一步定下的，下一步直接用。</p>

          <ol className="relative mx-auto mt-12 grid max-w-5xl grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {/* 桌面上的横向连线：灰线打底，深色线跟着进度长 */}
            <span aria-hidden className="absolute left-[8%] right-[8%] top-5 hidden h-px bg-border lg:block" />
            <span
              aria-hidden
              className="absolute left-[8%] top-5 hidden h-px bg-primary transition-[width] duration-300 lg:block"
              style={{ width: `${Math.round(progress * 84)}%` }}
            />
            {STAGES.map((stage, index) => {
              const done = index < reached;
              const active = index === reached && !finished;
              return (
                <li key={stage.name} className="relative flex flex-col items-center gap-3">
                  <span
                    className={cn(
                      "relative z-10 flex size-10 items-center justify-center rounded-full border bg-card text-sm transition-colors duration-300",
                      // 走过的一格：这一环节的点缀色浅底 + 同色 ✓（和论文页步骤条同一套，lib/tones.ts 的 stageTone）
                      done && cn("border-transparent", TONE_CHIP[stageTone(stage.key)]),
                      active && "border-primary text-primary shadow-md",
                      !done && !active && "text-muted-foreground",
                    )}
                  >
                    {done ? "✓" : index + 1}
                  </span>
                  <span className={cn("text-sm font-medium transition-opacity", !done && !active && "opacity-50")}>
                    {stage.name}
                    {stage.tag && <span className="mt-0.5 block text-2xs font-normal text-muted-foreground">{stage.tag}</span>}
                  </span>
                </li>
              );
            })}
          </ol>

          <div className="mx-auto mt-10 min-h-[5.5rem] max-w-xl rounded-xl border bg-card p-5 text-left">
            <p className="font-medium">{finished ? "全部完成" : STAGES[current].name}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {finished
                ? "文件都在这篇论文里，记得下载。"
                : STAGES[current].note}
            </p>
          </div>
          <div className="mt-6 text-lg">
            <More to={start}>新建论文</More>
          </div>
        </Container>
      </div>
    </section>
  );
}

// ── 深色大区块：文献 ─────────────────────────────────────────────────────────

function LiteratureSection() {
  const projects = useStartHref("/projects");
  return (
    <section className="bg-neutral-950 py-24 text-white sm:py-32">
      <Container className="text-center">
        <Reveal variant="none">
          <SealArt />
        </Reveal>
        <Reveal delay={80}>
          <p className="mt-6 text-sm font-medium text-neutral-400">文献</p>
          <h2 className="text-balance mt-3 text-4xl font-semibold tracking-tight sm:text-6xl">不编造任何一条文献。¹</h2>
        </Reveal>
        <Reveal delay={160}>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-neutral-300">每条都查到出处才写进论文。</p>
        </Reveal>
        <Reveal delay={240} variant="none" className="mx-auto mt-14 max-w-2xl text-left">
          <p className="mb-3 text-xs text-neutral-500">示例 · 参考文献清单</p>
          <ul className="space-y-3">
            {REFERENCES.map(([text, source], index) => (
              <li
                key={text}
                className="a-rise flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.06] px-5 py-4"
                style={delay(index * 170)}
              >
                <span
                  className="a-pop mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-2xs font-bold text-neutral-950"
                  style={delay(index * 170 + 350)}
                >
                  ✓
                </span>
                <div>
                  <p className="text-sm leading-relaxed text-white/90">{text}</p>
                  <p className="mt-1 text-xs text-neutral-400">{source}</p>
                </div>
              </li>
            ))}
            <li
              className="a-rise flex items-start gap-3 rounded-xl border border-dashed border-white/15 px-5 py-4 text-neutral-500"
              style={delay(REFERENCES.length * 170)}
            >
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-white/20 text-2xs">
                ×
              </span>
              <p className="text-sm">查不到出处的不会写进去。</p>
            </li>
          </ul>
        </Reveal>
        <Reveal delay={320}>
          <div className="mt-10 flex flex-wrap justify-center gap-x-8 gap-y-2 text-lg">
            <More to="/tools/reference-search" light>
              先用文献检索试试
            </More>
            <More to={projects} light>
              在论文里检索并锁定
            </More>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}

// ── 两列大卡片 ───────────────────────────────────────────────────────────────

function Tile({
  dark,
  icon,
  tone,
  eyebrow,
  title,
  body,
  action,
  children,
}: {
  dark?: boolean;
  /** 眉题上面的小图标（点缀色，按这张卡讲的那一类功能取色；深色卡上用暗色那一套色值） */
  icon: LucideIcon;
  tone: Tone;
  eyebrow: string;
  title: React.ReactNode;
  body: string;
  action: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Reveal variant="fade" className="h-full">
      <article
        className={cn(
          "flex h-full min-h-[500px] flex-col overflow-hidden rounded-3xl text-center",
          dark ? "bg-neutral-950 text-white" : "bg-secondary",
        )}
      >
        <div className="px-8 pt-12">
          <span className={cn("inline-flex", dark && "dark")}>
            <IconChip icon={icon} tone={tone} size="lg" />
          </span>
          <p className={cn("mt-3 text-sm font-medium", dark ? "text-neutral-400" : "text-muted-foreground")}>{eyebrow}</p>
          {/* 2.1rem 从 lg 起（以前 sm）：平板上两张卡并排、卡里只剩两百七十来像素，九个字的标题折成“它记得你这 / 篇论文。” */}
          <h3 className="mt-2 text-balance text-3xl font-semibold tracking-tight lg:text-display">{title}</h3>
          <p className={cn("mx-auto mt-3 max-w-md leading-relaxed", dark ? "text-neutral-300" : "text-muted-foreground")}>
            {body}
          </p>
          <div className="mt-4 flex justify-center gap-6">{action}</div>
        </div>
        <div className="mt-auto flex justify-center px-8 pb-10 pt-8">{children}</div>
      </article>
    </Reveal>
  );
}

function MemoryCard() {
  return (
    <div className="w-full max-w-sm rounded-xl border bg-card p-4 text-left shadow-sm">
      {MEMORY.map(([label, value], index) => (
        <div
          key={label}
          className="a-rise flex items-baseline justify-between gap-4 border-b py-2 text-sm last:border-0"
          style={delay(index * 80)}
        >
          <span className="text-muted-foreground">{label}</span>
          <span className="text-right">{value}</span>
        </div>
      ))}
    </div>
  );
}

function FormatCard() {
  return (
    <div className="w-full max-w-sm rounded-xl border border-white/10 bg-white/[0.06] p-4 text-left">
      {FORMAT.map(([label, value], index) => (
        <div key={label} className="a-rise border-b border-white/10 py-2.5 last:border-0" style={delay(index * 90)}>
          <p className="text-sm font-medium">{label}</p>
          <p className="mt-0.5 text-xs text-neutral-400">{value}</p>
        </div>
      ))}
    </div>
  );
}

function PolishCard() {
  return (
    <div className="w-full max-w-sm rounded-xl border bg-card p-4 text-left text-sm leading-relaxed shadow-sm">
      <p className="a-rise" style={delay(0)}>
        本文<mark className="rounded bg-warning/30 px-0.5">通过对该企业近五年财务数据的分析</mark>
        ，发现其流动比率持续低于行业均值……
      </p>
      <div className="a-rise mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground" style={delay(250)}>
        <span className="rounded-full bg-secondary px-2 py-0.5">疑似重复 1 处</span>
        <span className="rounded-full bg-secondary px-2 py-0.5">建议改写</span>
      </div>
      <p className="a-rise mt-3 border-t pt-3 text-muted-foreground" style={delay(500)}>
        改写：结合该企业 2019—2023 年的财务报表，本文发现其流动比率连续五年低于行业中位数……
      </p>
    </div>
  );
}

function EvidenceCard() {
  return (
    <div className="w-full max-w-sm rounded-xl border bg-card p-4 text-left shadow-sm">
      <p className="text-xs text-muted-foreground">示例 · 流动比率（倍）</p>
      <div className="mt-3 flex h-28 items-end gap-3">
        {BARS.map((height, index) => (
          <div key={YEARS[index]} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
            <span
              className="a-grow-y w-full rounded-t-md bg-primary/80"
              style={{ height: `${height}%`, ...delay(index * 120) }}
            />
            <span className="text-micro text-muted-foreground">{YEARS[index]}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">数据来源：企业年报，取数时自动标注</p>
    </div>
  );
}

function DefenseCard() {
  return (
    <div className="grid w-full max-w-sm grid-cols-3 gap-2 text-left">
      {/* 三格里每格只有六七十像素：标题不超过五个字（“研究方法与数据”在平板上折成两行） */}
      {["研究背景", "研究方法", "结论与建议"].map((title, index) => (
        <div
          key={title}
          className="a-rise aspect-[16/10] rounded-lg border border-white/10 bg-white/[0.06] p-2.5"
          style={delay(index * 140)}
        >
          <p className="text-2xs font-medium">{title}</p>
          <div className="mt-2 space-y-1">
            <span className="block h-1 w-4/5 rounded bg-white/25" />
            <span className="block h-1 w-3/5 rounded bg-white/25" />
            <span className="block h-1 w-2/3 rounded bg-white/25" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ToolsCard({ products }: { products: Product[] }) {
  const tools = products.filter((item) => item.billing === "free_quota" && item.status !== "planned").slice(0, 4);
  return (
    <div className="grid w-full max-w-sm grid-cols-2 gap-2 text-left">
      {tools.map((tool, index) => (
        <Link
          key={tool.id}
          to={productEntry(tool)}
          className="a-rise flex items-center gap-2.5 rounded-lg border bg-card p-3 transition-colors hover:border-foreground/30"
          style={delay(index * 110)}
        >
          <IconChip icon={productIcon(tool.id)} tone={productTone(tool.id, tool.category)} size="sm" />
          <p className="min-w-0 truncate text-sm font-medium">{tool.name}</p>
        </Link>
      ))}
    </div>
  );
}

// ── 底部横滑的功能带 ─────────────────────────────────────────────────────────

function Ribbon({ products, categories }: { products: Product[]; categories: Category[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  // 鼠标停在功能带或圆点上就先不自动翻
  const [paused, setPaused] = useState(false);

  // 不进菜单的分类（「帮助与客服」）不是可以挑来用的功能，功能带上不摆
  const hidden = new Set(categories.filter((item) => item.in_menu === false).map((item) => item.id));
  const visible = products.filter((item) => !hidden.has(item.category));
  const items = [
    ...visible.filter((item) => item.status !== "planned"),
    ...visible.filter((item) => item.status === "planned"),
  ];
  const categoryName = (id: string) => categories.find((item) => item.id === id)?.name ?? "";

  /** 卡片渲染两份。一份的总宽 = 第二份第一张离第一份第一张的距离 */
  const loopWidth = () => {
    const node = scroller.current;
    if (!node) return 0;
    const first = node.querySelector<HTMLElement>('[data-copy="0"]');
    const second = node.querySelector<HTMLElement>('[data-copy="1"]');
    return first && second ? second.offsetLeft - first.offsetLeft : 0;
  };

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const measure = () => {
      const width = Math.max(1, node.clientWidth);
      const loop = loopWidth() || Math.max(1, node.scrollWidth);
      const count = Math.max(1, Math.ceil(loop / width));
      setPages(count);
      // 滑过第一份的末尾就悄悄跳回等价位置：第二份只是为了让最后一组也是满的，并能无缝接回开头
      if (node.scrollLeft >= loop) node.scrollLeft -= loop;
      setPage(Math.min(count - 1, Math.round((node.scrollLeft % loop) / width)));
    };
    measure();
    node.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      node.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [items.length]);

  const goTo = (index: number, forward = false) => {
    const node = scroller.current;
    if (!node) return;
    const width = node.clientWidth;
    // 自动翻页从最后一组回到第一组时继续向右，滑进第二份的开头，到位后 measure 跳回——看起来就是循环
    const left = forward && index < page ? loopWidth() + index * width : index * width;
    node.scrollTo({ left, behavior: "smooth" });
  };

  // 自动向右翻页；只有一组就不动
  useEffect(() => {
    if (pages <= 1 || paused) return;
    const timer = window.setInterval(() => goTo(page + 1 >= pages ? 0 : page + 1, true), 4200);
    return () => window.clearInterval(timer);
  }, [page, pages, paused]);

  if (!items.length) return null;

  return (
    <section
      className="bg-background pb-16 pt-4"
      aria-label="全部功能"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div
        ref={scroller}
        className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto px-[max(1.25rem,calc((100vw-64rem)/2+2rem))] pb-2"
      >
        {[0, 1].map((copy) =>
          items.map((product, index) => (
            <div
              key={`${copy}-${product.id}`}
              data-copy={index === 0 ? copy : undefined}
              aria-hidden={copy === 1 || undefined}
              className={cn(
                "flex h-[132px] w-[300px] shrink-0 snap-start items-center justify-between gap-3 rounded-2xl bg-linear-to-br p-5 text-white",
                RIBBON_TONES[index % RIBBON_TONES.length],
              )}
            >
              <div className="min-w-0">
                <p className="text-xs text-white/70">{categoryName(product.category)}</p>
                <p className="mt-1 truncate text-lg font-semibold">{product.name}</p>
              </div>
              {product.status !== "planned" ? (
                <Link
                  to={productEntry(product)}
                  tabIndex={copy === 1 ? -1 : undefined}
                  className="shrink-0 rounded-full bg-white px-4 py-1.5 text-sm font-medium text-neutral-900 transition-colors hover:bg-white/90"
                >
                  立即使用
                </Link>
              ) : (
                <span className="shrink-0 rounded-full bg-white/20 px-4 py-1.5 text-sm">即将上线</span>
              )}
            </div>
          )),
        )}
      </div>
      {pages > 1 && (
        <div className="mt-5 flex justify-center gap-2">
          {Array.from({ length: pages }).map((_, index) => (
            <button
              key={index}
              type="button"
              aria-label={`第 ${index + 1} 组`}
              aria-current={index === page}
              // 鼠标放到哪个点，就滑到那一组；点一下也是
              onMouseEnter={() => goTo(index)}
              onClick={() => goTo(index)}
              className={cn(
                "h-2 rounded-full transition-all",
                index === page ? "w-6 bg-foreground" : "w-2 bg-border hover:bg-muted-foreground/50",
              )}
            />
          ))}
        </div>
      )}
    </section>
  );
}

// ── 首屏：继续条、主按钮、三个可信点、价格一行（2026-10-03，C 端评审 P0-1 / P0-3 / P0-6）────────────────
// 学生最想先知道的四件事：能帮我做什么、多少钱、要多久、不满意怎么办——首屏都要答。颜色照旧黑白（用户 10-03 定的），
// 只是“免费开始”换成实心主按钮；价格读公开报价接口，不写死；没上线的功能、下面各块都不动。

/** 三个可信点。第三条核过计费规则：按导师意见修改不走任何收费项（backend/price_items.py） */
const TRUST_POINTS = ["参考文献都查得到出处", "按学校模板排版", "导师意见修改不另收费"];

/** 登录了的人回到首页：最上面一条“继续：《题目》· 进行到：初稿　查看 ›”，点一下回到最近的那一份（和「我的论文」同一份清单） */
function ContinueBar() {
  const { items } = useMyDocuments();
  const item = items[0];
  if (!item) return null;
  return (
    <div className="mb-8 announce-in">
      <Link
        to={item.href}
        className="group mx-auto flex max-w-xl items-center gap-3 rounded-2xl border bg-card/80 px-4 py-2.5 text-left text-sm shadow-float backdrop-blur transition-colors hover:border-foreground/25"
      >
        <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-1.5">
          <span className="flex min-w-0 items-baseline">
            <span className="shrink-0 text-muted-foreground">继续：</span>
            <span className="truncate font-medium" data-no-convert>{`《${item.title}》`}</span>
          </span>
          <span aria-hidden className="hidden shrink-0 text-muted-foreground/60 sm:inline">·</span>
          <span className="block truncate text-xs text-muted-foreground sm:shrink-0 sm:text-sm">{item.short}</span>
        </span>
        <span className="flex shrink-0 items-center gap-0.5 font-medium">
          查看
          <span aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none">›</span>
        </span>
      </Link>
    </div>
  );
}

function TrustPoints() {
  return (
    <ul className="mx-auto mt-7 flex max-w-2xl flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-foreground/80">
      {TRUST_POINTS.map((point) => (
        <li key={point} className="flex items-center gap-1.5">
          <Check className="size-4 shrink-0" strokeWidth={2.25} />
          {point}
        </li>
      ))}
    </ul>
  );
}

/** 价格一行：1 万字约 ¥x（读公开报价接口，不写死）· 没生成成功自动退款　价格明细 ›（10-15 起不报全文要多久） */
function PriceLine() {
  const quote = usePublicQuote(10000);
  const [open, setOpen] = useState(false);
  const words = quote.data?.word_count || 10000;
  const parts = ["没生成成功自动退款"];
  return (
    <div className="mx-auto mt-4 flex max-w-2xl flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      {quote.data ? (
        <span className="font-medium text-foreground">{`${wordsLabel(words)}约 ¥${yuanShort(quote.data.price_yuan)}`}</span>
      ) : quote.isLoading ? (
        <span aria-hidden className="skeleton inline-block h-4 w-24 rounded" />
      ) : null}
      {parts.map((part, index) => (
        <Fragment key={part}>
          {(index > 0 || quote.data || quote.isLoading) && <span aria-hidden className="text-muted-foreground/50">·</span>}
          <span>{part}</span>
        </Fragment>
      ))}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ml-1 inline-flex items-center gap-0.5 font-medium text-foreground underline-offset-4 hover:underline"
      >
        价格明细
        <span aria-hidden>›</span>
      </button>
      <PriceDetails open={open} onOpenChange={setOpen} quote={quote.data} />
    </div>
  );
}

// ── 页面 ─────────────────────────────────────────────────────────────────────

export function HomePage() {
  const { data } = useQuery({
    queryKey: ["catalog"],
    queryFn: () => api.get<Catalog>("/catalog"),
    staleTime: 5 * 60 * 1000,
  });
  const products = data?.products ?? [];
  const categories = data?.categories ?? [];
  const { signedIn } = useSession();
  // 没登录的人点“开始写”先去注册（注册完回到「我的论文」）；新建那一类直接打开新建
  const start = useStartHref();
  const projects = useStartHref("/projects");

  /** 这一组功能里有开放的就给"立即使用"，都没开就老实写"即将上线" */
  function action(ids: string[], dark?: boolean) {
    const live = products.find((item) => ids.includes(item.id) && item.status !== "planned");
    if (live) {
      return (
        <More to={productEntry(live)} light={dark}>
          立即使用
        </More>
      );
    }
    if (!products.length) return null;
    return <span className={cn("text-sm", dark ? "text-neutral-400" : "text-muted-foreground")}>即将上线⁴</span>;
  }

  return (
    <div>
      {/* 首屏：（登录了的）继续条 + 居中大标题 + 实心主按钮 + 三个可信点 + 价格一行 + 一篇论文的示意，背后两团柔和的渐变。
          首屏原来那段路线图（“…也在往这里搬”）去掉了：没上线的功能照旧留在导航和下面各块里，标“即将上线”，首屏只说现在能做的 */}
      {/* 不加 overflow-hidden：背景本身不出界；以前裁剪会把下面示意卡片的投影齐齐切掉，在首屏底边留一条硬线（10-15 用户：“这个地方过渡的也不好”） */}
      <section className="relative isolate pb-14 pt-10 sm:pt-20">
        {/* 首屏背后的动态背景（从卡片背后升起的地平线光弧，见 ParticleField） */}
        <ParticleField center={[0.5, 0.3]} quiet={[0.3, 0.2]} anchor="[data-hero-card]" />
        <Container className="text-center">
          {signedIn && <ContinueBar />}
          {/* 2026-12-06 用户定：首页回到纯介绍（不放写论文的开始框），按钮“开始写论文”去写论文页 /projects/new */}
          <>
            <Reveal variant="fade">
              <p className="text-sm font-medium text-muted-foreground">
                {BRAND_NAME} · {BRAND_TAGLINE}
              </p>
            </Reveal>
            <Reveal delay={80}>
              {/* 手机上 40px 两行正好各一句；以前 48px 每句折成两行，首屏四行大字把按钮挤出了屏幕 */}
              <h1 className="mx-auto mt-4 max-w-3xl text-display-lg font-semibold leading-[1.12] tracking-tight sm:text-7xl sm:leading-[1.08]">
                从任务书到答辩，
                <br />
                一步步陪你写完。
              </h1>
            </Reveal>
            <Reveal delay={180}>
              <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground sm:mt-6 sm:text-xl">
                开题报告、初稿、按导师意见修改、答辩稿和 PPT，在一个地方接着做。
              </p>
            </Reveal>
            <Reveal delay={240}>
              <div className="mt-8 flex flex-col items-center gap-4 sm:flex-row sm:justify-center sm:gap-6">
                <Link to={start} className={cn(buttonVariants({ size: "lg" }), "press h-12 w-full rounded-full px-9 text-base sm:w-auto")}>
                  <StartText />
                </Link>
                <a href="#how" className="inline-flex items-center gap-0.5 text-base text-link hover:underline underline-offset-4">
                  看看怎么用
                  <span aria-hidden className="text-[1.15em] leading-none">
                    ›
                  </span>
                </a>
              </div>
            </Reveal>
            <Reveal delay={300}>
              <TrustPoints />
              <PriceLine />
            </Reveal>
          </>
          <Reveal delay={420} variant="scale" className="mt-14 sm:mt-16">
            <UnitMock />
          </Reveal>
        </Container>
      </section>

      {/* 概念：把这些装进同一篇论文 */}
      <section className="bg-background py-20 sm:py-24">
        <Container className="text-center">
          <Reveal>
            <p className="text-sm font-medium text-muted-foreground">为什么放在一起</p>
            <h2 className="text-balance mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">把这些，装进同一个地方。</h2>
            <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">题目、文献、格式，前后一致。</p>
          </Reveal>
          <Reveal delay={150} variant="none" className="mt-12">
            <FlowArt />
          </Reveal>
        </Container>
      </section>

      {/* 卖点：不是一键出一篇初稿，是陪完一个学期 */}
      <section className="bg-secondary py-20 sm:py-24">
        <Container className="text-center">
          <Reveal>
            <p className="text-sm font-medium text-muted-foreground">从开题陪到答辩</p>
            <h2 className="text-balance mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">半年的事，陪到答辩。</h2>
            <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">每一步接着上一步做。</p>
          </Reveal>
          <Reveal delay={120} variant="none" className="mx-auto mt-12 max-w-4xl">
            <ol className="relative grid gap-4 sm:grid-cols-5">
              <span aria-hidden className="absolute left-[10%] right-[10%] top-3 hidden h-px bg-border sm:block" />
              {CYCLE.map((step, index) => (
                <li key={step.name} className="a-rise relative flex flex-col items-center text-center" style={delay(index * 140)}>
                  <span className="relative z-10 size-6 rounded-full border-4 border-secondary bg-primary" />
                  <span className="mt-3 text-xs font-medium text-muted-foreground">{step.month}</span>
                  <span className="mt-1 font-medium">{step.name}</span>
                  <span className="mt-1 text-xs leading-relaxed text-muted-foreground">{step.note}</span>
                </li>
              ))}
            </ol>
          </Reveal>
        </Container>
      </section>

      <LiteratureSection />

      <StageScroller />

      {/* 两列大卡片 */}
      <section className="bg-background py-6">
        <Container className="grid gap-4 md:grid-cols-2">
          <Tile
            icon={BookMarked}
            tone="blue"
            eyebrow="这篇论文的设定"
            title="它记得你这篇论文。"
            body="定下的每一项，后面每一步都用它。"
            action={<More to={start}>新建论文</More>}
          >
            <MemoryCard />
          </Tile>
          <Tile
            dark
            icon={SwatchBook}
            tone="orange"
            eyebrow="格式"
            title="按你学校的样子来。²"
            body="封面声明页原样保留，其余按学校参数排。"
            action={
              <More to={projects} light>
                选学校模板
              </More>
            }
          >
            <FormatCard />
          </Tile>
          <Tile
            icon={ScanSearch}
            tone="teal"
            eyebrow="检测与降重"
            title="交稿前要过的那几关。"
            body="查重复率，再降重、降 AI 率。"
            action={action(["similarity-check", "deduplicate"])}
          >
            <PolishCard />
          </Tile>
          <Tile
            icon={Sigma}
            tone="green"
            eyebrow="数据与实证"
            title="实证章节的数据从哪来。"
            body="问卷、统计、财报，每个数都有来源。"
            action={action(["questionnaire", "stats", "company-data"])}
          >
            <EvidenceCard />
          </Tile>
          <Tile
            dark
            icon={Presentation}
            tone="pink"
            eyebrow="答辩"
            title="讲得清，也放得出来。"
            body="陈述稿、提问准备、演示文稿一套。"
            action={action(["defense-speech", "ppt"], true)}
          >
            <DefenseCard />
          </Tile>
          <Tile
            icon={Wrench}
            tone="gray"
            eyebrow="单独也能用"
            title="只需要其中一步？单独用也行。"
            body="每一步都能单独用，每天有免费次数。*"
            action={<More to="/tools/topic">先从想题目开始</More>}
          >
            <ToolsCard products={products} />
          </Tile>
        </Container>
      </section>

      {/* 怎么开始 */}
      <section className="bg-background py-24">
        <Container>
          <Reveal className="text-center">
            <p className="text-sm font-medium text-muted-foreground">怎么开始</p>
            <h2 className="text-balance mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">三步，从零到全文。</h2>
          </Reveal>
          <Reveal variant="none" className="mx-auto mt-12 max-w-4xl">
            <StepsArt />
            <div className="grid gap-10 text-center md:mt-2 md:grid-cols-3 md:gap-6" role="list">
              {STEPS.map((step, index) => (
                <div key={step.title} role="listitem" className="a-rise px-2" style={delay(200 + index * 200)}>
                  <span className="text-4xl font-semibold text-border">0{index + 1}</span>
                  <h3 className="mt-2 text-xl font-semibold">{step.title}</h3>
                  <p className="mx-auto mt-2 max-w-xs leading-relaxed text-muted-foreground">{step.body}</p>
                </div>
              ))}
            </div>
          </Reveal>
        </Container>
      </section>

      <Ribbon products={products} categories={categories} />

      {/* 收尾 */}
      <section className="border-t bg-secondary py-24 text-center">
        <Container>
          <Reveal>
            <h2 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">从新建一篇论文开始。</h2>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <Link to={start} className={buttonVariants({ size: "lg" })}>
                <StartText />
              </Link>
              <Link to="/support" className={buttonVariants({ variant: "outline", size: "lg" })}>
                先问问客服
              </Link>
            </div>
          </Reveal>
        </Container>
      </section>
    </div>
  );
}
