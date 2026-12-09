/** 论文单元对话的“思考过程”：一轮里助手看了什么、做了什么（灰字步骤）和边做边说的话。
 *
 *  2026-11-23 老板：“感觉很急，思考过程可以思考完做一下合并，思考的时候可展示给用户”。以前每一步一行灰字，一轮十几行刷屏；
 *  现在进行中是一个“正在思考”区块，做完合成一行可展开的摘要（“思考并处理了 12 步 · 用时 46 秒”）。
 *
 *  连着的同类步骤合成一行：“看了 单元概况”“看了 参考文献”→“看了 2 个文件：单元概况、参考文献”。规则和后端
 *  backend/agent_stream.py 的 merge_step 一字不差（后端存下来的已经合过；历史消息、流式过来的一条条原样步骤这里再合一遍，
 *  合过的再合结果不变）。 */

const FAMILIES: [prefix: string, verb: string, unit: string][] = [
  ["看了图：", "看了", "张图"],
  ["看了网页：", "看了", "个网页"],
  ["搜了网页：", "搜了", "次网页"],
  ["在资料里查了", "在资料里查了", "处"],
  ["看了 ", "看了", "个文件"],
  ["写了 ", "写了", "个文件"],
];
const NAMES_MAX = 4;
const MERGED = /^(\S+?) (\d+) (个文件|张图|次网页|个网页|处)：(.+)$/;

type Parts = { verb: string; unit: string; count: number; names: string[]; more: boolean };

function parts(label: string): Parts | null {
  const merged = MERGED.exec(label);
  if (merged) {
    const more = merged[4].endsWith(" 等");
    const names = (more ? merged[4].slice(0, -2) : merged[4]).split("、").filter(Boolean);
    return { verb: merged[1], unit: merged[3], count: Number(merged[2]), names, more };
  }
  for (const [prefix, verb, unit] of FAMILIES) {
    if (label.startsWith(prefix) && label.length > prefix.length) {
      const name = label.slice(prefix.length).trim().replace(/^“|”$/g, "");
      return name ? { verb, unit, count: 1, names: [name], more: false } : null;
    }
  }
  return null;
}

export function mergeStep(previous: string, label: string): string | null {
  const first = parts(previous);
  const second = parts(label);
  if (!first || !second || first.verb !== second.verb || first.unit !== second.unit) return null;
  const names = [...first.names];
  for (const name of second.names) if (!names.includes(name)) names.push(name);
  const more = first.more || second.more || names.length > NAMES_MAX;
  return `${first.verb} ${first.count + second.count} ${first.unit}：${names.slice(0, NAMES_MAX).join("、")}${more ? " 等" : ""}`;
}

/** 一步算几步：合过的“看了 3 个文件”算 3 步。 */
export function stepWeight(label: string): number {
  const merged = MERGED.exec(label);
  return merged ? Number(merged[2]) : 1;
}

/** 思考过程里的一行：step 是做了一步（打勾的灰字）；said 是边做边说的话（淡一点的正文）。 */
export type ThoughtLine = { key: string; kind: "step" | "said"; text: string };

/** 把一串思考过程整理一遍：连着重复的步骤去掉、连着的同类合成一行；说的话原样。 */
export function tidyThoughts(lines: ThoughtLine[]): ThoughtLine[] {
  const out: ThoughtLine[] = [];
  for (const line of lines) {
    const last = out[out.length - 1];
    if (line.kind === "step" && last?.kind === "step") {
      if (last.text === line.text) continue;
      const joined = mergeStep(last.text, line.text);
      if (joined) {
        out[out.length - 1] = { ...last, text: joined };
        continue;
      }
    }
    out.push(line);
  }
  return out;
}

export function countSteps(lines: ThoughtLine[]): number {
  return lines.reduce((sum, line) => sum + (line.kind === "step" ? stepWeight(line.text) : 0), 0);
}

export function durationLabel(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 1) return "";
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole} 秒`;
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return rest ? `${minutes} 分 ${rest} 秒` : `${minutes} 分钟`;
}

/** 摘要那一行：“思考并处理了 12 步 · 用时 46 秒”；只有说的话、没有步骤的是“思考了一下”。 */
export function thoughtSummary(lines: ThoughtLine[], seconds?: number | null): string {
  const steps = countSteps(lines);
  const head = steps > 0 ? `思考并处理了 ${steps} 步` : "思考了一下";
  const spent = durationLabel(seconds);
  return spent ? `${head} · 用时 ${spent}` : head;
}

type GroupableMessage = { id: string; role: string; text: string; at: string; interim?: boolean };

export type ChatRow<M> = { kind: "message"; message: M } | { kind: "thoughts"; id: string; lines: ThoughtLine[]; seconds: number | null };

function secondsBetween(from?: string, to?: string): number | null {
  if (!from || !to) return null;
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return (end - start) / 1000;
}

/** 历史消息按轮次分组：连着的 tool 类消息（灰字步骤、边做边说的话）收成一个“思考过程”，用时从这一轮学生那句话算到
 *  思考后面的第一条消息（回复 / 卡片）。 */
export function groupThoughts<M extends GroupableMessage>(messages: M[]): ChatRow<M>[] {
  const rows: ChatRow<M>[] = [];
  let lastUserAt = "";
  let index = 0;
  while (index < messages.length) {
    const item = messages[index];
    if (item.role !== "tool") {
      if (item.role === "user") lastUserAt = item.at;
      rows.push({ kind: "message", message: item });
      index += 1;
      continue;
    }
    const group: ThoughtLine[] = [];
    const firstId = item.id;
    let lastAt = item.at;
    while (index < messages.length && messages[index].role === "tool") {
      const step = messages[index];
      if (step.text?.trim()) group.push({ key: step.id, kind: step.interim ? "said" : "step", text: step.text });
      lastAt = step.at;
      index += 1;
    }
    const next = messages[index];
    const end = next && next.role !== "user" && next.role !== "event" ? next.at : lastAt;
    rows.push({ kind: "thoughts", id: `thoughts-${firstId}`, lines: tidyThoughts(group), seconds: secondsBetween(lastUserAt || firstAtOf(group, messages), end) });
  }
  return rows;
}

function firstAtOf(group: ThoughtLine[], messages: GroupableMessage[]): string {
  const first = group[0];
  return first ? messages.find((item) => item.id === first.key)?.at ?? "" : "";
}
