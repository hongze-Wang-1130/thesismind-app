import { useQuery } from "@tanstack/react-query";

import { api, type UploadOptions } from "@/lib/api";

/** 「毕业设计 → 毕设开发」的接口（backend/capstone_routes.py）。技术名（框架、数据库）一律从接口来，前端代码里不写。 */

/** 档位只有两档（用户 10-21：不要“部分自动”）：自动开发 / 专人对接。老接口回来的别的值一律当专人对接（{@link isAuto}） */
export type Tier = "auto" | "handoff";
export const isAuto = (tier: string | undefined | null) => tier === "auto";

export type Deliverable = {
  id: string;
  name: string;
  summary: string;
  software: string[];
  tier: Tier;
  tier_label: string;
  live: boolean;
  enabled: boolean;
  group: string;
  icon: string;
  system_does: string[];
  human_does: string[];
  inputs: string[];
  notes: string[];
  route: "dev" | "handoff";
  route_note: string;
};

export type Capabilities = {
  groups: { id: string; name: string }[];
  tiers: { id: Tier; label: string; hint: string }[];
  deliverables: Deliverable[];
  major: { major: string; category: string; basis: string; selected: string[] };
  selected: string[];
};

export type StackOption = {
  id: string; label: string; desc: string; live: boolean; forms: string[]; pages: number; paused?: boolean;
  /** “做成什么”那一步的选项带交付物图标名（DeliverableIcon） */
  icon?: string;
};
export type StackStep = { key: "form" | "backend" | "frontend" | "database" | "extras"; title: string; hint: string };
export type Stack = { form: string; backend: string; frontend: string; database: string; extras: string[] };
export type StackOptions = {
  steps: StackStep[];
  options: Record<StackStep["key"], StackOption[]>;
  popular: { id: string; label: string; note: string; stack: Stack }[];
  defaults: Record<string, Omit<Stack, "form">>;
  preselect: { stack: Stack; detected: string[]; unavailable: string[]; matched: boolean };
  open: boolean;
};
export type TreeLine = { path: string; depth: number; note: string; dir: boolean };
export type StackPreview = {
  stack: Stack;
  labels: Record<string, string | string[]>;
  tree: TreeLine[];
  pages: number;
  difficulty: string;
  price: { min_yuan: string; max_yuan: string; tier_min: string; tier_max: string; enabled: boolean };
  open: boolean;
};

export type SpecFunction = { name: string; module: string };
export type SpecRole = { name: string; functions: SpecFunction[] };
export type SpecPage = { id?: string; role: string; title: string; function: string; kind: string };
export type SpecColumn = { name: string; column: string; type: string; note: string };
export type SpecTable = { name: string; entity: string; en: string; comment: string; columns: SpecColumn[] };
export type SpecRelationship = { a: string; b: string; name: string; type: string };
export type Feedback = { id: string; title: string; detail: string; options: { id: string; label: string }[]; choice: string };
export type Spec = {
  system_name: string;
  summary: string;
  roles: SpecRole[];
  pages: SpecPage[];
  tables: SpecTable[];
  relationships: SpecRelationship[];
  rules: string[];
  feedback: Feedback[];
};

export type QuoteLine = { key: string; name: string; amount_yuan: string; note: string };
export type Quote = {
  enabled: boolean;
  points: number;
  tier: { key: string; name: string };
  factor: string;
  base_yuan: string;
  total_yuan: string;
  lines: QuoteLine[];
  metrics: { roles: number; functions: number; pages: number; tables: number };
  addons: { key: string; name: string; amount_yuan: string }[];
};
/** 加项：live false + soon = 开发引擎现在做不了（“即将开放”、选不了；backend/capstone_pricing.offers） */
export type AddonOffer = {
  key: string; name: string; kind: "fixed" | "percent"; price_yuan: string; percent: number; description: string;
  live?: boolean; soon?: boolean;
};

export type StageView = { key: string; name: string; note: string; state: "waiting" | "running" | "done" | "failed"; message: string; at: string };
export type Artifact = { kind: string; file_id: string; name: string; summary: Record<string, string | number> };
export type EventView = { id: number; stage: string; stage_name: string; status: string; message: string; artifacts: Artifact[]; at: string };
export type FileView = {
  id: string;
  kind: string;
  name: string;
  size: number;
  stage: string;
  media_type: string;
  meta: Record<string, string | number>;
  downloads_left: number;
  /** 次数上限、已经下了几次；downloadable：现在点下载能不能成（没锁、有次数、这一单没整单退款）。老后端没有这三个 */
  downloads_limit?: number;
  downloads_used?: number;
  downloadable?: boolean;
  locked: boolean;
  preview: boolean;
  at: string;
};

