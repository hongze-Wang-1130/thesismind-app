/** 传文件的接口一次请求最多收多少字节：和 backend/http_security.py 的 request_body_limit 一条一条对应
 *  （backend/test_http_body_limits.py 按每条的 sample 去比服务端的数，改了一边忘了另一边测试就红）。
 *
 *  request() 发 FormData 之前按这张表把文件加起来算一遍：超了当场说清楚，不用等几十 MB 传完才被服务端门口拒
 *  （2026-10-04 对账 P2-31：多文件上传前端按单个放行、后端按整请求拦；P2-4：头像前端不预检）。
 *  路径相对 /api/v1、不带查询串；没列的接口照常发，由服务端判。 */

const KB = 1024;
const MB = 1024 * 1024;

export type UploadLimit = { pattern: RegExp; bytes: number; sample: string };

export const UPLOAD_LIMITS: ReadonlyArray<UploadLimit> = [
  // 论文里传文件：单元对话、老师意见（文字 + 附件 / 截图）、各步骤上传、PPT 模板、学校表单
  { pattern: /^\/projects\/[^/]+\/chat\/files(?:\/stream)?$/, bytes: 52 * MB, sample: "/projects/p1/chat/files" },
  { pattern: /^\/projects\/[^/]+\/(?:stages\/[^/]+\/)?revisions\/feedback$/, bytes: 52 * MB, sample: "/projects/p1/revisions/feedback" },
  { pattern: /^\/projects\/[^/]+\/revisions\/feedback\/transcribe$/, bytes: 52 * MB, sample: "/projects/p1/revisions/feedback/transcribe" },
  { pattern: /^\/projects\/[^/]+\/stages\/[^/]+\/upload$/, bytes: 52 * MB, sample: "/projects/p1/stages/draft/upload" },
  { pattern: /^\/projects\/[^/]+\/ppt-template$/, bytes: 52 * MB, sample: "/projects/p1/ppt-template" },
  { pattern: /^\/projects\/[^/]+\/stage-forms\/[^/]+\/(?:detect|upload)$/, bytes: 52 * MB, sample: "/projects/p1/stage-forms/task_book/upload" },
  { pattern: /^\/stage-forms\/templates\/upload\/[^/]+$/, bytes: 52 * MB, sample: "/stage-forms/templates/upload/task_book" },
  // 格式模板：上传学校模板、识别、专页、封面
  { pattern: /^\/templates$/, bytes: 52 * MB, sample: "/templates" },
  { pattern: /^\/templates\/recognize$/, bytes: 52 * MB, sample: "/templates/recognize" },
  { pattern: /^\/templates\/[^/]+\/recognition\/files$/, bytes: 52 * MB, sample: "/templates/t1/recognition/files" },
  { pattern: /^\/templates\/[^/]+\/(?:pages|cover)$/, bytes: 52 * MB, sample: "/templates/t1/pages" },
  // 小工具
  { pattern: /^\/tools\/reference-format\/inspect$/, bytes: 52 * MB, sample: "/tools/reference-format/inspect" },
  { pattern: /^\/preview\/outline\/import$/, bytes: 52 * MB, sample: "/preview/outline/import" },
  { pattern: /^\/tools\/(?:stats|questionnaire)\/upload$/, bytes: 21 * MB, sample: "/tools/stats/upload" },
  { pattern: /^\/tools\/(?:figures\/auto|frameworks\/analyze|science-charts\/analyze)$/, bytes: 9 * MB, sample: "/tools/figures/auto" },
  // 答辩稿 / 答辩 PPT 工具页：全文（Word 50 MB、PDF 20 MB）、答辩稿模板、老师的 PPT 模板
  { pattern: /^\/tools\/defense\/source$/, bytes: 52 * MB, sample: "/tools/defense/source" },
  { pattern: /^\/tools\/defense-speech\/format$/, bytes: 52 * MB, sample: "/tools/defense-speech/format" },
  { pattern: /^\/tools\/ppt\/template$/, bytes: 52 * MB, sample: "/tools/ppt/template" },
  // 段落改写：上传整篇论文（Word 50 MB）
  { pattern: /^\/tools\/paragraph-rewrite\/upload$/, bytes: 52 * MB, sample: "/tools/paragraph-rewrite/upload" },
  // 毕设开发：上传需求文件（任务书 / 开题 / 老师的需求说明，backend/capstone_routes.UPLOAD_MAX 20 MB）
  { pattern: /^\/capstone\/orders\/upload$/, bytes: 21 * MB, sample: "/capstone/orders/upload" },
  // 毕设人工对接：先传资料、提交后补资料（一个文件 50 MB，backend/capstone_handoff.FILE_MAX_BYTES）
  { pattern: /^\/capstone\/handoff-uploads$/, bytes: 52 * MB, sample: "/capstone/handoff-uploads" },
  { pattern: /^\/capstone\/handoffs\/[^/]+\/files$/, bytes: 52 * MB, sample: "/capstone/handoffs/BS2610150001/files" },
  // 头像：服务端只收 2 MB
  { pattern: /^\/profile\/avatar$/, bytes: 2 * MB + 64 * KB, sample: "/profile/avatar" },
];

/** 表单头、分隔线也占字节：文件加起来离上限还差这么多才放行，和服务端按整个请求算的口径对上 */
const FORM_OVERHEAD = 16 * KB;

function bare(path: string): string {
  return String(path || "").split("?")[0].replace(/^\/api\/v1(?=\/)/, "");
}

/** 这次要传的文件超没超这个接口的上限：超了返回给客户看的一句话，没超（或这个接口没登记）返回空串。 */
export function oversizedUpload(path: string, form: FormData): string {
  const rule = UPLOAD_LIMITS.find((item) => item.pattern.test(bare(path)));
  if (!rule) return "";
  let total = 0;
  let files = 0;
  form.forEach((value) => {
    if (typeof value !== "string") {
      total += value.size;
      files += 1;
    }
  });
  if (total + FORM_OVERHEAD <= rule.bytes) return "";
  const limit = Math.floor(rule.bytes / MB);
  const size = (total / MB).toFixed(1);
  return files > 1
    ? `一次上传的文件加起来最多 ${limit} MB（这次 ${size} MB），请分几次传，或换小一点的文件`
    : `文件最多 ${limit} MB（这个 ${size} MB），请换小一点的文件`;
}
