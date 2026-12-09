import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { api, apiErrorMessage, notifyUnauthorized, readSession } from "@/lib/api";
import { fmtBJMonthDay } from "@/lib/time";
import { toast } from "@/components/ui/toast";

/** 模板库接口的形状与共用小件。形状以 backend/template_routes.py 的 `_card`/`_detail` 为准。 */

export type TemplateMode = "parameters" | "recognized";
export type ReviewStatus = "" | "pending" | "approved" | "rejected";

/** 模板库里的一张卡片：服务端只给卡片上用的字段；驳回理由只有创建者本人拿得到。 */
export type TemplateRow = {
  id: string;
  template_name: string;
  school: string;
  major: string;
  description: string;
  creator_label: string;
  visibility: "draft" | "private" | "shared" | string;
  document_type: string;
  mode: TemplateMode;
  academic_year: string;
  review_status: ReviewStatus;
  review_note?: string;
  is_owner: boolean;
  updated_at: string;
  template_status?: "ready" | "draft" | "legacy" | string;
  /** 有没有可取的第一页缩略图（GET /templates/{id}/thumbnail）：有母版或学校原表 */
  has_preview?: boolean;
  /** 任务书 / 开题报告 / 文献综述的学校表单才有（详情接口与管理端列表给；模板库卡片不给）：它没有论文母版和参数表，
   *  详情页摆的是「填写格式」 */
  stage_form?: { document_kind: string; kinds: string[]; fields: number; copied_from?: string; fill_format_changed?: boolean };
  /** 下面几项只有管理端的审批列表（/api/v1/admin/templates）才给 */
  share_requested_at?: string;
  reviewed_at?: string;
  created_at?: string;
  /** 待审 / 已共享的全文模板像填好的成品（封面填着姓名学号、含大段正文）：提醒别通过，通过要带 override_filled */
  filled_sample?: { filled: boolean; reasons: string[] } | null;
};

export type TemplatePage = {
  id: string;
  kind: string;
  position: "front" | "back";
  sort_order: number;
  /** 上传时的文件名：只给创建者（文件名里常带着姓名、学号），别人看到的专页没有这一项 */
  filename?: string;
  placeholders: string[];
  created_at: string;
};

export type AnchorSlot = {
  id: string;
  label: string;
  titleText: string;
  confidence?: number | null;
  requiresReview: boolean;
  confirmed: boolean;
  source?: string;
};

export type Excerpt = {
  text: string;
  style: { font?: string; size?: string; bold?: boolean; align?: string; lineValue?: number };
};

export type RecognitionSlot = {
  id: string;
  label: string;
  found: boolean;
  titleText: string;
  paragraphIndex: number | null;
  /** 这个部位现在落在的那一段的候选号：点“对”就把它交回去确认 */
  candidateId?: string | null;
  confidence: number | null;
  requiresReview: boolean;
  confirmed: boolean;
  required: boolean;
  excerpt: Excerpt[];
  alternatives: { candidateId: string; titleText: string; paragraphIndex: number | null; score: number | null }[];
};

export type Recognition = {
  available: boolean;
  reason?: string;
  /** 不可用时给客户看的那句话 */
  message?: string;
  slots: RecognitionSlot[];
  /** 上传的是哪一类文件：上一届成品 sample / 空白模板 blank / 撰写规范 spec */
  documentKind?: { kind: string; label: string } | null;
  specimens?: { role: string; label: string; sampleText: string; styleName: string }[];
  fixedPages?: { instanceId: string; role: string; title: string }[];
  headingRules?: { level: string; mode: string; pattern: string; manualMode?: string; sample: string; needsConfirmation: boolean }[];
  headingNeedsConfirmation?: boolean;
  headingModeOptions?: { value: string; label: string }[];
  /** 每一级能选的写法（二级起有“1.1 多级数字”“（一）”这类，按层级给例子） */
  headingModeOptionsByLevel?: Record<string, { value: string; label: string }[]>;
  citation?: { scheme?: string; inline?: Record<string, unknown>; notesMode?: string; needsConfirmation: boolean };
  citationModeOptions?: { value: string; label: string }[];
  fixedPagesNeedConfirmation?: boolean;
  reviewReasons?: string[];
  reviewLabels?: string[];
  candidates?: { candidateId: string; titleText: string; paragraphIndex: number | null; suggestedRoles: string[] }[];
  /** 第九十八批 F：每个格式参数依据哪份文件、几份文件对不上的地方 */
  parameterEvidence?: RecognitionEvidence | null;
};

