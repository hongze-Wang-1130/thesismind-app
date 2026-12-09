import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import type { ClientState, ResumeCharge } from "@/types";

/** 个人中心各页共用的读接口与小工具：全文订单列表（GET /theses）、个人资料（GET /profile）、账号打码。
 *  查询键和别处共用（["theses"]、["profile"]）：顶栏头像、换头像、绑手机之后几处一起刷新。
 *  「我的论文」那份清单（论文 + 不属于任何论文的订单）在 features/project/documents.ts。 */

// ── 全文订单（一单生成任务） ─────────────────────────────────────────────────────────

export type ThesisJob = {
  job_id?: string;
  id?: string;
  /** 下单时的向导号（老后端没给 project_id 时，按它对出属于哪篇论文） */
  workflow_id?: string;
  /** 属于哪篇论文（空串 = 不属于任何论文；论文删了的也带着）。老后端没有这个字段 */
  project_id?: string;
  title?: string;
  status?: string;
  progress?: number;
  message?: string;
  created_at?: string;
  finished_at?: string | null;
  client_state?: ClientState;
  /** 给客户看的一句话（生成中是“正在撰写：2.2 …（5/22）”这类具体进度） */
  client_message?: string;
  /** 成稿还在保留期内、能下载 */
  artifact_available?: boolean;
  /** 成稿还能下载几天（没有成稿是 null）。按向上取整给：剩 23 小时也是 1 天，0 才是过了保存期 */
  days_left?: number | null;
  /** 成稿到什么时候过保存期（北京时间） */
  expires_at?: string | null;
  /** 失败了、检查点还在：能从断点接着生成（POST /theses/{id}/retry） */
  resume_available?: boolean;
  /** 单条接口（GET /theses/{id}）才有：继续生成要不要再付费、付多少 */
  resume_charge?: ResumeCharge | null;
};

/** C 端只看四种：生成中 / 自动恢复中 / 需要处理 / 已完成。以服务端给的五态为准（backend/jobs.py _client_projection）：
 *  自动恢复中的任务原始状态可能还是 error，不算失败；老接口没有五态时按原始状态猜。 */
export type ThesisState = "active" | "recovering" | "needs_action" | "done";

export function thesisState(job: ThesisJob): ThesisState {
  const state = job.client_state;
  if (state === "done" || (!state && job.status === "done")) return "done";
  if (state === "needs_action" || (!state && (job.status === "error" || job.status === "failed"))) return "needs_action";
  if (state === "recovering") return "recovering";
  return "active";
}

export function thesisId(job: ThesisJob): string {
  return job.job_id || job.id || "";
}

function rowsOf(data: { jobs?: ThesisJob[] } | ThesisJob[] | undefined): ThesisJob[] {
  return Array.isArray(data) ? data : (data?.jobs ?? []);
}

/** 全文订单（服务端按时间倒序，最多 50 单）。有还在生成的就每 15 秒再读一次，全都有结果了就不再轮询。
 *  enabled：没登录的页面（首页）不读。 */
export function useTheses(enabled = true) {
  return useQuery({
    queryKey: ["theses"],
    queryFn: () => api.get<{ jobs?: ThesisJob[] } | ThesisJob[]>("/theses"),
    select: rowsOf,
    enabled,
    refetchInterval: (query) => (rowsOf(query.state.data).some((job) => thesisState(job) !== "done" && thesisState(job) !== "needs_action") ? 15000 : false),
  });
}

// ── 个人资料 ────────────────────────────────────────────────────────────────────────

export type Identity = {
  phone: string;
  phone_bound: boolean;
  phone_verified: boolean;
  email: string;
  email_bound: boolean;
  email_verified: boolean;
};

// 个人资料只收昵称、头像、专业、学历层次：学号、学校、导师这类个人信息不收（2026-10-01）
export type Profile = {
  id: number;
  username: string;
  display_name: string;
  avatar: string;
  major: string;
  degree_level: string;
  /** 手机号已由服务端打码；邮箱是原样，显示前要打码 */
  identity?: Partial<Identity>;
};

/** enabled：首页这类没登录也会打开的页面传登录状态，没登录不发这次请求 */
export function useProfile(enabled = true) {
  return useQuery({ queryKey: ["profile"], queryFn: () => api.get<Profile>("/profile"), enabled });
}

// ── 打码 ──────────────────────────────────────────────────────────────────────────

const MOBILE = /^1\d{10}$/;

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return email;
  const head = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${head}***@${domain}`;
}

function maskRaw(value: string): string {
  const text = value.trim();
  if (MOBILE.test(text)) return `${text.slice(0, 3)}****${text.slice(-4)}`;
  if (text.includes("@")) return maskEmail(text);
  return text;
}

/** 信息头、资料页上显示的账号：手机号（服务端已打码）> 邮箱 > 用户名，一律打码。
 *  代理开的账号用户名是“代理编号::外部账号”，代理编号不露给客户：只留外部账号，而且只在它是手机号 / 邮箱时显示。 */
export function maskedAccount(profile: Pick<Profile, "username" | "identity"> | undefined | null): string {
  if (!profile) return "";
  const identity = profile.identity ?? {};
  if (identity.phone_bound && identity.phone) return identity.phone.includes("*") ? identity.phone : maskRaw(identity.phone);
  if (identity.email_bound && identity.email) return maskEmail(identity.email);
  const name = String(profile.username || "");
  if (name.includes("::")) {
    const external = name.slice(name.indexOf("::") + 2);
    return MOBILE.test(external) || external.includes("@") ? maskRaw(external) : "";
  }
  return maskRaw(name);
}

/** 头像没有图时用名字的第一个字 */
export function initialOf(name: string): string {
  return Array.from(name.trim())[0] || "我";
}
