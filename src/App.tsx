import { lazy, Suspense, type LazyExoticComponent } from "react";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";

import { AppShell } from "@/components/AppShell";
import { NavTrailRecorder } from "@/components/BackLink";
import { WeChatAutoLogin } from "@/components/WeChatMpLogin";
import { ChargeConfirmHost } from "@/components/ChargeConfirmHost";
import { ConfirmHost } from "@/components/ConfirmHost";
import { EmbedGate, EmbedStartPage, SiteGate } from "@/components/EmbedViews";
import { SiteHomeStart } from "@/features/start/SiteStart";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { GenerationNoticeHost } from "@/components/GenerationNoticeHost";
import { NotFoundPage } from "@/components/NotFound";
import { RequireAuth } from "@/components/RequireAuth";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { Toaster, toast } from "@/components/ui/toast";
import { userCancelled } from "@/lib/api";
import { EmbedProvider } from "@/lib/embed";
import { EMBED_MODE, PARTNER_MODE, ROUTER_BASENAME, SITE_MODE } from "@/lib/embedMode";
import { PartnerFeatureGate } from "@/lib/partnerFeatures";
import { I18nProvider } from "@/lib/i18n";
import { ACCOUNT_DISABLED_PATH, SessionProvider } from "@/lib/session";
import { AccountDisabledPage } from "@/pages/AccountDisabledPage";
import { AuthPage } from "@/pages/AuthPage";
import { HomePage } from "@/pages/HomePage";

