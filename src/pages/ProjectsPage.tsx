import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FolderPlus, Search, SlidersHorizontal } from "lucide-react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useEffect, useMemo, useRef, useState } from "react";

import { LoadError } from "@/components/ui/load-error";
import { DocumentCard, OrderSheet } from "@/features/project/DocumentList";
import {
  type DocItem,
  type ListFilters,
  looseOrders,
  orderItem,
  pageDocuments,
  useProjectPages,
} from "@/features/project/documents";
import { thesisId, useTheses } from "@/features/account/accountApi";
import { ReferralBanner } from "@/features/promoter/ReferralEntry";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Label } from "@/components/ui/label";
import { SearchBox } from "@/components/ui/search-box";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/** 「我的论文」（/projects）：全站只有这一份清单（2026-10-03，C 端评审 P0-3）。
 *
 *  每篇论文一张卡；全文订单挂在论文里的由那篇论文说进度，不属于任何论文的订单另列一张卡（数据在 features/project/documents.ts）。
 *  个人中心原来的「我的全文」（/account/theses）转到这里。每张卡一句人话 + 一个主按钮，「去处理」直接打开出问题的那一份、那一步。
 *
 *  第九十八批 H：
 *  - 新建挪到「论文生成」（/projects/new，普通版 / 高级版），这里只是清单；老地址 ?new=1 转过去；
 *  - 顶上一行轻的工具条（代理反馈“我生成的多了不好找想要的了”）：搜索（题目、学校、专业，边打边筛）、状态（全部 / 进行中 /
 *    需要处理 / 已完成 / 未开始，口径和卡片上那一句一致）、版本（普通版 / 高级版：一键全出算普通版，分步论文现在能用高级版的算高级版，口径在 backend/projects._advanced_ids）、排序（最近更新 / 最近创建 / 题目）、
 *    学校和专业有好几个时各一个下拉。条件都写在地址栏上，刷新、返回都在；筛选、分页在服务端做（一页 24 篇，「加载更多」往后接）。
 *    手机上只留搜索框，其余收进「筛选」面板；
 *  - 白标嵌入、代理分站里是同一页，代理的客户就在这里找自己的论文。
 *
 *  地址上的其他参数：
 *  - ?order=<订单号>：打开那一单（卡片、首页“继续”条、个人中心最近的论文点进来）。那一单在某篇论文里，就去那篇论文的初稿；
 *    不在任何论文里的（老订单、对接接口直接下的单），2026-11-28 起点开时把它放进一篇论文（POST /theses/{id}/project：
 *    不收费、订单不变、可重复调），再去那篇论文的初稿——步骤、记录、修改、对话都是论文页那一套（客户：“这种生成完的
 *    就不能点进去看步骤和记录了”）。放不进去（网络断了、老后端没有这个接口）才退回原来那个小详情（OrderSheet）；
 *  - ?stage=defense_speech|ppt：老地址。以前目录「答辩稿 / 答辩 PPT」落在这里挑一篇论文；10-06 起它们是独立的小工具
 *    （/tools/defense-speech、/tools/ppt，工具页上有“从你的论文里生成”），收藏的老链接转过去，不再在清单里另起一套标题和卡片说法。 */
const LEGACY_STAGE_TOOLS: Record<string, string> = { defense_speech: "/tools/defense-speech", ppt: "/tools/ppt" };

const STATUS_OPTIONS = [
  { value: "", label: "全部", count: "all" },
  { value: "in_progress", label: "进行中", count: "in_progress" },
  { value: "attention", label: "需要处理", count: "attention" },
  { value: "done", label: "已完成", count: "done" },
  { value: "not_started", label: "未开始", count: "not_started" },
];
const MODE_OPTIONS = [
  { value: "all", label: "全部版本" },
  { value: "basic", label: "普通版" },
  { value: "advanced", label: "高级版" },
];
const SORT_OPTIONS = [
  { value: "updated", label: "最近更新" },
  { value: "created", label: "最近创建" },
  { value: "title", label: "按题目" },
];
const ALL = "all";

/** 论文外的订单（老订单、对接接口直接下的单）算哪一类：和卡片的那一句同一个口径 */
function orderMatches(item: DocItem, filters: ListFilters): boolean {
  if (filters.mode || filters.school || filters.major) return false;
  if (filters.q && !item.title.toLowerCase().includes(filters.q.toLowerCase())) return false;
  if (!filters.status) return true;
  if (filters.status === "attention") return item.tone === "attention";
  if (filters.status === "done") return item.tone === "done";
  if (filters.status === "in_progress") return item.tone === "running";
  return false;
}