export type OrderStatus = "draft" | "waitlist" | "developing" | "demo_ready" | "delivered" | "failed" | "cancelled";

export type CapstoneOrder = {
  id: string;
  title: string;
  major: string;
  school: string;
  description: string;
  source: "stack" | "upload" | "project";
  source_name: string;
  project_id: string;
  deliverables: { id: string; name: string }[];
  stack: Stack;
  stack_labels: Record<string, string | string[]>;
  stack_line: string;
  /** 存下的那一套里现在选不了的（开发引擎做不了、后台暂停）的名字；没定稿时页面上提示换成 stack_line 那一套再下单 */
  stack_unsupported?: string[];
  addons: string[];
  /** 存下的加项里开发引擎现在做不了的名字；没定稿时页面上提示去掉再下单 */
  addons_unsupported?: string[];
  spec: Spec | null;
  spec_version: number;
  er: { entities: { name: string; attrs: string[] }[]; relationships: SpecRelationship[] } | null;
  page_kinds: Record<string, string>;
  interpret: { status: "idle" | "running" | "done" | "failed"; error: string; at: string | null };
  locked: boolean;
  locked_at: string | null;
  locked_hash: string;
  status: OrderStatus;
  status_label: string;
  current_stage: string;
  stages: StageView[];
  events: EventView[];
  files: FileView[];
  /** 整单退款了：文件照常列（看得到交付过什么），下载一律 410 order_refunded；downloads_closed_message 是给客户的那一句 */
  refunded?: boolean;
  downloads_closed_message?: string;
  demo_confirmed_at: string | null;
  waitlist: boolean;
  /** 开放下单后通知过的时间（每单一次）；notice 非空 = 现在可以下单了（单上那条提示） */
  notified_at: string | null;
  notice: string;
  quote: Quote | null;
  addon_offers: AddonOffer[];
  open: boolean;
  closed_message: string;
  created_at: string;
  updated_at: string;
  /** 没做成 / 已取消、还没按原需求重新提交过：能“按原需求重新提交”（复制出一张新单，原单和退款不动） */
  can_resubmit?: boolean;
  /** 这一单按原需求重新提交出来的新单号（客户没删的） */
  resubmitted_as?: string;
  /** 这一单是按哪一单的原需求重新提交的 */
  resubmitted_from?: string;
  /** 退回需求确认的单（上一次没做成、钱已退回）上那一句 */
  retry_notice?: string;
};

export type OrderListItem = {
  id: string;
  title: string;
  status: OrderStatus;
  status_label: string;
  stack_line: string;
  deliverables: string[];
  current_stage: string;
  created_at: string;
  /** 点过“开放后通知我”、通知过、现在开放着、还没下单 */
  ready: boolean;
  notified_at: string | null;
};

export type OrdersReply = { items: OrderListItem[]; open: boolean; counts: { total: number; ready: number } };

/** 「毕业设计」首页上的一项交付物（门类抽屉里一行、判断结果的候选）：短名、图标、走哪条路；不带长说明（首页少字） */
export type HomeItem = {
  id: string;
  name: string;
  short: string;
  icon: string;
  group: string;
  /** 所在的门类（backend/capstone_home.py 的 CATEGORIES） */
  category: string;
  route: "dev" | "handoff";
  tier: Tier;
  tier_label: string;
  live: boolean;
  enabled: boolean;
  software: string[];
  /** 能自动开发的：默认技术栈（后端 / 前端 / 数据库）的名字，摆 logo 用 */
  logos?: string[] | null;
};
/** 门类卡（各专业同样大小）：短名、小画面、状态（只是状态，不排主次；只有两种）、这一类由谁来做的一句、常用软件、交付物 */
export type HomeCategory = {
  id: string;
  name: string;
  scene: string;
  icon: string;
  /** dev：有能自动开发的（也可以找专人做）；handoff：专人对接 */
  state: "dev" | "handoff";
  state_label: string;
  /** 这一类由谁来做、做到哪（后台「文案」可改） */
  pitch: string;
  logos: string[];
  items: HomeItem[];
};
export type CopyPoint = { title: string; text: string };
/** 各页共用的那几句话（backend/capstone_copy.py，后台「文案」可改）：标题副标题、交给专人的放心点、自动开发给什么 */
export type HomeCopy = {
  texts: Record<
    | "home_title" | "home_subtitle" | "state_dev" | "state_handoff" | "dev_heading" | "handoff_heading" | "trust_heading"
    | "handoff_cta" | "handoff_hint" | "handoff_title" | "handoff_subtitle",
    string
  >;
  trust: CopyPoint[];
  dev_points: CopyPoint[];
};
/** lead：按个人资料里的专业排到最前的门类（只是默认排序，没填专业是空的） */
export type HomeView = { categories: HomeCategory[]; examples: string[]; lead: string[]; open: boolean; copy: HomeCopy };
/** 按题目判断的结果（backend/capstone_suggest.py）：判得出给 pick（能自动开发的带 stack），判不出给 2—3 个候选 */
export type SuggestReply = {
  title: string;
  decided: boolean;
  pick: HomeItem | null;
  candidates: HomeItem[];
  stack: Stack | null;
  basis: string;
};