/** 页面按需加载（2026-11-12）：以前所有页面打在一个 2.9MB 的脚本里，海外站从国内打开要下三四十秒才出首屏。
 *  现在首屏只带首页、登录页和公共外壳，其余页面进到那一页才取各自的脚本块。
 *  发版后旧脚本块会从服务器上消失：还开着旧页面的人点到没取过的页面会取不到——这时整页刷新一次拿新版本
 *  （同一个标签页 30 秒内只自动刷新一次，免得真断网时来回刷）。 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyPage<M extends Record<string, any>, K extends keyof M & string>(load: () => Promise<M>, name: K): LazyExoticComponent<M[K]> {
  return lazy(async () => {
    try {
      const module = await load();
      return { default: module[name] };
    } catch (error) {
      try {
        const key = "chunk-reload-at";
        const last = Number(sessionStorage.getItem(key) || 0);
        if (Date.now() - last > 30_000) {
          sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
          return await new Promise<never>(() => undefined);
        }
      } catch {
        // 存不了就不自动刷新，交给错误边界显示“页面出错了 + 刷新”
      }
      throw error;
    }
  });
}

const AccountPage = lazyPage(() => import("@/pages/AccountPage"), "AccountPage");
const AgentConsolePage = lazyPage(() => import("@/pages/AgentConsolePage"), "AgentConsolePage");
const CapstoneHomePage = lazyPage(() => import("@/pages/capstone/CapstoneHomePage"), "CapstoneHomePage");
const CapstoneNewPage = lazyPage(() => import("@/pages/capstone/CapstoneNewPage"), "CapstoneNewPage");
const CapstoneOrderPage = lazyPage(() => import("@/pages/capstone/CapstoneOrderPage"), "CapstoneOrderPage");
const MyDiagramsPage = lazyPage(() => import("@/pages/diagrams/DiagramLibraryPage"), "MyDiagramsPage");
const DiagramTemplatesPage = lazyPage(() => import("@/pages/diagrams/DiagramLibraryPage"), "DiagramTemplatesPage");
const DiagramStudioPage = lazyPage(() => import("@/pages/diagrams/DiagramStudioPage"), "DiagramStudioPage");
const DrawHome = lazyPage(() => import("@/pages/draw/DrawHome"), "DrawHome");
const DrawGenerate = lazyPage(() => import("@/pages/draw/DrawGenerate"), "DrawGenerate");
const DrawShell = lazyPage(() => import("@/pages/draw/DrawShell"), "DrawShell");
const LegacyDrawRedirect = lazyPage(() => import("@/pages/draw/DrawShell"), "LegacyDrawRedirect");
const HandoffDetailPage = lazyPage(() => import("@/pages/capstone/HandoffDetailPage"), "HandoffDetailPage");
const HandoffListPage = lazyPage(() => import("@/pages/capstone/HandoffListPage"), "HandoffListPage");
const HandoffNewPage = lazyPage(() => import("@/pages/capstone/HandoffNewPage"), "HandoffNewPage");
const FeaturesPage = lazyPage(() => import("@/pages/FeaturesPage"), "FeaturesPage");
const InviteHubPage = lazyPage(() => import("@/pages/InviteHubPage"), "InviteHubPage");
const InviteLandingPage = lazyPage(() => import("@/pages/InviteLandingPage"), "InviteLandingPage");
const LegalPage = lazyPage(() => import("@/pages/LegalPage"), "LegalPage");
const NewProjectPage = lazyPage(() => import("@/pages/NewProjectPage"), "NewProjectPage");
const OAuthCallbackPage = lazyPage(() => import("@/pages/OAuthCallbackPage"), "OAuthCallbackPage");
const PartnerProgramPage = lazyPage(() => import("@/pages/PartnerProgramPage"), "PartnerProgramPage");
const ProjectChatPage = lazyPage(() => import("@/pages/ProjectChatPage"), "ProjectChatPage");
const ProjectDetailPage = lazyPage(() => import("@/pages/ProjectDetailPage"), "ProjectDetailPage");
const ProjectsPage = lazyPage(() => import("@/pages/ProjectsPage"), "ProjectsPage");
const ResetPasswordPage = lazyPage(() => import("@/pages/ResetPasswordPage"), "ResetPasswordPage");
const SupportPage = lazyPage(() => import("@/pages/SupportPage"), "SupportPage");
const TemplateLibraryPage = lazyPage(() => import("@/pages/templates/TemplateLibraryPage"), "TemplateLibraryPage");
const TemplateStudioPage = lazyPage(() => import("@/pages/templates/TemplateStudioPage"), "TemplateStudioPage");
const WorkDetailPage = lazyPage(() => import("@/pages/works/WorkDetailPage"), "WorkDetailPage");
const WorkPurchasesPage = lazyPage(() => import("@/pages/works/WorkPurchasesPage"), "WorkPurchasesPage");
const WorksPage = lazyPage(() => import("@/pages/works/WorksPage"), "WorksPage");
const ToolsPage = lazyPage(() => import("@/pages/ToolsPage"), "ToolsPage");
const DesignBoardTool = lazyPage(() => import("@/pages/tools/DesignBoardTool"), "DesignBoardTool");
const EngineeringFigureTool = lazyPage(() => import("@/pages/tools/EngineeringFigureTool"), "EngineeringFigureTool");
const ErDesignerTool = lazyPage(() => import("@/pages/tools/ErDesignerTool"), "ErDesignerTool");
const FrameworkTool = lazyPage(() => import("@/pages/tools/FrameworkTool"), "FrameworkTool");
const ScienceChartTool = lazyPage(() => import("@/pages/tools/ScienceChartTool"), "ScienceChartTool");

// 失败不自动重试：这套系统的错误多半是"没登录""还没开放""前置环节没做完"，
// 重试三次只是把同一句话推迟三秒再说。
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  // 任何一次变更失败都弹出来说清楚：客户不该对着一个没反应的按钮猜发生了什么
  mutationCache: new MutationCache({
    onError: (error, _variables, _result, mutation) => {
      // 客户自己取消的（「开始之前」没点“我知道了”、付费确认框点了“先不用了”）：不当出错弹红字（P2-16）
      if (userCancelled(error)) return;
      // 页面自己把这次失败摆出来了（确认框里、卡片上，useMutation 带 meta: { quiet: true }）：不再另弹一条，
      // 免得同一句话说两遍（2026-10-04 对账审计 P2-16）
      if (mutation.meta?.quiet) return;
      toast.error("没有成功", (error as Error).message);
    },
  }),
});

/** 2026-10-09 去掉的功能（用户：“书籍资料这个功能去掉吧”“升学与求职的这个功能也都不要，和现在的系统不相关”）：
 *  都没开放过，但地址在目录里登记过、可能被收藏或发出去过——打开转去全部工具，不给“没有这个工具”。社区（/forum）转回首页。 */
const RETIRED_TOOLS = ["book-pdf", "gaokao", "kaoyan", "resume", "resume-autoapply", "ai-detect"];
// 降 AI 率 10-10 和降重合成一项（用户：“降重降AI率合并在一起”），旧地址转到合并后的那一项
const MERGED_TOOLS: Record<string, string> = { "ai-rate-reduce": "/tools/deduplicate" };

