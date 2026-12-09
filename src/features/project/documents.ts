import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { type ThesisJob, thesisId, thesisState, useTheses } from "@/features/account/accountApi";
import { api } from "@/lib/api";
import { SELECTABLE_KINDS } from "@/features/project/quickApi";
import { STAGE_NAMES } from "@/features/project/stageMeta";
import { supportHref } from "@/features/support/contacts";
import { fmtBJMonthDayTime, parseServerTime } from "@/lib/time";
import type { Deliverable, Project, Stage } from "@/types";

/** 「我的论文」只有一份清单（2026-10-03，C 端评审 P0-3）。
 *
 *  以前有两个“我的”：/projects 列的是论文（任务书、开题、初稿、修改、答辩都在一份里），个人中心「我的全文」列的是全文订单，
 *  两边对不上——老客户三篇里只有一篇两边都有。现在只留 /projects：每篇论文一张卡；全文订单挂在论文里的，由那篇论文的卡片
 *  说进度；不属于任何论文的订单（论文出现以前的老订单、对接接口直接下的单）另列一张卡，原来那张列表能做的事（看进度、
 *  下载、停下来了接着生成）一样不少。哪一单属于哪篇论文以服务端为准（GET /theses 每一单带 project_id，论文删了的也带着），
 *  老后端没有这个字段时退回按看得见的论文自己对。
 *
 *  每张卡只有一句人话 + 一个主按钮（照外卖订单的写法）：「初稿生成中 46% · 正在写第 3 章（9/21 节）」+「查看」，
 *  「任务书这次没生成成功 · 点开重试」+「去处理」。去处理 = 直接打开出问题的那一份、那一步，不是回到列表。 */

export type DocTone = "attention" | "running" | "done" | "idle";

export type DocAction =
  /** 站内链接：论文是那一份、那一步；论文外的订单是 /projects?order=…（打开它的详情：进度、接着生成、联系客服） */
  | { kind: "link"; label: string; to: string }
  /** 论文外的订单生成好了：直接下载 */
  | { kind: "download"; label: string; jobId: string };

export type DocItem = {
  key: string;
  type: "project" | "order";
  title: string;
  /** 卡片上那一句人话 */
  sentence: string;
  /** 短的那半句（首页“继续”条、个人中心的小字） */
  short: string;
  tone: DocTone;
  /** 正在生成时的百分比（画细进度条）；不在生成是 null */
  progress: number | null;
  action: DocAction;
  /** 点整张卡去哪：论文是那一份（出问题 / 正在生成的那一步）；订单是 /projects?order=…（打开它的详情） */
  href: string;
  /** 最近一次动静（排序用，毫秒） */
  activityAt: number;
  project?: Project;
  job?: ThesisJob;
};

export type DocCounts = { total: number; attention: number; running: number };

function clampPercent(value: unknown): number {
  const number = Math.round(Number(value) || 0);
  return Math.max(0, Math.min(100, number));
}

/** 服务端报的百分比是不是真进度。初稿按写完的节数、修改按改完的段落报，是真的；任务书、开题报告、文献综述、答辩稿、答辩 PPT
 *  只是几个写死的节点（backend/stage_documents.py：1 → 8 → 15 → 80 → 100，“正在撰写”整段停在 15%），照着画就是假百分比、
 *  还会从 15% 一下跳到 80%。这几环只说在做什么，不报数（用户反复说过的规矩：不编数字）。返回 0 = 不报。
 *  我的论文卡片、论文页、一键全出结果页都过这一道。 */
const REAL_PROGRESS_KINDS: ReadonlySet<string> = new Set(["draft", "revision"]);

export function stageProgress(kind: string, value: unknown): number {
  return REAL_PROGRESS_KINDS.has(kind) ? clampPercent(value) : 0;
}

function timeOf(value: unknown): number {
  return parseServerTime(value)?.getTime() ?? 0;
}

const CHINESE_NUMBERS: Record<string, string> = { 一: "1", 二: "2", 三: "3", 四: "4", 五: "5", 六: "6", 七: "7", 八: "8", 九: "9", 十: "10" };

/** 服务端那句具体进度（jobs._client_projection 放行的“正在撰写：3.2 问卷信度与效度分析（9/21）”）→ “正在写第 3 章（9/21 节）”。
 *  认不出章号的写“正在写第 9 节（共 21 节）”；别的进度句（正在规划大纲…、正在检索…）原样；那句通用的“全文正在生成…”只留
 *  “可以先关掉页面”（2026-10-15 起生成中不报“一般 X–Y 分钟”，用户：这个提示词全系统也不要加）。 */
