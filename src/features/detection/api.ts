import { api, ApiError, type UploadOptions } from "@/lib/api";
import { downloadFigure } from "@/lib/download";

/** 检测与降重（backend/detection/detection_routes.py）的客户接口与类型。 */

export type ServiceKey = "rewrite_text" | "rewrite_file" | "weight" | "aigc_text" | "aigc_file" | "plagiarism";
export type ProductKey = "similarity-check" | "deduplicate";

export type PriceLine = { strength: string; label: string; per_kilo_yuan: string };
export type PlagProduct = {
  pid: number;
  name: string;
  platform: string;
  category: string;
  /** 计费单位（每篇 / 每千字符……） */
  unit: string;
  /** 参考价（每个计费单位，元）：读完文件后的报价为准 */
  ref_price_yuan: string | null;
  requires_date: boolean;
  /** 要按专业分类提交（维普智评）：下单时带 class_id */
  requires_class: boolean;
};
export type ClassOption = { id: number; label: string };
export type ServiceOption = {
  open: boolean;
  label: string;
  prices?: PriceLine[];
  min_chars?: number;
  max_chars?: number;
  accept?: string[];
  products?: PlagProduct[];
  /** 专业分类（维普智评用；后台填了编号表才有） */
  classes?: ClassOption[];
};
export type Options = {
  open: boolean;
  services: Record<ServiceKey, ServiceOption>;
  platforms: { key: string; label: string }[];
  languages: { key: string; label: string }[];
  rewrite_types: { key: string; label: string }[];
  min_charge_yuan: string;
};

export type AigcSummary = {
  rate: number | null;
  risk: string;
  human_ratio: number | null;
  suspect_ratio: number | null;
  ai_ratio: number | null;
  sentences: number | null;
  segments: { index: number; text: string; confidence: number | null; risk: string; flagged: boolean }[];
};

export type Order = {
  id: string;
  service: ServiceKey;
  service_label: string;
  product: ProductKey;
  state: "parsing" | "quoted" | "queued" | "running" | "done" | "failed" | "cancelled" | "review";
  state_label: string;
  chars: number;
  units: number;
  price_yuan: string | null;
  progress: number;
  error: string;
  options: {
    platform?: string; language?: string; rewrite_type?: string; strength?: string; product_name?: string; title?: string; file_name?: string;
    class_label?: string; end_date?: string;
  };
  platform_label: string;
  strength_label: string;
  rewrite_type_label: string;
  files: { kind: string; name: string }[];
  has_text: boolean;
  created_at: string | null;
  finished_at: string | null;
  expires_at: string | null;
  summary?: AigcSummary | null;
  result_text?: string;
  /** 小额付款不再确认：没弹确认框就付了的那一次，确认接口回这一段（付了多少、余额） */
  quick_paid?: { paid_yuan: string; balance_yuan: string };
};

export const BUSY_STATES = new Set<Order["state"]>(["parsing", "queued", "running", "review"]);

export function fetchOptions() {
  return api.get<Options>("/detection/options");
}

export function createOrder(form: FormData, upload?: UploadOptions) {
  return api.upload<Order>("/detection/orders", form, upload);
}

/** quick=true：小额付款不再确认——页面没弹确认框就来付。服务端核对够不够条件，不够回 409 quick_pay_confirm_required（不扣），
 *  页面再弹确认框 */
export function confirmOrder(id: string, price: string, quick = false) {
  return api.post<Order>(`/detection/orders/${id}/confirm`, quick ? { expected_price: price, quick: true } : { expected_price: price });
}

/** 提交时主按钮上写的是什么价：具体金额（贴文字，字数已知）/ "unit"（传文件，只写得出每千字的单价）。
 *  报价出来以后和它对得上、金额在免确认上限以内，就不再弹确认框（features/detection/parts.tsx 的 OrderStatus） */
export type SeenPrice = string | "unit";

export function fetchOrder(id: string) {
  return api.get<Order>(`/detection/orders/${id}`);
}

export function fetchOrders(product: ProductKey) {
  return api.get<{ items: Order[] }>(`/detection/orders?product=${product}`);
}

export function hideOrder(id: string) {
  return api.del<{ ok: boolean }>(`/detection/orders/${id}`);
}

export function downloadOrderFile(order: Order, kind: string, name: string) {
  return downloadFigure(`/detection/orders/${order.id}/files/${kind}`, name);
}

/** 402 余额不足时服务端带的字段（billing.payment_required） */
export function shortfall(error: unknown): { need?: string; balance?: string; message: string } | null {
  if (!(error instanceof ApiError) || error.status !== 402) return null;
  const detail = (error.detail ?? {}) as { need_yuan?: string; balance_yuan?: string; message?: string };
  return { need: detail.need_yuan, balance: detail.balance_yuan, message: detail.message || error.message };
}

/** 计费字数：去掉空白后的字数（和服务端同一个算法），按整千字向上取整报价 */
export function countChars(text: string): number {
  let count = 0;
  for (const ch of text) if (!/\s/.test(ch)) count += 1;
  return count;
}
