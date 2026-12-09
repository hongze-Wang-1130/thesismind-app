import { useParams, useSearchParams } from "react-router-dom";
import { useState } from "react";

import { cn } from "@/lib/utils";
import { ToolHeaderSlotProvider } from "@/features/tools/ToolChrome";
import { useCatalogGroups } from "@/components/CatalogMenu";
import { toolGroups } from "@/features/tools/toolGroups";
import { useVisibleProducts } from "@/lib/partnerHidden";
import { LoadError } from "@/components/ui/load-error";
import { CategorySection } from "@/pages/FeaturesPage";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { QuestionnaireTool } from "@/pages/tools/QuestionnaireTool";
import { StatsTool } from "@/pages/tools/StatsTool";
import { DefenseTool } from "@/pages/tools/DefenseTool";
import { RewriteTool } from "@/pages/tools/RewriteTool";
import { PageIntro } from "@/components/ui/page-intro";
import { BackLink } from "@/components/BackLink";
import { TOOL_TITLES } from "@/lib/toolMeta";
import { NotFoundPanel, PanelLink, useCatalogProduct } from "@/components/NotFound";
import { ToolPriceNote } from "@/features/billing/ToolPriceNote";
import { EMBED_MODE } from "@/lib/embedMode";
import { ALL_TOOLS_INTRO, INTROS } from "@/features/tools/toolIntros";
import { ReferenceTool } from "@/pages/tools/ReferenceTool";
import { ReferenceTypesetTool } from "@/pages/tools/ReferenceTypesetTool";
import { TopicTool } from "@/pages/tools/TopicTool";
import { OutlineTool } from "@/pages/tools/OutlineTool";
import { CompanyDataTool } from "@/pages/tools/CompanyDataTool";
import { DetectionTool } from "@/pages/tools/DetectionTool";

/** 「工具」总览（/tools，不带工具编号）：和「全部功能」同一种分组列表（pages/FeaturesPage.tsx 的 CategorySection），
 *  一行一个工具（图标 + 名字 + 一句话），点进各自的页。论文生成、毕业设计是主营，不在这里。
 *
 *  2026-10-14 以前这一页把十来个工具的整张表单从上到下全摊开（外加一张“绘图工具”引路卡），一页两三千像素高、全是表单和字；
 *  从目录点进来的本来就是某一个工具的页，这里只做目录。2026-12-04（系统整理第②期“收拢”，用户定“方案 2：只改工具页、不动一级菜单”）
 *  这一页按“写 / 查 / 算 / 画 / 改”五类摆（features/tools/toolGroups.ts，只是这一页的展示分组，顶栏、全部功能照旧按目录分类）；
 *  上面一条分段控件（全部 / 五类）只看某一类，地址上记成 ?cat=<write|find|compute|draw|revise>，能直接发给别人、后退回到刚才那一类。 */
function ToolIndex() {
  const catalog = useCatalogGroups();
  const [params, setParams] = useSearchParams();
  // 代理那边关掉的功能不列（和顶栏、全部功能同一个过滤）；五类里一项都没有的类不出现
  const products = useVisibleProducts(catalog.data?.products ?? []);
  const groups = toolGroups(catalog.data?.categories ?? [], products);
  const wanted = params.get("cat") ?? "";
  const picked = groups.some((group) => group.key === wanted) ? wanted : "";
  const shown = picked ? groups.filter((group) => group.key === picked) : groups;
  const pick = (id: string) => {
    const next = new URLSearchParams(params);
    if (id) next.set("cat", id);
    else next.delete("cat");
    setParams(next, { replace: true });
  };
  return (
    <div className="space-y-6">
      <div>
        <BackLink title="工具" />
        <PageIntro pageKey="tool:all" title="工具" intro={ALL_TOOLS_INTRO} />
      </div>
      {groups.length > 1 && (
        // 页面级的筛选：tint 分段 + 磨砂轨道（和顶栏一级目录、我的论文的状态同一个样子，components/ui/segmented.tsx 的规矩）；
        // 手机上一行摆不下时轨道自己横向滑动，不折成两行
        <Segmented<string>
          ariaLabel="工具分类"
          variant="tint"
          className="glass-menu glass-flat rounded-full"
          value={picked}
          onChange={pick}
          options={[{ value: "", label: "全部" }, ...groups.map((group) => ({ value: group.key, label: group.category.name }))]}
        />
      )}
      {catalog.isLoading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-48 rounded-2xl" />
          ))}
        </div>
      ) : catalog.isError ? (
        <LoadError title="工具目录加载失败" error={catalog.error} retrying={catalog.isFetching} onRetry={() => void catalog.refetch()} />
      ) : (
        <div key={picked} className={cn("view-enter -mb-8 gap-x-6", !picked && "sm:columns-2 lg:columns-3", picked && "max-w-xl")}>
          {shown.map((group) => (
            <CategorySection key={group.key} group={group} currentKey="" />
          ))}
        </div>
      )}
    </div>
  );
}

