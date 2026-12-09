import type { CanvasStyleInfo } from "@/components/CanvasStylePicker";
import { useEffect, useRef, useState } from "react";

import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { DRAW_CATEGORY, useDrawCatalog, type DrawCategoryId } from "@/lib/drawCatalog";

/** 图型选择器：ProcessOn 那种带图标的卡片网格，而不是一个干巴巴的下拉。
 *
 *  每种图一个手绘的 SVG 小图标（描边用 currentColor，跟主题走），卡片底是该图型的淡染色；
 *  悬停时连线流动、节点轻弹一下（动效在 index.css 的 .kind-card 规则里）。
 *  三处共用：工作台顶栏的图型按钮、自动出图面板、图库的「新建」菜单。
 *
 *  名字和分组跟绘图工具总目录走（2026-11-13，lib/drawCatalog.ts）：画布这几十种分在「流程与结构图」「UML 与软件图」两个大类、
 *  各自的小类下面（流程图 / 结构与层级 / 研究与概念图；UML 结构图 / UML 行为图 / 系统设计），和首页新建区一个叫法。
 *  这里的 name 和后端 diagram_kinds.KIND_PLACES 的名字一致（test_draw_catalog 守着）；E-R 图、用户旅程图在总目录里由专门工具
 *  出面（E-R 图工具、设计类图版），画布照样认这两个图型（老图、模板），只是新建菜单里不再列。 */

export type DiagramKind = {
  id: string;          // 也是传给后端 /diagrams/ai 的 type
  name: string;
  hint: string;
  group: "basic" | "uml" | "pro" | "research";
  hue: number;         // oklch 色相，卡片淡染与图标色都从它派生
  ai: boolean;         // 能不能让系统按描述自动出结构
};

export const BLANK_KIND = "blank";

export const DIAGRAM_KINDS: DiagramKind[] = [
  { id: BLANK_KIND, name: "空白画布", hint: "什么都不预设，直接画", group: "basic", hue: 0, ai: false },
  { id: "流程图", name: "流程图", hint: "步骤与判断的先后", group: "basic", hue: 230, ai: true },
  { id: "思维导图", name: "思维导图", hint: "从中心发散的结构", group: "basic", hue: 160, ai: true },
  { id: "系统架构图", name: "系统架构图", hint: "分层与模块关系", group: "basic", hue: 290, ai: true },
  { id: "技术路线图", name: "技术路线图", hint: "研究怎么一步步做", group: "basic", hue: 40, ai: true },
  // UML 2.5 的 14 种：前 7 种结构图，后 7 种行为图（后端 uml_* 排版器按标准记号画）
  { id: "类图", name: "类图", hint: "类、成员与五种关系", group: "uml", hue: 320, ai: true },
  { id: "对象图", name: "对象图", hint: "某一时刻的对象与槽值", group: "uml", hue: 205, ai: true },
  { id: "包图", name: "包图", hint: "包的嵌套与引入依赖", group: "uml", hue: 45, ai: true },
  { id: "组件图", name: "组件图", hint: "组件与提供 / 需求接口", group: "uml", hue: 150, ai: true },
  { id: "部署图", name: "部署图", hint: "结点、制品与通信路径", group: "uml", hue: 280, ai: true },
  { id: "组合结构图", name: "组合结构图", hint: "部件、端口与连接器", group: "uml", hue: 70, ai: true },
  { id: "外廓图", name: "外廓图", hint: "构造型扩展元类", group: "uml", hue: 240, ai: true },
  { id: "用例图", name: "用例图", hint: "参与者与功能边界", group: "uml", hue: 120, ai: true },
  { id: "活动图", name: "活动图", hint: "动作、分支、并发与分区", group: "uml", hue: 180, ai: true },
  { id: "状态图", name: "状态机图", hint: "状态、转换与复合状态", group: "uml", hue: 340, ai: true },
  { id: "时序图", name: "时序图", hint: "生命线、消息与组合片段", group: "uml", hue: 260, ai: true },
  { id: "通信图", name: "通信图", hint: "对象间带序号的消息", group: "uml", hue: 25, ai: true },
  { id: "定时图", name: "定时图", hint: "状态随时间的变化", group: "uml", hue: 195, ai: true },
  { id: "交互概览图", name: "交互概览图", hint: "多段交互的控制流", group: "uml", hue: 300, ai: true },
  { id: "E-R 图", name: "E-R 图", hint: "实体、属性与联系", group: "pro", hue: 200, ai: true },
  { id: "功能结构图", name: "功能结构图", hint: "系统功能的树状分解", group: "pro", hue: 80, ai: true },
  { id: "组织结构图", name: "组织结构图", hint: "部门与岗位层级", group: "pro", hue: 20, ai: true },
  { id: "数据流图", name: "数据流图", hint: "外部实体、加工与数据存储", group: "pro", hue: 100, ai: true },
  { id: "BPMN图", name: "BPMN 流程图", hint: "事件、任务、网关与泳池", group: "pro", hue: 250, ai: true },
  { id: "泳道流程图", name: "泳道流程图", hint: "按角色分栏的流程", group: "pro", hue: 210, ai: true },
  { id: "工艺流程图", name: "工艺流程图", hint: "工序方框与物料走向", group: "pro", hue: 30, ai: true },
  // 研究与分析：各专业论文里常见的概念图（后端 concept_kinds_layout 按标准版式排）
  { id: "研究假设图", name: "研究假设图", hint: "变量与假设路径", group: "research", hue: 225, ai: true },
  { id: "AHP层次结构图", name: "AHP 层次结构图", hint: "目标、准则与方案分层", group: "research", hue: 275, ai: true },
  { id: "决策树", name: "决策树", hint: "条件分支到结论", group: "research", hue: 140, ai: true },
  { id: "筛选流程图", name: "筛选流程图", hint: "纳入、排除与分组", group: "research", hue: 190, ai: true },
  { id: "阶段流程图", name: "阶段流程图", hint: "几个阶段各做什么", group: "research", hue: 50, ai: true },
  { id: "时间轴", name: "时间轴", hint: "按时间先后的分期与事件", group: "research", hue: 15, ai: true },
  { id: "循环图", name: "循环图", hint: "首尾相接的闭环", group: "research", hue: 170, ai: true },
  { id: "因果回路图", name: "因果回路图", hint: "变量间的正负反馈", group: "research", hue: 345, ai: true },
  { id: "矩阵图", name: "矩阵图", hint: "两个维度分四象限", group: "research", hue: 255, ai: true },
  { id: "金字塔图", name: "金字塔图", hint: "自上而下的层级", group: "research", hue: 35, ai: true },
  { id: "维恩图", name: "维恩图", hint: "集合的交叠关系", group: "research", hue: 305, ai: true },
  { id: "用户旅程图", name: "用户旅程图", hint: "阶段、触点与痛点", group: "research", hue: 95, ai: true },
];

