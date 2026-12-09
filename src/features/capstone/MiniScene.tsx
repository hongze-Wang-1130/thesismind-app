import { useId } from "react";

import { cn } from "@/lib/utils";

/** 「毕业设计」首页门类卡上的小画面：每个门类一个、同样用心、循环在动（用户 10-20：“各种专业平等”“多用一些动效”）。
 *
 *  按后端给的 scene 名画（backend/capstone_home.py 的 CATEGORIES；不按 id、不写技术名），认不出的画通用画面：
 *  - software  程序与系统：管理后台柱子长高、表格行出现，旁边手机里列表在滚；
 *  - vision    图像识别：扫描线扫过画面，识别框和标签依次弹出；
 *  - circuit   电子与单片机：电路板上走线一段段点亮，指示灯闪；
 *  - ladder    PLC：梯形图三条梯级，触点依次接通、线圈得电；
 *  - curve     数学建模：几条迭代曲线一条比一条平，最后收敛，小点阻尼振荡停到目标线上；
 *  - gear      机械：两只齿轮啮合转动，旁边阶梯轴的轮廓逐笔画出；
 *  - blueprint 土木施工图：图框里墙线逐笔画出，轴号、尺寸标注、图签依次弹出；
 *  - elevation 建筑与规划：几栋楼从地面长起来，窗户一格格亮；
 *  - garden    园林景观：平面图上园路、水面，树一棵棵长出来，水面起涟漪；
 *  - room      室内设计：户型平面里地毯、沙发、茶几、床、绿植依次摆进来，灯光一圈圈；
 *  - product   产品设计：转台上的产品换配色，一道高光扫过；
 *  - poster    平面与视觉：海报版式的色块、标题、图片、文字依次拼进来；
 *  - garment   服装设计：衣片从两边拼进来，软尺量过去，面料换花色；
 *  - film      动画影视：胶片一帧帧往前走，帧里的小球在跳，录制灯在闪；
 *  - canvas    美术与表演：画布上一笔笔刷出风景，旁边音符往上飘；
 *  - chat      其他：一问一答的对话气泡依次冒出来。
 *
 *  规矩（index.css「毕业设计首页」一节）：只动 transform / opacity；“逐笔画出”用从起点等比放大（不动 stroke-dashoffset）；
 *  示意色只用颜色变量（--cap-accent 由卡片给，线条和底色是正文色的透明度）；卡片不在视野里时暂停；系统关了动效时全部静止、
 *  停在画完的那一帧；整块对读屏隐藏。 */

/** 一个画面里 clipPath 的 id 前缀（同一个画面在卡片和抽屉里各画一次，id 不能撞） */
type Scene = { uid: string };

type Vars = React.CSSProperties & Record<`--${string}`, string | number>;

/** 动画延迟（毫秒） */
const d = (ms: number, extra: Vars = {}): Vars => ({ "--d": `${ms}ms`, ...extra });
/** 从 (x, y) 这一点往外长（逐笔画线、从地面长高） */
const from = (x: number, y: number, ms = 0): Vars => ({ transformOrigin: `${x}px ${y}px`, "--d": `${ms}ms` });

/** 逐笔画的一串线段：[x1, y1, x2, y2]，一段接一段 */
function Strokes({ lines, className = "ln", step = 160, start = 0, anim = "k-draw" }: {
  lines: [number, number, number, number][];
  className?: string;
  step?: number;
  start?: number;
  anim?: string;
}) {
  return (
    <>
      {lines.map(([x1, y1, x2, y2], index) => (
        <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} className={cn(className, anim)} style={from(x1, y1, start + index * step)} />
      ))}
    </>
  );
}

/** 齿轮外形：n 个齿，外圆 r、齿根 r - depth */
function gearPath(cx: number, cy: number, r: number, teeth: number, depth = 5): string {
  const points: string[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let index = 0; index < teeth; index += 1) {
    const a = index * step;
    const corners: [number, number][] = [[a, r - depth], [a + step * 0.12, r], [a + step * 0.45, r], [a + step * 0.57, r - depth]];
    for (const [angle, radius] of corners) points.push(`${(cx + Math.cos(angle) * radius).toFixed(1)},${(cy + Math.sin(angle) * radius).toFixed(1)}`);
  }
  return `M${points.join("L")}Z`;
}

