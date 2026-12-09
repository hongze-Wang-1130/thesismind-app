import { api, type UploadOptions } from "@/lib/api";

import type { CodebookItem } from "@/features/questionnaire/CodebookTable";
import type { Project, QuestionnaireThesisUpdate } from "@/types";

/** 论文单元“问卷与数据”这一步的接口（第九十九批，backend/questionnaire_routes.py）。形状以 questionnaire_project.public 为准。 */

export type DesignQuestion = { id: string; no: number; wjx_no: number; text: string; type: "single" | "multiple" | "text"; options: string[] };
export type DesignItem = { id: string; no: number; text: string; reverse: boolean; attention: boolean; expected?: number };
export type DesignDimension = {
  name: string; variable_role: string; definition?: string; source_refs: number[]; source_text: string;
  wjx_no: number; items: DesignItem[];
};
export type DesignPart =
  | { title: string; type: "questions"; role: "basic" | "survey"; questions: DesignQuestion[] }
  | { title: string; type: "scale"; intro?: string; dimensions: DesignDimension[] };

export type QuestionnaireDesign = {
  schemaVersion: string;
  title: string;
  intro: string;
  instruction: string;
  closing: string;
  kind: "scale" | "status";
  scale_points: number;
  anchors: string[];
  parts: DesignPart[];
  pretest: { done: boolean; n: number | null; changes: string };
  sources: { ref: number; citation: string; dimensions: string[] }[];
  minutes: number;
  /** 2026-11-06：调查对象、样本量建议与依据、预调查与分析计划、按参数没出齐的说明（老问卷没有） */
  respondents?: string;
  sample?: { minimum: number; recommended: number; distribute: number; basis: string[]; planned: number | null; warning: string };
  plan?: { pretest: string; steps: string[] };
  gaps?: string[];
  edited?: boolean;
};

/** 出问卷前客户定的参数（backend/questionnaire_plan.normalize_spec） */
export type SpecDimension = { name: string; role: "iv" | "dv" | "item"; items: number; definition?: string };
export type DesignSpec = {
  respondents: string;
  kind: "auto" | "scale" | "status";
  scale_points: number;
  dimensions: SpecDimension[];
  sections: string[];
  survey_questions: number;
  demographics: string[];
  custom_demographics?: { text: string; options: string[] }[];
  open_questions: number;
  reverse_items: boolean;
  attention_check: boolean;
  planned_sample: number | null;
  requirements?: string;
  why?: string;
};

export type ResultChart = { index: number; id: string; title: string; type: string; rendered: boolean; png_base64?: string };
export type CleanPreview = {
  n_raw: number; n_valid: number; dropped: number; dropped_by: Record<string, number>;
  rules: { id: string; label: string; criterion: string; count: number }[];
  method_sentence: string; params: Record<string, unknown>; fast_cut_sec: number; median_duration_sec: number | null;
  has_duration: boolean;
};

export type ScreenOption = { label: string; count: number | null; percent: number | null };
export type ScreenTable = {
  id: string; no: string; title: string; type: "single" | "multiple"; role: "basic" | "question";
  valid_n: number | null; options: ScreenOption[]; issues: string[];
};

export type ResultTable = { id: string; title: string; columns: string[]; rows: string[][]; note?: string };

export type AnalysisSummary = {
  source: "export" | "screenshot";
  analyzed_at: string;
  period: string;
  n_raw: number;
  n_valid: number;
  distributed: number | null;
  source_note: string;
  dropped: number | null;
  dropped_by: Record<string, number> | null;
  rules: { id: string; label: string; criterion: string; count: number }[] | null;
  method_sentence: string | null;
  notes: string[];
  warnings: string[];
  reliability_diagnostics: {
    construct: string; alpha: number | null; n_items: number;
    issues: { item: string; var_id: string; kind: string; citc: number | null; alpha_if_deleted: number | null; advice: string }[];
    advice: string[];
  }[];
  excluded_items: { var_id: string; label: string; construct: string; reason: string }[];
  constructs: string[];
  tables: ResultTable[];
  charts?: ResultChart[];
  /** 有逐份答卷：页面上看逐题统计（report） */
  has_report?: boolean;
};

export type QuestionnaireState = {
  enabled: boolean;
  decided: boolean;
  suggested: boolean;
  status: "off" | "design" | "collect" | "review" | "ready" | "plan";
  /** 为什么建议（不）做问卷（和下单页同一个判定） */
  suggestion?: { suggested: boolean; level: string; reason: string; profile: string };
  design_spec?: DesignSpec | null;
  spec_suggestion?: DesignSpec;
  demographic_presets?: { key: string; label: string; text: string }[];
  import_steps?: { wjx: string[]; tencent: string[]; other: string[] };
  tencent_text?: string;
  next_step: string;
  design_status: "none" | "generating" | "ready" | "error";
  design_error: string;
  design?: QuestionnaireDesign;
  design_counts?: { basic: number; survey: number; dimensions: number; items: number; open?: number };
  wjx_text?: string;
  distributed: number | null;
  period: string;
  collection_mode: "" | "online" | "offline" | "mixed";
  data: {
    source: "export"; set_id: string; file_name: string; platform_label: string; export_variant: string; n_raw: number;
    uploaded_at: string; from_tool?: boolean;
    design_match: { matched: number; expected: number; missing: string[]; unmatched_columns: string[]; complete: boolean } | null;
  } | null;
  screens: {
    tables: ScreenTable[]; confirmed: boolean; uploaded_at: string;
    /** link = 分享数据报告链接；没有这个字段的是统计截图 */
    source?: "link"; platform_label?: string; url?: string;
  } | null;
  analysis: AnalysisSummary | null;
  skip_data: boolean;
  confirmed: { at: string; n_raw: number; n_valid: number; source: string; tables: number; charts: number; stale: boolean } | null;
  draft_status: string;
  /** 初稿已经写好、数据是后来确认的：给“按新数据修改” */
  thesis_update?: QuestionnaireThesisUpdate | null;
};