export const KIND_BY_ID = Object.fromEntries(DIAGRAM_KINDS.map((k) => [k.id, k]));

/** 图型网格里「UML 图」这一组的锚点：别的页面链到 `…#uml` 就落在这一组上。 */
export const UML_GROUP_ANCHOR = "uml";

/** 「更多」里的动作：不是图型，是入口。 */
export type KindAction = "import" | "template" | "latex" | "mermaid" | "plantuml";
export const KIND_ACTIONS: Array<{ id: KindAction; name: string; hint: string; hue: number }> = [
  { id: "import", name: "导入文件", hint: ".drawio / .vsdx / .png", hue: 220 },
  { id: "template", name: "从模板新建", hint: "系统与大家共享的", hue: 150 },
  { id: "latex", name: "LaTeX 公式", hint: "节点里写 $$…$$", hue: 0 },
  { id: "mermaid", name: "Mermaid", hint: "代码生成可编辑图", hue: 200 },
  { id: "plantuml", name: "PlantUML", hint: "代码渲染后并入", hue: 40 },
];

/* ── 图标 ─────────────────────────────────────────────────────────────────── */

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const node = { className: "kg-node", fill: "var(--kg-node)", stroke: "currentColor", strokeWidth: 1.8 };

function BlankIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="6" y="8" width="36" height="32" rx="4" {...node} strokeDasharray="4 3" />
      <path className="kg-edge" d="M24 18v12M18 24h12" {...stroke} />
    </svg>
  );
}
function FlowIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="8" y="6" width="18" height="10" rx="3" {...node} />
      <path className="kg-edge" d="M17 16v6" {...stroke} />
      <path d="M17 22l8 7-8 7-8-7z" {...node} />
      <path className="kg-edge" d="M25 29h9v-13" {...stroke} />
      <path className="kg-edge" d="M17 36v6h20" {...stroke} />
      <circle cx="40" cy="42" r="3" {...node} />
    </svg>
  );
}
function MindIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path className="kg-edge" d="M24 24c-6 0-9-6-14-6M24 24c-6 0-9 6-14 6M24 24c6 0 9-8 14-8M24 24c6 0 9 8 14 8" {...stroke} />
      <rect x="17" y="19" width="14" height="10" rx="5" {...node} />
      <circle cx="9" cy="18" r="3" {...node} />
      <circle cx="9" cy="30" r="3" {...node} />
      <circle cx="39" cy="16" r="3" {...node} />
      <circle cx="39" cy="32" r="3" {...node} />
    </svg>
  );
}
function ArchIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="7" y="7" width="34" height="9" rx="2" {...node} />
      <rect x="7" y="20" width="16" height="9" rx="2" {...node} />
      <rect x="25" y="20" width="16" height="9" rx="2" {...node} />
      <rect x="7" y="33" width="34" height="9" rx="2" {...node} />
      <path className="kg-edge" d="M15 16v4M33 16v4M15 29v4M33 29v4" {...stroke} />
    </svg>
  );
}
function RoadmapIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path className="kg-edge" d="M8 40C14 40 14 8 24 8s10 32 16 32" {...stroke} />
      <circle cx="8" cy="40" r="3.5" {...node} />
      <circle cx="18" cy="21" r="3.5" {...node} />
      <circle cx="30" cy="21" r="3.5" {...node} />
      <circle cx="40" cy="40" r="3.5" {...node} />
    </svg>
  );
}
function ErIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="4" y="18" width="14" height="10" rx="1.5" {...node} />
      <rect x="30" y="18" width="14" height="10" rx="1.5" {...node} />
      <path d="M24 15l7 8-7 8-7-8z" {...node} />
      <path className="kg-edge" d="M18 23h-1M31 23h-1" {...stroke} />
      <ellipse cx="11" cy="9" rx="6" ry="3.5" {...node} />
      <ellipse cx="37" cy="39" rx="6" ry="3.5" {...node} />
      <path className="kg-edge" d="M11 12.5V18M37 28v7.5" {...stroke} />
    </svg>
  );
}
function UseCaseIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <circle cx="10" cy="12" r="3.5" {...node} />
      <path d="M10 15.5v10M4 20h12M10 25.5l-5 8M10 25.5l5 8" {...stroke} />
      <ellipse cx="33" cy="14" rx="10" ry="5" {...node} />
      <ellipse cx="33" cy="32" rx="10" ry="5" {...node} />
      <path className="kg-edge" d="M14 18l9-3M14 26l9 4" {...stroke} />
    </svg>
  );
}
function SequenceIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="6" y="5" width="12" height="7" rx="1.5" {...node} />
      <rect x="30" y="5" width="12" height="7" rx="1.5" {...node} />
      <path d="M12 12v30M36 12v30" {...stroke} strokeDasharray="3 3" />
      <path className="kg-edge" d="M12 20h22M34 20l-3-2.5M34 20l-3 2.5" {...stroke} />
      <path className="kg-edge" d="M36 32H14M14 32l3-2.5M14 32l3 2.5" {...stroke} />
    </svg>
  );
}
function ClassIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="15" y="5" width="18" height="13" rx="1.5" {...node} />
      <path d="M15 10h18" {...stroke} />
      <rect x="4" y="30" width="16" height="13" rx="1.5" {...node} />
      <rect x="28" y="30" width="16" height="13" rx="1.5" {...node} />
      <path d="M4 35h16M28 35h16" {...stroke} />
      <path className="kg-edge" d="M12 30v-6h24v6" {...stroke} />
      <path d="M24 24v-6M21 21l3-3 3 3" {...stroke} />
    </svg>
  );
}
/* UML 2.5 其余九种，按标准记号画 */
function ObjectIcon() {
  // 对象：两栏框，名字带下划线；两个对象之间一条链
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="4" y="5" width="20" height="16" rx="1.5" {...node} />
      <rect x="24" y="27" width="20" height="16" rx="1.5" {...node} />
      <path d="M4 12h20M24 34h20" {...stroke} />
      <path d="M8 9.5h12M28 31.5h12" {...stroke} strokeWidth={1.3} />
      <path d="M8 16.5h8M28 38.5h8" {...stroke} strokeWidth={1.3} opacity={0.55} />
      <path className="kg-edge" d="M18 21l12 6" {...stroke} />
    </svg>
  );
}
function PackageIcon() {
  // 包：带标签页的文件夹形；虚线开箭头是引入依赖
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path d="M4 9V5h9v4" {...node} />
      <rect x="4" y="9" width="20" height="12" rx="1" {...node} />
      <path d="M24 31v-4h9v4" {...node} />
      <rect x="24" y="31" width="20" height="12" rx="1" {...node} />
      <path className="kg-edge" d="M13 21v16h10" {...stroke} strokeDasharray="3 3" />
      <path d="M20 34.5l3.5 2.5-3.500 2.5" {...stroke} />
    </svg>
  );
}
function ComponentIcon() {
  // 组件：左边两个小耳朵；右边棒棒糖（提供接口）套进半圆插座（需求接口）
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="10" y="9" width="20" height="30" rx="1.5" {...node} />
      <rect x="5" y="15" width="10" height="5" rx="1" {...node} />
      <rect x="5" y="28" width="10" height="5" rx="1" {...node} />
      <path className="kg-edge" d="M30 24h4.500M43 24h3" {...stroke} />
      <circle cx="37" cy="24" r="2.5" {...node} />
      <path d="M37.500 18.500a5.500 5.500 0 010 11" {...stroke} />
    </svg>
  );
}
function DeploymentIcon() {
  // 结点：立方体；两个结点之间的实线是通信路径
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path d="M4 10l4-4h14v12l-4 4H4z" {...node} />
      <path d="M4 10h14v12M18 10l4-4" {...stroke} />
      <path d="M26 30l4-4h14v12l-4 4H26z" {...node} />
      <path d="M26 30h14v12M40 30l4-4" {...stroke} />
      <path className="kg-edge" d="M11 22v14h15" {...stroke} />
    </svg>
  );
}
function CompositeIcon() {
  // 组合结构：大框里两个部件、一条连接器；端口是骑在边框上的小方块
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="6" y="7" width="36" height="34" rx="1.5" {...node} />
      <rect x="12" y="18" width="10" height="12" rx="1" {...node} />
      <rect x="27" y="18" width="10" height="12" rx="1" {...node} />
      <rect x="3" y="21" width="6" height="6" {...node} />
      <rect x="39" y="21" width="6" height="6" {...node} />
      <path className="kg-edge" d="M22 24h5" {...stroke} />
      <path d="M9 24h3M37 24h2" {...stroke} />
    </svg>
  );
}
function ProfileIcon() {
  // 外廓：下面的构造型用实心三角箭头扩展上面的元类
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="12" y="4" width="24" height="12" rx="1.5" {...node} />
      <rect x="12" y="32" width="24" height="12" rx="1.5" {...node} />
      <path d="M17 10h14M17 38h14" {...stroke} strokeWidth={1.3} opacity={0.55} />
      <path className="kg-edge" d="M24 32v-9" {...stroke} />
      <path d="M24 16.500l4.500 7h-9z" fill="currentColor" stroke="currentColor" strokeWidth={1.2} strokeLinejoin="round" />
    </svg>
  );
}
function CommunicationIcon() {
  // 通信：对象之间是链，消息用链旁的小箭头标方向
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path className="kg-edge" d="M20 14l-8 19M28 14l8 19M18 38h12" {...stroke} />
      <rect x="17" y="5" width="14" height="9" rx="1.5" {...node} />
      <rect x="4" y="33" width="14" height="9" rx="1.5" {...node} />
      <rect x="30" y="33" width="14" height="9" rx="1.5" {...node} />
      <path d="M9.500 18l-2.500 6M7 24l2.400-1.800M7 24l-.4-3M41 24l-2.500-6M38.500 18l-.4 3M38.500 18l2.400 1.800M20 33.500h8M28 33.500l-2.500-2M28 33.500l-2.500 2" {...stroke} strokeWidth={1.3} />
    </svg>
  );
}
function TimingIcon() {
  // 定时：状态阶梯线，底下是带刻度的时间轴
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path d="M6 6v33h37M40 36.500l3 2.500-3 2.500" {...stroke} />
      <path d="M15 39v-3M24 39v-3M33 39v-3" {...stroke} strokeWidth={1.3} />
      <path className="kg-edge" d="M6 29h9V13h9v16h9V13h8" {...stroke} strokeWidth={2.2} />
    </svg>
  );
}
function InteractionOverviewIcon() {
  // 交互概览：起点 → 带五边形标签的交互框 → 判断 → 牛眼终点
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <circle cx="24" cy="4" r="2.500" fill="currentColor" />
      <path className="kg-edge" d="M24 6.500V10M24 20v4M24 34v4.500M29 29h10v13.500H28" {...stroke} />
      <rect x="11" y="10" width="26" height="10" rx="1" {...node} />
      <path d="M11 10h8v2.500L17 15h-6" {...stroke} strokeWidth={1.3} />
      <path d="M24 24l5 5-5 5-5-5z" {...node} />
      <circle cx="24" cy="42.500" r="4" {...node} />
      <circle cx="24" cy="42.500" r="1.800" fill="currentColor" />
    </svg>
  );
}
function TreeIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="16" y="5" width="16" height="9" rx="2" {...node} />
      <path className="kg-edge" d="M24 14v6M10 20h28M10 20v5M24 20v5M38 20v5" {...stroke} />
      <rect x="3" y="25" width="14" height="8" rx="2" {...node} />
      <rect x="17" y="25" width="14" height="8" rx="2" {...node} />
      <rect x="31" y="25" width="14" height="8" rx="2" {...node} />
      <path className="kg-edge" d="M10 33v4M24 33v4" {...stroke} />
      <rect x="3" y="37" width="14" height="7" rx="2" {...node} />
      <rect x="17" y="37" width="14" height="7" rx="2" {...node} />
    </svg>
  );
}
function OrgIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <circle cx="24" cy="9" r="4" {...node} />
      <rect x="18" y="14" width="12" height="5" rx="2" {...node} />
      <path className="kg-edge" d="M24 19v5M10 24h28M10 24v4M38 24v4" {...stroke} />
      <circle cx="10" cy="32" r="3.5" {...node} />
      <circle cx="38" cy="32" r="3.5" {...node} />
      <rect x="4" y="37" width="12" height="5" rx="2" {...node} />
      <rect x="32" y="37" width="12" height="5" rx="2" {...node} />
    </svg>
  );
}
function ActivityIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <circle cx="24" cy="6" r="3" fill="currentColor" />
      <path className="kg-edge" d="M24 9v4M14 17v5M34 17v5M14 30v4M34 30v4M24 38v3" {...stroke} />
      <rect x="10" y="14" width="28" height="3" fill="currentColor" />
      <rect x="7" y="22" width="14" height="8" rx="3" {...node} />
      <rect x="27" y="22" width="14" height="8" rx="3" {...node} />
      <rect x="10" y="34" width="28" height="3" fill="currentColor" />
      <circle cx="24" cy="44" r="3" {...node} />
    </svg>
  );
}
function StateIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <circle cx="8" cy="10" r="3" fill="currentColor" />
      <path className="kg-edge" d="M11 10h6M30 12l4 10M14 30h14M10 35v4" {...stroke} />
      <rect x="17" y="5" width="18" height="10" rx="4" {...node} />
      <rect x="28" y="22" width="16" height="10" rx="4" {...node} />
      <rect x="4" y="25" width="12" height="10" rx="4" {...node} />
      <circle cx="10" cy="42" r="3" {...node} />
    </svg>
  );
}
function DfdIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="4" y="6" width="14" height="10" {...node} />
      <circle cx="33" cy="20" r="9" {...node} />
      <path className="kg-edge" d="M18 12l7 4M30 29l-6 8" {...stroke} />
      <path className="kg-edge" d="M8 38h26M8 45h26" {...stroke} />
    </svg>
  );
}
function BpmnIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="2" y="8" width="44" height="32" {...node} />
      <path className="kg-edge" d="M8 8v32M13 24h3M26 24h3M37 24h2" {...stroke} />
      <circle cx="11" cy="24" r="2.5" {...node} />
      <rect x="16" y="19" width="10" height="10" rx="2" {...node} />
      <path d="M33 19l5 5-5 5-5-5z" {...node} />
      <circle cx="42" cy="24" r="2.5" {...node} strokeWidth={3} />
    </svg>
  );
}
function SwimlaneIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="4" y="5" width="40" height="38" rx="2" {...node} />
      <path d="M4 13h40M17 5v38M31 5v38" {...stroke} />
      <rect x="7" y="17" width="7" height="6" rx="1.5" {...node} />
      <rect x="20.5" y="24" width="7" height="6" rx="1.5" {...node} />
      <rect x="34" y="32" width="7" height="6" rx="1.5" {...node} />
      <path className="kg-edge" d="M14 20h10v4M27.500 27h10v5" {...stroke} />
    </svg>
  );
}
function BlockFlowIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="3" y="18" width="11" height="12" rx="1.5" {...node} />
      <rect x="18.500" y="18" width="11" height="12" rx="1.5" {...node} />
      <rect x="34" y="18" width="11" height="12" rx="1.5" {...node} />
      <path className="kg-edge" d="M14 24h4.500M29.500 24H34M24 9v9M39.500 30v9" {...stroke} />
      <path d="M22 15l2 3 2-3M37.500 36l2 3 2-3" {...stroke} />
    </svg>
  );
}
function ModelIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="3" y="27" width="13" height="9" rx="1.5" {...node} />
      <rect x="17.500" y="8" width="13" height="9" rx="4" {...node} />
      <rect x="32" y="27" width="13" height="9" rx="1.5" {...node} />
      <path className="kg-edge" d="M16 31.500h16M12 27l8-10M28 17l8 10" {...stroke} />
      <path d="M29 29.500l3 2-3 2" {...stroke} />
    </svg>
  );
}
function AhpIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="17" y="4" width="14" height="8" rx="1.5" {...node} />
      <rect x="4" y="20" width="10" height="8" rx="1.5" {...node} />
      <rect x="19" y="20" width="10" height="8" rx="1.5" {...node} />
      <rect x="34" y="20" width="10" height="8" rx="1.5" {...node} />
      <rect x="10" y="36" width="11" height="8" rx="1.5" {...node} />
      <rect x="27" y="36" width="11" height="8" rx="1.5" {...node} />
      <path className="kg-edge" d="M24 12L9 20M24 12v8M24 12l15 8M9 28l6.500 8M24 28l-8.500 8M24 28l8.500 8M39 28l-6.500 8M9 28l23.500 8M39 28L15.500 36" {...stroke} strokeWidth={1.2} />
    </svg>
  );
}
function DecisionTreeIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="17" y="4" width="14" height="8" rx="1.5" {...node} />
      <rect x="5" y="20" width="14" height="8" rx="1.5" {...node} />
      <rect x="30" y="20" width="13" height="8" rx="4" {...node} />
      <rect x="2" y="36" width="12" height="8" rx="4" {...node} />
      <rect x="17" y="36" width="12" height="8" rx="4" {...node} />
      <path className="kg-edge" d="M24 12l-12 8M24 12l12 8M12 28l-4 8M12 28l11 8" {...stroke} />
    </svg>
  );
}
function ConsortIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="10" y="4" width="16" height="8" rx="1.5" {...node} />
      <rect x="32" y="12" width="13" height="7" rx="1.5" {...node} />
      <rect x="10" y="20" width="16" height="8" rx="1.5" {...node} />
      <rect x="3" y="36" width="14" height="8" rx="1.5" {...node} />
      <rect x="20" y="36" width="14" height="8" rx="1.5" {...node} />
      <path className="kg-edge" d="M18 12v8M18 15.500h14M18 28v4M10 32h17M10 32v4M27 32v4" {...stroke} />
    </svg>
  );
}
function StageFlowIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path d="M3 10h10l4 6-4 6H3l4-6z" {...node} />
      <path d="M17 10h10l4 6-4 6H17l4-6z" {...node} />
      <path d="M31 10h10l4 6-4 6H31l4-6z" {...node} />
      <path className="kg-edge" d="M6 29h8M6 34h8M6 39h6M20 29h8M20 34h8M34 29h8M34 34h6" {...stroke} />
    </svg>
  );
}
function TimelineIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path className="kg-edge" d="M3 24h40M40 21l3 3-3 3" {...stroke} />
      <circle cx="10" cy="24" r="2.5" fill="currentColor" />
      <circle cx="23" cy="24" r="2.5" fill="currentColor" />
      <circle cx="36" cy="24" r="2.5" fill="currentColor" />
      <rect x="4" y="30" width="12" height="8" rx="2.5" {...node} />
      <rect x="17" y="10" width="12" height="8" rx="2.5" {...node} />
      <rect x="30" y="30" width="12" height="8" rx="2.5" {...node} />
      <path d="M10 26.500V30M23 18v3.500M36 26.500V30" {...stroke} />
    </svg>
  );
}
function CycleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path className="kg-edge" d="M31 9.500a15 15 0 018 9M38.500 31a15 15 0 01-9 7.500M17 38a15 15 0 01-8-9M9.500 17a15 15 0 019-8" {...stroke} />
      <rect x="18" y="4" width="12" height="8" rx="3" {...node} />
      <rect x="34" y="20" width="11" height="8" rx="3" {...node} />
      <rect x="18" y="36" width="12" height="8" rx="3" {...node} />
      <rect x="3" y="20" width="11" height="8" rx="3" {...node} />
    </svg>
  );
}
function CausalLoopIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path className="kg-edge" d="M14 12c6-6 16-6 21 1M38 20c3 8-1 17-9 20M19 40C11 38 6 30 8 21" {...stroke} />
      <path d="M32 9.500l3.500 3.500-5 .500M32 37l-3.500 3 5 1M5.500 25l2.500-4.500 2.500 4.500" {...stroke} />
      <circle cx="24" cy="25" r="5.500" {...node} />
      <path d="M21.500 25h5M24 22.500v5" {...stroke} strokeWidth={1.4} />
    </svg>
  );
}
function MatrixIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="12" y="5" width="31" height="31" rx="2" {...node} />
      <path d="M27.500 5v31M12 20.500h31" {...stroke} />
      <path className="kg-edge" d="M6 38V6M4 9l2-3 2 3M10 42h32M39 40l3 2-3 2" {...stroke} />
    </svg>
  );
}
function PyramidIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path d="M24 5l19 37H5z" {...node} />
      <path className="kg-edge" d="M17.500 17.500h13M11.500 29.500h25" {...stroke} />
    </svg>
  );
}
function VennIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <circle cx="24" cy="17" r="11" {...node} fillOpacity={0.6} />
      <circle cx="16.500" cy="30" r="11" {...node} fillOpacity={0.6} />
      <circle cx="31.500" cy="30" r="11" {...node} fillOpacity={0.6} />
    </svg>
  );
}
function JourneyIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path d="M11 6h9l3 4-3 4h-9l3-4z" {...node} />
      <path d="M23 6h9l3 4-3 4h-9l3-4z" {...node} />
      <path d="M35 6h8v8h-8l3-4z" {...node} />
      <rect x="3" y="18" width="42" height="24" rx="2" {...node} />
      <path d="M3 26h42M3 34h42M11 18v24M23 18v24M35 18v24" {...stroke} strokeWidth={1.2} />
    </svg>
  );
}
function ImportIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path d="M10 30v8a3 3 0 003 3h22a3 3 0 003-3v-8" {...stroke} />
      <path className="kg-edge" d="M24 6v22M16 20l8 8 8-8" {...stroke} />
    </svg>
  );
}
function TemplateIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <rect x="6" y="6" width="36" height="36" rx="4" {...node} />
      <path d="M6 16h36M18 16v26" {...stroke} />
      <rect className="kg-node" x="23" y="22" width="13" height="5" rx="1.5" fill="currentColor" opacity=".5" />
      <rect className="kg-node" x="23" y="31" width="9" height="5" rx="1.5" fill="currentColor" opacity=".35" />
    </svg>
  );
}
function LatexIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path d="M12 12h22l-12 12 12 12H12" {...stroke} />
      <path className="kg-edge" d="M8 40h32" {...stroke} />
    </svg>
  );
}
function MermaidIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path className="kg-edge" d="M6 12l6 8-6 8M42 12l-6 8 6 8" {...stroke} />
      <rect x="17" y="14" width="14" height="12" rx="3" {...node} />
      <path className="kg-edge" d="M24 26v10M18 36h12" {...stroke} />
    </svg>
  );
}
function PlantIcon() {
  return (
    <svg viewBox="0 0 48 48" className="kg-icon" aria-hidden>
      <path d="M24 42V22" {...stroke} />
      <path className="kg-node" d="M24 22c-9 0-13-6-13-14 8 0 13 5 13 14zM24 22c9 0 13-6 13-14-8 0-13 5-13 14z" fill="var(--kg-node)" stroke="currentColor" strokeWidth="1.8" />
      <path d="M14 42h20" {...stroke} />
    </svg>
  );
}