// ── 第九十八批 F：多份文件合并识别 ──

/** 上传时每份文件的用途：auto 交给系统判 */
export type FileRole = "auto" | "template" | "spec" | "sample";

/** 识别用到的一份文件（服务端给的；上一届成品不带文件名） */
export type EvidenceFile = {
  index: number;
  role: "template" | "spec" | "sample";
  roleLabel: string;
  /** “学校模板”“上一届成品 2”这样的叫法 */
  label: string;
  /** client：你标的；auto：系统判的（roleReasons 写判断依据） */
  roleSource: "client" | "auto";
  roleReasons: string[];
  filename: string;
  ext: string;
  textOnly: boolean;
  /** 参数表里有几项是按它定的 */
  used: number;
};

/** 一项参数依据哪几份文件：basis = rule 写明 / annotation 标注 / measured 样张实测 / majority 成品实测 / inferred 推定 */
export type FieldEvidence = { files: number[]; basis: string; basisText: string; count: number; of: number; value?: unknown };

export type EvidenceConflict = {
  key: string;
  label: string;
  value: unknown;
  reason: string;
  options: { value: unknown; files: number[]; basis: string; basisText: string; fileLabels: string[] }[];
  resolved: boolean;
  chosen?: unknown;
  current?: unknown;
};

export type RecognitionEvidence = {
  version: string;
  mode: string;
  files: EvidenceFile[];
  /** 全文识别：母版是哪份；参数模板：封面、声明页从哪份里取 */
  masterIndex?: number | null;
  evidence: Record<string, FieldEvidence>;
  conflicts: EvidenceConflict[];
  openConflicts: number;
};

export type TemplateDetail = TemplateRow & {
  readiness_labels: string[];
  can_edit: boolean;
  has_master: boolean;
  anchors: { status: string | null; slots: AnchorSlot[] };
  parameters?: Record<string, unknown>;
  pages?: TemplatePage[];
  recognition?: Recognition;
  analysis_warnings?: string[];
  changed?: string[];
  published?: boolean;
  publish_error?: string;
  versions?: TemplateVersion[];
  /** original：看到的是模板本身（创建者、模板管理员）；system_sample：别人看共享模板，预览是示例文字排的系统样稿 */
  preview_view?: "original" | "system_sample";
  /** 创建者看自己还没共享的模板：能不能申请共享（像写好的范文就不能，message / reasons 说原因） */
  share_check?: { ok: boolean; message?: string; reasons?: string[] };
  /** 第九十八批 F：参数模板由几份文件识别而来时，每项依据与冲突（只给做模板的人） */
  recognition_evidence?: RecognitionEvidence;
};

export type TemplateVersion = {
  id: string;
  label: string;
  created_by: number | null;
  created_at: string;
  has_master: boolean;
};

export type SchemaField = {
  key: string;
  label: string;
  // order：部件先后（第九十七批 B），值是部件 id 的数组，options 是全部部件
  type: "select" | "number" | "switch" | "text" | "order";
  default: unknown;
  options?: { value: string; label: string }[];
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
  group?: string;
};

export type SchemaSection = { id: string; label: string; hint?: string; fields: SchemaField[] };

/** 候选专页（第九十七批 B）：从整份学校模板里切出来、已清空填写内容的封面 / 声明页，客户确认后才加入模板 */
export type PageCandidate = { id: string; kind: string; position: "front" | "back"; title: string; placeholders: string[] };

export type TemplateMeta = {
  document_types: { id: string; name: string }[];
  page_kinds: { id: string; name: string; position: "front" | "back" }[];
  modes: { id: TemplateMode; name: string; summary: string }[];
  review_statuses: { id: ReviewStatus; name: string }[];
  schema: { version: string; sections: SchemaSection[] };
  defaults: Record<string, unknown>;
  quick_starts: { id: string; name: string; description: string; parameters: Record<string, unknown> }[];
  auto_fill_fields: string[];
};

