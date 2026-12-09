import { useEffect, useState } from "react";

/** 自托管 draw.io 画布的窗口类型、字体菜单与跟随站点深浅色 / 主色的样式（绘图工作台、对话里的画布共用）。 */

export const PANEL_TAB_HEIGHT = 38;
/** 画布 iframe 的 window：同源，能拿到 draw.io 的全局。只列我们会碰的几个。 */
export type CanvasWindow = Window & {
  Editor?: { isDarkMode?: () => boolean };
  Draw?: { loadPlugin?: (cb: (ui: CanvasUi) => void) => void };
  mxConstants?: Record<string, unknown>;
  HoverIcons?: { prototype: { arrowFill?: string } };
};

/** 画布（draw.io EditorUi）实例上我们只碰这几处：切深浅色、取图模型、触发内置动作。 */
export type CanvasUi = {
  setDarkMode?: (dark: boolean) => void;
  showDialog?: unknown;
  editor?: { graph?: { model?: { getChildCount?: (cell: unknown) => number }; getDefaultParent?: () => unknown } };
  actions?: { get?: (name: string) => { funct?: () => void } | null | undefined };
};

// 画布字体菜单：论文里常用的中西文字体都列上（宋体 / 黑体 / 仿宋 / 楷体 / 新罗马…），按中文优先排。
// 画布只是把名字交给浏览器，客户机器上没装的字体会按系统兜底显示；导出 PNG 用的是客户自己机器上的字体。
export const CANVAS_FONTS = [
  "宋体", "SimSun", "黑体", "SimHei", "仿宋", "FangSong", "楷体", "KaiTi", "微软雅黑", "Microsoft YaHei",
  "等线", "DengXian", "华文中宋", "STZhongsong", "华文楷体", "STKaiti", "华文仿宋", "STFangsong", "幼圆", "YouYuan",
  "PingFang SC", "Noto Sans CJK SC", "Noto Serif CJK SC", "Source Han Sans SC", "Source Han Serif SC",
  "Times New Roman", "Arial", "Calibri", "Cambria", "Georgia", "Helvetica", "Verdana", "Tahoma", "Garamond",
  "Courier New", "Consolas",
];

/** 站点主题只是 html 上有没有 .dark（lib/theme.ts）。盯着这个类变化，画布跟着换皮。 */
export function useSiteDark(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => setDark(root.classList.contains("dark")));
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return dark;
}

/** 把 CSS 颜色（oklch / color-mix 都行）换算成 #rrggbb：mxGraph 的常量只认十六进制。 */
function cssColorToHex(color: string, fallback: string): string {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d");
    if (!ctx) return fallback;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  } catch {
    return fallback;
  }
}

/** 站点的绿色强调色（--success），以及它的深浅变体。 */
function siteAccent() {
  const style = getComputedStyle(document.documentElement);
  const success = style.getPropertyValue("--success").trim() || "#2e8b57";
  const successFg = style.getPropertyValue("--success-foreground").trim() || "#ffffff";
  const bg = style.getPropertyValue("--background").trim() || "#ffffff";
  return {
    success,
    successFg,
    hex: cssColorToHex(success, "#2e8b57"),
    // 控制柄填充、连接点这类小面积色用浅一档，选中框、参考线用本色
    lightHex: cssColorToHex(`color-mix(in oklch, ${success} 40%, ${bg})`, "#a8d5bf"),
    tint: (percent: number) => `color-mix(in oklch, ${success} ${percent}%, ${bg})`,
  };
}

/** 画布里所有蓝色的"选中态"换成站点的绿：选中框、控制柄、连接箭头、参考线、拖放目标。
 *  这些是 mxGraph 的运行时常量，draw.io 切深浅色时会重设其中几个，所以每次切完都要再刷一遍。 */
export function applyCanvasAccent(win: CanvasWindow | null | undefined) {
  if (!win) return;
  const { hex, lightHex } = siteAccent();
  const constants = win.mxConstants;
  if (constants) {
    for (const key of ["HANDLE_FILLCOLOR", "HANDLE_STROKECOLOR", "VERTEX_SELECTION_COLOR", "EDGE_SELECTION_COLOR",
      "OUTLINE_COLOR", "OUTLINE_HANDLE_STROKECOLOR", "GUIDE_COLOR", "DEFAULT_VALID_COLOR", "DROP_TARGET_COLOR"]) {
      constants[key] = hex;
    }
    for (const key of ["OUTLINE_HANDLE_FILLCOLOR", "CONNECT_HANDLE_FILLCOLOR", "LABEL_HANDLE_FILLCOLOR"]) {
      constants[key] = lightHex;
    }
  }
  if (win.HoverIcons?.prototype) win.HoverIcons.prototype.arrowFill = hex;
}

