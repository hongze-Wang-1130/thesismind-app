import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, LayoutTemplate, Plus, Shapes, Share2, Trash2, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";

import { api } from "@/lib/api";
import { BUSY } from "@/lib/busyCopy";
import { cn } from "@/lib/utils";
import { confirmAction } from "@/lib/confirm";
import { Segmented } from "@/components/ui/segmented";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { LoadError } from "@/components/ui/load-error";
import { MoreMenu, type MoreMenuItem } from "@/components/ui/more-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { InfoTip } from "@/components/ui/infotip";
import { tr } from "@/lib/i18n";
import { chipClass } from "@/lib/segmented";
import { BLANK_KIND, KindPopover, type DiagramKind, type KindAction } from "@/features/diagrams/DiagramKinds";
import { DRAW_CATEGORIES, useDrawCatalog, type DrawCategoryId } from "@/lib/drawCatalog";
import {
  REVIEW_LABEL,
  shortWhen,
  useTokenImage,
  type DiagramRow,
  type TemplateLibrary,
  type TemplateRow,
} from "@/features/diagrams/diagramApi";

/** 绘图工具里和画布有关的三块（2026-10-07 收进绘图工具 /draw，外框见 pages/draw/DrawShell.tsx）：
 *
 *  - 「我的图」（/draw/files）：画过的每一张图——一键画图「在画布里改」的、各类图送进画布的、自己新建的、从模板起的，都在这里，
 *    点开就是同一个画布（/diagrams/<编号>）；
 *  - 「模板」（/draw/templates）：系统模板、大家共享的、我的模板，按绘图工具同一套大类 / 图型筛（lib/drawCatalog.ts）；
 *    以前的「流程与结构图」（/draw/templates?for=structure，上面多一块「从空白开始」）2026-11-13 起转到大类页 /draw?cat=flow；
 *  - 绘图首页（/draw）下半截「我的图 / 模板」页签里的最近几张。
 *  页标题和 ⓘ 说明在外框里，这里只画内容。 */

function Thumb({ path, enabled, version, className }: { path: string; enabled: boolean; version: string; className?: string }) {
  const url = useTokenImage(path, enabled, version);
  return (
    <div className={cn("flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border bg-white dark:border-white/10 dark:brightness-[0.88]", className)}>
      {url ? (
        <img src={url} alt="" className="max-h-full max-w-full object-contain" />
      ) : (
        <div className="grid h-full w-full place-items-center text-xs text-muted-foreground">
          {enabled ? "" : "尚无预览"}
        </div>
      )}
    </div>
  );
}

/** 卡片上的名字：点一下就地改，回车 / 失焦提交，Esc 放弃。放在 Link 里也能用（阻断了跳转）。 */
function RenameableTitle({ value, onRename }: { value: string; onRename: (title: string) => Promise<unknown> | void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);
  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);
  const commit = () => {
    const next = draft.trim();
    setEditing(false);
    if (next && next !== value) void onRename(next);
  };
  if (editing) {
    return (
      <input
        ref={inputRef}
        value={draft}
        maxLength={200}
        className="w-full rounded-md border bg-background px-1.5 py-0.5 text-sm font-medium outline-none ring-2 ring-foreground/25"
        onChange={(event) => setDraft(event.target.value)}
        onClick={(event) => { event.preventDefault(); event.stopPropagation(); }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") { event.preventDefault(); commit(); }
          if (event.key === "Escape") { setDraft(value); setEditing(false); }
        }}
      />
    );
  }
  return (
    <button
      type="button"
      className="block max-w-full truncate rounded-md px-1 -mx-1 text-left text-sm font-medium hover:bg-muted"
      title={tr("点击改名")}
      onClick={(event) => { event.preventDefault(); event.stopPropagation(); setEditing(true); }}
    >
      {value}
    </button>
  );
}

/** 这张图从哪来：名字和绘图工具左栏一致（lib/toolMeta.ts 的 DRAW_PAGES） */
const SOURCE_LABEL: Record<string, string> = {
  manual: "手绘",
  ai: "自动出图",
  import: "导入",
  thesis: "论文配图",
  template: "来自模板",
  figures: "一键画图",
  chart: "统计图",
  framework: "分析框架图",
  er: "E-R 图",
  "design-board": "设计类图版",
  engineering: "工程与仿真图",
};