// 工具的标题在 lib/toolMeta.ts：左上角的「返回」、面包屑（lib/pageMap.ts）也读那一份。画图类的在绘图工具（/draw）里
const TITLES = TOOL_TITLES;

/** /tools/<编号> 打不开的时候（2026-10-03 后台审计 P1-11）：以前不认识的编号、目录里还没开放的工具（/tools/sample-search）
 *  只剩页头“工具”和一片空白；后台把没做出来的工具设成开放，客户点进去也是这样。现在说清楚：
 *  - 前端没有这个工具、目录里也没登记：没有这个工具；
 *  - 目录里登记了但没开放，或者开放了、页面还没做出来：「名字」还没开放（带目录里的一句话说明）。
 *  两种都给“看全部工具”。目录还在读的时候：认识的工具照常画（多半是开放的），不认识的先等目录。 */
function ToolUnavailable({ toolId }: { toolId: string }) {
  const { product, loading } = useCatalogProduct(`/tools/${toolId}`);
  // 等目录的那一下左上角也先摆着「返回」，读完不跳位置
  if (loading) {
    return (
      <div>
        <BackLink />
        <Skeleton className="mx-auto mt-16 h-48 max-w-md rounded-2xl" />
      </div>
    );
  }
  const actions = (
    <>
      <PanelLink to="/features" primary>
        看全部功能
      </PanelLink>
      {!EMBED_MODE && <PanelLink to="/">回首页</PanelLink>}
    </>
  );
  if (product) {
    return (
      <div>
        <BackLink title={product.name} />
        <NotFoundPanel title={`「${product.name}」还没开放`} actions={actions}>
          {product.summary && <p>{product.summary}</p>}
          <p>还在准备中，开放以后就能直接用。</p>
        </NotFoundPanel>
      </div>
    );
  }
  return (
    <div>
      <BackLink />
      <NotFoundPanel title="没有这个工具" actions={actions}>
        <p>地址可能输错了，或者这个工具已经下线。</p>
      </NotFoundPanel>
    </div>
  );
}

/** 表单 + 一列结果的工具：和论文页一样收成一栏（max-w-3xl），表单不再横跨一千多像素（2026-10-14）。
 *  表格多的（企业数据、问卷、统计）和段落改写的阅读区照旧用满宽；检测与降重（12-05 改成左栏设置 + 输入 / 结果两栏）也用满宽。 */
const NARROW_TOOLS = new Set(["topic", "outline", "reference-search", "reference-format", "defense-speech", "ppt"]);

export function ToolsPage() {
  const { toolId } = useParams();
  // 前端做了页面的工具（TITLES 里的这几个）；目录说“还没开放”的，就算前端有页面也不摆出来
  const { product } = useCatalogProduct(toolId ? `/tools/${toolId}` : null);
  // 页面标题那一行右边的空位：工具把「历史记录」放进来（features/tools/ToolChrome.tsx）
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  if (!toolId) return <ToolIndex />;
  if (!Object.hasOwn(TITLES, toolId) || product?.status === "planned") return <ToolUnavailable toolId={toolId} />;
  const title = TITLES[toolId];
  // 只摆这一个工具（写成 show(编号)：后端 test_admin_console_ux 按这个写法认哪些工具有页面）
  const show = (id: string) => toolId === id;
  return (
    <div className={cn("space-y-6", NARROW_TOOLS.has(toolId) && "mx-auto w-full max-w-3xl")}>
      <div>
        {/* 左上角全站同一个「返回」：工具页都是功能入口，从菜单打开不放返回 */}
        <BackLink title={title} />
        <PageIntro pageKey={`tool:${toolId}`} title={title} intro={INTROS[toolId] ?? ALL_TOOLS_INTRO}>
          <div ref={setSlot} className="flex items-center gap-2 empty:hidden" />
        </PageIntro>
      </div>
      {/* 按次收费的（答辩稿、答辩 PPT）写每次多少钱；有每日免费次数的不写剩几次，用完时全站自动弹「免费次数用完了」 */}
      <ToolPriceNote toolId={toolId} />
      <ToolHeaderSlotProvider slot={slot}>
        {show("topic") && <TopicTool />}
        {show("outline") && <OutlineTool />}
        {show("reference-search") && <ReferenceTool />}
        {show("reference-format") && <ReferenceTypesetTool />}
        {show("company-data") && <CompanyDataTool />}
        {show("questionnaire") && <QuestionnaireTool />}
        {show("stats") && <StatsTool />}
        {show("defense-speech") && <DefenseTool key="defense-speech" tool="defense-speech" />}
        {show("ppt") && <DefenseTool key="ppt" tool="ppt" />}
        {show("paragraph-rewrite") && <RewriteTool />}
        {show("similarity-check") && <DetectionTool key="similarity-check" product="similarity-check" />}
        {show("deduplicate") && <DetectionTool key="deduplicate" product="deduplicate" />}
      </ToolHeaderSlotProvider>
    </div>
  );
}