function Software({ uid }: Scene) {
  return (
    <>
      <rect x="22" y="20" width="150" height="106" rx="8" className="card" />
      <line x1="22" y1="32" x2="172" y2="32" className="ln-soft" />
      {[30, 36, 42].map((x) => <circle key={x} cx={x} cy="26" r="1.8" className="fl" />)}
      <rect x="22" y="32" width="30" height="94" className="fl-faint" />
      {[42, 52, 62, 72].map((y, index) => <line key={y} x1="29" y1={y} x2={index === 1 ? 46 : 43} y2={y} className="ln-soft thick" />)}
      <rect x="25" y="47" width="24" height="10" rx="3" className="fl-ac-soft" />
      {[18, 30, 24, 38, 28, 46].map((height, index) => (
        <rect key={index} x={60 + index * 10} y={116 - height} width="7" height={height} rx="1.5" className="fl-ac k-grow-y" style={d(index * 110)} />
      ))}
      {[48, 60, 72, 84].map((y, index) => (
        <g key={y} className="k-fade" style={d(index * 380)}>
          <circle cx="128" cy={y} r="2.6" className="fl-ac-soft" />
          <line x1="134" y1={y} x2={[164, 156, 160, 150][index]} y2={y} className="ln-soft thick" />
        </g>
      ))}
      <rect x="180" y="40" width="44" height="88" rx="9" className="card bezel" />
      <clipPath id={`${uid}-phone`}><rect x="184" y="50" width="36" height="66" rx="3" /></clipPath>
      <g clipPath={`url(#${uid}-phone)`}>
        <g className="k-feed">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
            <g key={index}>
              <rect x="186" y={52 + index * 16} width="32" height="12" rx="3" className="fl-faint" />
              <rect x="188" y={54 + index * 16} width="8" height="8" rx="2" className="fl-ac" style={{ opacity: [0.9, 0.5, 0.7, 0.4][index % 4] }} />
              <line x1="199" y1={58 + index * 16} x2={213 - (index % 3) * 3} y2={58 + index * 16} className="ln-soft" />
            </g>
          ))}
        </g>
      </g>
      <rect x="194" y="44" width="16" height="3" rx="1.5" className="fl-bezel" />
    </>
  );
}

function Vision() {
  return (
    <>
      <rect x="30" y="18" width="180" height="104" rx="9" className="fl-faint" />
      <path d="M30 98 L80 72 L112 88 L150 60 L210 92 L210 113 Q210 122 201 122 L39 122 Q30 122 30 113Z" className="fl-soft" />
      <circle cx="84" cy="56" r="7" className="fl-ink" />
      <rect x="76" y="64" width="16" height="30" rx="6" className="fl-ink" />
      <rect x="128" y="80" width="50" height="22" rx="6" className="fl-ink" />
      <circle cx="138" cy="104" r="5" className="fl-ink" />
      <circle cx="168" cy="104" r="5" className="fl-ink" />
      <g className="k-pop" style={d(500)}>
        <rect x="70" y="44" width="28" height="54" rx="3" className="ac box" />
        <rect x="70" y="35" width="24" height="8" rx="2" className="fl-ac" />
      </g>
      <g className="k-pop" style={d(1100)}>
        <rect x="122" y="74" width="62" height="38" rx="3" className="ac box" />
        <rect x="122" y="65" width="30" height="8" rx="2" className="fl-ac" />
      </g>
      <line x1="30" y1="20" x2="210" y2="20" className="ac scanline k-scan" style={{ "--dist": "100px" } as Vars} />
    </>
  );
}