/** 卡片上那一行的“类型”：图型（流程图、E-R 图……）优先，没有就写它从哪来 */
function typeOf(row: DiagramRow): string {
  return row.kind || SOURCE_LABEL[row.source] || "";
}

/** 「我的图」卡片上的图型 · 来源（两个一样的只写一次：E-R 图从 E-R 图来） */
function labelsOf(row: DiagramRow): string {
  const source = SOURCE_LABEL[row.source] ?? row.source;
  return [row.kind, source].filter((item, index, all) => item && all.indexOf(item) === index).join(" · ");
}

const diagramsQuery = { queryKey: ["diagrams"], queryFn: () => api.get<{ items: DiagramRow[] }>("/diagrams") };

/** 新建一张图：选图型（或空白画布、导入、从模板）就进画布。「我的图」「模板」「流程与结构图」页头右边都放这一个 */
export function NewDiagramButton({ onTemplates }: {
  /** 点「从模板新建」：在模板页里就滚到模板库，别处去模板页 */
  onTemplates?: () => void;
}) {
  const navigate = useNavigate();
  return (
    <KindPopover
      align="right"
      title="新建一张图"
      onPick={(kind) => navigate(newDiagramPath(kind))}
      onAction={(action) => openAction(action, navigate, onTemplates)}
      trigger={(
        <Button>
          <Plus />
          新建
        </Button>
      )}
    />
  );
}

function newDiagramPath(kind: DiagramKind): string {
  return kind.id === BLANK_KIND ? "/diagrams/new" : `/diagrams/new?kind=${encodeURIComponent(kind.id)}`;
}

/** 「更多」里的几项：从模板新建去模板库；导入文件、LaTeX、Mermaid、PlantUML 都在画布的「导入」面板里 */
function openAction(action: KindAction, navigate: (to: string) => void, onTemplates?: () => void) {
  if (action === "template") {
    if (onTemplates) onTemplates();
    else navigate("/draw/templates");
    return;
  }
  navigate("/diagrams/new?panel=import");
}

/** 卡片右上角的「⋯」：浮在缩略图上，磨砂底（2026-10-14：以前卡片底下一条“打开编辑 · 删除”，“打开编辑”和点整张卡是一回事） */
function CardMenu({ items, busy = false }: { items: MoreMenuItem[]; busy?: boolean }) {
  if (!items.length) return null;
  // 删除、共享、撤回在做的时候：「⋯」换成一枚活动指示器、不能再点（2026-12 等待反馈补齐 F1：以前确认框一关，卡片原样不动，
  // 直到列表刷新才消失，客户以为没删掉又点一次）
  if (busy) {
    return (
      <div className="glass-menu absolute right-4 top-4 z-[2] flex size-8 items-center justify-center rounded-full" role="status">
        <Spinner size="sm" />
        <span className="sr-only">{BUSY.processing}</span>
      </div>
    );
  }
  return (
    <div className="absolute right-4 top-4 z-[2]">
      <MoreMenu label="更多操作" className="glass-menu size-8 rounded-full" items={items} />
    </div>
  );
}

function DiagramCard({ row, busy = false, onDelete, onRename }: { row: DiagramRow; busy?: boolean; onDelete: (row: DiagramRow) => void; onRename: (row: DiagramRow, title: string) => Promise<unknown> }) {
  return (
    <Card className="group relative gap-0 overflow-hidden p-0" aria-busy={busy || undefined}>
      <Link to={`/diagrams/${encodeURIComponent(row.id)}`} className="block p-3">
        <Thumb path={`/diagrams/${encodeURIComponent(row.id)}/thumbnail`} enabled={row.has_thumbnail} version={row.updated_at} />
        <div className="mt-3 space-y-1">
          <RenameableTitle value={row.title} onRename={(title) => onRename(row, title)} />
          {/* 图型 · 从哪来 · 时间：一行写不下就截断（手机上一排两张，不折成三四行） */}
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="min-w-0 truncate">{labelsOf(row)}</span>
            <span className="ml-auto shrink-0">{shortWhen(row.updated_at)}</span>
          </div>
        </div>
      </Link>
      <CardMenu busy={busy} items={[{ key: "delete", label: "删除", icon: Trash2, destructive: true, onSelect: () => onDelete(row) }]} />
    </Card>
  );
}

