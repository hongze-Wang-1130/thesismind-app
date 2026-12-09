/** 「一键画图」结果区的"精细调整"：把这张图带进对应的专门工具页（科研统计图 / 分析框架图 / 数据库设计 / 设计类图版 /
 *  工程与仿真图），学生在那里接着改数据、改条目、改参数，不用重新贴一遍。
 *
 *  只在这台浏览器的 sessionStorage 里放一份，工具页打开时取走（取一次就删，10 分钟内有效），不经服务端。 */

const KEY = "figure-hub-handoff-v1";
const TTL_MS = 10 * 60 * 1000;

export type ChartHandoff = {
  tool: "science-charts";
  header: string[];
  rows: string[][];
  proposal: Record<string, unknown>;
  image?: string;
};
export type FrameworkHandoff = { tool: "frameworks"; type: string; spec: Record<string, unknown>; image?: string; title?: string };
export type ErHandoff = { tool: "er-designer"; sql: string };
/** 设计类图版（用户旅程图、KANO……）：图版种类、那段话；一键画图里已经整理出一版的，带上那一版规格和整理说明，那边直接带出 */
export type DesignBoardHandoff = { tool: "design-boards"; kind?: string; text?: string; spec?: Record<string, unknown>; notes?: string[] };
/** 工程与仿真图（简支梁弯矩图、带孔板应力云图……）：种类、那段话、从那段话里读出的参数（表单预填）和还缺的几项 */
export type EngineeringHandoff = {
  tool: "engineering-figures";
  kind?: string;
  text?: string;
  params?: Record<string, unknown>;
  missing?: string[];
};
export type Handoff = ChartHandoff | FrameworkHandoff | ErHandoff | DesignBoardHandoff | EngineeringHandoff;

export function writeHandoff(value: Handoff) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...value, at: Date.now() }));
  } catch {
    /* 私密窗口存不了：工具页照常打开，只是空着 */
  }
}

export function takeHandoff<T extends Handoff["tool"]>(tool: T): Extract<Handoff, { tool: T }> | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Handoff & { at?: number };
    if (value?.tool !== tool) return null;
    sessionStorage.removeItem(KEY);
    if (Date.now() - Number(value.at || 0) > TTL_MS) return null;
    return value as Extract<Handoff, { tool: T }>;
  } catch {
    return null;
  }
}