const KIND_ICONS: Record<string, () => React.JSX.Element> = {
  [BLANK_KIND]: BlankIcon,
  "流程图": FlowIcon, "思维导图": MindIcon, "系统架构图": ArchIcon, "技术路线图": RoadmapIcon,
  "类图": ClassIcon, "对象图": ObjectIcon, "包图": PackageIcon, "组件图": ComponentIcon,
  "部署图": DeploymentIcon, "组合结构图": CompositeIcon, "外廓图": ProfileIcon,
  "用例图": UseCaseIcon, "活动图": ActivityIcon, "状态图": StateIcon, "时序图": SequenceIcon,
  "通信图": CommunicationIcon, "定时图": TimingIcon, "交互概览图": InteractionOverviewIcon,
  "E-R 图": ErIcon, "功能结构图": TreeIcon, "组织结构图": OrgIcon, "数据流图": DfdIcon, "BPMN图": BpmnIcon,
  "泳道流程图": SwimlaneIcon, "工艺流程图": BlockFlowIcon,
  "研究假设图": ModelIcon, "AHP层次结构图": AhpIcon, "决策树": DecisionTreeIcon, "筛选流程图": ConsortIcon,
  "阶段流程图": StageFlowIcon, "时间轴": TimelineIcon, "循环图": CycleIcon, "因果回路图": CausalLoopIcon,
  "矩阵图": MatrixIcon, "金字塔图": PyramidIcon, "维恩图": VennIcon, "用户旅程图": JourneyIcon,
  import: ImportIcon, template: TemplateIcon, latex: LatexIcon, mermaid: MermaidIcon, plantuml: PlantIcon,
};

