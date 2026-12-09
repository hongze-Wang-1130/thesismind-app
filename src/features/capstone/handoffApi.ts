import { useQuery } from "@tanstack/react-query";

import { api, apiUrl } from "@/lib/api";

/** 毕设人工对接（「毕业设计 → 转人工」需求单）的接口与类型，后端 backend/capstone_handoff.py。
 *
 *  交付物就是「毕业设计」入口的能力表那一套（/capstone 页面把客户带到 /capstone/handoff/new?major=…&deliverables=a,b）：
 *  名字、说明、常用软件、分组照能力表（后台改了两边一起变），需求单只多每项的规格填写项；都从 GET /capstone/handoff/options 取。 */

export type FieldType = "count" | "area" | "choice" | "multi" | "yesno" | "text";
export type SpecField = { key: string; label: string; type: FieldType; unit?: string; max?: number; options?: string[]; placeholder?: string };
export type Deliverable = {
  id: string;
  name: string;
  blurb: string;
  group: string;
  /** 只有两档；老接口回来的别的值按专人对接看 */
  tier: "handoff" | "auto";
  /** 档位徽标字、为什么走专人对接（能力表的）；老接口没有 */
  tier_label?: string;
  route_note?: string;
  software: string[];
  fields: SpecField[];
};
export type Option = { id: string; label: string };
export type HandoffOptions = {
  groups: { id: string; name: string }[];
  deliverables: Deliverable[];
  levels: string[];
  budgets: Option[];
  contact_channels: Option[];
  contact_times: Option[];
  material_kinds: Option[];
  deadlines: { key: "midterm" | "final" | "defense"; label: string }[];
  limits: { materials: number; file_mb: number; deliverables: number; extensions: string[] };
};

export type SpecValue = number | string | boolean | string[];
export type HandoffFile = {
  id: string;
  name: string;
  kind: string;
  kind_label: string;
  role: "material" | "delivery";
  size: number;
  created_at: string | null;
  from: "user" | "admin";
  downloadable: boolean;
  downloads?: number;
  hidden_at?: string | null;
};
export type Quote = {
  id: number;
  seq: number;
  name: string;
  note: string;
  status: "pending" | "paid" | "void";
  price_yuan: string;
  refunded_yuan: string;
  paid_at: string | null;
  amount_yuan?: string;
  charge_id?: number | null;
  refundable_yuan?: string;
  created_by?: string;
};
export type Totals = { total_yuan: string; paid_yuan: string; due_yuan: string; refunded_yuan: string; multiplier?: string };
export type TimelineNode = { key: string; label: string; at: string | null; state: "done" | "current" | "todo" | "cancelled" };
export type HandoffEvent = { id: number; action: string; summary: string; at: string | null; actor: string; actor_name?: string; internal?: boolean };
export type HandoffMessage = { id: string; author_role: "user" | "admin" | "note"; body: string; created_at: string | null; author?: string };
export type HandoffStatus = "submitted" | "quoted" | "paid" | "in_progress" | "delivered" | "completed" | "cancelled";

export type Handoff = {
  id: string;
  status: HandoffStatus;
  status_label: string;
  hint: string;
  school: string;
  major: string;
  degree_level: string;
  title: string;
  deliverables: { id: string; name: string; spec: { key: string; label: string; value: string }[]; spec_raw: Record<string, SpecValue>; note: string }[];
  software: string[];
  deadlines: Partial<Record<"midterm" | "final" | "defense", string>>;
  budget: string;
  budget_label: string;
  note: string;
  offline_delivered: boolean;
  cancel_requested: boolean;
  cancel_request_reason: string;
  cancel_reason: string;
  created_at: string | null;
  updated_at: string | null;
  timeline: TimelineNode[];
  quotes: Quote[];
  totals: Totals;
  downloads_open: boolean;
  files: { materials: HandoffFile[]; deliveries: HandoffFile[] };
  messages: HandoffMessage[];
  events: HandoffEvent[];
  can?: {
    pay: boolean; cancel: "" | "direct" | "refund" | "request"; confirm: boolean; hide: boolean; upload: boolean; message: boolean;
    /** 提交以后还能补 / 改（2026-10-29）：题目没结束都能改；学校、补充说明付款前能改 */
    edit_title?: boolean; edit_details?: boolean;
  };
};

export type HandoffSummary = {
  id: string;
  status: HandoffStatus;
  status_label: string;
  hint: string;
  title: string;
  major: string;
  school: string;
  degree_level: string;
  deliverables: string[];
  budget_label: string;
  totals: Totals;
  cancel_requested: boolean;
  created_at: string | null;
  updated_at: string | null;
  hidden?: boolean;
  user?: { id: number; username: string; display_name: string };
};

export function useHandoffOptions() {
  return useQuery({
    queryKey: ["handoff-options"],
    queryFn: () => api.get<HandoffOptions>("/capstone/handoff/options"),
    staleTime: 30 * 60 * 1000,
  });
}

export function useMyHandoffs(enabled = true) {
  return useQuery({
    queryKey: ["handoffs"],
    queryFn: () => api.get<{ items: HandoffSummary[]; counts: { total: number; due: number; open: number } }>("/capstone/handoffs"),
    enabled,
    staleTime: 30 * 1000,
  });
}

/** 接口地址（/api/v1 下） */
export function handoffApiPath(id: string) {
  return `/capstone/handoffs/${encodeURIComponent(id)}`;
}

/** 门户页面地址 */
export function handoffPage(id: string) {
  return `/capstone/handoff/${encodeURIComponent(id)}`;
}

export function newHandoffRequestId(): string {
  try {
    return `h-${crypto.randomUUID()}`;
  } catch {
    return `h-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

/** 下载：先要一条短链（几分钟内有效、限几次），浏览器直接打开就下载，不把登录令牌放进地址里 */
export async function downloadHandoffFile(handoffId: string, fileId: string) {
  const link = await api.post<{ url: string; name: string }>(`${handoffApiPath(handoffId)}/files/${encodeURIComponent(fileId)}/link`);
  const anchor = document.createElement("a");
  anchor.href = apiUrl(link.url);
  anchor.download = link.name || "";
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function sizeText(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/** 状态色 → 小签的样子（components/ui/badge）：danger 是红色 destructive，不是 warning（门户体检） */
export const BADGE_VARIANT: Record<"neutral" | "info" | "success" | "warning" | "danger", "default" | "success" | "warning" | "muted" | "destructive"> = {
  neutral: "muted", info: "default", success: "success", warning: "warning", danger: "destructive",
};

/** 状态的说法与先后（时间线、列表的小签） */
export const STATUS_TONE: Record<HandoffStatus, "neutral" | "info" | "success" | "warning" | "danger"> = {
  submitted: "info",
  quoted: "warning",
  paid: "info",
  in_progress: "info",
  delivered: "success",
  completed: "success",
  cancelled: "neutral",
};