export function progressDetail(message: string | undefined): string {
  const text = String(message || "").trim();
  if (!text) return "";
  if (text.startsWith("全文正在生成")) return "可以先关掉页面";
  const writing = /^正在撰写[:：]\s*(.*?)\s*[（(](\d+)\s*\/\s*(\d+)[）)]\s*$/.exec(text);
  if (writing) {
    const [, title, done, total] = writing;
    const numbered = /^(\d+)(?:\.\d+)*(?:\s|$)/.exec(title);
    const named = /^第\s*([0-9一二三四五六七八九十]+)\s*章/.exec(title);
    const raw = named?.[1] ?? "";
    const chapter = numbered?.[1] ?? (/^\d+$/.test(raw) ? raw : CHINESE_NUMBERS[raw] ?? "");
    return chapter ? `正在写第 ${chapter} 章（${done}/${total} 节）` : `正在写第 ${done} 节（共 ${total} 节）`;
  }
  return text.length <= 40 && /^正在|^已复用|^联网核验/.test(text) ? text.replace(/[…。]+$/, "") : "";
}

function stageHref(project: Project, kind: string): string {
  return `/projects/${project.id}?stage=${kind}`;
}

/** 这一步里正在跑 / 出问题的那一份（修改这一步每轮一份，取最新的） */
function liveDeliverable(stage: Stage, status: string): Deliverable | undefined {
  const items = stage.deliverables.filter((item) => item.status === status);
  return items[items.length - 1];
}

const QUICK_NAMES = STAGE_NAMES;
// 第九十九批：一键全出停在“问卷与数据”（等学生发放回收问卷）时卡片上的说法
const QUICK_WAITING_NAMES: Record<string, string> = { questionnaire: "问卷与数据" };

/** 一键全出（第九十八批 H）那一篇：链停下了说停在哪一步，在跑说跑到哪一步，跑完了就是全部完成（修改不在链里，不算没做完）。
 *  切到专业版（paused）的按专业版的说法。返回 null = 不归这里说 */
function quickItem(project: Project, base: Omit<DocItem, "sentence" | "short" | "tone" | "progress" | "action" | "href">): DocItem | null {
  const chain = project.quick;
  if (project.mode !== "quick" || !chain) return null;
  const home = `/projects/${project.id}`;
  if (chain.status === "blocked" && chain.block) {
    const name = QUICK_NAMES[chain.block.kind] || QUICK_WAITING_NAMES[chain.block.kind] || "这一步";
    if (chain.block.code === "questionnaire_data_needed") {
      return { ...base, sentence: "问卷出好了，等你发放回收后上传数据 · 点开看怎么做", short: "等问卷数据", tone: "attention", progress: null,
        action: { kind: "link", label: "去处理", to: home }, href: home };
    }
    return { ...base, sentence: `停在${name} · 点开看怎么继续`, short: `停在${name}`, tone: "attention", progress: null,
      action: { kind: "link", label: "去处理", to: home }, href: home };
  }
  if (chain.status === "done") {
    return { ...base, sentence: "全套已全部完成", short: "全部完成", tone: "done", progress: null,
      action: { kind: "link", label: "查看", to: home }, href: home };
  }
  if (chain.status !== "running") return null;
  const kinds: string[] = chain.kinds.length ? chain.kinds : [...SELECTABLE_KINDS];
  const done = kinds.filter((kind) => project.stages.find((stage) => stage.kind === kind)?.status === "done").length;
  const current = project.stages.find((stage) => stage.kind === chain.current);
  const live = current ? liveDeliverable(current, "in_progress") : undefined;
  const percent = live ? stageProgress(chain.current, live.progress) : 0;
  const name = QUICK_NAMES[chain.current] || "下一步";
  const note = chain.notes?.[chain.current] || "";
  const detail = live ? (percent > 0 ? `正在做${name} ${percent}%` : `正在做${name}`) : note ? `${name}：${note.replace(/[…。]+$/, "")}` : `正在准备${name}`;
  const overall = Math.round(((done + percent / 100) / Math.max(1, kinds.length)) * 100);
  return { ...base, sentence: `全套 ${done}/${kinds.length} · ${detail}`, short: `全套 ${done}/${kinds.length}`, tone: "running",
    progress: overall, action: { kind: "link", label: "查看", to: home }, href: home };
}

