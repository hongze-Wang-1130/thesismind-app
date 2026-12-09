import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";

/** 写论文页（features/start/WriteFields，2026-12-06）参数表的选项与小工具。
 *
 *  只放系统真能做到的（后端 backend/quick_chain.order_prefs 与一键全出的报价 / 大纲 / 建论文接口）：
 *  学历只有专科 / 本科 / 硕士（student_profile.THESIS_DEGREE_LEVELS）；学科按教育部专业目录的门类（GET /majors?category=）；
 *  篇数上限中文 30、外文 20（schemas.ThesisRequest）。 */

export const DEGREES = ["专科", "本科", "硕士"] as const;
export type Degree = (typeof DEGREES)[number];

export function asDegree(value: unknown): Degree | "" {
  return (DEGREES as readonly string[]).includes(String(value || "")) ? (value as Degree) : "";
}

/** 本科（硕士也按本科目录选专业）的学科门类：教育部目录的顺序，交叉学科放最后 */
export const UG_FIELDS = ["哲学", "经济学", "法学", "教育学", "文学", "历史学", "理学", "工学", "农学", "医学", "管理学", "艺术学", "交叉学科"];

/** 专科的专业大类（职业教育专业目录 19 个大类；胶囊上去掉“大类”两个字） */
export const JUNIOR_FIELDS = [
  "农林牧渔大类", "资源环境与安全大类", "能源动力与材料大类", "土木建筑大类", "水利大类", "装备制造大类", "生物与化工大类",
  "轻工纺织大类", "食品药品与粮食大类", "交通运输大类", "电子与信息大类", "医药卫生大类", "财经商贸大类", "旅游大类",
  "文化艺术大类", "新闻传播大类", "教育与体育大类", "公安与司法大类", "公共管理与服务大类",
];

export const fieldLabel = (field: string) => field.replace(/大类$/, "");

export const fieldsFor = (degree: string) => (degree === "专科" ? JUNIOR_FIELDS : UG_FIELDS);

export const REF_MAX = { zh: 30, en: 20 } as const;

type MajorRow = { n: string; c: string; t?: string };

/** 某个门类下的专业（点了学科胶囊才去取）：专科只列专科能选的，其余列本科目录的 */
export function useFieldMajors(field: string, degree: string) {
  return useQuery({
    queryKey: ["majors-of", field],
    queryFn: () => api.get<{ majors: MajorRow[] }>(`/majors?category=${encodeURIComponent(field)}&limit=200`),
    enabled: Boolean(field),
    staleTime: 10 * 60 * 1000,
    select: (data) => {
      const junior = degree === "专科";
      return (data.majors || [])
        .filter((row) => !row.t || (junior ? row.t.includes("专科") : row.t.includes("本科")))
        .map((row) => row.n);
    },
  });
}

/** 已选专业属于哪个门类（从个人资料带进来的专业，学科胶囊跟着亮） */
export function useMajorField(major: string) {
  const name = major.trim();
  return useQuery({
    queryKey: ["major-field", name],
    queryFn: () => api.get<{ majors: MajorRow[] }>(`/majors?q=${encodeURIComponent(name)}&limit=20`),
    enabled: Boolean(name),
    staleTime: 10 * 60 * 1000,
    select: (data) => (data.majors || []).find((row) => row.n === name)?.c || "",
    meta: { quiet: true },
  });
}

/** 参数表上客户自己定的（存在写论文页的草稿里，报价、出大纲、建论文都带上）。没动过的项不写，按服务端默认 */
export type WritePrefs = {
  degree?: Degree;
  /** 文献篇数：null / 不写 = 按学校模板或默认（中 15 外 5） */
  zh?: number | null;
  en?: number | null;
  /** 自定义大纲开着没有、写的什么（每行一章） */
  customOn?: boolean;
  chapters?: string;
};

/** 草稿里的参数 → 请求体里的字段（backend/api_models.QuickOrderPrefs） */
export type PrefsBody = { degree_level?: string; chinese_reference_count?: number; english_reference_count?: number; custom_chapters?: string };

export function prefsBody(prefs: WritePrefs | undefined): PrefsBody {
  const out: PrefsBody = {};
  if (!prefs) return out;
  if (prefs.degree) out.degree_level = prefs.degree;
  if (typeof prefs.zh === "number") out.chinese_reference_count = prefs.zh;
  if (typeof prefs.en === "number") out.english_reference_count = prefs.en;
  const chapters = prefs.customOn ? (prefs.chapters || "").trim() : "";
  if (chapters) out.custom_chapters = chapters;
  return out;
}