export function KindGlyph({ id, hue, className }: { id: string; hue: number; className?: string }) {
  const Icon = KIND_ICONS[id] ?? FlowIcon;
  return (
    <span className={cn("kind-glyph", className)} style={{ "--kg-h": hue } as React.CSSProperties}>
      <Icon />
    </span>
  );
}

/* ── 卡片网格 ──────────────────────────────────────────────────────────────── */

function KindCard({ id, name, hint, hue, active, onClick }: {
  id: string; name: string; hint: string; hue: number; active?: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={cn("kind-card kind-card-tile", active && "kind-card-active")}
      style={{ "--kg-h": hue } as React.CSSProperties}
      onClick={onClick}
      aria-pressed={active}
      title={hint}
    >
      <KindGlyph id={id} hue={hue} />
      <span className="kind-card-name">{name}</span>
    </button>
  );
}

/** 后台关掉的图型不给客户看。接口挂了就按全部开放处理——不能因为一个设置接口让人画不了图。 */
const KINDS_QUERY = {
  queryKey: ["diagram-kinds"],
  queryFn: () => api.get<{ items: Array<{ id: string; styles?: CanvasStyleInfo }> }>("/diagrams/kinds"),
  staleTime: 5 * 60 * 1000,
  retry: false,
} as const;