export type DataDetail = {
  set_id: string;
  survey: { platform_label: string; n_raw: number; export_variant: string };
  columns: { column: string; var_id: string; role: string; kept: boolean; samples: string[]; note?: string }[];
  codebook: CodebookItem[];
  clean_params: Record<string, unknown>;
};

const base = (projectId: string) => `/projects/${projectId}/questionnaire`;

export const questionnaireApi = {
  get: (projectId: string) => api.get<QuestionnaireState>(base(projectId)),
  settings: (projectId: string, body: Record<string, unknown>) => api.put<QuestionnaireState>(`${base(projectId)}/settings`, body),
  generate: (projectId: string, body: { reverse_items?: boolean; attention_check?: boolean; scale_points?: number; spec?: DesignSpec }) =>
    api.post<QuestionnaireState>(`${base(projectId)}/design`, body),
  link: (projectId: string, url: string) => api.post<QuestionnaireState>(`${base(projectId)}/link`, { url }),
  cleanPreview: (projectId: string, cleanParams: Record<string, unknown>) =>
    api.post<CleanPreview>(`${base(projectId)}/data/clean-preview`, { clean_params: cleanParams }),
  saveCleanParams: (projectId: string, cleanParams: Record<string, unknown>) =>
    api.put<DataDetail>(`${base(projectId)}/data/codebook`, { clean_params: cleanParams }),
  charts: (projectId: string) => api.get<{ charts: ResultChart[] }>(`${base(projectId)}/charts`),
  report: (projectId: string) => api.get<ProjectReport>(`${base(projectId)}/report`),
  reportBase: (projectId: string) => base(projectId),
  chartPath: (projectId: string, index: number) => `${base(projectId)}/charts/${index}.png`,
  tencentPath: (projectId: string) => `${base(projectId)}/design-tencent.txt`,
  saveDesign: (projectId: string, design: QuestionnaireDesign) => api.put<QuestionnaireState>(`${base(projectId)}/design`, { design }),
  uploadData: (projectId: string, file: File, upload?: UploadOptions) => {
    const form = new FormData();
    form.append("file", file);
    return api.upload<QuestionnaireState>(`${base(projectId)}/data`, form, upload);
  },
  uploadScreens: (projectId: string, files: File[], upload?: UploadOptions) => {
    const form = new FormData();
    files.forEach((file) => form.append("files", file));
    return api.upload<QuestionnaireState>(`${base(projectId)}/screens`, form, upload);
  },
  confirmScreens: (projectId: string, tables: ScreenTable[]) => api.put<QuestionnaireState>(`${base(projectId)}/screens`, { tables }),
  dataDetail: (projectId: string) => api.get<DataDetail>(`${base(projectId)}/data`),
  saveCodebook: (projectId: string, codebook: CodebookItem[]) => api.put<DataDetail>(`${base(projectId)}/data/codebook`, { codebook }),
  analyze: (projectId: string) => api.post<QuestionnaireState>(`${base(projectId)}/analyze`),
  confirm: (projectId: string) => api.post<QuestionnaireState>(`${base(projectId)}/confirm`),
  withdraw: (projectId: string) => api.del<QuestionnaireState>(`${base(projectId)}/data`),
  attach: (projectId: string, setId: string) => api.post<QuestionnaireState>(`${base(projectId)}/attach`, { set_id: setId }),
  /** 按新数据修改：开一轮修改（清单列好、待确认），回这一轮和论文 */
  revise: (projectId: string) => api.post<{ round: { id: string }; project: Project }>(`${base(projectId)}/revise`),
  docxPath: (projectId: string) => `${base(projectId)}/design.docx`,
  textPath: (projectId: string) => `${base(projectId)}/design.txt`,
};

export const STATUS_TEXT: Record<QuestionnaireState["status"], string> = {
  off: "不做问卷",
  design: "待出问卷",
  collect: "等你发放回收",
  review: "待核对确认",
  ready: "数据已确认",
  plan: "先写成调查方案",
};

/** 论文里的逐题统计（GET …/questionnaire/report）：形状同工具页（features/questionnaire/SurveyReport.tsx）。 */
export type ProjectReport = {
  report: { all: import("./SurveyReport").Report; valid: import("./SurveyReport").Report | null };
  spss?: import("./SpssTables").Spss | null;
  n_raw: number; n_valid: number;
  chart_prefs: import("./SurveyReport").ChartPrefs;
  palettes: import("./SurveyReport").Palette[];
  figures: { key: string; title: string }[];
};
