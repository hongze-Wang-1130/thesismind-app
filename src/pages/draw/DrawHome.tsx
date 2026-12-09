import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Segmented } from "@/components/ui/segmented";
import { RecentDiagrams, TemplateStrip } from "@/pages/diagrams/DiagramLibraryPage";
import { isDrawCategory } from "@/lib/drawCatalog";
import { CategoryBrowser, NewArea } from "@/pages/draw/DrawNew";
import { useClosedDrawProducts } from "@/pages/draw/DrawShell";
import { FigureHub } from "@/pages/tools/FigureHub";

/** 绘图工具首页（/draw）与大类页（/draw?cat=<大类>）。
 *
 *  2026-11-13 用户：“现在的整个绘图工具模块真的很混乱”（上一版这里是一排「按类别找图」大卡片：每类一段说明 + 适合专业，
 *  信息密度低、又点不到具体图型；工程图底下挂一排专业胶囊、UML 卡片底下又挂一个 E-R 图小入口）。现在首页就是“新建图”：
 *  - 最上面一键画图（输入、示例、结果区，pages/tools/FigureHub.tsx 原样用）；还没出图时下面依次是
 *  - 新建图（pages/draw/DrawNew.tsx）：搜索框跨类搜到具体图型；最近用过；六个大类各摆一行（每个小类轮一种）+「全部 ›」；
 *  - 我的图 / 模板：一个页签切换，和图型分开摆。
 *  大类页（左栏点一类、顶栏下拉点一类）：这一类的全部图型按小类分段，点一种直接进能画它的地方并预选好。 */

type Shelf = "files" | "templates";

/** 我的图 / 模板：一块，两个页签，「全部 ›」去对应的整页 */
function Library() {
  const [shelf, setShelf] = useState<Shelf>("files");
  return (
    <section aria-label="我的图与模板" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <Segmented<Shelf>
          variant="tint"
          ariaLabel="我的图或模板"
          value={shelf}
          onChange={setShelf}
          options={[{ value: "files", label: "我的图" }, { value: "templates", label: "模板" }]}
          className="glass-menu glass-flat rounded-full"
          optionClassName="whitespace-nowrap rounded-full text-body-sm"
        />
        <Link
          to={shelf === "files" ? "/draw/files" : "/draw/templates"}
          className="inline-flex items-center gap-0.5 rounded-md text-body-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          全部
          <ChevronRight className="size-4" />
        </Link>
      </div>
      {shelf === "files" ? <RecentDiagrams limit={8} bare /> : <TemplateStrip limit={8} />}
    </section>
  );
}

export function DrawHome() {
  const [params] = useSearchParams();
  const closed = useClosedDrawProducts();
  const cat = params.get("cat");
  if (isDrawCategory(cat)) return <CategoryBrowser key={cat} categoryId={cat} />;

  const idle = (
    <div className="space-y-10 pt-3">
      <NewArea />
      {!closed.has("diagram") && <Library />}
    </div>
  );
  // 后台把一键画图设成了没开放：首页照样摆新建图和我的图，只是上面没有输入框
  if (closed.has("figures")) {
    return (
      <div className="space-y-5">
        <p className="rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">「一键画图」还没开放，可以在下面的新建图里按类别挑一种或者搜一下，也可以打开我的图接着改。</p>
        {idle}
      </div>
    );
  }
  return <FigureHub idle={idle} />;
}
