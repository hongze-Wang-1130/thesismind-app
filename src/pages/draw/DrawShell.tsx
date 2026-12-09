import { useQuery } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { NotFoundPanel, PanelLink } from "@/components/NotFound";
import { PageIntro } from "@/components/ui/page-intro";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { chipClass } from "@/lib/segmented";
import { KIND_BY_ID } from "@/features/diagrams/DiagramKinds";
import { NewDiagramButton } from "@/pages/diagrams/DiagramLibraryPage";
import { DRAW_CATEGORIES, DRAW_CATEGORY } from "@/lib/drawCatalog";
import { drawPageIcon } from "@/lib/drawIcons";
import { DRAW_PAGES, drawNavKey, drawPageAt, type DrawPage, type DrawPageKey } from "@/lib/toolMeta";
import type { Catalog } from "@/types";

/** 绘图工具（/draw/*）的外框：一个工作台，不再是七八个互不相干的页面。
 *
 *  2026-10-07 产品负责人：“现在的整个绘图工具我感觉太乱了……画板也是单独的一个，一键生成也是，各种各样的真的很乱”；
 *  同一天早些时候：“各类图有各类图的入口，但是一键生成的地方可以生成各种图”。照 ProcessOn、亿图、Canva 的做法：
 *  - 电脑（≥768px）：左边一列导航——一键画图；「新建图」六个大类（统计图 / 流程与结构图 / 分析框架图 / UML 与软件图 /
 *    工程与仿真图 / 设计类图版，2026-11-13 起和首页新建区、顶栏下拉同一份，lib/drawCatalog.ts）；分隔线；我的图、模板。
 *    当前这一项下面一块会滑的玻璃底（和个人中心左栏一个质感）；在某类图的工具页里（/draw/charts……）亮它所属的大类；
 *  - 手机：没有左栏，页面标题下面一行能横着滑的胶囊（只在这一行里滑，整页不横向滚动）；
 *  - 右边是当前这一页。页头：「返回」（只有工具页有：回到它那一类的图型网格）、标题 + ⓘ 小白说明。以前下面还有一行“今天还能免费用几次”，2026-10-15 用户说全系统不要这句：用完的那一刻
 *    全站自动弹「今天的免费次数用完了」（components/ChargeConfirmHost.tsx）。
 *  名字、去处在 lib/toolMeta.ts 的 DRAW_PAGES，「返回」与面包屑（lib/pageMap.ts）读同一份。
 *  画布（/diagrams/<编号>）不在这个外框里：它要整屏宽，左上角「← 我的图」回到这里。
 *  后台把某个功能设成没开放的：左栏不摆它，直接打开那一页说“还没开放”。 */