export type LibraryResponse = {
  items: TemplateRow[];
  /** 按当前筛选一共多少套；分页取，has_more 说明后面还有 */
  total: number;
  page: number;
  page_size: number;
  has_more: boolean;
  /** 带了 document_type 时只是这一类里出现过的学校、专业、年份 */
  facets: { schools: string[]; majors: string[]; years: string[] };
  /** 各文档类型几套（除了类型，别的筛选都算上；方案只管论文全文那一格） */
  type_counts?: Record<string, number>;
  /** 选了学校时这所学校、没选时我的学校：各类型几套（只按学校数） */
  school_kit?: { school: string; counts: Record<string, number> } | null;
  /** 当前筛选下我的学校有几套：它们排在列表最前面 */
  my_school_total?: number;
  my_school: string;
  my_major: string;
};

/** 模板库的筛选：都交给服务端（以前一次拿全部再在浏览器里筛，现在服务端分页）。 */
export type LibraryFilters = {
  scope?: "all" | "mine" | "shared";
  school?: string;
  major?: string;
  academic_year?: string;
  mode?: string;
  document_type?: string;
  /** 模板名、学校、专业、说明、年份里含这几个字 */
  q?: string;
  /** 学校名里含这几个字 */
  school_q?: string;
  /** 只要能直接用来生成的 */
  ready?: boolean;
};

export const LIBRARY_PAGE_SIZE = 30;

function libraryPath(filters: LibraryFilters, page: number, pageSize: number): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === "" || value === false) continue;
    params.set(key, String(value));
  }
  params.set("page", String(page));
  params.set("page_size", String(pageSize));
  return `/templates?${params.toString()}`;
}

/** 模板库分页取：一页 30 张卡片，「加载更多」接着取。queryKey 以 "template-library" 开头，原来的失效刷新照样管用。 */
export function useTemplateLibrary(filters: LibraryFilters, options?: { enabled?: boolean; pageSize?: number }) {
  const pageSize = options?.pageSize ?? LIBRARY_PAGE_SIZE;
  const query = useInfiniteQuery({
    queryKey: ["template-library", filters, pageSize],
    queryFn: ({ pageParam }) => api.get<LibraryResponse>(libraryPath(filters, pageParam, pageSize)),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.has_more ? last.page + 1 : undefined),
    enabled: options?.enabled ?? true,
    // 改筛选 / 搜索时先留着上一份结果，新的回来再换（不闪成骨架屏）
    placeholderData: keepPreviousData,
  });
  const pages = query.data?.pages ?? [];
  return { ...query, items: pages.flatMap((page) => page.items), first: pages[0], total: pages[0]?.total ?? 0 };
}

/** 一套模板的卡片信息（选中的那套可能不在已加载的那几页里：单独按编号取）。 */
export function useTemplateCard(id: string) {
  return useQuery({
    queryKey: ["template-detail", id],
    queryFn: () => api.get<TemplateDetail>(`/templates/${encodeURIComponent(id)}`),
    enabled: Boolean(id),
    staleTime: 60 * 1000,
    retry: false,
  });
}

export const MODE_LABEL: Record<string, string> = { parameters: "参数预设", recognized: "全文识别" };

export const DOCUMENT_TYPE_LABEL: Record<string, string> = { thesis: "全文", task_book: "任务书", proposal: "开题报告", lit_review: "文献综述" };

/** 模板库的文档类型页签（2026-10-12 改版：任务书、开题报告、论文全文以前混在一个网格里）。
 *  取值同服务端 format_preset_store.DOCUMENT_TYPES；hint 是这一类模板是什么、怎么来的，页签下面说一次，不再每张卡重复一遍。 */