export function useEnabledKinds(): Set<string> | null {
  const query = useQuery(KINDS_QUERY);
  return query.data ? new Set(query.data.items.map((item) => item.id)) : null;
}

/** 这种图型自动出图能选的配色风格（色卡）与缺省那种；清单没取到、这种图型没有风格可选时是 null（不显示选择）。 */
export function useKindStyles(kind: string): CanvasStyleInfo | null {
  const query = useQuery(KINDS_QUERY);
  return query.data?.items.find((item) => item.id === kind)?.styles ?? null;
}

type KindSection = { id: string; title: string; kinds: DiagramKind[] };

/** 画布图型按总目录分段：大类（流程与结构图、UML 与软件图）× 小类；目录还没取到时按老的四组先摆着，不让人干等 */
function useKindSections(kinds: DiagramKind[]): KindSection[] {
  const catalog = useDrawCatalog();
  const items = catalog.data?.items;
  if (!items) {
    const titles: Record<DiagramKind["group"], string> = { basic: "基础图形", uml: "UML 图", pro: "专业图形", research: "研究与分析图形" };
    return (["basic", "uml", "pro", "research"] as const)
      .map((group) => ({ id: group, title: titles[group], kinds: kinds.filter((kind) => kind.group === group && kind.id !== BLANK_KIND) }))
      .filter((section) => section.kinds.length);
  }
  const byId = new Map(kinds.map((kind) => [kind.id, kind]));
  const sections: KindSection[] = [];
  for (const item of items) {
    if (item.product !== "diagram" || !item.glyph) continue;
    const kind = byId.get(item.glyph);
    if (!kind) continue;
    const id = `${item.category}:${item.sub}`;
    const title = `${DRAW_CATEGORY[item.category as DrawCategoryId]?.name ?? ""} · ${item.sub}`;
    const hit = sections.find((section) => section.id === id);
    if (hit) hit.kinds.push({ ...kind, name: item.name });
    else sections.push({ id, title, kinds: [{ ...kind, name: item.name }] });
  }
  return sections;
}