/** 标题旁 ⓘ 里的话：写给第一次用的人——这是干什么的、怎么用、结果拿去干什么 */
const INTROS: Partial<Record<DrawPageKey, string>> = {
  figures: "论文里要什么图都可以先在这里说一句：要画什么（如「用户注册流程图」「SWOT 分析」「跨度 6 m、均布荷载 10 kN/m 的简支梁弯矩图」），或者把数据、Excel 表格、建表 SQL、正文里的一段话粘进来。系统判断该画哪类图，交给对应的专门工具出图：统计图、流程与结构图、分析框架图、UML 与软件图、工程与仿真图、设计类图版都能出，图型、配色、出图风格都不用你选。不满意点「换一种画法」，要细改就「在画布里改」或进对应的专门工具。想自己挑图型，就在下面「新建图」里按类别找或直接搜（如「配筋」「时序」「SWOT」），点一种直接进能画它的地方；统计图只画你给的真实数据，工程图只按你写明的参数算，缺什么会问，不编数。",
  charts: "正文里要放统计图？把数据贴进来（Excel 表格、一段带数字的话都行），系统挑合适的图型、标好单位和来源，直接出图。图型和配色随时换，数据可以改。手头还没数据就点「用示例试一试」看效果（示例是虚构的）。出图后可下载 PNG / SVG / PDF，或「在画布里接着改」加框、加注；在画布里点中这张图，还能改数据和样式原位重画。",
  frameworks: "写 SWOT、PEST、五力、鱼骨图这类分析？粘一段你的正文或一句话描述，系统帮你起草条目并排成规范的图；不准的地方直接改，配色随时换。不知道写什么就点「用示例试一试」看效果（示例是虚构的）。出图后可下载 PNG / SVG / PDF，或「在画布里接着改」加框、加注。",
  ...Object.fromEntries(DRAW_CATEGORIES.map((category) => [`cat:${category.id}`, category.intro])),
  generate: "写一句要画什么，或者把需求说明、代码、表结构贴进来，在「样式」里挑图型和风格（右边的示例跟着换，点一下能放大），点「生成」：系统按这种图的标准记号设计结构、自动排好版，存进「我的图」并打开画布，每个框都能拖、能改字，改好导出 PNG / SVG / PDF 放进论文。不知道怎么写就点「用示例试一试」。每生成一次计一次免费次数，没生成出来不计；进画布以后怎么改都不计。不想先写描述，按钮下面可以从空白画布或模板开始。",
  er: "做软件类毕设要画 E-R 图、写表结构说明？把建表 SQL 贴进来，系统画出黑白教材风格的 E-R 图（页面里能改能存），还能导出 Word 版表结构说明。",
  "design-boards": "设计类课题要画的方法图都在这里：用户旅程图、用户画像卡、竞品定位矩阵、KANO 矩阵、双钻流程、服务蓝图、调研图版（亲和图 / 洞察墙）。要准备的是你的调研内容：访谈和观察记录、竞品评分，KANO 要每个功能一道正向题、一道反向题的问卷回答；还没调研也能先出结构齐全、标着「待调研」的设计稿。会拿到排版规范的图版，下载 PNG / SVG，或者送进画布逐个改字、挪框、改颜色。调研结果只用你给的，不替你编。",
  engineering: "工科课题要用的专业图按专业归好了类：先点专业（机械、电气与电子、自动化与控制、土木与建筑、交通与测绘、化工与环境、材料与能源……），再选图型，记不清在哪就搜。每种图都带示例，点一下参数就填好，直接出图看效果，再改成自己的数。最常用的几类：梁（简支、悬臂、外伸、多跨连续，也能自己定支座和中间铰）和平面刚架的剪力图、弯矩图、轴力图、挠度曲线或变形图、前几阶固有频率和振型图；带孔板件的应力云图（von Mises、σx、σy、τxy、位移）和稳态温度场云图；带轴号、尺寸和柱梁板编号的结构平面布置图（另有 CAD 源文件）；PLC 的梯形图、指令表和 I/O 接线图（三菱 FX、西门子 S7-200 SMART）；单片机最小系统电路和硬件连接图（STM32F103C8T6、STC89C52RC）；按传递函数真算的控制系统阶跃响应、伯德图、根轨迹、奈奎斯特图和 PID 校正前后对比（没有传递函数就只画方框图）；顺序功能图；液压 / 气动回路原理图；机械传动示意图；电动机主电路图。要准备的是参数：梁的跨度或刚架的结点坐标、支座、荷载，算挠度和频率还要截面（可直接选型钢）和材料；板件要形状尺寸、材料厚度和每条边的约束、面力；温度场要导热系数和每条边的温度、热流或对流条件；布置图要开间、进深和柱、梁、板的尺寸；PLC 要 I/O 分配表和每一行的控制逻辑（梯形图照你的逻辑画，不替你编程序）；单片机要主控型号和外接模块的型号（引脚按接口自动分配，可以照着改）；控制系统要被控对象的传递函数和控制器参数；顺序功能图要每一步的动作和转换条件；液压气动要执行元件和换向阀；传动示意要从电动机到执行端的传动部件；主电路要电动机和启动方式。系统按直接刚度法、有限元真算，图上每个数都来自计算，不编结果；参数没给够会告诉你缺什么。会拿到按教材和常见有限元软件画法的图（PNG / SVG）、关键结果（反力、最大内力与位置、应力集中系数、最高温度……）和一段能写进正文的计算说明（输入、方法、结果、假定）。每点一次「生成」计一次免费次数，下载不计。",
  files: "画过的每一张图都在这里：一键画图里「在画布里改」的、各类图送进画布或保存的、自己新建的、从模板起的。点开就在画布里接着改，导出 PNG / SVG / PDF 放进文档；名字点一下就能改。",
  templates: "画布模板：系统模板、大家共享的、你自己存的。点一张就用它新建一张图；自己的图在画布里点「存为模板」就进「我的模板」，申请共享、审核通过后大家都能用。",
};

