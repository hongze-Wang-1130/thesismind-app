import { useId } from "react";

import { cn } from "@/lib/utils";

/** 加载插画：每类长任务一枚小线条画（2026-10-13，用户要的“加载图”）。
 *
 *  等一两分钟的时候，一枚安静的小动画说明“现在在做的是哪件事”——找文献是放大镜在书页上找、写全文是笔一行行写、
 *  答辩 PPT 是幻灯片一页页翻。单色（currentColor，跟着文字色，深浅主题自动对），64 / 80 / 96 像素，一轮 3.6–4.2 秒；
 *  只动 transform / opacity；关掉动效时停在代表帧（样式与节奏的说明在 index.css「加载插画」一节）。
 *  纯装饰，对读屏隐藏：在做什么由旁边的文字说。
 *  data-layer 是每个部件的名字（book、lens、pen、line-1……）：导出成 Figma 用的 SVG 时就是图层名，测试也按它找。 */

export type LoadingArtKind =
  | "references"
  | "topic"
  | "outline"
  | "draft"
  | "form"
  | "slides"
  | "chart"
  | "rewrite"
  | "survey"
  | "scan"
  | "payment";

/** 每枚插画用在哪（样张页和设计说明照这个列） */
export const LOADING_ART_USES: Record<LoadingArtKind, string> = {
  references: "找文献、检索参考文献",
  topic: "出题、换一批题目",
  outline: "列大纲",
  draft: "写全文、答辩稿",
  form: "任务书、开题报告",
  slides: "答辩 PPT",
  chart: "出图（统计图、框架图、E-R 图、设计图）",
  rewrite: "修改、降重改写",
  survey: "出问卷",
  scan: "识别格式模板、学校表单",
  payment: "等付款",
};

const SIZE = { 40: 1.5, 48: 1.5, 64: 1.75, 80: 2, 96: 2.25 } as const;

/** 光学居中：每枚插画在 64×64 画布里的实际外框中心（Playwright 量的 getBBox）挪回 (32, 32)。2026-10-14 用户看线上出题等待卡说
 *  "插画布局很奇怪"：出题那枚右上角的小星星把重心拉到 (34.8, 27.8)，大纲偏左下、出图偏右上，放在同一个位置时有的像没对齐。 */
const OFFSET: Partial<Record<LoadingArtKind, readonly [number, number]>> = {
  topic: [-2.8, 4.2],
  outline: [1.5, -1.3],
  chart: [-2, 1],
  slides: [0, 1.2],
  survey: [1.5, 0],
};

export function LoadingArt({ kind, size = 80, className }: { kind: LoadingArtKind; size?: 40 | 48 | 64 | 80 | 96; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-slot="loading-art"
      data-kind={kind}
      className={cn("la", `la-${kind}`, className)}
      style={{ "--la-stroke": SIZE[size] } as React.CSSProperties}
    >
      {OFFSET[kind] ? <g transform={`translate(${OFFSET[kind]![0]} ${OFFSET[kind]![1]})`}>{ART[kind](id)}</g> : ART[kind](id)}
    </svg>
  );
}

