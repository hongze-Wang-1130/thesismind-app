import type { Location, NavigationType } from "react-router-dom";

/** 这个标签页里，站内每一条历史记录是哪一页——「返回」要知道“上一页”是谁、能不能退回去。
 *
 *  浏览器不让网页读历史记录里别的条目，只能自己记：路由每走一步（components/BackLink.tsx 的 NavTrailRecorder），
 *  按 history.state.idx（React Router 给每条记录编的序号，刷新、前进后退都还在）把“这一条的地址、它是从哪一条点过来的”
 *  记进 sessionStorage（只在这个标签页里、关了就没）。往回找上一页时顺着“从哪一条点过来”一条条对：对得上才算知道，
 *  对不上（存储被禁、换过文档）就只知道“有上一条、不知道是哪页”。
 *
 *  为什么不直接 navigate(-1)：同一页里也会留下几条记录（初稿向导的每一步、论文里换步骤），点「返回」应该回到进这一页之前
 *  的那一页，而不是上一步；而且要写得出“返回 我的论文”，得知道上一页是谁。 */

type Entry = {
  /** React Router 给这条记录的 key（location.key） */
  key: string;
  /** 站内地址：路径 + 查询参数（不带 basename） */
  path: string;
  /** 从哪一条点过来的（那一条的 key）；不知道是 null */
  prev: string | null;
  /** 这一页自己报的名字（论文题目、模板名……），下一页的“返回 xx”用 */
  title?: string;
};
type Trail = Record<string, Entry>;
type Loc = Pick<Location, "key" | "pathname" | "search">;

const STORE = "nav-trail-v1";
/** 只留当前这条往前的这么多条：再往前的用不上 */
const KEEP = 80;
/** sessionStorage 用不了（隐私模式、被禁）时退到内存：刷新前还认得 */
let memory: Trail = {};

function load(): Trail {
  try {
    const raw = sessionStorage.getItem(STORE);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Trail;
    }
  } catch {
    /* 读不了就用内存里的 */
  }
  return memory;
}

function save(trail: Trail) {
  memory = trail;
  try {
    sessionStorage.setItem(STORE, JSON.stringify(trail));
  } catch {
    /* 存不了就只记在内存里 */
  }
}

/** 这条地址在历史记录里的序号（React Router 写在 history.state.idx）；这个页面打开以来的第一条是 0。
 *  -1：浏览器里已经是另一条了——路由换页是放在 startTransition 里的，地址先变、新页面后画，这中间旧页面再渲染一次时
 *  拿到的序号是新的，不能拿来算旧页面的上一页。 */
function indexOf(location: Loc): number {
  try {
    const state = window.history.state as { idx?: unknown; key?: unknown } | null;
    const key = typeof state?.key === "string" ? state.key : "default";
    if (key !== location.key) return -1;
    const idx = state?.idx;
    return typeof idx === "number" && Number.isInteger(idx) && idx > 0 ? idx : 0;
  } catch {
    return -1;
  }
}

/** 当前这条记录应当记成什么样——还没记上也算得出来（往前走一步就是从上一条点过来的），
 *  所以页面在路由刚换好的这一帧就能说出“返回 xx”，不用等记录器的 effect。 */
function entryFor(trail: Trail, idx: number, location: Loc, action: NavigationType): Entry {
  const path = location.pathname + location.search;
  const existing = trail[idx];
  if (existing && existing.key === location.key) return { ...existing, path };
  if (action === "PUSH") return { key: location.key, path, prev: trail[idx - 1]?.key ?? null };
  // 原地替换（登录完换成要去的页、新建完换成编辑页）：往回的那一条没变。
  // 被替换的那一条可能根本没记上：路由换页放在 startTransition 里，往前叠一条紧接着又原地替换（页面一挂上就改地址），
  // React 只画最后那个地址。序号大于 0 的记录都是从前一条点过来的，就认前一条
  if (action === "REPLACE") return { key: location.key, path, prev: existing ? existing.prev : (trail[idx - 1]?.key ?? null) };
  return { key: location.key, path, prev: null };
}

/** 记一条：路由每换一次地址（components/BackLink.tsx 的 NavTrailRecorder），或这一页报了名字 */
export function recordNavigation(location: Loc, action: NavigationType, title?: string) {
  const idx = indexOf(location);
  if (idx < 0) return;
  const trail = load();
  const entry = entryFor(trail, idx, location, action);
  const next: Trail = {};
  for (const [key, value] of Object.entries(trail)) {
    const index = Number(key);
    // 往前走了一步：浏览器扔掉了“前进”那几条，这里也扔；太早的不留
    if (action === "PUSH" && index > idx) continue;
    if (index < idx - KEEP) continue;
    next[key] = value;
  }
  next[idx] = title ? { ...entry, title } : entry;
  save(next);
}

/** 这一页报个名字（论文题目、模板名），下一页的“返回 xx”就用它 */
export function rememberTitle(location: Loc, action: NavigationType, title: string) {
  const idx = indexOf(location);
  if (idx < 0) return;
  const current = load()[idx];
  if (current && current.key === location.key && current.title === title) return;
  recordNavigation(location, action, title);
}

export type Previous = {
  /** 往回退几条（负数），给 navigate(delta) */
  delta: number;
  /** 那一页的站内地址；不知道是哪页时没有 */
  path?: string;
  /** 那一页报过的名字 */
  title?: string;
};

/** 站内的上一页：往回数，跳过 skip 说不算的（同一页里的几步、登录这类过路页）。
 *  null：这一页之前没有站内的记录（直接打开、刷新后的第一条、从外站点进来）。 */
export function previousPage(location: Loc, action: NavigationType, skip: (path: string) => boolean): Previous | null {
  const idx = indexOf(location);
  if (idx <= 0) return null;
  const trail = load();
  let current = entryFor(trail, idx, location, action);
  for (let index = idx - 1; index >= 0; index -= 1) {
    const entry = trail[index];
    // 对不上：知道往回还有一条，不知道是哪页
    if (!entry || !current.prev || current.prev !== entry.key) return { delta: index - idx };
    if (!skip(entry.path)) return { delta: index - idx, path: entry.path, title: entry.title };
    current = entry;
  }
  return null;
}

/** 紧挨着的上一条记录（不跳过任何东西）：向导的「上一步」看它是不是正好是上一步，是就退回去，不再往前叠一条 */
export function previousEntry(location: Loc, action: NavigationType): string | null {
  const idx = indexOf(location);
  if (idx <= 0) return null;
  const trail = load();
  const current = entryFor(trail, idx, location, action);
  const entry = trail[idx - 1];
  return entry && current.prev && current.prev === entry.key ? entry.path : null;
}