/** 「描述 → 生成」一步的页头：从图型卡进来（只带 ?kind=）写那种图型的名字；从大类页右上角「自动生成」进来（带 ?cat=，
 *  图型在页面里选、随时能换）标题不跟着跳，一直是「自动生成」 */
function generateTitle(search: string, fallback: string): string {
  const params = new URLSearchParams(search);
  if (params.has("cat")) return fallback;
  return KIND_BY_ID[params.get("kind") ?? ""]?.name ?? fallback;
}

/** 记“这台设备看过 ⓘ 了”的键：沿用各页搬家前的键，看过的人不再被第一次的提示打扰 */
const INTRO_KEYS: Partial<Record<DrawPageKey, string>> = {
  figures: "tool:figures",
  charts: "tool:science-charts",
  frameworks: "tool:frameworks",
  er: "tool:er-designer",
  "design-boards": "tool:design-boards",
  engineering: "tool:engineering-figures",
  files: "diagrams",
};

/** 目录里哪些功能这会儿没开放（后台设成了未开放）：左栏不摆，直接打开说“还没开放”。目录没回来之前当都开着 */
export function useClosedDrawProducts(): Set<string> {
  const { data } = useQuery({
    queryKey: ["catalog"],
    queryFn: () => api.get<Catalog>("/catalog"),
    staleTime: 5 * 60 * 1000,
  });
  const ids = new Set(DRAW_PAGES.flatMap((page) => page.products ?? [page.product]));
  return new Set((data?.products ?? []).filter((item) => ids.has(item.id) && item.status === "planned").map((item) => item.id));
}

/** 这一页关着没有（后台设成了未开放）：大类要归它的功能全都关着才算 */
export function drawPageClosed(page: DrawPage, closed: Set<string>): boolean {
  return (page.products ?? [page.product]).every((product) => closed.has(product));
}

/** 左栏、胶囊里摆哪几项：一键画图、六个大类、我的图与模板（工具页不进左栏，亮它所属的大类）；没开放的不摆，一键画图是首页，总在 */
function useNavItems(): DrawPage[] {
  const closed = useClosedDrawProducts();
  return DRAW_PAGES.filter((page) => page.group !== "tool" && (page.key === "figures" || !drawPageClosed(page, closed)));
}

function NavIcon({ page, active, className }: { page: DrawPage; active: boolean; className?: string }) {
  const Icon = drawPageIcon(page);
  return <Icon aria-hidden className={cn("shrink-0 transition-colors duration-200", active ? "text-foreground" : "text-muted-foreground/80", className)} strokeWidth={1.75} />;
}