const ART: Record<LoadingArtKind, (id: string) => React.ReactNode> = {
  // 找文献：一本摊开的书，放大镜在两页之间来回找（关掉动效时停在右页上）
  references: () => (
    <>
      <path data-layer="book" className="la-paper" d="M32 19C26.5 15.5 17 15 9 17V48C17 46 26.5 46.5 32 50C37.5 46.5 47 46 55 48V17C47 15 37.5 15.5 32 19Z" />
      <path data-layer="spine" d="M32 19V50" strokeOpacity={0.6} />
      <path data-layer="text-lines" d="M14 24H27M14 29.5H27M14 35H24M14 40.5H26M37 24H50M37 29.5H50M37 35H47M37 40.5H49" strokeOpacity={0.4} />
      <g transform="translate(42 31)">
        <g data-layer="lens" className="la-lens">
          <circle data-layer="lens-glass" r="6.5" />
          <path data-layer="lens-glint" d="M-3.4 -1.6A3.8 3.8 0 0 1 -1.2 -3.6" strokeOpacity={0.5} />
          <path data-layer="lens-handle" className="la-thick" d="M4.8 4.8L9.5 9.5" />
        </g>
      </g>
    </>
  ),
  // 出题：三张候选卡一张张浮上来，挑中中间那张（圆点填上），右上一颗小星闪一下
  topic: () => (
    <>
      {[12, 27, 42].map((y, index) => (
        <g key={y} data-layer={`card-${index + 1}`} className={`la-in-${index} la-rise`}>
          <rect data-layer={`card-${index + 1}-frame`} className="la-paper" x="8" y={y} width="41" height="11" rx="3" />
          <circle data-layer={`card-${index + 1}-radio`} cx="14" cy={y + 5.5} r="2" />
          <path data-layer={`card-${index + 1}-title`} d={`M20 ${y + 5.5}H${[42, 37, 43][index]}`} strokeOpacity={0.5} />
        </g>
      ))}
      <circle data-layer="picked" className="la-in-3 la-pop" cx="14" cy="32.5" r="1.1" fill="currentColor" />
      <path data-layer="spark" className="la-spark" d="M56 2.5L57.4 6.6L61.5 8L57.4 9.4L56 13.5L54.6 9.4L50.5 8L54.6 6.6Z" fill="currentColor" stroke="none" />
    </>
  ),
  // 列大纲：一级、二级标题一行行长出来（关掉动效时整份大纲列着）
  outline: () => (
    <>
      {OUTLINE_ROWS.map(([y, level, end], index) => (
        <g key={y} data-layer={`row-${index + 1}`}>
          {level === 1 ? (
            <rect data-layer={`row-${index + 1}-marker`} className={`la-in-${index} la-pop`} x="9" y={y - 2} width="4" height="4" rx="1" fill="currentColor" stroke="none" />
          ) : (
            <circle data-layer={`row-${index + 1}-marker`} className={`la-in-${index} la-pop`} cx="20" cy={y} r="1.5" fill="currentColor" fillOpacity={0.55} stroke="none" />
          )}
          <path
            data-layer={`row-${index + 1}-line`}
            className={cn(`la-in-${index} la-grow-x`, level === 1 && "la-thick")}
            d={level === 1 ? `M17 ${y}H${end}` : `M25 ${y}H${end}`}
            strokeOpacity={level === 1 ? 1 : 0.55}
          />
        </g>
      ))}
    </>
  ),
  // 写全文：纸上一行行写出来，笔跟着走（关掉动效时四行写完、笔停在最后一行末尾）
  draft: () => (
    <>
      <rect data-layer="paper" className="la-paper" x="12" y="8" width="40" height="48" rx="3" />
      <path data-layer="heading" className="la-thick" d="M18 16H34" />
      {DRAFT_LINES.map(([y, end], index) => (
        <path key={y} data-layer={`line-${index + 1}`} className={`la-in-${index} la-grow-x`} d={`M18 ${y}H${end}`} strokeOpacity={0.6} />
      ))}
      <g transform="translate(36 45)">
        <g data-layer="pen" className="la-pen">
          <path data-layer="pen-body" className="la-paper" d="M0 0L2 -4.5L14 -16.5L16.5 -14L4.5 -2Z" />
          <path data-layer="pen-tip" d="M2 -4.5L4.5 -2" />
        </g>
      </g>
    </>
  ),
  // 任务书 / 开题：表格一格格填上（表头先出来）
  form: () => (
    <>
      <rect data-layer="sheet" className="la-paper" x="9" y="10" width="46" height="44" rx="3" />
      <path data-layer="grid" d="M9 21H55M9 32H55M9 43H55M22 21V54" strokeOpacity={0.45} />
      <path data-layer="title" className="la-in-0 la-grow-xc la-thick" d="M24 15.5H40" />
      <path data-layer="labels" d="M12.5 26.5H18.5M12.5 37.5H18.5M12.5 48.5H17" strokeOpacity={0.5} />
      <path data-layer="cell-1" className="la-in-1 la-grow-x" d="M25.5 26.5H47" />
      <path data-layer="cell-2" className="la-in-2 la-grow-x" d="M25.5 37.5H43" />
      <path data-layer="cell-3" className="la-in-3 la-grow-x" d="M25.5 48.5H50" />
    </>
  ),
  // 答辩 PPT：三页叠着，最前面那页翻过封面、要点、图表三页（关掉动效时停在要点页）
  slides: () => (
    <>
      <rect data-layer="slide-back" className="la-paper" x="18" y="8" width="38" height="26" rx="3" strokeOpacity={0.35} />
      <rect data-layer="slide-middle" className="la-paper" x="13" y="13" width="38" height="26" rx="3" strokeOpacity={0.6} />
      <rect data-layer="slide-front" className="la-paper" x="8" y="18" width="38" height="26" rx="3" />
      <g data-layer="page-cover" className="la-page-a">
        <path className="la-thick" d="M14 28H36" />
        <path d="M14 34H26" strokeOpacity={0.5} />
      </g>
      <g data-layer="page-bullets" className="la-page-b">
        <circle cx="14.5" cy="26" r="1.1" fill="currentColor" stroke="none" />
        <circle cx="14.5" cy="31" r="1.1" fill="currentColor" stroke="none" />
        <circle cx="14.5" cy="36" r="1.1" fill="currentColor" stroke="none" />
        <path d="M18 26H38M18 31H34M18 36H36" strokeOpacity={0.7} />
      </g>
      <g data-layer="page-chart" className="la-page-c">
        <path d="M13 39H41" strokeOpacity={0.5} />
        <path className="la-thick" d="M17 39V31M23 39V27M29 39V33M35 39V24" />
      </g>
      <circle data-layer="dot-1" className="la-dot-a" cx="21" cy="52" r="1.6" fill="currentColor" stroke="none" />
      <circle data-layer="dot-2" className="la-dot-b" cx="27" cy="52" r="1.6" fill="currentColor" stroke="none" />
      <circle data-layer="dot-3" className="la-dot-c" cx="33" cy="52" r="1.6" fill="currentColor" stroke="none" />
    </>
  ),
  // 出图：柱子一根根长起来，趋势线描出来，数据点弹出来
  chart: () => (
    <>
      <path data-layer="axes" d="M11 9V53H57" />
      {CHART_BARS.map(([x, top], index) => (
        <rect key={x} data-layer={`bar-${index + 1}`} className={`la-in-${index} la-grow-y`} x={x} y={top} width="7" height={53 - top} rx="1.5" fill="currentColor" fillOpacity={0.14} />
      ))}
      <path data-layer="trend" className="la-in-4 la-grow-x" d="M19.5 30L29.5 23L39.5 33L49.5 18" />
      {[[19.5, 30], [29.5, 23], [39.5, 33], [49.5, 18]].map(([cx, cy], index) => (
        <circle key={cx} data-layer={`point-${index + 1}`} className="la-in-5 la-pop la-paper" cx={cx} cy={cy} r="2" />
      ))}
    </>
  ),
  // 改写：一道浅色高亮带一行行扫下去，扫过的那行换成新写的（关掉动效时停在第三行，前两行已换）
  rewrite: () => (
    <>
      {REWRITE_LINES.map(([y, oldEnd], index) => (
        <path key={y} data-layer={`old-line-${index + 1}`} d={`M10 ${y}H${oldEnd}`} strokeOpacity={0.25} />
      ))}
      <g transform="translate(0 32)">
        <rect data-layer="band" className="la-band" x="6" y="-4.5" width="52" height="9" rx="4.5" fill="currentColor" fillOpacity={0.08} stroke="none" />
      </g>
      {REWRITE_LINES.map(([y, , newEnd], index) => (
        <path key={y} data-layer={`new-line-${index + 1}`} className={cn(`la-in-${index} la-grow-x`, index >= 2 && "la-rw-later")} d={`M10 ${y}H${newEnd}`} />
      ))}
    </>
  ),
  // 问卷：三道题的方框一个个打上勾
  survey: () => (
    <>
      {[17, 32, 47].map((y, index) => (
        <g key={y} data-layer={`question-${index + 1}`}>
          <rect data-layer={`box-${index + 1}`} className="la-paper" x="9" y={y - 5.5} width="11" height="11" rx="3" />
          <path data-layer={`check-${index + 1}`} className={`la-in-${index} la-pop la-thick`} d={`M11.8 ${y}L14 ${y + 2.4}L17.4 ${y - 2.6}`} />
          <path data-layer={`answer-${index + 1}`} d={`M26 ${y}H${[52, 46, 50][index]}`} strokeOpacity={0.45} />
        </g>
      ))}
    </>
  ),
  // 识别模板 / 学校表单：一道扫描光从上往下扫过文档，扫到的标题、段落被框出来
  scan: (id) => (
    <>
      <defs>
        <linearGradient id={`la-glow-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      <path data-layer="document" className="la-paper" d="M15 7H39L49 17V57H15Z" />
      <path data-layer="fold" d="M39 7V17H49" strokeOpacity={0.6} />
      <path data-layer="heading" className="la-thick" d="M20 16H33" />
      <path data-layer="paragraphs" d="M20 25H44M20 31H44M20 37H38M20 45H44M20 51H34" strokeOpacity={0.45} />
      <path data-layer="frame-heading" className="la-in-1 la-pop" d="M18 15V12H21M33 12H36V15M36 17V20H33M21 20H18V17" style={{ ["--la-from" as string]: "scale(1.15)" }} />
      <path data-layer="frame-paragraph" className="la-in-3 la-pop" d="M18 25V22H21M44 22H47V25M47 37V40H44M21 40H18V37" style={{ ["--la-from" as string]: "scale(1.08)" }} />
      <g transform="translate(0 32)">
        <g data-layer="beam" className="la-beam">
          <rect data-layer="beam-glow" x="11" y="-9" width="42" height="8" fill={`url(#la-glow-${id})`} stroke="none" />
          <path data-layer="beam-line" d="M11 -1H53" />
        </g>
      </g>
    </>
  ),
  // 等付款：二维码 + 小表，指针一圈圈走（关掉动效时指在两点钟）
  payment: () => (
    <>
      <rect data-layer="qr-frame" x="8" y="8" width="38" height="38" rx="5" strokeOpacity={0.4} />
      {[[12, 12], [33, 12], [12, 33]].map(([x, y], index) => (
        <g key={`${x}-${y}`} data-layer={`finder-${index + 1}`}>
          <rect x={x} y={y} width="9" height="9" rx="2" />
          <rect x={x + 2.75} y={y + 2.75} width="3.5" height="3.5" rx="0.8" fill="currentColor" stroke="none" />
        </g>
      ))}
      <g data-layer="modules" fill="currentColor" stroke="none" fillOpacity={0.8}>
        {QR_MODULES.map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="3.2" height="3.2" rx="0.6" />
        ))}
      </g>
      <circle data-layer="clock" className="la-paper" cx="46" cy="46" r="10.5" />
      <path data-layer="ticks" d="M46 37.5V39M54.5 46H53M46 54.5V53M37.5 46H39" strokeOpacity={0.5} />
      <g transform="rotate(60 46 46)">
        <g data-layer="hand" className="la-hand">
          <circle cx="46" cy="46" r="7" stroke="none" />
          <path className="la-thick" d="M46 46V39.5" />
        </g>
      </g>
      <circle data-layer="pivot" cx="46" cy="46" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
};

/** [y, 级别, 行尾 x] */
const OUTLINE_ROWS: Array<[number, 1 | 2, number]> = [
  [12, 1, 44],
  [20.5, 2, 50],
  [29, 2, 42],
  [38, 1, 40],
  [46.5, 2, 52],
  [55, 2, 46],
];
/** [y, 行尾 x] */
const DRAFT_LINES: Array<[number, number]> = [
  [24, 46],
  [31, 46],
  [38, 44],
  [45, 36],
];
/** [x, 柱顶 y] */
const CHART_BARS: Array<[number, number]> = [
  [16, 36],
  [26, 29],
  [36, 39],
  [46, 24],
];
/** [y, 旧的行尾, 新的行尾] */
const REWRITE_LINES: Array<[number, number, number]> = [
  [14, 54, 48],
  [23, 50, 54],
  [32, 52, 44],
  [41, 46, 52],
  [50, 40, 36],
];
const QR_MODULES: Array<[number, number]> = [
  [25, 12.5],
  [29, 17],
  [25, 21],
  [12.5, 25],
  [17, 29],
  [21, 25],
  [25, 25],
  [29, 29],
  [33, 25],
  [37.5, 23],
  [25, 33],
  [29, 37.5],
];