/** 把站点此刻的字体与配色读出来，交给画布。
 *
 *  draw.io 的界面（菜单栏、工具栏、形状库、格式面板、输入框、弹窗）全靠一组 CSS 变量着色：
 *  浅色用 --text-color / --border-color / --ge-panel-color…，深色用同名的 --dark-* 版本。
 *  把这组变量指到站点的令牌上，它就和站点长在一起了，比逐个元素硬盖颜色稳得多——
 *  硬盖会漏掉弹窗、悬停、选中态这些细处，还会盖掉它自己深色模式的可读性处理。
 *  画纸本身不动：论文插图的底永远是白的，深色模式里画纸区由 draw.io 自己反色显示。 */
export function siteCanvasCss(isDark: boolean): string {
  const style = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) => (style.getPropertyValue(name).trim() || fallback);
  const font = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
  const bg = token("--background", "#ffffff");
  const fg = token("--foreground", "#111111");
  const card = token("--card", bg);
  const popover = token("--popover", card);
  const border = token("--border", "rgba(0,0,0,.08)");
  const muted = token("--muted", bg);
  const mutedFg = token("--muted-foreground", fg);
  const accent = token("--accent", muted);
  const { success, successFg, tint } = siteAccent();
  // draw.io 在深色模式给下面这些元素套了 filter: invert(1)，颜色要反着给
  // geDarkMode 类挂在 body 上，选择器要写成 body.geDarkMode …（写成后代会匹配不到）
  const invertedText = [".geTitle", ".mxPopupMenuItem>div:not(:has(img))", ".gePropHeader", ".geStyleMenuItem"]
    .map((part) => `body.geEditor.geDarkMode ${part}`).join(", ");
  // 不看站点主题，只看画布自己是不是 geDarkMode：这些元素套着 invert(1)，只要画布是深色，文字就必须给近黑
  // （反相后近白），底色给近白（反相后深灰）。以前按 isDark 判断，站点与画布主题短暂不一致时就成了黑字黑底。
  const inverted = [
    `${invertedText} { color: #0a0a0a !important; }`,
    `body.geEditor.geDarkMode .geTitle:hover, body.geEditor.geDarkMode .mxPopupMenuItem:hover>div:not(:has(img)) { background: #dcdcdc !important; }`,
  ];
  const variables = [
    // 中性色：文字、边框、面板、输入框、悬停底
    `--text-color: ${fg}`, `--strong-text-color: ${fg}`, `--secondary-text-color: ${mutedFg}`,
    `--toolbar-color: ${bg}`, `--dark-toolbar-color: ${bg}`, `--dark-header-color: ${bg}`, `--workspace-color: ${muted}`,
    `--dialog-color: ${popover}`, `--dark-dialog-color: ${popover}`, `--card-color: ${card}`, `--dark-card-color: ${card}`,
    // 强调色：draw.io 默认一整套蓝（按钮、焦点环、链接、选中项、提及），统一换成站点的绿。
    // 底色用绿的淡染（和站点底色混），字色用绿的本色，永远不会出现"绿底绿字"。
    `--primary-color: ${tint(22)}`, `--primary-hover-color: ${tint(32)}`,
    `--accent-color: ${tint(12)}`, `--accent-hover-color: ${tint(18)}`, `--accent-text-color: ${success}`,
    `--dark-accent-color: ${tint(30)}`, `--dark-accent-text-color: ${success}`, `--dark-active-accent-color: ${tint(40)}`,
    `--focus-color: ${success}`, `--dark-focus-color: ${success}`,
    `--mention-color: ${success}`, `--dark-mention-color: ${success}`,
    `--mention-background-color: ${tint(14)}`, `--dark-mention-background-color: ${tint(26)}`,
    `--selected-color: ${tint(18)}`, `--selected-hover-color: ${tint(26)}`,
    `--prop-accent-color: ${tint(14)}`, `--prop-accent-text-color: ${success}`,
    `--border-color: ${border}`, `--strong-border-color: ${border}`, `--field-border-color: ${border}`,
    `--ge-panel-color: ${muted}`, `--field-color: ${bg}`, `--soft-color: ${accent}`, `--soft-hover-color: ${accent}`,
    `--dark-color: ${bg}`, `--dark-text-color: ${fg}`, `--dark-strong-text-color: ${fg}`, `--dark-secondary-text-color: ${mutedFg}`,
    `--dark-border-color: ${border}`, `--dark-strong-border-color: ${border}`, `--dark-field-border-color: ${border}`,
    `--ge-dark-panel-color: ${muted}`, `--dark-field-color: ${card}`, `--dark-soft-color: ${accent}`, `--dark-soft-hover-color: ${accent}`,
  ];
  // 画布外壳（不含画纸）：菜单栏、工具栏、形状库、格式面板、页脚、浮动窗、弹窗、菜单
  const chrome = ".geMenubarContainer, .geToolbarContainer, .geSidebarContainer, .geFormatContainer, .geFooterContainer, .mxWindow, .geDialog, .mxPopupMenu, .geSidebarTooltip, .geTabContainer";
  const chromeText = chrome.split(", ").map((part) => `body.geEditor ${part}, body.geEditor ${part} *`).join(", ");
  return [
    `:root { ${variables.join("; ")}; }`,
    `html, body, .geEditor, ${chrome}, .geSidebar, .geHint, .geStatus { font-family: ${font} !important; }`,
    // 菜单栏 / 工具栏和站点顶栏一个底色；形状库与格式面板用站点的次级底色；弹窗用站点的浮层底色
    `body.geEditor .geMenubarContainer, body.geEditor .geToolbarContainer { background: ${bg} !important; color: ${fg} !important; border-color: ${border} !important; box-shadow: none !important; }`,
    `body.geEditor .geSidebarContainer, body.geEditor .geFormatContainer, body.geEditor .geFooterContainer { background: ${muted} !important; color: ${fg} !important; border-color: ${border} !important; }`,
    `body.geEditor .geDialog, body.geEditor .mxPopupMenu, body.geEditor .geSidebarTooltip { background: ${popover} !important; color: ${fg} !important; border-color: ${border} !important; }`,
    `body.geEditor .geHsplit, body.geEditor .geVsplit { background: ${border} !important; }`,
    // 深色模式的可读性兜底：draw.io 精简界面里不少文字是建界面时写死的黑色（分组标题、菜单按钮、
    // 浮动窗），在线切到深色后不会自己变白。外壳里的文字一律用站点前景色，画纸不在其列。
    `${chromeText} { color: ${fg} !important; }`,
    `body.geEditor .geSidebarContainer .geTitle, body.geEditor .geTabContainer .geTab { color: ${fg} !important; }`,
    `body.geEditor select, body.geEditor option, body.geEditor input, body.geEditor textarea { color-scheme: ${isDark ? "dark" : "light"}; background-color: ${card} !important; color: ${fg} !important; border-color: ${border} !important; }`,
    ``,
    `body.geEditor .geSidebarContainer .geTitle:hover, body.geEditor .geToolbarContainer .geButton:hover, body.geEditor .geMenubarContainer .geItem:hover, body.geEditor .geMenubarContainer .geButton:hover { background: ${accent} !important; }`,
    // 剩下几处写死的蓝：步进按钮按下、复选框 / 单选框、框选虚线框、链接
    `body.geEditor .geBtnStepper>div:active { background-color: ${success} !important; }`,
    `body.geEditor input[type=checkbox], body.geEditor input[type=radio] { accent-color: ${success}; }`,
    `body.geEditor div.mxRubberband { border: 1px solid ${success} !important; background: ${tint(18)} !important; }`,
    `body.geEditor .gePrimaryBtn { color: ${fg} !important; }`,
    `body.geEditor .geSidebarFooter .gePrimaryBtn, body.geEditor .geSidebarFooter .gePrimaryBtn span { background-color: ${success} !important; color: ${successFg} !important; }`,
    // 形状库顶上让出一条页签的位置（我们的「形状 / 模板 / 自动出图 / 导入 / 帮助」叠在那里）
    `body.geEditor .geSidebarContainer { padding-top: ${PANEL_TAB_HEIGHT}px !important; box-sizing: border-box !important; }`,
    // 和我们顶栏重复的入口不留两份：画布菜单里的「文件」（导入 / 导出 / 打印）与「帮助」（外链）藏掉，
    // 它自己的"已保存 / 未保存"状态也藏掉——保存状态在我们顶栏显示
    `body.geEditor .geMenubarContainer .geStatus { display: none !important; }`,
    // 不要它自带的外链和标识：页签栏右下角的 GitHub 图标、任何指向 draw.io / diagrams.net 的链接
    `body.geEditor a[href*="github.com"], body.geEditor a[href*="draw.io"], body.geEditor a[href*="diagrams.net"], body.geEditor a[href*="jgraph"], body.geEditor .geFooterContainer a[href^="http"] { display: none !important; }`,
    // 站点的圆角和阴影语言
    `body.geEditor .mxPopupMenu, body.geEditor .geDialog, body.geEditor .geSidebarTooltip { border-radius: 12px !important; box-shadow: 0 12px 40px -12px rgba(0,0,0,.35) !important; }`,
    `body.geEditor .geToolbarContainer .geButton, body.geEditor .geMenubarContainer .geItem { border-radius: 6px !important; }`,
    ...inverted,
  ].join(" ");
}