function TemplateCard({ row, kindLabel, busy = false, onUse, onShare, onWithdraw, onDelete, onRename }: {
  row: TemplateRow;
  /** 共享、撤回、删除正在做 */
  busy?: boolean;
  /** 图型在绘图工具里的叫法（状态图 → 状态机图）；没给就用存的名字 */
  kindLabel?: string;
  onUse: (row: TemplateRow) => void;
  onShare?: (row: TemplateRow) => void;
  onWithdraw?: (row: TemplateRow) => void;
  onDelete?: (row: TemplateRow) => void;
  onRename?: (row: TemplateRow, title: string) => Promise<unknown>;
}) {
  // 系统模板本来就全站可用、不走共享审核：服务端给它的 review_status 是 approved，以前每张卡都挂“已共享”（对账 P2-47）
  const status = row.system ? "" : row.review_status ? REVIEW_LABEL[row.review_status] : row.visibility === "private" && row.is_owner ? "仅自己可用" : "";
  return (
    <Card className="relative gap-0 overflow-hidden p-0" aria-busy={busy || undefined}>
      <button type="button" className="block w-full p-3 text-left" onClick={() => onUse(row)}>
        <Thumb path={`/diagrams/templates/${encodeURIComponent(row.id)}/thumbnail`} enabled={row.has_thumbnail} version={row.updated_at} />
        <div className="mt-3 space-y-1">
          {row.is_owner && !row.system && onRename
            ? <RenameableTitle value={row.title} onRename={(title) => onRename(row, title)} />
            : <div className="truncate text-sm font-medium" title={row.title}>{row.title}</div>}
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {row.category && <Badge variant="outline">{kindLabel || row.category}</Badge>}
            <span>{row.creator_label}</span>
            {(row.use_count ?? 0) > 0 && <span>· 用过 {row.use_count} 次</span>}
            {status && (
              <Badge variant={row.review_status === "approved" ? "secondary" : "outline"} className="ml-auto">
                {status}
              </Badge>
            )}
          </div>
          {row.review_status === "rejected" && row.review_note && (
            <p className="text-xs text-destructive">退回原因：{row.review_note}</p>
          )}
        </div>
      </button>
      {/* 点整张卡就是“用它新建”；自己的模板的共享、删除收进右上角「⋯」（2026-10-14 以前卡底一条文字动作，第一个和点卡重复） */}
      {row.is_owner && !row.system && (
        <CardMenu
          busy={busy}
          items={[
            row.visibility === "shared"
              ? { key: "withdraw", label: "撤回共享", icon: Undo2, onSelect: () => onWithdraw?.(row) }
              : { key: "share", label: "申请共享", icon: Share2, onSelect: () => onShare?.(row) },
            { key: "delete", label: "删除", icon: Trash2, destructive: true, onSelect: () => onDelete?.(row) },
          ]}
        />
      )}
    </Card>
  );
}

function GridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, index) => <Skeleton key={index} className="aspect-[4/3] rounded-xl" />)}
    </div>
  );
}