function Circuit() {
  const traces: [number, number, number, number][][] = [
    [[98, 56, 66, 56], [66, 56, 66, 96], [66, 96, 46, 96]],
    [[98, 70, 74, 70], [74, 70, 74, 38], [74, 38, 46, 38]],
    [[142, 58, 178, 58], [178, 58, 178, 40], [178, 40, 196, 40]],
    [[142, 84, 188, 84], [188, 84, 188, 104]],
  ];
  return (
    <>
      <rect x="26" y="18" width="188" height="104" rx="10" className="fl-faint board" />
      {traces.flat().map(([x1, y1, x2, y2], index) => <line key={`b${index}`} x1={x1} y1={y1} x2={x2} y2={y2} className="ln-soft thick" />)}
      {traces.map((trace, index) => (
        <Strokes key={index} lines={trace} className="ac thick" step={240} start={index * 700} anim="k-draw short" />
      ))}
      <rect x="98" y="46" width="44" height="48" rx="4" className="fl-chip" />
      {[54, 62, 70, 78, 86].map((y) => (
        <g key={y}>
          <line x1="92" y1={y} x2="98" y2={y} className="ln" />
          <line x1="142" y1={y} x2="148" y2={y} className="ln" />
        </g>
      ))}
      <rect x="34" y="90" width="12" height="12" rx="2" className="card" />
      <rect x="34" y="32" width="12" height="12" rx="2" className="card" />
      <rect x="182" y="104" width="12" height="9" rx="2" className="card" />
      <circle cx="200" cy="40" r="6" className="fl-ac k-blink" />
      <circle cx="200" cy="40" r="10" className="fl-ac-soft k-ring" />
    </>
  );
}

function Ladder() {
  const rungs = [40, 70, 100];
  return (
    <>
      <line x1="34" y1="22" x2="34" y2="118" className="ln thick" />
      <line x1="206" y1="22" x2="206" y2="118" className="ln thick" />
      {rungs.map((y, index) => {
        const delay = index * 1400;
        return (
          <g key={y}>
            <path d={`M34 ${y}H70M80 ${y}H112M122 ${y}H158M178 ${y}H206`} className="ln" />
            {[70, 80, 112, 122].map((x) => <line key={x} x1={x} y1={y - 8} x2={x} y2={y + 8} className="ln thick" />)}
            {index === 1 && <line x1="112" y1={y + 8} x2="122" y2={y - 8} className="ln" />}
            <circle cx="168" cy={y} r="9" className="ln" />
            <g className="k-onoff" style={d(delay)}>
              <path d={`M34 ${y}H70M80 ${y}H112M122 ${y}H158M178 ${y}H206`} className="ac thick" />
              <rect x="70" y={y - 3} width="10" height="6" rx="1.5" className="fl-ac" />
              <rect x="112" y={y - 3} width="10" height="6" rx="1.5" className="fl-ac" />
            </g>
            <circle cx="168" cy={y} r="6.5" className="fl-ac k-onoff" style={d(delay + 200)} />
          </g>
        );
      })}
    </>
  );
}

function Curve() {
  const iterations = [
    "M38 100 C58 30, 76 120, 96 44 S 136 104, 156 46 S 190 82, 212 58",
    "M38 96 C62 46, 80 96, 104 54 S 142 80, 166 56 S 196 66, 212 60",
    "M38 92 C66 62, 92 70, 118 60 S 170 62, 212 60",
  ];
  return (
    <>
      <line x1="34" y1="114" x2="214" y2="114" className="ln" />
      <line x1="34" y1="20" x2="34" y2="114" className="ln" />
      {[64, 94, 124, 154, 184].map((x) => <line key={x} x1={x} y1="114" x2={x} y2="118" className="ln-soft" />)}
      <line x1="34" y1="60" x2="214" y2="60" className="ln-soft dashed" />
      {iterations.map((path, index) => (
        <path key={index} d={path} className="ln k-iter" style={d(index * 900)} />
      ))}
      <path d="M38 88 C70 66, 96 62, 124 60 S 180 60, 212 60" className="ac thick k-final" />
      <g className="k-damp">
        <circle cx="198" cy="60" r="4.5" className="fl-ac" />
      </g>
    </>
  );
}

function Gear() {
  return (
    <>
      <g className="k-spin" style={{ transformOrigin: "70px 76px" } as Vars}>
        <path d={gearPath(70, 76, 32, 12)} className="card ln" />
        <circle cx="70" cy="76" r="9" className="fl-soft" />
        <circle cx="70" cy="76" r="3.5" className="fl-ink" />
      </g>
      <g className="k-spin-rev" style={{ transformOrigin: "115px 76px" } as Vars}>
        <path d={gearPath(115, 76, 18, 7, 4.5)} className="fl-ac ac-stroke" />
        <circle cx="115" cy="76" r="4" className="fl-card" />
      </g>
      <line x1="144" y1="76" x2="222" y2="76" className="ln-soft dashed" />
      <Strokes
        step={190}
        className="ln thick"
        lines={[
          [150, 64, 166, 64], [166, 64, 166, 56], [166, 56, 198, 56], [198, 56, 198, 64], [198, 64, 214, 64], [214, 64, 214, 88],
          [214, 88, 198, 88], [198, 88, 198, 96], [198, 96, 166, 96], [166, 96, 166, 88], [166, 88, 150, 88], [150, 88, 150, 64],
        ]}
      />
      <g className="k-pop" style={d(2500)}>
        <line x1="150" y1="110" x2="214" y2="110" className="ac" />
        <line x1="150" y1="105" x2="150" y2="115" className="ac" />
        <line x1="214" y1="105" x2="214" y2="115" className="ac" />
        <rect x="172" y="104" width="20" height="8" rx="2" className="fl-ac" />
      </g>
    </>
  );
}