/** 这篇论文里还要过问的那几环（2026-10-16 已有 / 需要 / 不需要）：不需要的收起；客户说“已有”、又不用传上来的（答辩稿 /
 *  答辩 PPT）也不算还没做完。我的论文卡片的进度、论文页的「下一步：xx」和默认打开哪一环都按这一份——以前卡片说“全部完成”，
 *  论文页还在指“下一步：答辩稿”，点进去是“你说已有，这一步不用做”。 */
export function workingStages(stages: Stage[]): Stage[] {
  return stages.filter((stage) => stage.status !== "skipped"
    && !(stage.plan === "have" && stage.uploadable === false && stage.status === "not_started"));
}

/** 这篇论文的全文是不是一单生成好的、之后没有改出新版：是就回那一单的任务号（卡片上直接下载它），否则空串。
 *  有改好的修改稿、或初稿是客户自己传的，最新的那份不是这一单，不在卡片上替他挑，点进去下载 */
function finishedThesisJob(project: Project): string {
  const revised = project.stages.find((stage) => stage.kind === "revision")?.deliverables
    .some((item) => item.status === "done" && item.has_file);
  if (revised) return "";
  const draft = project.stages.find((stage) => stage.kind === "draft");
  const latest = draft?.deliverables.filter((row) => row.status === "done" && row.has_file).pop();
  return latest?.job_id ?? "";
}

/** 一篇论文那张卡：一句人话 + 一个主按钮。先说出了问题的，再说正在生成的，再说做到了哪一步 */
function projectItem(project: Project): DocItem {
  const visible = workingStages(project.stages);
  const base = {
    key: `project:${project.id}`,
    type: "project" as const,
    title: project.title || "还没定题目",
    project,
    activityAt: Math.max(
      timeOf(project.updated_at),
      timeOf(project.created_at),
      ...project.stages.flatMap((stage) => stage.deliverables.flatMap((item) => [timeOf(item.created_at), timeOf(item.finished_at)])),
    ),
  };

  const quick = quickItem(project, base);
  if (quick) return quick;

  const failed = visible.find((stage) => stage.status === "error");
  if (failed) {
    const to = stageHref(project, failed.kind);
    const draft = failed.kind === "draft";
    return {
      ...base,
      sentence: draft ? "初稿停下来了，进度都保存着 · 点开看怎么继续" : `${failed.name}这次没生成成功 · 点开重试`,
      short: draft ? "初稿停下来了" : `${failed.name}没生成成功`,
      tone: "attention",
      progress: null,
      action: { kind: "link", label: "去处理", to },
      href: to,
    };
  }

  // 初稿最要紧（要 20–60 分钟），同时有别的步骤在跑也先说它
  const running = visible.find((stage) => stage.kind === "draft" && stage.status === "in_progress")
    ?? visible.find((stage) => stage.status === "in_progress");
  if (running) {
    const item = liveDeliverable(running, "in_progress");
    const percent = stageProgress(running.kind, item?.progress);
    const withPercent = (head: string) => (percent > 0 ? `${head} ${percent}%` : head);
    let sentence: string;
    let short: string;
    if (running.kind === "draft") {
      if (item?.client_state === "finalizing") {
        sentence = short = "初稿快好了：正在按学校模板排版";
      } else if (item?.client_state === "recovering") {
        // 自动恢复中的那一单：服务端已经按进行中给（projects.effective_status），这里说人话
        sentence = "初稿中途断了一下，正在接着写";
        short = "初稿正在接着写";
      } else {
        const detail = progressDetail(item?.message);
        short = withPercent("初稿生成中");
        sentence = detail ? `${short} · ${detail}` : short;
      }
    } else if (running.kind === "revision") {
      sentence = short = withPercent("正在按意见修改");
    } else {
      sentence = short = withPercent(`${running.name}生成中`);
    }
    const to = stageHref(project, running.kind);
    return { ...base, sentence, short, tone: "running", progress: percent, action: { kind: "link", label: "查看", to }, href: to };
  }

  const home = `/projects/${project.id}`;
  // 一条交付记录都没有 = 还没选起点；选过起点（哪怕初稿向导填到一半，那一步还算“未开始”）就说进行到哪一步
  if (project.onboarded === false) {
    return {
      ...base,
      sentence: "还没开始 · 点开说说已经有什么、还需要什么",
      short: "还没开始",
      tone: "idle",
      progress: null,
      action: { kind: "link", label: "开始", to: home },
      href: home,
    };
  }
  const nextIndex = visible.findIndex((stage) => stage.status !== "done");
  if (nextIndex < 0) {
    // 全文是一单生成的、之后没改过（只买了全文的那种，2026-11-29）：卡片上直接“下载”，和放进论文以前那张订单卡一样
    const thesisJob = finishedThesisJob(project);
    return {
      ...base,
      sentence: thesisJob ? "全部完成 · 全文可以下载了" : "全部完成",
      short: "全部完成",
      tone: "done",
      progress: null,
      action: thesisJob ? { kind: "download", label: "下载", jobId: thesisJob } : { kind: "link", label: "查看", to: home },
      href: home,
    };
  }
  const next = visible[nextIndex];
  const previous = nextIndex > 0 ? visible[nextIndex - 1] : undefined;
  // 客户说已有、还没传：下一步是把它传上来
  const nextName = next.awaiting_upload ? `上传${next.name}` : next.name;
  return {
    ...base,
    sentence: previous?.status === "done" ? `${previous.name}已完成 · 下一步：${nextName}` : `进行到：${nextName}`,
    short: `进行到：${nextName}`,
    tone: "idle",
    progress: null,
    action: { kind: "link", label: "继续", to: home },
    href: home,
  };
}