/** 加载与等待的样张页（/dev/loading）：只在开发环境有。生产构建里 import.meta.env.DEV 是 false，这一行连同动态导入的
 *  整个页面文件都被摇掉，门户产物和前端部署包里没有它（发版前用 deploy/scan_partner_bundle.py --portal 扫产物）。 */
const LoadingGallery = import.meta.env.DEV ? lazy(() => import("@/pages/dev/LoadingGallery")) : null;

/** 普通页面的宽度。首页不走这里：它要通栏的大区块，自己管宽度。 */
function Contained() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <Outlet />
    </div>
  );
}

/** 整屏对话页外面那层：登录、页面级错误边界；代理形态（分站 / 白标嵌入 / 前端部署包）再套上和外壳同一道品牌闸。 */
function ChatPageRoute() {
  const page = (
    <RequireAuth>
      <ErrorBoundary scope="page">
        <Suspense fallback={<PageSkeleton full />}>
          <ProjectChatPage />
        </Suspense>
      </ErrorBoundary>
    </RequireAuth>
  );
  if (EMBED_MODE) return <EmbedGate>{page}</EmbedGate>;
  return SITE_MODE ? <SiteGate>{page}</SiteGate> : page;
}

export default function App() {
  return (
    // 最外层的错误边界（2026-10-03 后台审计 P1-1）：哪里渲染出错都不整页白屏，给“页面出错了”+ 刷新 / 回首页 / 联系客服 + 错误号。
    // 正文另有一层在 AppShell 的 <Outlet> 外面（顶栏、页脚还在）；这一层兜的是登录页这些整页和各个 Provider 自己出错
    <ErrorBoundary scope="app">
    <QueryClientProvider client={client}>
      <SessionProvider>
        <EmbedProvider>
        <I18nProvider>
        <Toaster />
        {/* 站点根目录的 nginx 是 `try_files $uri /index.html`，正是给单页应用
            准备的回退——刷新 /projects 也能落回这里。所以用普通路由，URL 不带 #。
            白标嵌入（/embed/…，见 lib/embedMode.ts）是同一套路由树，basename 换成 /embed。 */}
        <BrowserRouter basename={ROUTER_BASENAME}>
          {/* 站内每换一次地址记一条（lib/navTrail.ts）：二级页面左上角的「返回」（components/BackLink.tsx）靠它知道上一页是谁、
              能不能退回去。要在所有页面前面：页面挂上时自己就会跳转（Navigate），这一条得先记上 */}
          <NavTrailRecorder />
          {/* 微信里打开、没登录、这个站点开了服务号登录：静默授权登录一次（components/WeChatMpLogin.tsx） */}
          <WeChatAutoLogin />
          {/* 小工具超出免费次数、开了按次收费时的“这次要扣钱，确认吗”（lib/chargeConfirm.ts）；要用路由里的链接，放在路由里面 */}
          <ChargeConfirmHost />
          {/* 站内确认框（lib/confirm.ts：删图、删模板、提现这类“确定吗”），替代浏览器自带的 window.confirm */}
          <ConfirmHost />
          {/* 每个账号第一次生成前的「开始之前」（lib/generationNotice.ts）；里面有免责声明页的链接，也放在路由里面 */}
          <GenerationNoticeHost />
          {/* 外壳之外的整页（重置密码、授权回调等）按需加载时的兜底：200ms 后出整页骨架，不白屏（2026-12 等待反馈补齐）；
              外壳里的页面由 AppShell 里那层 Suspense 接住，顶栏不闪 */}
          <Suspense fallback={<PageSkeleton full />}>
          <Routes>
            {/* 登录、注册是独立的整页：没有顶栏和页脚，只有背景和那张卡。
                需要登录的页面会把人送到这里，登录完再送回去。
                嵌入模式没有登录注册：会话只能由代理换票换来——有会话就进工作台，没有就是"登录已过期"。 */}
            <Route path="login" element={EMBED_MODE ? <EmbedGate><Navigate to="/projects" replace /></EmbedGate> : <SiteGate><AuthPage mode="login" /></SiteGate>} />
            <Route path="register" element={EMBED_MODE ? <EmbedGate><Navigate to="/projects" replace /></EmbedGate> : <SiteGate><AuthPage mode="register" /></SiteGate>} />
            {/* 找回密码（登录页「忘记密码？」）：同样是独立整页；白标嵌入没有（账号由代理开、代理管），托管分站照常 */}
            <Route path="reset-password" element={EMBED_MODE ? <EmbedGate><Navigate to="/projects" replace /></EmbedGate> : <SiteGate><ResetPasswordPage /></SiteGate>} />
            {/* 第三方登录（微信 / QQ / Google）回来落在这里：#ticket=… 换登录令牌、#linked=… 绑定成功、#error=…。
                和登录页一样是独立整页；白标嵌入与代理分站没有第三方登录 */}
            <Route path="oauth/callback" element={PARTNER_MODE ? <Navigate to="/" replace /> : <OAuthCallbackPage />} />
            {/* 账号已停用（接口回 403 account_disabled 时 lib/session.tsx 清会话后跳来）：没有会话也要看得到，
                所以不进 EmbedGate；托管分站等品牌认出来再画（客服是代理） */}
            <Route
              path={ACCOUNT_DISABLED_PATH.slice(1)}
              element={EMBED_MODE ? <AccountDisabledPage /> : <SiteGate><AccountDisabledPage /></SiteGate>}
            />
            {/* 邀请落地页（分享出去的邀请链接 /invite/码）：好友多半在手机微信里打开，整页没有顶栏和页脚，不要求登录。
                白标嵌入与托管分站没有推广 */}
            <Route path="invite/:code" element={PARTNER_MODE ? <Navigate to="/" replace /> : <InviteLandingPage />} />
            {LoadingGallery && (
              <Route
                path="dev/loading"
                element={
                  <Suspense fallback={null}>
                    <LoadingGallery />
                  </Suspense>
                }
              />
            )}
            {/* 论文的整屏对话页（双入口第 1 期，pages/ProjectChatPage.tsx）：不进全站外壳——顶栏和论文标题条合成一条、没有页脚和
                手机底栏，高度全给对话。有没有这一页服务端说了算（论文详情 chat_route）：代理名下的客户要这家代理在管理端开了
                分站开始框的“高级版”才有（2026-12-06 起代理形态也放行，开始框选高级版的第一句话才能发出去）；没有的转回步骤页 */}
            <Route path="projects/:projectId/chat" element={<ChatPageRoute />} />
            {/* 嵌入入口：/embed/start#ticket=… 换票进工作台 */}
            {EMBED_MODE && <Route path="start" element={<EmbedStartPage />} />}
            {/* 托管分站（/s/<编号>/…、子域名、自有域名、前端部署包）：同一套路由树，代理的品牌，登录注册照常 */}
            <Route element={EMBED_MODE ? <EmbedGate><AppShell /></EmbedGate> : <SiteGate><AppShell /></SiteGate>}>
              {/* 首页不要求登录：客户得先看得见这里能做什么，才谈得上注册。
                  嵌入模式不放平台首页（那是平台自己的介绍），直接进论文单元列表 */}
              <Route index element={EMBED_MODE ? <Navigate to="/projects" replace /> : SITE_MODE ? <SiteHomeStart /> : <HomePage />} />
              {/* 「邀请有礼」：推广的总入口，不要求登录（游客看规则、注册后开通）；首屏是通栏大字，不进 Contained。
                  白标嵌入与托管分站没有推广 */}
              <Route path="invite" element={PARTNER_MODE ? <Navigate to="/" replace /> : <InviteHubPage />} />
              {/* 画布（一张图的编辑器）要整屏宽：不进 Contained 的窄容器，也不进绘图工具的左栏外框；左上角「← 我的图」回 /draw/files */}
              <Route
                path="diagrams/:docId"
                element={
                  <RequireAuth>
                    <DiagramStudioPage />
                  </RequireAuth>
                }
              />
              {/* 绘图工具（2026-10-07 收成一个工作台，pages/draw/DrawShell.tsx）：左栏导航 + 右边当前页，自己管宽度（比 Contained 宽一档，
                  和顶栏对齐）。要登录：每日免费次数按账号算，图存在账号里。白标嵌入、代理分站和以前的画图页一样照常能进 */}
              <Route
                path="draw"
                element={
                  <RequireAuth>
                    <DrawShell />
                  </RequireAuth>
                }
              >
                <Route index element={<DrawHome />} />
                <Route path="charts" element={<ScienceChartTool />} />
                <Route path="frameworks" element={<FrameworkTool />} />
                <Route path="er" element={<ErDesignerTool />} />
                {/* 图型卡的第一步：写一句自动出结构，再进画布改（UML 与软件图，2026-11-28） */}
                <Route path="generate" element={<DrawGenerate />} />
                <Route path="design-boards" element={<DesignBoardTool />} />
                <Route path="engineering" element={<EngineeringFigureTool />} />
                <Route path="files" element={<MyDiagramsPage />} />
                {/* 模板；?for=structure 是左栏的「流程与结构图」：同一页，上面多一块「从空白开始」 */}
                <Route path="templates" element={<DiagramTemplatesPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
              {/* 绘图的旧地址：收藏的链接、发出去的链接、一键画图「精细调整」以前给的地址都还能用，查询参数（?kind= ?job= ?tab=）原样带上 */}
              <Route path="tools/figures" element={<LegacyDrawRedirect to="/draw" />} />
              <Route path="tools/science-charts" element={<LegacyDrawRedirect to="/draw/charts" />} />
              <Route path="tools/frameworks" element={<LegacyDrawRedirect to="/draw/frameworks" />} />
              <Route path="tools/er-designer" element={<LegacyDrawRedirect to="/draw/er" />} />
              <Route path="tools/design-boards" element={<LegacyDrawRedirect to="/draw/design-boards" />} />
              <Route path="tools/engineering-figures" element={<LegacyDrawRedirect to="/draw/engineering" />} />
              <Route path="tools/diagram" element={<LegacyDrawRedirect to="/draw/files" />} />
              <Route path="diagrams" element={<LegacyDrawRedirect to="/draw/files" templatesTab />} />
              {/* 去掉的功能的旧地址（见上面的 RETIRED_TOOLS）：转去全部工具；社区转回首页（白标嵌入的首页就是我的论文） */}
              {RETIRED_TOOLS.map((id) => (
                <Route key={id} path={`tools/${id}`} element={<Navigate to="/tools" replace />} />
              ))}
              {Object.entries(MERGED_TOOLS).map(([id, to]) => (
                <Route key={id} path={`tools/${id}`} element={<Navigate to={to} replace />} />
              ))}
              <Route path="forum" element={<Navigate to="/" replace />} />
              {/* 毕设成品的老地址（10-16 以前目录里登记的是 /tools/sample-search）：转到成品商城 */}
              <Route path="tools/sample-search" element={<Navigate to="/works" replace />} />
              <Route element={<Contained />}>
                <Route
                  path="projects"
                  element={
                    <RequireAuth>
                      <ProjectsPage />
                    </RequireAuth>
                  }
                />
                {/* 写论文（2026-12-06 入口收拢）：全站唯一的新建论文入口，顶上「普通版 | 高级版」；列表在「我的论文」 */}
                <Route
                  path="projects/new"
                  element={
                    <RequireAuth>
                      <NewProjectPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="projects/:projectId"
                  element={
                    <RequireAuth>
                      <ProjectDetailPage />
                    </RequireAuth>
                  }
                />
                {/* 毕业设计 → 毕设开发（pages/capstone/）：入口（说题目 → 判断做成什么 → 分流）、新建、一份单。
                    代理分站 / 白标嵌入 / 前端部署包按后台「代理可用的功能」开关（2026-10-21 起自动开发默认开；关着回首页） */}
                <Route path="capstone" element={<PartnerFeatureGate feature="capstone_auto"><RequireAuth><CapstoneHomePage /></RequireAuth></PartnerFeatureGate>} />
                <Route path="capstone/new" element={<PartnerFeatureGate feature="capstone_auto"><RequireAuth><CapstoneNewPage /></RequireAuth></PartnerFeatureGate>} />
                <Route path="capstone/:orderId" element={<PartnerFeatureGate feature="capstone_auto"><RequireAuth><CapstoneOrderPage /></RequireAuth></PartnerFeatureGate>} />
                {/* 「毕业设计 → 转人工」的需求单（pages/capstone/Handoff*）：填写、我的人工单、需求单详情（报价、付款、交付）。
                    专人对接一期只对直营：代理那边按「代理可用的功能」的专人对接开关（默认关，回首页；服务端回 403 partner_feature_closed） */}
                <Route path="capstone/handoff" element={<PartnerFeatureGate feature="capstone_handoff" fallback="/support"><RequireAuth><HandoffListPage /></RequireAuth></PartnerFeatureGate>} />
                <Route path="capstone/handoff/new" element={<PartnerFeatureGate feature="capstone_handoff" fallback="/support"><RequireAuth><HandoffNewPage /></RequireAuth></PartnerFeatureGate>} />
                <Route path="capstone/handoff/:handoffId" element={<PartnerFeatureGate feature="capstone_handoff" fallback="/support"><RequireAuth><HandoffDetailPage /></RequireAuth></PartnerFeatureGate>} />
                {/* 「全部功能」整页（手机底栏的第三格，components/MobileTabBar.tsx）：和顶栏「全部功能」下拉同一份目录。
                    不要求登录——没注册的人也该先看到能做什么；点进具体功能时，要登录的页面自己会带去登录 */}
                <Route path="features" element={<FeaturesPage />} />
                {/* 客服不登录也看得到（2026-10-03，C 端评审 P1-3）：联系方式和常见问题先摆出来，给客服留言才要登录（页面里判断）。
                    托管分站、白标嵌入：客服是这家代理——页面上是代理自己的联系方式，没有平台的留言 */}
                <Route path="support" element={<SupportPage />} />
                {/* 毕设成品（「毕业设计」一期，平台自营）：列表、详情不要求登录（先看再买），已购要登录。
                    代理分站 / 白标嵌入 / 前端部署包按「代理可用的功能」的毕设成品开关（2026-10-21 起默认开；关着回首页）。
                    目录里状态还是“未开放”时接口回 409，页面说“还没开放”；本地看：后台「功能上下架」把毕设成品设成内测 / 开放 */}
                <Route path="works" element={<PartnerFeatureGate feature="works"><WorksPage /></PartnerFeatureGate>} />
                <Route
                  path="works/purchases"
                  element={
                    <PartnerFeatureGate feature="works">
                      <RequireAuth>
                        <WorkPurchasesPage />
                      </RequireAuth>
                    </PartnerFeatureGate>
                  }
                />
                <Route path="works/:workId" element={<PartnerFeatureGate feature="works"><WorkDetailPage /></PartnerFeatureGate>} />
                {/* 工具要登录：每日免费额度是按账号算的 */}
                <Route
                  path="tools"
                  element={
                    <RequireAuth>
                      <ToolsPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="tools/:toolId"
                  element={
                    <RequireAuth>
                      <ToolsPage />
                    </RequireAuth>
                  }
                />
                {/* 个人中心：概览、我的论文、钱包、会员与套餐、邀请好友、个人资料、账号与安全、联系客服，
                    一页一类事；子路由和各形态下有哪几页见 pages/AccountPage.tsx */}
                <Route
                  path="account/*"
                  element={
                    <RequireAuth>
                      <AccountPage />
                    </RequireAuth>
                  }
                />
                {/* 格式模板库：看、建、共享都要登录——模板归属要记在账号上 */}
                <Route
                  path="templates"
                  element={
                    <RequireAuth>
                      <TemplateLibraryPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="templates/new"
                  element={
                    <RequireAuth>
                      <TemplateStudioPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="templates/:presetId"
                  element={
                    <RequireAuth>
                      <TemplateStudioPage />
                    </RequireAuth>
                  }
                />
                {/* 下面几页不要求登录：还没决定要不要注册的人也该能看规则。
                    嵌入模式不放平台的法律页（代理的服务条款在页脚，链到代理自己的网站） */}
                <Route path="legal" element={PARTNER_MODE ? <Navigate to="/projects" replace /> : <LegalPage />} />
                <Route path="legal/:section" element={PARTNER_MODE ? <Navigate to="/projects" replace /> : <LegalPage />} />
                {/* 成为代理（申请）与代理后台（docs/agent_program.md）：只在平台自己的站点上，代理的分站 / 嵌入里没有 */}
                <Route path="partner" element={PARTNER_MODE ? <Navigate to="/" replace /> : <PartnerProgramPage />} />
                <Route
                  path="agent/*"
                  element={
                    PARTNER_MODE ? (
                      <Navigate to="/" replace />
                    ) : (
                      <RequireAuth>
                        <AgentConsolePage />
                      </RequireAuth>
                    )
                  }
                />
                {/* 不认识的地址：说清楚“没有找到这个页面”，给回首页 / 我的论文（2026-10-03 后台审计 P2-11）；
                    以前一律悄悄跳首页，旧链接、拼错的链接没有任何提示。目录里登记了、前端还没做的功能（/capstone）说“还没开放” */}
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Route>
          </Routes>
          </Suspense>
        </BrowserRouter>
        </I18nProvider>
        </EmbedProvider>
      </SessionProvider>
    </QueryClientProvider>
    </ErrorBoundary>
  );
}