function Blueprint() {
  return (
    <>
      <rect x="22" y="14" width="196" height="112" rx="3" className="card" />
      <rect x="26" y="18" width="188" height="104" className="ln-soft" />
      {[52, 108, 164].map((x, index) => (
        <g key={x} className="k-pop" style={d(200 + index * 140)}>
          <line x1={x} y1="30" x2={x} y2="36" className="ln-soft" />
          <circle cx={x} cy="25" r="5" className="fl-card ln" />
        </g>
      ))}
      <Strokes
        step={170}
        start={500}
        className="ln wall"
        lines={[[52, 40, 164, 40], [164, 40, 164, 104], [164, 104, 52, 104], [52, 104, 52, 40], [108, 40, 108, 76], [52, 76, 134, 76]]}
      />
      <g className="k-pop" style={d(1700)}>
        <line x1="52" y1="112" x2="108" y2="112" className="ac" />
        <rect x="72" y="108" width="16" height="7" rx="2" className="fl-ac" />
      </g>
      <g className="k-pop" style={d(1950)}>
        <line x1="172" y1="40" x2="172" y2="76" className="ac" />
        <rect x="168" y="52" width="8" height="12" rx="2" className="fl-ac" />
      </g>
      <g className="k-pop" style={d(2250)}>
        <rect x="178" y="100" width="36" height="22" className="fl-card ln" />
        <line x1="178" y1="107" x2="214" y2="107" className="ln-soft" />
        <line x1="184" y1="114" x2="206" y2="114" className="ln-soft thick" />
      </g>
    </>
  );
}

function Elevation() {
  const blocks = [
    { x: 34, w: 36, h: 52 }, { x: 78, w: 46, h: 82 }, { x: 132, w: 32, h: 40 }, { x: 172, w: 36, h: 64 },
  ];
  return (
    <>
      <circle cx="196" cy="30" r="9" className="fl-ac k-sun" />
      {blocks.map((block, index) => (
        <g key={block.x} className="k-rise" style={from(block.x, 112, index * 220)}>
          <rect x={block.x} y={112 - block.h} width={block.w} height={block.h} rx="2" className="card ln" />
          {Array.from({ length: Math.floor((block.h - 10) / 12) }, (_, row) =>
            Array.from({ length: Math.floor((block.w - 6) / 10) }, (_, col) => (
              <rect
                key={`${row}-${col}`}
                x={block.x + 5 + col * 10}
                y={112 - block.h + 7 + row * 12}
                width="5"
                height="6"
                rx="1"
                className={(row + col + index) % 3 === 0 ? "fl-ac k-window" : "fl-soft"}
                style={d(900 + ((row * 3 + col) % 5) * 260)}
              />
            )),
          )}
        </g>
      ))}
      <line x1="22" y1="112" x2="218" y2="112" className="ln thick" />
      {[26, 214].map((x) => <circle key={x} cx={x} cy="106" r="6" className="fl-tree" />)}
    </>
  );
}

function Garden() {
  const trees: [number, number, number][] = [
    [46, 36, 9], [70, 30, 7], [196, 40, 10], [176, 30, 7], [52, 104, 8], [96, 108, 6], [120, 34, 8], [202, 104, 7], [146, 112, 6],
  ];
  return (
    <>
      <rect x="24" y="16" width="192" height="108" rx="16" className="fl-lawn" />
      <path d="M24 92 C70 64, 112 112, 150 80 S 196 54, 216 66" className="path-road" />
      <ellipse cx="132" cy="56" rx="26" ry="13" className="fl-water" />
      {[0, 1].map((index) => (
        <ellipse key={index} cx="132" cy="56" rx="12" ry="6" className="water-ring k-ripple" style={d(index * 1300)} />
      ))}
      {trees.map(([x, y, r], index) => (
        <g key={index} className="k-pop" style={d(300 + index * 230)}>
          <circle cx={x} cy={y} r={r} className="fl-tree" />
          <circle cx={x - r * 0.3} cy={y - r * 0.3} r={r * 0.35} className="tree-hi" />
        </g>
      ))}
    </>
  );
}