export function DiagramKindGrid({ value, onPick, onAction, compact, onlyAi }: {
  value?: string;
  onPick: (kind: DiagramKind) => void;
  /** 传了才显示「更多」那一组 */
  onAction?: (action: KindAction) => void;
  compact?: boolean;
  /** 只列系统能按描述自动出结构的图型（自动出图面板用；「空白画布」不在其列） */
  onlyAi?: boolean;
}) {
  const enabled = useEnabledKinds();
  const kinds = DIAGRAM_KINDS.filter((k) => (!onlyAi || k.ai) && (k.id === BLANK_KIND || !enabled || enabled.has(k.id)));
  const listed = useKindSections(kinds);
  // 画布里的自动出图面板：E-R 图、用户旅程图在总目录里归专门工具，画布照样能按描述出结构——放在最后「其他图型」里，不丢这个本事
  const leftovers = onlyAi ? kinds.filter((k) => k.id !== BLANK_KIND && !listed.some((section) => section.kinds.some((item) => item.id === k.id))) : [];
  const sections = leftovers.length ? [...listed, { id: "other", title: "其他图型", kinds: leftovers }] : listed;
  const blank = kinds.find((k) => k.id === BLANK_KIND);
  // 老链接带着 #uml 过来：直接滚到 UML 那一段
  const umlRef = useRef<HTMLElement>(null);
  const wantsUml = typeof window !== "undefined" && window.location.hash === `#${UML_GROUP_ANCHOR}`;
  const firstUml = sections.find((section) => section.id.startsWith("software:") || section.id === "uml")?.id;
  useEffect(() => {
    if (wantsUml) umlRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [wantsUml, firstUml]);
  const grid = cn("grid gap-2", compact ? "grid-cols-2" : "grid-cols-3 sm:grid-cols-6");
  return (
    <div className="space-y-4">
      {sections.map((section, index) => (
        <section
          key={section.id}
          ref={section.id === firstUml ? umlRef : undefined}
          id={section.id === firstUml ? UML_GROUP_ANCHOR : undefined}
          className="scroll-mt-24"
        >
          <div className="mb-2 text-xs text-muted-foreground">{section.title}</div>
          <div className={grid}>
            {index === 0 && blank && <KindCard {...blank} active={value === blank.id} onClick={() => onPick(blank)} />}
            {section.kinds.map((k) => <KindCard key={k.id} {...k} active={value === k.id} onClick={() => onPick(k)} />)}
          </div>
        </section>
      ))}
      {onAction && (
        <section>
          <div className="mb-2 text-xs text-muted-foreground">更多</div>
          <div className={cn("grid gap-2", compact ? "grid-cols-2" : "grid-cols-3 sm:grid-cols-5")}>
            {KIND_ACTIONS.map((a) => <KindCard key={a.id} {...a} onClick={() => onAction(a.id)} />)}
          </div>
        </section>
      )}
    </div>
  );
}

/** 按钮 + 浮层版：顶栏和「新建」按钮用。点外面或 Esc 关。 */
export function KindPopover({ trigger, value, onPick, onAction, align = "left", title }: {
  trigger: React.ReactNode;
  value?: string;
  onPick: (kind: DiagramKind) => void;
  onAction?: (action: KindAction) => void;
  align?: "left" | "right";
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <div onClick={() => setOpen((v) => !v)}>{trigger}</div>
      {open && (
        <div className={cn("glass-panel announce-in absolute top-full z-50 mt-2 w-[min(92vw,640px)] rounded-2xl p-4", align === "right" ? "right-0" : "left-0")}>
          {title && <div className="mb-3 text-sm font-medium">{title}</div>}
          <DiagramKindGrid
            value={value}
            onPick={(kind) => { setOpen(false); onPick(kind); }}
            onAction={onAction ? (action) => { setOpen(false); onAction(action); } : undefined}
          />
        </div>
      )}
    </div>
  );
}
