import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, apiUrl } from "@/lib/api";

/** 毕设成品（backend/works.py、works_routes.py）的接口与类型。
 *
 *  列表、详情不用登录（带了令牌按这位客户报价）；买、已购、下载、收藏、报错要登录。发货内容（文件下载、网盘、讲解视频地址）
 *  只在“我的已购”里给，详情页一样都拿不到。下载 = 先签一条短链（算一次），再让浏览器直接去下（大文件不进内存，能续传）。 */

export type WorkBadges = { package: boolean; demo_video: boolean; lecture_video: boolean; online_demo: boolean; netdisk: boolean };

/** 视频从哪来：file 站内上传 / link 平台链接（B 站、抖音、YouTube、西瓜、腾讯视频、优酷） */
export type VideoPlatform = "bilibili" | "douyin" | "youtube" | "ixigua" | "tencent" | "youku" | "";
export type VideoBadge = { source: "file" | "link"; platform: VideoPlatform; platform_name: string };

/** 能在灯箱里内嵌播放的一个平台视频 */
export type EmbedVideo = {
  embed_url: string;
  page_url: string;
  platform: VideoPlatform;
  platform_name: string;
  title: string;
  aspect?: "landscape" | "portrait";
  poster?: string;
};

export type WorkCard = {
  id: number;
  code: string;
  title: string;
  highlight: string;
  category: string;
  major: string;
  level: string;
  deliverable: string;
  deliverable_name: string;
  tools: string[];
  tools_more: number;
  difficulty: string;
  difficulty_label: string;
  price_yuan: string;
  list_price_yuan: string | null;
  cover_url: string;
  preview_video_url: string;
  /** 演示视频是站内文件还是哪个平台的链接（没有演示视频是 null） */
  video?: VideoBadge | null;
  badges: WorkBadges;
  featured: boolean;
  updated_at: string;
  favorited?: boolean;
};

export type Facet = { value: string; count: number; name?: string };

export type WorkListReply = {
  total: number;
  page: number;
  page_size: number;
  pages: number;
  /** 在卖的一共几件（不看筛选）：0 = 还没上架任何成品，空状态说“第一批正在整理” */
  all_total: number;
  items: WorkCard[];
  facets: { categories: Facet[]; majors: Facet[]; deliverables: Facet[]; tools: Facet[]; price: { min: string; max: string } };
};

export type WorkFilters = {
  category: string;
  major: string;
  deliverable: string;
  tool: string;
  min: string;
  max: string;
  video: boolean;
  demo: boolean;
  q: string;
  sort: "default" | "newest" | "price_asc" | "price_desc";
  page: number;
  favorites?: boolean;
};

export type ReportKind = { id: string; name: string; needs_purchase: boolean };

export type WorkDetail = WorkCard & {
  available: boolean;
  source_label: string;
  audience: string[];
  features: { group: string; items: string[] }[];
  files: { path: string; size: string; format: string; version: string }[];
  environment: { name: string; value: string }[];
  lectures: { title: string; duration: string; video: boolean; platform?: VideoPlatform; platform_name?: string }[];
  includes: string[];
  excludes: string[];
  changelog: { date: string; text: string }[];
  demo_url: string;
  listed_at: string;
  media: {
    cover: { url: string } | null;
    screenshots: { id: string; url: string; thumb_url: string; title: string }[];
    demo_video:
      | ({ source: "link"; embed_url: string; page_url: string; aspect: "landscape" | "portrait"; title: string; poster: string } & VideoBadge)
      | { source?: "file"; url: string; title: string; poster: string }
      | null;
  };
  package: { count: number; total_bytes: number; formats: string[] };
  purchase_includes: { key: string; text: string }[];
  /** 发货方式（站内文件 / 网盘链接同一等级，任选其一或都给）：“你会拿到”的头两行，并列写 */
  delivery_methods?: { key: "file" | "netdisk"; title: string; text: string }[];
  delivery: { download_limit: number; link_ttl_minutes: number };
  notices: { no_return: string; no_return_confirm: string; license: string };
  rules: { refund_yes: string[]; refund_no: string[]; process: string[]; usage: string[] };
  report_kinds: ReportKind[];
  owned: { purchase_id: number } | null;
  favorited: boolean;
  related: WorkCard[];
};