function useListFilters() {
  const [params, setParams] = useSearchParams();
  const filters: ListFilters = {
    q: params.get("q") || "",
    status: params.get("status") || "",
    mode: params.get("mode") || "",
    sort: params.get("sort") || "",
    school: params.get("school") || "",
    major: params.get("major") || "",
  };
  const set = (patch: Partial<ListFilters>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  const clear = () => {
    const next = new URLSearchParams(window.location.search);
    for (const key of ["q", "status", "mode", "sort", "school", "major"]) next.delete(key);
    setParams(next, { replace: true });
  };
  const active = Boolean(filters.q || filters.status || filters.mode || filters.school || filters.major);
  return { filters, set, clear, active, params, setParams };
}

function FilterControls({
  filters,
  set,
  counts,
  schools,
  majors,
  stacked,
}: {
  filters: ListFilters;
  set: (patch: Partial<ListFilters>) => void;
  counts: Record<string, number> | undefined;
  schools: string[];
  majors: string[];
  /** 手机上的筛选面板里：一项一行、带标题 */
  stacked?: boolean;
}) {
  const statusOptions = STATUS_OPTIONS.map((item) => ({
    value: item.value || ALL,
    label: counts && typeof counts[item.count] === "number" ? `${item.label} ${counts[item.count]}` : item.label,
  }));
  const controls: { key: string; label: string; node: React.ReactNode }[] = [
    {
      key: "status",
      label: "状态",
      node: (
        <Segmented
          variant="tint"
          ariaLabel="按状态筛选"
          value={filters.status || ALL}
          onChange={(value) => set({ status: value === ALL ? "" : value })}
          options={statusOptions}
          className={cn("glass-menu glass-flat rounded-full", stacked && "w-full rounded-2xl")}
          optionClassName="whitespace-nowrap rounded-full"
        />
      ),
    },
    {
      key: "mode",
      label: "版本",
      node: (
        <Select size="sm" value={filters.mode || ALL} onValueChange={(value) => set({ mode: value === ALL ? "" : value })}
          options={MODE_OPTIONS} className={cn("rounded-full border-border/60 shadow-none", stacked ? "w-full" : "w-[7.5rem]")} />
      ),
    },
    {
      key: "sort",
      label: "排序",
      node: (
        <Select size="sm" value={filters.sort || "updated"} onValueChange={(value) => set({ sort: value === "updated" ? "" : value })}
          options={SORT_OPTIONS} className={cn("rounded-full border-border/60 shadow-none", stacked ? "w-full" : "w-[7rem]")} />
      ),
    },
  ];
  if (schools.length > 1 || filters.school) {
    controls.push({
      key: "school",
      label: "学校",
      node: (
        <Select size="sm" value={filters.school || ALL} onValueChange={(value) => set({ school: value === ALL ? "" : value })}
          options={[{ value: ALL, label: "全部学校" }, ...schools.map((name) => ({ value: name, label: name }))]}
          className={cn("rounded-full border-border/60 shadow-none", stacked ? "w-full" : "w-[9rem]")} />
      ),
    });
  }
  if (majors.length > 1 || filters.major) {
    controls.push({
      key: "major",
      label: "专业",
      node: (
        <Select size="sm" value={filters.major || ALL} onValueChange={(value) => set({ major: value === ALL ? "" : value })}
          options={[{ value: ALL, label: "全部专业" }, ...majors.map((name) => ({ value: name, label: name }))]}
          className={cn("rounded-full border-border/60 shadow-none", stacked ? "w-full" : "w-[8rem]")} />
      ),
    });
  }
  if (stacked) {
    return (
      <div className="space-y-5">
        {controls.map((control) => (
          <div key={control.key} className="space-y-2">
            <Label className="text-body-sm font-normal text-muted-foreground">{control.label}</Label>
            {control.node}
          </div>
        ))}
      </div>
    );
  }
  return <>{controls.map((control) => <div key={control.key} className="shrink-0">{control.node}</div>)}</>;
}

export function ProjectsPage() {
  const { filters, set, clear, active, params, setParams } = useListFilters();
  const legacyTool = LEGACY_STAGE_TOOLS[params.get("stage") || ""];
  const orderId = params.get("order") || "";
  const [panelOpen, setPanelOpen] = useState(false);

  const pages = useProjectPages(filters);
  const orders = useTheses();
  const loaded = useMemo(() => (pages.data?.pages ?? []).flatMap((page) => page.projects), [pages.data]);
  const first = pages.data?.pages[0];
  const last = pages.data?.pages[pages.data.pages.length - 1];
  const total = first?.total ?? 0;
  const counts = first?.counts;
  const schools = first?.facets.schools ?? [];
  const majors = first?.facets.majors ?? [];

  // 论文外的订单（老订单、对接接口直接下的单）：按最近更新排时插在它的时间位置上；别的排法排在全部论文之后（翻到底才出现）
  const loose = useMemo(() => {
    const jobs = looseOrders(loaded, orders.data ?? []);
    return jobs.filter((job) => orderMatches(orderItem(job), filters));
  }, [loaded, orders.data, filters]);
  const sortByActivity = !filters.sort || filters.sort === "updated";
  const items: DocItem[] = useMemo(() => {
    const showLoose = sortByActivity || !last?.has_more;
    const base = pageDocuments(loaded, showLoose && sortByActivity ? loose : []);
    const tail = showLoose && !sortByActivity ? loose.map(orderItem) : [];
    return [...base, ...tail];
  }, [loaded, loose, sortByActivity, last?.has_more]);

  const order = orderId ? (orders.data ?? []).find((job) => thesisId(job) === orderId) : undefined;
  const orderCard = order && !order.project_id ? orderItem(order) : undefined;
  // 论文外的那一单：点开就放进一篇论文，然后去那篇论文的初稿。每一单只试一次；没放成的记下来，退回小详情
  const client = useQueryClient();
  const navigate = useNavigate();
  const [adoptFailed, setAdoptFailed] = useState("");
  const adoptTried = useRef("");
  const adopt = useMutation({
    mutationFn: (id: string) => api.post<{ project_id: string }>(`/theses/${id}/project`),
    onSuccess: (reply) => {
      void client.invalidateQueries({ queryKey: ["theses"] });
      void client.invalidateQueries({ queryKey: ["projects"] });
      navigate(`/projects/${reply.project_id}?stage=draft`, { replace: true });
    },
    onError: (_error, id) => setAdoptFailed(id),
    // 没放成不弹错：退回小详情，进度、下载、接着生成照旧能用
    meta: { quiet: true },
  });
  const adoptId = orderCard ? orderId : "";
  const startAdopt = adopt.mutate;
  useEffect(() => {
    if (!adoptId || adoptTried.current === adoptId) return;
    adoptTried.current = adoptId;
    startAdopt(adoptId);
  }, [adoptId, startAdopt]);
  const sheetOpen = Boolean(orderCard) && adoptFailed === orderId;
  const opening = Boolean(orderCard) && !sheetOpen;
  // 抽屉收起的那一下地址上已经没有 ?order= 了：内容先留着上一单，不在滑出去时变成空白
  const shownOrder = useRef<DocItem | undefined>(undefined);
  if (orderCard) shownOrder.current = orderCard;
  const closeOrder = () => {
    const next = new URLSearchParams(params);
    next.delete("order");
    setParams(next, { replace: true });
  };

  // 老地址：首页、顶栏以前带 ?new=1 来新建——新建现在在「论文生成」
  if (params.get("new") === "1") return <Navigate to="/projects/new" replace />;
  // 老地址：目录「答辩稿 / 答辩 PPT」以前落在这里挑一篇论文，现在是独立的小工具
  if (legacyTool) return <Navigate to={legacyTool} replace />;
  // ?order= 指的那一单其实在某篇论文里：去那篇论文的初稿，那里能看进度、下载
  if (order?.project_id) return <Navigate to={`/projects/${order.project_id}?stage=draft`} replace />;

  const empty = !pages.isLoading && !pages.isError && items.length === 0;
  const filterCount = [filters.status, filters.mode, filters.school, filters.major, filters.sort].filter(Boolean).length;
  // 一篇都还没有（不是筛空了）：搜索框、状态页签、做法和排序都用不上，不摆出来（11-08 走查：一排“进行中 0 / 已完成 0”只是噪音）
  const noneAtAll = empty && !active;

  return (
    <div className="space-y-6">
      <div>
        {/* 「我的论文」是一级页面（手机底栏那一格），没有返回 */}
        {/* 标题和「新建论文」一行、居中对齐；说明另起一行占满宽（2026-10-14：以前说明和按钮挤在一行，手机上说明被挤成四行窄条） */}
        <div className="flex items-center justify-between gap-4">
          <h1 className="min-w-0 text-2xl font-semibold tracking-tight">我的论文</h1>
          <Link to="/projects/new" className={cn(buttonVariants(), "press shrink-0 rounded-full px-5")}>新建论文</Link>
        </div>
      </div>

      {/* 邀请有礼：一条可关掉的横幅（嵌入模式、代理名下的账号、管理员不显示） */}
      <ReferralBanner />

      {/* 工具条：电脑上一行；手机上只留搜索框，其余收进「筛选」面板。一篇都没有时不摆 */}
      <div className={cn("space-y-3", noneAtAll && "hidden")} data-testid="project-filters">
        <div className="flex items-center gap-2 md:flex-wrap">
          <SearchBox value={filters.q} onChange={(q) => set({ q })} placeholder="搜题目、学校、专业" ariaLabel="搜索论文" className="flex-1 md:w-64 md:flex-none" />
          <div className="hidden min-w-0 flex-wrap items-center gap-2 md:flex">
            <FilterControls filters={filters} set={set} counts={counts} schools={schools} majors={majors} />
          </div>
          <Button variant="outline" size="sm" className="press h-9 shrink-0 rounded-full border-border/60 shadow-none md:hidden" onClick={() => setPanelOpen(true)}>
            <SlidersHorizontal />
            {filterCount ? `筛选 · ${filterCount}` : "筛选"}
          </Button>
        </div>
        {active && first && (
          <p className="view-enter flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-muted-foreground" aria-live="polite">
            <span>{`找到 ${total} 篇`}</span>
            <button type="button" onClick={clear} className="underline-offset-4 hover:text-foreground hover:underline">清除筛选</button>
          </p>
        )}
      </div>
      <Sheet open={panelOpen} onOpenChange={setPanelOpen} title="筛选" description="条件会记在地址里，刷新、返回都还在"
        footer={
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => { clear(); setPanelOpen(false); }}>清除</Button>
            <Button className="flex-1" onClick={() => setPanelOpen(false)}>{first ? `看 ${total} 篇` : "完成"}</Button>
          </div>
        }
      >
        <FilterControls filters={filters} set={set} counts={counts} schools={schools} majors={majors} stacked />
      </Sheet>

      {pages.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-40 rounded-xl" />
          <Skeleton className="h-40 rounded-xl" />
        </div>
      ) : pages.isError && !pages.data ? (
        // 读失败和“还没有”严格分开（2026-10-03 后台审计 P1-2）：以前这里也画成“还没有论文单元”，客户以为论文没了、重新建了再付一次钱
        <LoadError title="论文加载失败" error={pages.error} retrying={pages.isFetching} onRetry={() => void pages.refetch()} />
      ) : empty && active ? (
        <EmptyState icon={Search} title="没有符合条件的论文"
          actions={<Button variant="outline" className="press rounded-full px-5" onClick={clear}>清除筛选</Button>}>
          换个关键词，或者清除筛选看全部。
        </EmptyState>
      ) : empty ? (
        // 一篇都没有：说清楚这是什么、怎么开始。页头已经有实心的「新建论文」，这里同名、描边（一屏一个实心主按钮；
        // 以前这里叫“去论文生成”，和页头不是一个说法，像两件事）
        <EmptyState icon={FolderPlus} title="还没有论文"
          actions={<Link to="/projects/new" className={cn(buttonVariants({ variant: "outline" }), "press rounded-full px-5")}>新建论文</Link>}>
          新建一篇开始写。
        </EmptyState>
      ) : (
        <>
          <div className={cn("grid gap-4 sm:grid-cols-2 transition-opacity duration-200", pages.isPlaceholderData && "opacity-60")}>
            {items.map((item, index) => (
              <div key={item.key} className="view-enter" style={{ animationDelay: `${Math.min(index % 24, 8) * 40}ms` }}>
                <DocumentCard item={item} />
              </div>
            ))}
          </div>
          {pages.hasNextPage && (
            <div className="flex justify-center">
              <Button variant="outline" className="press rounded-full px-6" loading={pages.isFetchingNextPage} onClick={() => void pages.fetchNextPage()}>
                {`加载更多（还有 ${Math.max(0, total - loaded.length)} 篇）`}
              </Button>
            </div>
          )}
        </>
      )}
      {orders.isError && !orders.data && !pages.isLoading && (
        <p className="text-center text-xs text-muted-foreground">不在论文里的全文订单暂时读不到，稍后刷新再看。</p>
      )}

      {opening && (
        // 正在把那一单放进论文（一般不到一秒）：盖一层轻的提示，免得点了像没反应
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-background/60 backdrop-blur-sm" role="status" aria-live="polite">
          <p className="flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm text-muted-foreground shadow-sm">
            <Spinner size="xs" />
            正在打开这篇论文…
          </p>
        </div>
      )}
      <OrderSheet job={shownOrder.current?.job} item={shownOrder.current} open={sheetOpen} onOpenChange={(open) => !open && closeOrder()} />
    </div>
  );
}