export type DocumentTypeTab = { value: "thesis" | "task_book" | "proposal" | "lit_review"; label: string; hint: string };
export const DOCUMENT_TYPE_TABS: DocumentTypeTab[] = [
  { value: "thesis", label: "论文全文", hint: "页面、字体字号、标题层级、图表题注、参考文献、页眉页脚都按学校规范设好，生成论文时直接套用。" },
  { value: "task_book", label: "任务书", hint: "学校发的任务书表格：按原表的栏目逐项填写，表格样式保持原样。点右上角「上传学校的任务书表格」传上来，会出现在「我的模板」里；在论文的「任务书」一步里也能传。" },
  { value: "proposal", label: "开题报告", hint: "学校发的开题报告表格：按原表的栏目逐项填写，表格样式保持原样。点右上角「上传学校的开题报告表格」传上来，会出现在「我的模板」里；在论文的「开题报告」一步里也能传。" },
  { value: "lit_review", label: "文献综述", hint: "学校要单独交的文献综述表格：按原表的栏目逐项填写，表格样式保持原样。点右上角「上传学校的文献综述表格」传上来，会出现在「我的模板」里；在论文的「文献综述」一步里也能传。" },
];

/** 卡片上的模板名：校徽和学校那一行已经写了学校，名字开头再重复一遍校名就省掉（“武汉城市学院 全文格式（…）”→“全文格式（…）”），
 *  卡片窄，省下的位置给真正区分模板的那几个字。省完只剩标点、或者名字就是校名的，照原样。 */
export function shortTemplateName(name?: string | null, school?: string | null): string {
  const full = (name || "").trim();
  const prefix = (school || "").trim();
  if (!prefix || !full.startsWith(prefix)) return full;
  const rest = full.slice(prefix.length).replace(/^[\s·:：\-—_]+/, "").trim();
  return /[\p{L}\p{N}]/u.test(rest) ? rest : full;
}

/** 审批状态 → 徽标文案与颜色。visibility 只在"已发布但没申请共享"时补一句。 */
export function reviewBadge(row: Pick<TemplateRow, "review_status" | "visibility" | "template_status">): {
  label: string;
  variant: "secondary" | "muted" | "success" | "warning" | "destructive" | "outline";
} {
  if (row.review_status === "approved" && row.visibility === "shared") return { label: "所有人可用", variant: "success" };
  if (row.review_status === "pending") return { label: "发布审核中", variant: "warning" };
  if (row.review_status === "rejected") return { label: "发布被驳回", variant: "destructive" };
  if (row.template_status === "ready") return { label: "仅自己可用", variant: "secondary" };
  if (row.visibility === "draft") return { label: "未完成", variant: "muted" };
  return { label: "仅自己可用", variant: "muted" };
}

/** 带令牌取图片：PNG 接口要 Bearer，普通 <img src> 带不上。 */
export function useAuthImage(url: string | null, token?: string) {
  const [src, setSrc] = useState<string>("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!url) {
      setSrc("");
      return;
    }
    let object = "";
    let cancelled = false;
    setFailed(false);
    fetch(url, { headers: { Authorization: `Bearer ${token ?? readSession().token}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const blob = await response.blob();
        if (cancelled) return;
        object = URL.createObjectURL(blob);
        setSrc(object);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (object) URL.revokeObjectURL(object);
    };
  }, [url, token]);
  return { src, failed };
}

/** 接口要 Bearer，所以先取成文件再用浏览器自带的 PDF 阅读器打开（矢量、可缩放）。
 *  打不开时说服务端给的那句话（以前只显示状态码，对账 P2-45）；门户的令牌过期交给登录过期处理（后台传自己的令牌，不交）。 */
export async function openAuthorizedPdf(url: string, token?: string) {
  const bearer = token || readSession().token;
  const response = await fetch(url, { headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} });
  if (!response.ok) {
    if (response.status === 401 && !token) notifyUnauthorized(bearer);
    let detail: unknown = null;
    try {
      detail = (await response.json())?.detail;
    } catch {
      detail = null;
    }
    toast.error("PDF 暂时打不开", apiErrorMessage(response.status, detail));
    return;
  }
  const objectUrl = URL.createObjectURL(await response.blob());
  window.open(objectUrl, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

/** 列表里的北京日期："10-09"（今年）/ "2025-10-09"（往年），和全站一个写法（lib/time.ts fmtBJMonthDay）；认不出的取前 10 位 */
export function shortWhen(value?: string | null) {
  if (!value) return "";
  return fmtBJMonthDay(value) || String(value).slice(0, 10);
}
