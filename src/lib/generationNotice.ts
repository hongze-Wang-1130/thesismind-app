/** 第一次生成之前的「开始之前」（2026-10-03 合规批，服务端 backend/generation_notice.py）。
 *
 *  每个账号第一次触发生成（题目、大纲、任务书、初稿、对话、画图都算）前弹一个只需点一下的框，说清：生成的只是写作参考、
 *  提交的内容由本人负责、不承诺检测结果。点了“我知道了，开始”服务端记下时间和声明版本，以后不再问；声明改版再问一次。
 *
 *  做法和“这次要付费，确认吗”（lib/chargeConfirm.ts）一样放在请求这一层：api.ts 发生成类的写请求前先过这里，
 *  一张接口清单管全站，不用每个按钮各接一遍；绕过 request() 自己 fetch 的（画布的流式出图）调 confirmGeneration()。
 *
 *  白标嵌入、托管分站、前端部署包里也一样问、一样在服务端记版本（2026-10-04 门户对账：免责声明全覆盖，代理的客户也要看到；
 *  弹框里只说“本站”，不出现平台的名字和域名，见 GenerationNoticeHost）。
 *  不问的情况：没登录、管理端（没装 GenerationNoticeHost）。查状态或记录失败时照常生成——这是告知和留痕，
 *  不能因为它把客户的生成挡住，下次再问。 */

import { readSession, request, setGenerationGate } from "@/lib/api";

/** 和服务端 generation_notice.NOTICE_VERSION 是同一个值：弹框文字或免责声明页改了意思，两边一起往后改 */
export const GENERATION_NOTICE_VERSION = "2026-10-03";

type NoticeState = { version: string; required: boolean; accepted: boolean };

/** 会触发生成的写请求（路径相对 /api/v1，不带查询串）。新加一种生成就在这里加一行。 */
const GENERATION_REQUESTS: RegExp[] = [
  /^\/tools\/topics$/, // 题目生成
  /^\/tools\/outline$/, // 大纲生成
  /^\/preview\/outline$/, // 初稿向导里的大纲
  /^\/theses$/, // 初稿下单
  /^\/projects\/[^/]+\/stages\/[^/]+$/, // 任务书、开题报告、答辩稿、答辩 PPT
  /^\/projects\/[^/]+\/stages\/[^/]+\/follow-upstream$/, // 任务书改过了，按新版重写
  /^\/projects\/[^/]+\/(stages\/[^/]+\/)?revisions\/feedback$/, // 按导师意见整理修改清单
  /^\/projects\/[^/]+\/(stages\/[^/]+\/)?revisions\/([^/]+\/)?start$/, // 按清单改出新的一版
  /^\/projects\/[^/]+\/chat(\/files)?$/, // 问写作助手
  // 一键全出（第九十八批 H）：切到一键全出、停下后继续、按新版重做答辩稿 / PPT 都会开始生成。新建一键全出走 POST /projects
  // （和专业版新建同一个路径），页面上点“开始”前自己调 confirmGeneration()
  /^\/projects\/[^/]+\/mode$/,
  /^\/projects\/[^/]+\/quick\/(resume|redo)$/,
  /^\/tools\/figures\/(auto|alternative)$/, // 画图
  /^\/tools\/frameworks\/(draft|analyze)$/, // 分析框架图
  /^\/tools\/design-boards\/draft$/, // 设计类图版：按描述整理一版
  /^\/tools\/science-charts\/(extract|analyze)$/, // 统计图（从一段话 / 文件里取数）
  /^\/tools\/er-designer\/enrich$/, // E-R 图自动补中文名
  /^\/diagrams\/ai(\/stream)?$/, // 画布里一句话出图
  /^\/tools\/(?:defense-speech|ppt)$/, // 答辩稿、答辩 PPT 的工具页
  /^\/tools\/defense\/jobs\/[^/]+\/revise$/, // 答辩稿 / PPT 按意见再改一版
  /^\/tools\/paragraph-rewrite\/docs\/[^/]+\/(?:rewrite|batch)$/, // 段落改写：选中改、全文纠错 / 润色
];

export function isGenerationRequest(path: string, method = "POST"): boolean {
  if (String(method).toUpperCase() === "GET") return false;
  const bare = String(path || "").split("?")[0].replace(/^\/api\/v1(?=\/)/, "");
  return GENERATION_REQUESTS.some((pattern) => pattern.test(bare));
}

type Ask = (version: string) => Promise<boolean>;
let ask: Ask | null = null;
/** 这把令牌已经确认过当前版本（换账号就重新查） */
let acceptedToken = "";
/** 同一时刻几个生成请求一起来，只弹一个框 */
let pending: Promise<boolean> | null = null;

async function settle(): Promise<boolean> {
  const token = readSession().token;
  if (!token || !ask) return true;
  if (acceptedToken === token) return true;
  let state: NoticeState | null = null;
  try {
    state = await request<NoticeState>("/account/generation-notice");
  } catch {
    // 查不到（网络、发版重启）就先放行：告知不能变成挡路的闸
    return true;
  }
  if (!state?.required) {
    acceptedToken = token;
    return true;
  }
  const ok = await ask(GENERATION_NOTICE_VERSION);
  if (!ok) return false;
  try {
    await request("/account/generation-notice", { method: "POST", body: JSON.stringify({ version: GENERATION_NOTICE_VERSION }) });
  } catch {
    // 记不上照常生成；下次进来服务端还说要问，就再问一次
  }
  acceptedToken = token;
  return true;
}

/** 绕过 request() 自己发生成请求的地方用：返回 false = 客户没点“我知道了”，这次别发。 */
export function confirmGeneration(): Promise<boolean> {
  if (!pending) {
    pending = settle().finally(() => {
      pending = null;
    });
  }
  return pending;
}

/** GenerationNoticeHost 挂上时登记“怎么问”；卸下时传 null（之后不再问）。 */
export function installGenerationNotice(next: Ask | null) {
  ask = next;
  setGenerationGate(next ? (path, method) => (isGenerationRequest(path, method) ? confirmGeneration() : Promise.resolve(true)) : null);
}