function Room() {
  return (
    <>
      <rect x="36" y="18" width="168" height="104" rx="2" className="fl-floor" />
      <path d="M36 18H204V122H118M98 122H36V18" className="ln wall" />
      <path d="M98 122 A20 20 0 0 1 118 102" className="ln-soft" />
      <line x1="136" y1="18" x2="136" y2="70" className="ln wall" />
      <circle cx="58" cy="36" r="9" className="fl-ac-soft k-ripple-soft" />
      <g className="k-fly" style={d(200, { "--fx": "-18px", "--fy": "0px" })}>
        <rect x="50" y="52" width="72" height="44" rx="6" className="fl-ac-soft" />
      </g>
      <g className="k-fly" style={d(600, { "--fx": "0px", "--fy": "18px" })}>
        <rect x="54" y="98" width="62" height="16" rx="4" className="fl-ac" />
        <rect x="54" y="94" width="62" height="6" rx="3" className="fl-ac-deep" />
      </g>
      <g className="k-fly" style={d(950, { "--fx": "0px", "--fy": "-12px" })}>
        <rect x="70" y="64" width="30" height="18" rx="3" className="card ln" />
      </g>
      <g className="k-fly" style={d(1300, { "--fx": "18px", "--fy": "0px" })}>
        <rect x="146" y="26" width="48" height="36" rx="4" className="card ln" />
        <rect x="150" y="29" width="18" height="9" rx="2" className="fl-soft" />
        <rect x="172" y="29" width="18" height="9" rx="2" className="fl-soft" />
      </g>
      <g className="k-pop" style={d(1700)}>
        <circle cx="190" cy="106" r="8" className="fl-tree" />
      </g>
    </>
  );
}

function Product({ uid }: Scene) {
  const shape = "M108 30 h24 v8 q14 8 14 26 v40 q0 12 -12 12 h-28 q-12 0 -12 -12 v-40 q0 -18 14 -26z";
  return (
    <>
      <ellipse cx="120" cy="118" rx="52" ry="8" className="fl-soft" />
      <clipPath id={`${uid}-product`}><path d={shape} /></clipPath>
      <g clipPath={`url(#${uid}-product)`}>
        <rect x="90" y="26" width="60" height="96" className="fl-ac" />
        <rect x="90" y="26" width="60" height="96" className="fl-ink k-swap" style={d(0)} />
        <rect x="90" y="26" width="60" height="96" className="fl-card-solid k-swap" style={d(2000)} />
        <rect x="70" y="20" width="12" height="104" className="sheen k-sheen" />
      </g>
      <path d={shape} className="ln" />
      <rect x="112" y="24" width="16" height="7" rx="2" className="fl-ink" />
      {[46, 64, 82].map((y, index) => (
        <circle key={y} cx="190" cy={y} r="6" className={["fl-ac", "fl-ink", "fl-card-solid ln"][index]} />
      ))}
      <circle cx="190" cy="46" r="9.5" className="ac k-swatch" />
    </>
  );
}

function Poster() {
  return (
    <>
      <rect x="76" y="12" width="88" height="116" rx="3" className="card shadowed" />
      <line x1="84" y1="12" x2="84" y2="128" className="ln-faint dashed" />
      <line x1="156" y1="12" x2="156" y2="128" className="ln-faint dashed" />
      <g className="k-fly" style={d(150, { "--fx": "0px", "--fy": "-20px" })}>
        <circle cx="132" cy="44" r="22" className="fl-ac" />
      </g>
      <g className="k-fly" style={d(450, { "--fx": "-24px", "--fy": "0px" })}>
        <rect x="84" y="62" width="50" height="10" rx="1.5" className="fl-ink" />
      </g>
      <g className="k-fly" style={d(700, { "--fx": "-24px", "--fy": "0px" })}>
        <rect x="84" y="76" width="34" height="5" rx="1.5" className="fl-soft-strong" />
      </g>
      <g className="k-fly" style={d(950, { "--fx": "0px", "--fy": "20px" })}>
        <rect x="84" y="88" width="72" height="24" rx="2" className="fl-soft" />
      </g>
      <g className="k-fly" style={d(1200, { "--fx": "20px", "--fy": "0px" })}>
        <rect x="140" y="116" width="16" height="6" rx="1.5" className="fl-ac" />
        <line x1="84" y1="119" x2="124" y2="119" className="ln-soft" />
      </g>
      <g className="k-fly" style={d(1450, { "--fx": "0px", "--fy": "-16px" })}>
        <rect x="84" y="20" width="12" height="12" rx="3" className="fl-ink" />
      </g>
    </>
  );
}

