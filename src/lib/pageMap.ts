import { EMBED_MODE, PARTNER_MODE } from "@/lib/embedMode";
import { ACCOUNT_DISABLED_PATH } from "@/lib/session";
import { drawPageAt, TOOL_TITLES } from "@/lib/toolMeta";

/** 门户每一页叫什么、在它那个功能里的上一层是谁（2026-10-06 加「返回」；10-07 用户纠正：“为什么我开绘图工具返回的地方是
 *  写作……就是单纯比如进去的太多了返回上一步就行，或者返回当前功能的最初状态”）。
 *
 *  「返回」只在一个功能里面往回走，不跨功能、不按浏览器历史：
 *  · 功能的入口页（从顶栏、全部功能、个人中心点进来的那一页：首页、我的论文、全部功能、个人中心、题目生成这些工具页、
 *    绘图工具里的每一页、格式模板库、客服……）parent 是 null——它就是这个功能的最初状态，没有“上一步”，不放返回。
 *    绘图工具（/draw，10-07 收成一个工作台）：一键画图、各类图、我的图、模板都是入口，彼此之间靠左栏切换，不靠返回；
 *    画布（/diagrams/<编号>）是往下走了一层，上一层是「我的图」；
 *  · 功能里往下走了一层的（模板库里的某个模板，我的论文里的某一份，个人中心里的钱包，画布里的某一张图……）
 *    parent 是这个功能里的上一层；
 *  · 工具出了结果、地址里带着这一份的（答辩稿 ?job=…）：parent 是这个工具的初始状态（不带结果的那一页）。
 *  名字用在“返回 画图”和面包屑上。
 *
 *  白标嵌入（/embed/…）没有平台首页：凡是上级写首页的，在嵌入里都换成「我的论文」——嵌入里能去的地方。
 *  法律页、邀请有礼、成为代理、代理后台在嵌入和托管分站里本来就进不去（路由直接转走），不用另管。 */

export type PageInfo = {
  /** 认“是不是同一页”用：同一页里换步骤、换页签（地址只差查询参数）不算换了一页 */
  key: string;
  /** 给人看的名字：“返回 我的论文”、面包屑 */
  name: string;
  /** 「返回」去哪：这个功能里的上一层；功能的入口页（最初状态）是 null，不放返回 */
  parent: string | null;
  /** 一级页面（手机底栏那四格） */
  primary?: boolean;
  /** 过路页，往回找“上一页”时跳过：true 一律跳过（第三方登录回来、嵌入换票、账号已停用）；
   *  "auth" 是登录、注册、找回密码——已经登录了才跳过（登录页会把登录着的人直接送走），没登录时它们就是正常的上一页 */
  transient?: boolean | "auth";
};

const ACCOUNT_PAGES: Record<string, string> = {
  wallet: "钱包",
  membership: "会员与套餐",
  invite: "邀请好友",
  profile: "个人资料",
  security: "账号与安全",
  service: "联系客服",
};

/** 工具页地址里带着“这一份结果”的参数：答辩稿 / 答辩 PPT 的 ?job=、段落改写打开的论文 ?doc=、统计分析传上来的数据 ?set=。
 *  带着它的页面上一层是这个工具的最初状态（工具页自己在参数没了时回到最初状态） */
const RESULT_PARAMS = ["job", "doc", "set"] as const;

function split(target: string): { path: string; params: URLSearchParams } {
  try {
    const url = new URL(target, "https://page.invalid");
    return { path: url.pathname.replace(/\/+$/, "") || "/", params: url.searchParams };
  } catch {
    return { path: target, params: new URLSearchParams() };
  }
}