export function orderHref(jobId: string): string {
  return `/projects?order=${encodeURIComponent(jobId)}`;
}

/** 不属于任何论文的全文订单那张卡 */
export function orderItem(job: ThesisJob): DocItem {
  const id = thesisId(job);
  const state = thesisState(job);
  const percent = clampPercent(job.progress);
  const href = orderHref(id);
  const base = {
    key: `order:${id || job.created_at || ""}`,
    type: "order" as const,
    title: job.title || "未命名论文",
    job,
    href,
    activityAt: Math.max(timeOf(job.created_at), timeOf(job.finished_at)),
  };
  if (state === "done") {
    if (job.artifact_available === false) {
      return { ...base, sentence: "全文文件已过保存期 · 需要可以联系客服", short: "文件已过保存期", tone: "idle", progress: null,
        action: { kind: "link", label: "联系客服", to: supportHref("thesis_aftersale") } };
    }
    // 天数是向上取整给的（剩 23 小时也是 1 天，P2-34）：只剩最后一天时写出几点前要下载，不说“今天”——到期可能在明天早上
    const days = job.days_left;
    const deadline = job.expires_at ? fmtBJMonthDayTime(job.expires_at) : "";
    const tail = typeof days === "number" && days <= 7
      ? days > 1 ? ` · 还能下载 ${days} 天` : deadline ? ` · ${deadline} 前记得下载` : " · 最后一天能下载"
      : "";
    return { ...base, sentence: `全文已生成，可以下载了${tail}`, short: "全文已生成", tone: "done", progress: null,
      action: { kind: "download", label: "下载", jobId: id } };
  }
  if (state === "needs_action") {
    return { ...base, sentence: "全文停下来了，进度都保存着 · 点开看怎么继续", short: "全文停下来了", tone: "attention", progress: null,
      action: { kind: "link", label: "去处理", to: href } };
  }
  let sentence: string;
  let short: string;
  if (state === "recovering") {
    sentence = "全文中途断了一下，正在接着写";
    short = "全文正在接着写";
  } else if (job.client_state === "finalizing") {
    sentence = short = "全文快好了：正在按学校模板排版";
  } else {
    short = percent > 0 ? `全文生成中 ${percent}%` : "全文生成中";
    const detail = progressDetail(job.client_message);
    sentence = detail ? `${short} · ${detail}` : short;
  }
  return { ...base, sentence, short, tone: "running", progress: percent, action: { kind: "link", label: "查看", to: href } };
}

/** 不属于任何论文的全文订单（服务端说了属于哪篇论文就以它为准；老后端没说，按看得见的论文自己对） */
export function looseOrders(projects: Project[], jobs: ThesisJob[]): ThesisJob[] {
  const linkedJobs = new Set<string>();
  const linkedFlows = new Set<string>();
  for (const project of projects) {
    for (const stage of project.stages) {
      for (const item of stage.deliverables) {
        if (item.job_id) linkedJobs.add(item.job_id);
        if (item.workflow_id) linkedFlows.add(item.workflow_id);
      }
    }
  }
  return jobs.filter((job) => {
    if (typeof job.project_id === "string") return !job.project_id;
    return !linkedJobs.has(thesisId(job)) && !(job.workflow_id && linkedFlows.has(job.workflow_id));
  });
}