export type WorkNetdisk = {
  url: string;
  code: string;
  /** 体检查到这条分享在网盘那边失效了：链接先收起来（url、code 为空），写“正在补发，已通知客服”；后台换好自动恢复 */
  broken?: boolean;
  message?: string;
  note?: string;
  provider?: string;
  provider_name?: string;
  code_label?: string;
  open_url?: string;
  share_text?: string;
  code_in_link?: boolean;
};

export type WorkPurchase = {
  id: number;
  work_id: number;
  code: string;
  title: string;
  major: string;
  deliverable_name: string;
  cover_url: string;
  amount_yuan: string;
  order_no: string;
  purchased_at: string;
  state: "ok" | "refunded";
  refunded_yuan: string;
  work_on_sale: boolean;
  downloads: { limit: number; used: number; left: number };
  link_ttl_minutes: number;
  files: { id: string; name: string; size_bytes: number; format: string; updated_at: string }[];
  lectures: ({ id: string; title: string; duration: string; poster_url?: string; embed_url?: string; page_url?: string;
    aspect?: "landscape" | "portrait" } & Partial<VideoBadge>)[];
  /** 网盘链接（和站内文件同一等级；整单退款、异常下载暂停中为空）：网盘名、打开的地址（支持的网盘已经拼好提取码）、
   *  复制用的分享文字（“链接: … 提取码: …”，网盘 App 能直接认）；code_in_link 为假时点“打开网盘”顺手把提取码复制到剪贴板 */
  netdisk: WorkNetdisk | null;
  /** 这一单用哪几种方式发货（暂停时照样写着，页面据此说“网盘链接暂停中”） */
  delivery_methods?: ("file" | "netdisk")[];
  delivery_note: string;
  /** 异常下载暂停中（短时间内很多不同网络在用这一单的链接）：文件、讲解照常列，点下载 / 播放回 403 downloads_paused */
  downloads_paused?: boolean;
  paused_message?: string;
};

export type PurchaseReply = { purchase: WorkPurchase | null; replayed: boolean; balance_yuan: string };

export const SORTS: { value: WorkFilters["sort"]; label: string }[] = [
  { value: "default", label: "综合" },
  { value: "newest", label: "最新" },
  { value: "price_asc", label: "价格从低到高" },
  { value: "price_desc", label: "价格从高到低" },
];

export const EMPTY_FILTERS: WorkFilters = {
  category: "", major: "", deliverable: "", tool: "", min: "", max: "", video: false, demo: false, q: "", sort: "default", page: 1,
};

/** 筛选 ↔ 地址栏：刷新、后退、把链接发给别人都停在同一组筛选上 */
export function filtersFrom(params: URLSearchParams): WorkFilters {
  const sort = params.get("sort") as WorkFilters["sort"] | null;
  return {
    category: params.get("category") || "",
    major: params.get("major") || "",
    deliverable: params.get("type") || "",
    tool: params.get("tool") || "",
    min: params.get("min") || "",
    max: params.get("max") || "",
    video: params.get("video") === "1",
    demo: params.get("demo") === "1",
    q: params.get("q") || "",
    sort: SORTS.some((item) => item.value === sort) ? (sort as WorkFilters["sort"]) : "default",
    page: Math.max(1, Number(params.get("page")) || 1),
  };
}

export function filtersToParams(filters: WorkFilters): URLSearchParams {
  const out = new URLSearchParams();
  const set = (key: string, value: string | boolean | number) => {
    if (value === "" || value === false || (key === "page" && value === 1) || (key === "sort" && value === "default")) return;
    out.set(key, value === true ? "1" : String(value));
  };
  set("category", filters.category);
  set("major", filters.major);
  set("type", filters.deliverable);
  set("tool", filters.tool);
  set("min", filters.min);
  set("max", filters.max);
  set("video", filters.video);
  set("demo", filters.demo);
  set("q", filters.q);
  set("sort", filters.sort);
  set("page", filters.page);
  return out;
}