/** 一个站内地址（路径 + 查询参数，不带 basename）是哪一页。signedIn 只影响两页的上级：没登录的人没有个人中心。 */
export function pageInfo(target: string, signedIn = true): PageInfo {
  const { path, params } = split(target);
  const page = (key: string, name: string, parent: string | null): PageInfo => ({ key, name, parent });

  if (path === "/") {
    return EMBED_MODE ? { key: "/", name: "我的论文", parent: null, transient: true } : { key: "/", name: "首页", parent: null, primary: true };
  }
  // 「我的论文」。老地址 /projects?stage=defense_speech|ppt（以前目录「答辩稿 / 答辩 PPT」落在这里挑一篇）页面自己转去
  // 答辩稿 / 答辩 PPT 的工具页（pages/ProjectsPage.tsx），这里不再当一页另算
  if (path === "/projects") return { key: "/projects", name: "我的论文", parent: null, primary: true };
  // 「论文生成」（第九十八批 H）：顶栏一级目录直达的新建页，和「我的论文」平级，没有上级
  if (path === "/projects/new") return { key: path, name: "论文生成", parent: null, primary: true };
  if (/^\/projects\/[^/]+$/.test(path)) return page(path, "论文", "/projects");
  // 论文的整屏对话页：和步骤页平级（高级版论文只有整屏页、普通版只有步骤页，见 features/project/edition.ts），上一层都是「我的论文」
  if (/^\/projects\/[^/]+\/chat$/.test(path)) return page(path, "对话", "/projects");
  if (path === "/features") return { key: path, name: "全部功能", parent: null, primary: true };
  // 「毕业设计 → 转人工」的需求单：填写、我的人工单都在「毕业设计」（/capstone）下面，详情的上一层是我的人工单
  // 名字统一（门户体检）：专人对接的单子只叫“需求单”（以前人工单、毕设人工单、需求单、人工对接混着说）
  if (path === "/capstone/handoff/new") return page(path, "找专人做毕设", "/capstone");
  if (path === "/capstone/handoff") return page(path, "我的需求单", "/capstone");
  if (/^\/capstone\/handoff\/[^/]+$/.test(path)) return page(path, "需求单", "/capstone/handoff");
  if (path === "/account") return { key: path, name: "个人中心", parent: null, primary: true };
  const account = /^\/account\/([^/]+)/.exec(path);
  if (account) return page(path, ACCOUNT_PAGES[account[1]] ?? "个人中心", "/account");
  if (path === "/support") {
    // 客服留言详情（/support?ticket=<编号>）：上级是客服页上的「我的留言」。和客服页同一个条件：没登录、代理的站点
    // 没有平台的留言，带着 ?ticket= 打开的也只是客服页
    const ticket = params.get("ticket");
    if (ticket && signedIn && !PARTNER_MODE) return page(`/support?ticket=${ticket}`, "留言详情", "/support");
    // 客服本身是一个功能的入口（右下角悬浮按钮、头像菜单、页脚、个人中心都能点进来）
    // 名字和页面标题、头像菜单同一个：「帮助与客服」（2026-10-20 以前这里叫「客服」，返回写“返回 客服”）
    return page(path, "帮助与客服", null);
  }
  if (path === "/tools") return page(path, "工具", null);
  const tool = /^\/tools\/([^/]+)$/.exec(path);
  if (tool) {
    const name = TOOL_TITLES[tool[1]] ?? "工具";
    // 工具出了结果、地址里带着这一份（答辩稿 / 答辩 PPT 的 ?job=…、段落改写打开的论文 ?doc=…）：返回这个工具的最初状态
    // 统计分析传了数据（?set=…）同样算出了结果（2026-10-20：以前不认 set，传完数据左上角没有返回，回不到传数据那一步）
    for (const key of RESULT_PARAMS) {
      const value = params.get(key);
      if (value) return page(`${path}?${key}=${value}`, name, path);
    }
    // 工具页都是功能入口
    return page(path, name, null);
  }
  // 绘图工具（/draw/…）：名字和左栏同一份（lib/toolMeta.ts 的 DRAW_PAGES）。一键画图、六个大类（/draw?cat=…）、
  // 我的图、模板是入口（左栏切换）；各类图的工具页（/draw/charts……）是从大类的图型网格往下走了一层，「返回」回那一类
  if (path === "/draw" || path.startsWith("/draw/")) {
    const draw = drawPageAt(path, params);
    if (!draw) return page(path, "", null);
    if (draw.group === "category") return page(draw.to, draw.title, null);
    if (draw.group === "tool" && draw.category) return page(path, draw.title, `/draw?cat=${draw.category}`);
    return page(path, draw.title, null);
  }
  // 画布（一张图的编辑器）：上一层是「我的图」——不管从一键画图、各类图还是我的图点进来的，图都存在那里
  if (/^\/diagrams\/[^/]+$/.test(path)) return page(path, "画图", "/draw/files");
  // 毕设成品（「毕业设计」一期）：列表是这个功能的入口；详情、已购成品往下走一层
  if (path === "/works") return page(path, "毕设成品", null);
  if (path === "/works/purchases") return page(path, "已购成品", "/works");
  if (/^\/works\/[^/]+$/.test(path)) return page(path, "成品", "/works");
  // 毕业设计 → 毕设开发：入口是这个功能的最初状态；新建、一份单的上一层都是入口（/capstone/handoff… 是转人工需求单，另登记）
  // 菜单里这一项叫「毕设开发」（一级目录是「毕业设计」）：入口页、返回都跟菜单一个名字（门户体检：以前页面标题和返回写「毕业设计」）
  if (path === "/capstone") return page(path, "毕设开发", null);
  if (path === "/capstone/new") return page(path, "写需求", "/capstone");
  if (/^\/capstone\/(?!handoff$)[^/]+$/.test(path)) return page(path, "开发单", "/capstone");
  if (path === "/templates") return page(path, "格式模板库", null);
  if (path === "/templates/new") return page(path, "新建模板", "/templates");
  if (/^\/templates\/[^/]+$/.test(path)) return page(path, "模板", "/templates");
  if (path === "/legal") return page(path, "法律信息", null);
  if (/^\/legal\/[^/]+$/.test(path)) return page(path, "法律信息", "/legal");
  if (path === "/invite") return page(path, "邀请有礼", null);
  if (path === "/partner") return page(path, "成为代理", null);
  // 代理后台的几个页签（/agent/customers…）算一页，是代理后台这个功能的入口
  if (path === "/agent" || path.startsWith("/agent/")) return page("/agent", "代理后台", null);
  if (path === "/login") return { key: path, name: "登录", parent: null, transient: "auth" };
  if (path === "/register") return { key: path, name: "注册", parent: null, transient: "auth" };
  if (path === "/reset-password") return { key: path, name: "找回密码", parent: "/login", transient: "auth" };
  if (path.startsWith("/oauth/") || path === "/start" || path === ACCOUNT_DISABLED_PATH) {
    return { key: path, name: "", parent: null, transient: true };
  }
  // 邀请落地页（分享出去的 /invite/<码>）：外面进来的入口
  if (/^\/invite\/[^/]+$/.test(path)) return page(path, "邀请", null);
  // 不认识的地址（找不到页）：页面上自带“回首页 / 我的论文”，不另放返回
  return page(path, "", null);
}

/** 上级链：从一级页面往下到这一页的上一级（不含这一页），给电脑上的面包屑用 */
export function ancestors(target: string, signedIn = true): { path: string; name: string }[] {
  const chain: { path: string; name: string }[] = [];
  const seen = new Set<string>();
  let parent = pageInfo(target, signedIn).parent;
  while (parent && !seen.has(parent) && chain.length < 5) {
    seen.add(parent);
    const info = pageInfo(parent, signedIn);
    chain.unshift({ path: parent, name: info.name });
    parent = info.parent;
  }
  return chain;
}