/** 服务端已经排好序的一页论文 → 卡片（不重排）；loose 是要并进来的论文外订单（按最近有动静插进去） */
export function pageDocuments(projects: Project[], loose: ThesisJob[]): DocItem[] {
  const items = projects.map(projectItem);
  for (const order of loose.map(orderItem)) {
    const at = items.findIndex((item) => item.activityAt < order.activityAt);
    if (at < 0) items.push(order);
    else items.splice(at, 0, order);
  }
  return items;
}

/** 论文 + 不属于任何论文的订单 → 一份清单，最近有动静的在前 */
export function buildDocuments(projects: Project[], jobs: ThesisJob[]): DocItem[] {
  const linkedJobs = new Set<string>();
  const linkedFlows = new Set<string>();
  for (const project of projects) {
    for (const stage of project.stages) {
      for (const item of stage.deliverables) {
        if (item.job_id) linkedJobs.add(item.job_id);
        if (item.workflow_id) linkedFlows.add(item.workflow_id);
      }
    }
  }
  const loose = jobs.filter((job) => {
    // 服务端说了属于哪篇论文（论文删了的也说）就以它为准；老后端没说，按看得见的论文自己对
    if (typeof job.project_id === "string") return !job.project_id;
    return !linkedJobs.has(thesisId(job)) && !(job.workflow_id && linkedFlows.has(job.workflow_id));
  });
  const items = [...projects.map(projectItem), ...loose.map(orderItem)];
  return items.sort((a, b) => b.activityAt - a.activityAt);
}

export function countDocuments(items: DocItem[]): DocCounts {
  return {
    total: items.length,
    attention: items.filter((item) => item.tone === "attention").length,
    running: items.filter((item) => item.tone === "running").length,
  };
}

/** 「我的论文」的筛选条件（第九十八批 H）：都写在地址栏上（刷新、返回都在，链接能发给别人看同一个筛选） */
export type ListFilters = { q: string; status: string; mode: string; sort: string; school: string; major: string };
export type ProjectPage = {
  projects: Project[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
  has_more: boolean;
  counts: Record<string, number>;
  facets: { schools: string[]; majors: string[] };
  states: Record<string, string>;
};
export const LIST_PAGE_SIZE = 24;

function busyProject(project: Project): boolean {
  return project.stages.some((stage) => stage.status === "in_progress") || (project.mode === "quick" && project.quick?.status === "running");
}

/** 服务端筛选、分页的那份列表（GET /projects 带参数）：一页 24 篇，「加载更多」往后接；有在生成的每 15 秒刷新一次 */
export function useProjectPages(filters: ListFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: ["projects", "page", filters],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
      params.set("page", String(pageParam));
      params.set("page_size", String(LIST_PAGE_SIZE));
      return api.get<ProjectPage>(`/projects?${params.toString()}`);
    },
    getNextPageParam: (last) => (last.has_more ? last.page + 1 : undefined),
    enabled,
    placeholderData: (previous) => previous,
    refetchInterval: (query) => {
      const pages = (query.state.data as { pages?: ProjectPage[] } | undefined)?.pages ?? [];
      return pages.some((page) => page.projects.some(busyProject)) ? 15000 : false;
    },
  });
}

/** 论文列表：有在生成的就每 15 秒再读一次（卡片上的进度跟着走），都停了就不轮询 */
export function useProjectList(enabled = true) {
  return useQuery({
    queryKey: ["projects"],
    queryFn: () => api.get<{ projects: Project[] }>("/projects"),
    enabled,
    // 初稿那一单自动恢复中服务端已经按进行中给（projects.effective_status），不再另转一道
    refetchInterval: (query) => {
      const data = query.state.data as { projects?: Project[] } | undefined;
      const busy = (data?.projects ?? []).some(busyProject);
      return busy ? 15000 : false;
    },
  });
}

/** 「我的论文」那份清单。论文读不出来算整页没读出来（LoadError）；订单读不出来只少了论文外的那几张卡（ordersError） */
export function useMyDocuments(enabled = true) {
  const projects = useProjectList(enabled);
  const orders = useTheses(enabled);
  const items = useMemo(
    () => buildDocuments(projects.data?.projects ?? [], orders.data ?? []),
    [projects.data, orders.data],
  );
  return {
    items,
    counts: countDocuments(items),
    isLoading: projects.isLoading || (orders.isLoading && !orders.isError),
    isError: projects.isError && !projects.data,
    error: projects.error,
    ordersError: orders.isError && !orders.data,
    isFetching: projects.isFetching,
    refetch: () => {
      void projects.refetch();
      void orders.refetch();
    },
  };
}