export function activeFilterCount(filters: WorkFilters): number {
  return [filters.category, filters.major, filters.deliverable, filters.tool, filters.min || filters.max, filters.video, filters.demo]
    .filter(Boolean).length;
}

function query(filters: WorkFilters): string {
  const params = new URLSearchParams();
  if (filters.category) params.set("category", filters.category);
  if (filters.major) params.set("major", filters.major);
  if (filters.deliverable) params.set("deliverable", filters.deliverable);
  if (filters.tool) params.set("tool", filters.tool);
  if (filters.min) params.set("price_min", filters.min);
  if (filters.max) params.set("price_max", filters.max);
  if (filters.video) params.set("video", "true");
  if (filters.demo) params.set("demo", "true");
  if (filters.q) params.set("q", filters.q);
  if (filters.favorites) params.set("favorites", "true");
  params.set("sort", filters.sort);
  params.set("page", String(filters.page));
  params.set("page_size", "24");
  return params.toString();
}

export function useWorks(filters: WorkFilters, enabled = true) {
  return useQuery({
    queryKey: ["works", "list", filters],
    queryFn: () => api.get<WorkListReply>(`/works?${query(filters)}`),
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
    enabled,
  });
}

export function useWork(id: number) {
  return useQuery({
    queryKey: ["works", "detail", id],
    queryFn: () => api.get<WorkDetail>(`/works/${id}`),
    enabled: Number.isFinite(id) && id > 0,
    staleTime: 30 * 1000,
  });
}

export function useMyPurchases(enabled = true) {
  return useQuery({
    queryKey: ["works", "purchases"],
    queryFn: () => api.get<{ items: WorkPurchase[]; report_kinds: ReportKind[] }>("/works/purchases"),
    enabled,
  });
}

export function newRequestId(): string {
  try {
    return `w-${crypto.randomUUID()}`;
  } catch {
    return `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function purchaseWork(id: number, body: { request_id: string; expected_price_yuan: string; accept_no_return: boolean }) {
  return api.post<PurchaseReply>(`/works/${id}/purchase`, body);
}

export function useFavorite(id: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => (on ? api.put(`/works/${id}/favorite`) : api.del(`/works/${id}/favorite`)),
    // 等详情重新拉回来再算完：页面在 pending 时先按点下去的样子显示（红心立刻亮），拉回来以后不会闪回旧状态
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["works", "list"] });
      return client.invalidateQueries({ queryKey: ["works", "detail", id] });
    },
  });
}

export function reportWork(id: number, body: { kind: string; body: string; purchase_id?: number }) {
  return api.post<{ ticket_id: string; after_sale: boolean }>(`/works/${id}/reports`, body);
}

/** 签一条下载短链，让浏览器直接去下（服务端回的是 attachment，页面不跳走）。回剩余次数。 */
export async function downloadFile(purchaseId: number, fileId: string): Promise<number> {
  const reply = await api.post<{ url: string; name: string; downloads_left: number }>(`/works/purchases/${purchaseId}/files/${fileId}/link`);
  const anchor = document.createElement("a");
  anchor.href = apiUrl(reply.url);
  anchor.rel = "noopener";
  anchor.download = reply.name || "";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return reply.downloads_left;
}

export async function lectureUrl(purchaseId: number, lectureId: string): Promise<string> {
  const reply = await api.post<{ url: string }>(`/works/purchases/${purchaseId}/lectures/${lectureId}/stream`);
  return apiUrl(reply.url);
}

/** 接口给的展示文件地址（/api/v1/works/…/media/…）→ 浏览器能用的地址 */
export function mediaSrc(url: string | null | undefined): string {
  return url ? apiUrl(url) : "";
}

export function yuan(value: string | null | undefined): string {
  if (value == null || value === "") return "";
  const number = Number(value);
  if (!Number.isFinite(number)) return `¥${value}`;
  return `¥${Number.isInteger(number) ? number.toFixed(0) : number.toFixed(2)}`;
}

export function sizeText(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return unit === 0 ? `${value} B` : `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}