/** 电脑上的左栏：一键画图 / 新建图（六个大类）/ 我的图与模板，当前项下面一块跟着滑的玻璃底 */
function DrawSidebar({ items, current }: { items: DrawPage[]; current: DrawPageKey | null }) {
  const nav = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ top: number; height: number } | null>(null);
  const [glide, setGlide] = useState(false);
  const layout = items.map((item) => item.key).join(",");

  useLayoutEffect(() => {
    const root = nav.current;
    if (!root) return;
    const measure = () => {
      const link = root.querySelector<HTMLElement>('a[aria-current="page"]');
      if (!link) {
        setPill(null);
        return;
      }
      const top = link.getBoundingClientRect().top - root.getBoundingClientRect().top;
      const height = link.offsetHeight;
      setPill((value) => (value && value.top === top && value.height === height ? value : { top, height }));
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(root);
    return () => observer?.disconnect();
  }, [current, layout]);

  // 第一次量好之后才开过渡：刚进来时玻璃底直接在当前项上，不从顶上滑下来
  useEffect(() => {
    if (!pill || glide) return;
    const frame = window.requestAnimationFrame(() => setGlide(true));
    return () => window.cancelAnimationFrame(frame);
  }, [pill, glide]);

  const link = (item: DrawPage) => {
    const active = item.key === current;
    return (
      <li key={item.key}>
        <Link
          to={item.to}
          aria-current={active ? "page" : undefined}
          title={item.category ? DRAW_CATEGORY[item.category].blurb : undefined}
          className={cn(
            "relative z-[1] flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm outline-none transition-colors duration-200 focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none",
            active ? "font-medium text-foreground" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
          )}
        >
          <NavIcon page={item} active={active} className="size-[17px]" />
          <span className="min-w-0 flex-1 truncate">{item.title}</span>
        </Link>
      </li>
    );
  };
  const start = items.filter((item) => item.group === "start");
  const kinds = items.filter((item) => item.group === "category");
  const mine = items.filter((item) => item.group === "mine");

  return (
    <aside className="hidden md:sticky md:top-20 md:block md:self-start">
      <p className="px-3 pb-4 text-lg font-semibold tracking-tight">绘图工具</p>
      <nav ref={nav} aria-label="绘图工具" className="relative">
        <span
          aria-hidden
          className={cn(
            "glass pointer-events-none absolute inset-x-0 top-0 rounded-xl",
            glide && "transition-[transform,height,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
            pill ? "opacity-100" : "opacity-0",
          )}
          style={pill ? { transform: `translateY(${pill.top}px)`, height: pill.height } : undefined}
        />
        <ul className="space-y-0.5">{start.map(link)}</ul>
        {kinds.length > 0 && (
          <>
            <p className="px-3 pb-1.5 pt-5 text-xs font-medium text-muted-foreground/80">新建图</p>
            <ul className="space-y-0.5">{kinds.map(link)}</ul>
          </>
        )}
        {mine.length > 0 && <ul className="mt-4 space-y-0.5 border-t border-border/60 pt-4">{mine.map(link)}</ul>}
      </nav>
    </aside>
  );
}