/** 首页摆什么（门类卡的顺序、短名、logo、题目举例都是后台「毕业设计首页」配的；个人资料里的专业只影响排序） */
export function useCapstoneHome() {
  return useQuery({
    queryKey: ["capstone", "home"],
    queryFn: () => api.get<HomeView>("/capstone/home"),
    staleTime: 5 * 60 * 1000,
  });
}

export function suggestByTitle(title: string) {
  return api.post<SuggestReply>("/capstone/suggest", { title });
}

/** ``form``：首页按题目判断好的形态，选技术栈页按它预选；``description``：一并认里面写的技术（从成品“照这件起步”带来的） */
export function useStackOptions(title: string, form = "", description = "") {
  return useQuery({
    queryKey: ["capstone", "stack-options", title, form, description],
    queryFn: () => api.get<StackOptions>(`/capstone/stack/options?${new URLSearchParams({ title, form, description: description.slice(0, 600) }).toString()}`),
    staleTime: 60 * 1000,
    placeholderData: (previous) => previous,
  });
}

export function fetchPreview(stack: Stack) {
  return api.post<StackPreview>("/capstone/stack/preview", { stack });
}

export function useOrders(enabled = true) {
  return useQuery({
    queryKey: ["capstone", "orders"],
    queryFn: () => api.get<OrdersReply>("/capstone/orders"),
    enabled,
    staleTime: 30 * 1000,
  });
}

export function useOrder(id: string) {
  return useQuery({
    queryKey: ["capstone", "order", id],
    queryFn: () => api.get<CapstoneOrder>(`/capstone/orders/${encodeURIComponent(id)}`),
    enabled: Boolean(id),
    // 解读中、开发中：轮询这份单（阶段事件由引擎回调写进来）
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      if (data.interpret.status === "running") return 2000;
      if (data.status === "developing") return 8000;
      return false;
    },
  });
}

export function createOrder(body: Record<string, unknown>) {
  return api.post<CapstoneOrder>("/capstone/orders", body);
}

export function uploadOrder(file: File, fields: Record<string, string>, upload?: UploadOptions) {
  const form = new FormData();
  form.append("file", file);
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return api.upload<CapstoneOrder>("/capstone/orders/upload", form, upload);
}

export function patchOrder(id: string, body: Record<string, unknown>) {
  return api.patch<CapstoneOrder>(`/capstone/orders/${encodeURIComponent(id)}`, body);
}

/** 没做成 / 已取消的单按原需求重新提交：回复制出来的新单（同一份原单只复制一次，再点回同一张） */
export function resubmitOrder(id: string) {
  return api.post<CapstoneOrder>(`/capstone/orders/${encodeURIComponent(id)}/resubmit`);
}

export function newRequestId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return "cp-" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export const yuan = (value: string | number | undefined | null) => `¥${Number(value ?? 0).toLocaleString("zh-CN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** 需求单（找专人做）的地址：专业 + 交付物 id（+ 写过的题目）。写过的要求不放地址里，走路由 state（{@link HandoffCarry}） */
export function handoffHref(major: string, ids: string[], title = ""): string {
  const params = new URLSearchParams();
  if (major) params.set("major", major);
  if (ids.length) params.set("deliverables", ids.join(","));
  if (title.trim()) params.set("title", title.trim());
  return `/capstone/handoff/new?${params.toString()}`;
}

/** 从别的页带到需求单的“已经写过的要求”（选技术栈页的需求描述、开发单的需求确认书摘要），填进“还有什么想说的” */
export type HandoffCarry = { note?: string };

/** 首页上点了一项（或按题目判断好了）去哪：能自动开发的进选技术栈（预选这一形态、带上题目），其余进需求单。
 *  ``handoffAllowed`` 为 false（代理分站 / 嵌入里专人对接一期不开）时要专人做的进客服页（代理自己的客服）。 */
export function nextHref(item: Pick<HomeItem, "id" | "route">, title = "", handoffAllowed = true): string {
  if (item.route !== "dev") return handoffAllowed ? handoffHref("", [item.id], title) : "/support";
  const params = new URLSearchParams({ deliverables: item.id });
  if (title.trim()) params.set("title", title.trim());
  return `/capstone/new?${params.toString()}`;
}