/** 「我的图」（/draw/files）：画过的每一张图，能改名、删除，点开进画布 */
export function MyDiagramsPage() {
  const client = useQueryClient();
  const diagrams = useQuery(diagramsQuery);

  const rename = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) => api.put(`/diagrams/${encodeURIComponent(id)}`, { title }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["diagrams"] }),
    onError: (error: Error) => toast.error("改名失败", error.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/diagrams/${encodeURIComponent(id)}`),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["diagrams"] });
      toast.success("已删除");
    },
    onError: (error: Error) => toast.error("删除失败", error.message),
  });

  if (diagrams.isLoading) return <GridSkeleton count={8} />;
  // 读失败不说“还没有图”（2026-10-03 后台审计 P1-2：失败和空分开）
  if (diagrams.isError && !diagrams.data) {
    return <LoadError compact title="我的图加载失败" error={diagrams.error} retrying={diagrams.isFetching} onRetry={() => void diagrams.refetch()} />;
  }
  if (!diagrams.data?.items.length) return <EmptyDiagrams />;
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {diagrams.data.items.map((row) => (
        <DiagramCard
          key={row.id}
          row={row}
          busy={remove.isPending && remove.variables === row.id}
          onRename={(item, title) => rename.mutateAsync({ id: item.id, title })}
          onDelete={async (item) => {
            if (await confirmAction({ title: `删除「${item.title}」？`, description: "删除后「我的图」里就没有它了。", confirmLabel: "删除", tone: "danger" })) remove.mutate(item.id);
          }}
        />
      ))}
    </div>
  );
}

// 空状态统一用 EmptyState（11-08 走查：以前这里是一张实底卡片里两行灰字，和我的论文、模板库的虚线空状态不是一套）。
// 页头右上角已经有实心的「新建」，这里的去处用描边，一屏只留一个实心主按钮
function EmptyDiagrams() {
  return (
    <EmptyState
      icon={Shapes}
      title="还没有图"
      actions={
        <Link to="/draw" className={cn(buttonVariants({ variant: "outline" }), "rounded-full px-5")}>
          去画一张
        </Link>
      }
    >
      画过的图都在这里。
    </EmptyState>
  );
}

/** 绘图首页下半截：「我的图」最近几张（缩略图、名字、类型、时间），「全部 ›」去我的图 */
export function RecentDiagrams({ limit = 8, bare = false }: {
  limit?: number;
  /** 不要自己的标题行（首页「我的图 / 模板」页签里，标题和「全部 ›」在页签那一行） */
  bare?: boolean;
}) {
  const diagrams = useQuery(diagramsQuery);
  const items = (diagrams.data?.items ?? []).slice(0, limit);
  return (
    <section className="space-y-3" aria-labelledby={bare ? undefined : "draw-recent-title"} aria-label={bare ? "我的图" : undefined}>
      {!bare && <div className="flex items-center justify-between gap-3">
        <h2 id="draw-recent-title" className="text-base font-medium">我的图</h2>
        <Link
          to="/draw/files"
          className="inline-flex items-center gap-0.5 rounded-md text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          全部
          <ChevronRight className="size-4" />
        </Link>
      </div>}
      {diagrams.isLoading ? (
        <GridSkeleton count={4} />
      ) : diagrams.isError && !diagrams.data ? (
        <LoadError compact title="我的图加载失败" error={diagrams.error} retrying={diagrams.isFetching} onRetry={() => void diagrams.refetch()} />
      ) : items.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {items.map((row) => (
            <li key={row.id} className="min-w-0">
              <Link
                to={`/diagrams/${encodeURIComponent(row.id)}`}
                className="press group block rounded-xl border bg-card p-2.5 outline-none transition-colors hover:border-foreground/25 focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <Thumb path={`/diagrams/${encodeURIComponent(row.id)}/thumbnail`} enabled={row.has_thumbnail} version={row.updated_at} />
                <p className="mt-2 truncate text-sm font-medium" title={row.title}>{row.title}</p>
                <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="min-w-0 truncate">{typeOf(row)}</span>
                  <span className="ml-auto shrink-0">{shortWhen(row.updated_at)}</span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Shapes} size="sm" title="还没有图">
          画过的图都会存在这里。
        </EmptyState>
      )}
    </section>
  );
}

type Scope = "system" | "shared" | "mine";
const SCOPES: readonly Scope[] = ["system", "shared", "mine"];

const templatesQuery = { queryKey: ["diagram-templates"], queryFn: () => api.get<TemplateLibrary>("/diagrams/templates") };

/** 模板归绘图工具的哪个大类、叫什么：按它的图型查总目录（画布图型 → 大类）；认不出的（「其他」、老数据）归「其他」 */
function useTemplatePlaces() {
  const catalog = useDrawCatalog();
  const kinds = catalog.data?.kinds ?? {};
  return (row: TemplateRow): { category: DrawCategoryId | "other"; name: string } => {
    const place = kinds[row.category];
    return place ? { category: place.category, name: place.name } : { category: "other", name: row.category };
  };
}

/** 首页「我的图 / 模板」页签里的模板：系统模板和大家共享的前几张，点一张就用它新建 */
export function TemplateStrip({ limit = 8 }: { limit?: number }) {
  const navigate = useNavigate();
  const templates = useQuery(templatesQuery);
  const placeOf = useTemplatePlaces();
  const list = [...(templates.data?.system ?? []), ...(templates.data?.shared ?? [])].slice(0, limit);
  if (templates.isLoading) return <GridSkeleton count={4} />;
  if (templates.isError && !templates.data) {
    return <LoadError compact title="模板加载失败" error={templates.error} retrying={templates.isFetching} onRetry={() => void templates.refetch()} />;
  }
  if (!list.length) {
    return (
      <EmptyState icon={LayoutTemplate} size="sm" title="还没有可用的模板">
        在画布里点「存为模板」。
      </EmptyState>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {list.map((row) => (
        <TemplateCard key={row.id} row={row} kindLabel={placeOf(row).name} onUse={(item) => navigate(`/diagrams/new?template=${encodeURIComponent(item.id)}`)} />
      ))}
    </div>
  );
}

/** 「模板」（/draw/templates）：系统模板、大家共享的、我的模板三个页签，再按绘图工具同一套大类（流程与结构图、UML 与软件图……）
 *  和图型筛（2026-11-13）。?tab=shared / mine 打开就是那一个页签（旧地址 /diagrams?tab=… 转过来时带着）。
 *  旧地址 /draw/templates?for=structure（以前左栏的「流程与结构图」）转到大类页。 */
export function DiagramTemplatesPage() {
  const [params] = useSearchParams();
  if (params.get("for") === "structure") return <Navigate to="/draw?cat=flow" replace />;
  return <TemplateLibraryView />;
}

function TemplateLibraryView() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [scope, setScope] = useState<Scope>(() => {
    const tab = params.get("tab") as Scope | null;
    return tab && SCOPES.includes(tab) ? tab : "system";
  });
  const libraryRef = useRef<HTMLElement>(null);
  const placeOf = useTemplatePlaces();

  const templates = useQuery(templatesQuery);
  const renameTemplate = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) => api.put(`/diagrams/templates/${encodeURIComponent(id)}`, { title }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["diagram-templates"] }),
    onError: (error: Error) => toast.error("改名失败", error.message),
  });
  const share = useMutation({
    mutationFn: (id: string) => api.post(`/diagrams/templates/${encodeURIComponent(id)}/share`),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["diagram-templates"] });
      toast.success("已提交共享申请", "管理员审核通过后所有用户都能用这套模板。");
    },
  });
  const withdraw = useMutation({
    mutationFn: (id: string) => api.del(`/diagrams/templates/${encodeURIComponent(id)}/share`),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["diagram-templates"] });
      toast.success("已撤回共享");
    },
  });
  const removeTemplate = useMutation({
    mutationFn: (id: string) => api.del(`/diagrams/templates/${encodeURIComponent(id)}`),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["diagram-templates"] });
      toast.success("模板已删除");
    },
  });

  const useTemplate = (row: TemplateRow) => navigate(`/diagrams/new?template=${encodeURIComponent(row.id)}`);
  const all = templates.data
    ? scope === "system" ? templates.data.system ?? [] : scope === "shared" ? templates.data.shared ?? [] : templates.data.mine
    : [];
  // 按大类、图型筛（地址里 ?cat= ?kind=，退回来还在）：只摆这个页签里有模板的那几类，一类都分不出来就不摆这一行
  const present = DRAW_CATEGORIES.filter((category) => all.some((row) => placeOf(row).category === category.id));
  const hasOther = all.some((row) => placeOf(row).category === "other");
  const wantedCat = params.get("cat") ?? "";
  const cat = present.some((category) => category.id === wantedCat) || (wantedCat === "other" && hasOther) ? wantedCat : "";
  const inCat = cat ? all.filter((row) => placeOf(row).category === cat) : all;
  const kindsInCat = cat ? Array.from(new Set(inCat.map((row) => placeOf(row).name).filter(Boolean))) : [];
  const wantedKind = params.get("kind") ?? "";
  const kind = kindsInCat.includes(wantedKind) ? wantedKind : "";
  const list = kind ? inCat.filter((row) => placeOf(row).name === kind) : inCat;
  const setFilter = (nextCat: string, nextKind = "") => {
    const copy = new URLSearchParams(params);
    if (nextCat) copy.set("cat", nextCat);
    else copy.delete("cat");
    if (nextKind) copy.set("kind", nextKind);
    else copy.delete("kind");
    setParams(copy, { replace: true, preventScrollReset: true });
  };
  const showFilter = present.length + (hasOther ? 1 : 0) > 1 || Boolean(cat);

  return (
    <div className="space-y-8">
      <section ref={libraryRef} className="scroll-mt-20 space-y-3" aria-labelledby="draw-templates-title">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="draw-templates-title" className="text-base font-medium">模板库</h2>
          {/* 页面级的页签：分段选择的 tint 款 + 磨砂轨道（和模板库的文档类型页签同一个样子） */}
          <Segmented variant="tint" ariaLabel="模板来源" value={scope} onChange={setScope}
            options={[{ value: "system", label: "系统模板" }, { value: "shared", label: "大家共享的" }, { value: "mine", label: "我的模板" }]}
            className="glass-menu glass-flat ml-2 rounded-full" optionClassName="whitespace-nowrap rounded-full text-xs" />
          <InfoTip text="自己的图在画布里点「存为模板」就进这里；勾了“同意共享”并经审核后，其他用户也能用。" />
        </div>
        {showFilter && (
          <div className="space-y-2">
            <ul aria-label="按类别" className="flex flex-wrap items-center gap-1">
              {[{ id: "", name: "全部" }, ...present.map((category) => ({ id: category.id, name: category.name })), ...(hasOther ? [{ id: "other", name: "其他" }] : [])].map((item) => (
                <li key={item.id || "all"}>
                  <button type="button" aria-pressed={cat === item.id} className={chipClass({ active: cat === item.id })} onClick={() => setFilter(item.id)}>
                    {item.name}
                  </button>
                </li>
              ))}
            </ul>
            {kindsInCat.length > 1 && (
              <ul aria-label="按图型" className="flex flex-wrap items-center gap-1 border-l-2 border-border/70 pl-2">
                {["", ...kindsInCat].map((name) => (
                  <li key={name || "all"}>
                    <button type="button" aria-pressed={kind === name} className={chipClass({ active: kind === name, className: "min-h-7 text-caption" })} onClick={() => setFilter(cat, name)}>
                      {name || "全部图型"}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {templates.isLoading ? (
          <GridSkeleton />
        ) : templates.isError && !templates.data ? (
          <LoadError compact title="模板加载失败" error={templates.error} retrying={templates.isFetching} onRetry={() => void templates.refetch()} />
        ) : list.length ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {list.map((row) => (
              <TemplateCard
                key={row.id}
                row={row}
                kindLabel={placeOf(row).name}
                busy={[share, withdraw, removeTemplate].some((action) => action.isPending && action.variables === row.id)}
                onUse={useTemplate}
                onRename={(item, title) => renameTemplate.mutateAsync({ id: item.id, title })}
                onShare={(item) => share.mutate(item.id)}
                onWithdraw={(item) => withdraw.mutate(item.id)}
                onDelete={async (item) => {
                  if (await confirmAction({ title: `删除模板「${item.title}」？`, confirmLabel: "删除", tone: "danger" })) removeTemplate.mutate(item.id);
                }}
              />
            ))}
          </div>
        ) : (
          // 以前系统模板空着时写“管理员还没有添加系统模板”——客户不该看到后台的事（11-08 走查），改成说怎么开始
          <EmptyState
            icon={LayoutTemplate}
            size="sm"
            title={cat ? "这一类还没有模板" : scope === "mine" ? "还没有存过模板" : scope === "shared" ? "还没有大家共享的模板" : "还没有系统模板"}
            actions={cat ? undefined : (
              <Link to="/draw#new" className={cn(buttonVariants({ variant: "outline" }), "rounded-full px-5")}>去新建图</Link>
            )}
          >
            {cat
              ? "换一类看看，或者点「全部」。"
              : scope === "mine"
                ? "在画布里点「存为模板」。"
                : scope === "shared"
                  ? "审核通过的共享模板会出现在这里。"
                  : "画好的图可以存成模板。"}
          </EmptyState>
        )}
      </section>
    </div>
  );
}