/** 手机上的导航：标题下面一行胶囊，只在这一行里横着滑（不撑宽整页）；当前那一颗滑到看得见的地方 */
function DrawPills({ items, current }: { items: DrawPage[]; current: DrawPageKey | null }) {
  const row = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const list = row.current;
    const active = list?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!list || !active) return;
    // 只动这一行的横向滚动，不用 scrollIntoView（它会顺带把整页往上下滚）
    const target = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
    list.scrollLeft = Math.max(0, target);
  }, [current]);
  return (
    <nav aria-label="绘图工具" className="-mx-4 md:hidden">
      {/* 两头渐隐：滑到边上的那颗不再被截成半个字（2026-10-14） */}
      <ul ref={row} className="flex items-center gap-1 overflow-x-auto px-4 pb-1 [mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%-16px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((item, index) => {
          const active = item.key === current;
          const divided = index > 0 && items[index - 1].group !== item.group;
          return (
            <li key={item.key} className="flex shrink-0 items-center gap-2">
              {divided && <span aria-hidden className="h-4 w-px bg-border" />}
              <Link
                to={item.to}
                aria-current={active ? "page" : undefined}
                // 当前那一颗是一抹灰 + 正文色（全站胶囊样子，lib/segmented.ts chipClass）；以前是黑底白字、其余描边白底
                className={chipClass({ active, className: "h-8" })}
              >
                <NavIcon page={item} active={active} className="size-3.5" />
                {item.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** 换页回到顶部（第一次进来不动：可能是浏览器在恢复滚动位置）。只滚自己这一页：嵌在代理网站里时不能带着外面一起滚 */
function useScrollTopOnSwitch(key: string) {
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (window.scrollY > 0) window.scrollTo({ top: 0 });
  }, [key]);
}

/** 到画布模板页上的模板库那一块（「新建 → 从模板新建」在模板页里就地滚过去） */
function scrollToTemplates() {
  document.getElementById("draw-templates-title")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function DrawShell() {
  const location = useLocation();
  const page = drawPageAt(location.pathname, location.search);
  const items = useNavItems();
  const closed = useClosedDrawProducts();
  // 左栏、胶囊亮哪一项：工具页亮它所属的大类
  const current = drawNavKey(page);
  useScrollTopOnSwitch(page?.key ?? location.pathname);

  // 后台设成没开放的功能，直接打开它的页（一键画图是首页：它没开放时首页照样摆新建图和我的图，由首页自己说）
  const locked = page && page.key !== "figures" && drawPageClosed(page, closed);
  const actions = page && !locked && (page.key === "files" || page.key === "templates")
    ? <NewDiagramButton onTemplates={page.key === "files" ? undefined : scrollToTemplates} />
    : null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:py-8 md:grid md:grid-cols-[11rem_minmax(0,1fr)] md:gap-8 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-12">
      <DrawSidebar items={items} current={current} />
      <div className="min-w-0">
        {/* 页头：标题 + ⓘ（右边是这一页的按钮）→ 手机上的胶囊 */}
        <div className="mb-5 space-y-3 sm:mb-6">
          {page && (
            <header>
              {/* 工具页（统计图、分析框架图……）：回到它那一类的图型网格；别的页是入口，不渲染 */}
              <BackLink />
              {/* 「描述 → 生成」一步：页头写这种图型的名字（类图、时序图……），不写笼统的“自动出图” */}
              <PageIntro
                pageKey={INTRO_KEYS[page.key] ?? `draw:${page.key}`}
                title={page.key === "generate" ? generateTitle(location.search, page.title) : page.title}
                intro={INTROS[page.key]}
              >
                {actions}
              </PageIntro>
            </header>
          )}
          <DrawPills items={items} current={current} />
        </div>
        <div key={page?.key ?? location.pathname} className="view-enter min-w-0">
          {locked && page ? (
            <NotFoundPanel title={`「${page.title}」还没开放`} actions={<PanelLink to="/draw" primary>回一键画图</PanelLink>}>
              <p>还在准备中，开放以后就能直接用。</p>
            </NotFoundPanel>
          ) : (
            <Outlet />
          )}
        </div>
      </div>
    </div>
  );
}

/** 旧模板库的页签：/diagrams?tab=… 指的是模板那一块，转到「模板」（页签原样带上，那边按它选系统 / 共享 / 我的） */
const TEMPLATE_TABS = new Set(["templates", "template", "system", "shared", "mine"]);

/** 绘图的旧地址（/tools/figures、/tools/science-charts……、/diagrams）转到绘图工具里的新地址：原地替换（不多留一条历史），
 *  查询参数和 # 后面的原样带上（?kind=、?job=、?tab=……各页自己认）。白标嵌入的 basename 由路由自己补。 */
export function LegacyDrawRedirect({ to, templatesTab = false }: { to: string; templatesTab?: boolean }) {
  const { search, hash } = useLocation();
  const tab = new URLSearchParams(search).get("tab") ?? "";
  const pathname = templatesTab && TEMPLATE_TABS.has(tab) ? "/draw/templates" : to;
  return <Navigate to={{ pathname, search, hash }} replace />;
}