function Garment({ uid }: Scene) {
  const body = "M96 26 L110 22 Q120 30 130 22 L144 26 L168 44 L156 60 L146 52 L146 118 L94 118 L94 52 L84 60 L72 44Z";
  return (
    <>
      <clipPath id={`${uid}-garment`}><path d={body} /></clipPath>
      <g className="k-fly" style={d(150, { "--fx": "-26px", "--fy": "0px" })}>
        <path d="M94 52 L84 60 L72 44 L96 26 L110 22 Q114 26 120 28 L120 118 L94 118Z" className="card ln" />
      </g>
      <g className="k-fly" style={d(450, { "--fx": "26px", "--fy": "0px" })}>
        <path d="M146 52 L156 60 L168 44 L144 26 L130 22 Q126 26 120 28 L120 118 L146 118Z" className="card ln" />
      </g>
      <g clipPath={`url(#${uid}-garment)`} className="k-fabric" style={d(1000)}>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
          <line key={index} x1={60 + index * 14} y1="20" x2={110 + index * 14} y2="120" className="ac stripe" />
        ))}
      </g>
      <line x1="94" y1="70" x2="146" y2="70" className="tape k-grow-x" style={from(94, 70, 1600)} />
      {[100, 112, 124, 136].map((x, index) => (
        <line key={x} x1={x} y1="67" x2={x} y2="73" className="ln-soft k-fade" style={d(1800 + index * 120)} />
      ))}
      {[[188, 40], [198, 56], [186, 70]].map(([x, y], index) => (
        <rect key={index} x={x} y={y} width="14" height="10" rx="2" className={["fl-ac", "fl-soft-strong", "fl-ink"][index]} />
      ))}
    </>
  );
}

function Film({ uid }: Scene) {
  const frames = [0, 1, 2, 3, 4, 5, 6, 7];
  const balls = [30, 44, 58, 66, 58, 44, 30, 22];
  return (
    <>
      <clipPath id={`${uid}-film`}><rect x="18" y="32" width="204" height="76" rx="6" /></clipPath>
      <g clipPath={`url(#${uid}-film)`}>
        <g className="k-reel">
          {[0, 1].map((copy) => (
            <g key={copy} transform={`translate(${copy * 256} 0)`}>
              <rect x="0" y="32" width="256" height="76" className="fl-film" />
              {Array.from({ length: 16 }, (_, index) => (
                <g key={index}>
                  <rect x={index * 16 + 4} y="36" width="8" height="5" rx="1" className="fl-card-solid hole" />
                  <rect x={index * 16 + 4} y="99" width="8" height="5" rx="1" className="fl-card-solid hole" />
                </g>
              ))}
              {frames.map((frame) => (
                <g key={frame}>
                  <rect x={frame * 32 + 3} y="46" width="26" height="48" rx="2" className="fl-frame" />
                  <line x1={frame * 32 + 3} y1="88" x2={frame * 32 + 29} y2="88" className="ln-soft" />
                  <circle cx={frame * 32 + 16} cy={46 + balls[frame]} r="4" className="fl-ac" />
                </g>
              ))}
            </g>
          ))}
        </g>
      </g>
      <line x1="120" y1="24" x2="120" y2="116" className="ac thick" />
      <path d="M114 20 h12 l-6 7z" className="fl-ac" />
      <circle cx="30" cy="20" r="3.5" className="fl-rec k-blink" />
      <rect x="38" y="18" width="20" height="4" rx="2" className="fl-soft" />
    </>
  );
}

function Canvas() {
  return (
    <>
      <line x1="64" y1="118" x2="78" y2="96" className="ln thick" />
      <line x1="140" y1="118" x2="126" y2="96" className="ln thick" />
      <rect x="40" y="16" width="124" height="84" rx="3" className="card shadowed" />
      <Strokes lines={[[48, 30, 156, 30], [48, 40, 150, 40]]} className="brush sky" step={260} />
      <circle cx="136" cy="38" r="7" className="fl-ac k-pop" style={d(500)} />
      <Strokes lines={[[48, 76, 82, 54], [82, 54, 112, 78], [104, 72, 128, 58], [128, 58, 156, 80]]} className="brush hill" step={220} start={700} />
      <Strokes lines={[[48, 90, 156, 90]]} className="brush ground" start={1600} />
      {[[184, 96, 0], [200, 104, 900], [192, 100, 1800]].map(([x, y, delay], index) => (
        <g key={index} className="k-float" style={d(delay)}>
          <ellipse cx={x} cy={y} rx="4.5" ry="3.5" className="fl-ac" transform={`rotate(-20 ${x} ${y})`} />
          <line x1={x + 4} y1={y - 1} x2={x + 4} y2={y - 18} className="ac" />
          <path d={`M${x + 4} ${y - 18} q6 3 7 9`} className="ac" />
        </g>
      ))}
    </>
  );
}

function Chat() {
  return (
    <>
      <g className="k-bubble" style={d(0)}>
        <rect x="34" y="24" width="96" height="28" rx="12" className="fl-soft" />
        <line x1="46" y1="34" x2="112" y2="34" className="ln-soft thick" />
        <line x1="46" y1="43" x2="92" y2="43" className="ln-soft thick" />
      </g>
      <g className="k-bubble" style={d(900)}>
        <rect x="110" y="60" width="96" height="28" rx="12" className="fl-ac" />
        <line x1="122" y1="70" x2="192" y2="70" className="ln-on-ac thick" />
        <line x1="122" y1="79" x2="166" y2="79" className="ln-on-ac thick" />
      </g>
      <g className="k-bubble" style={d(1800)}>
        <rect x="34" y="96" width="52" height="22" rx="11" className="fl-soft" />
        {[48, 60, 72].map((x, index) => <circle key={x} cx={x} cy="107" r="2.6" className="fl-ink k-typing" style={d(index * 180)} />)}
      </g>
    </>
  );
}

const SCENES: Record<string, (props: Scene) => React.ReactElement> = {
  software: Software, vision: Vision, circuit: Circuit, ladder: Ladder, curve: Curve, gear: Gear, blueprint: Blueprint,
  elevation: Elevation, garden: Garden, room: Room, product: Product, poster: Poster, garment: Garment, film: Film, canvas: Canvas,
  chat: Chat,
};

/** 每个画面的点缀色（颜色变量，深浅色各一套，见 index.css） */
export const SCENE_ACCENT: Record<string, string> = {
  software: "var(--cap-blue)", vision: "var(--cap-violet)", circuit: "var(--success)", ladder: "var(--cap-orange)",
  curve: "var(--cap-teal)", gear: "var(--cap-teal)", blueprint: "var(--cap-blue)", elevation: "var(--cap-orange)",
  garden: "var(--success)", room: "var(--cap-orange)", product: "var(--favorite)", poster: "var(--favorite)",
  garment: "var(--cap-violet)", film: "var(--cap-teal)", canvas: "var(--cap-violet)", chat: "var(--cap-blue)",
};

/** 一张门类卡的画面（铺满父元素；父元素给大小和 --cap-accent） */
export function MiniScene({ scene, className }: { scene: string; className?: string }) {
  const Draw = SCENES[scene] ?? Chat;
  const uid = `cap${useId().replace(/[^A-Za-z0-9]/g, "")}`;
  return (
    <div aria-hidden className={cn("cap-scene", className)} data-scene={scene}>
      <svg viewBox="0 0 240 140" preserveAspectRatio="xMidYMid meet" className="cap-svg">
        <Draw uid={uid} />
      </svg>
      <span className="cap-pointer">
        <span className="cap-tap" />
        <svg viewBox="0 0 16 16" className="cap-arrow">
          <path d="M3 1.8 12.6 9.4l-4.3.5 2.4 4.6-1.9 1-2.4-4.7L3 14.1Z" />
        </svg>
      </span>
    </div>
  );
}
