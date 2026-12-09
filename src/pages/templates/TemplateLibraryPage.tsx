import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LayoutTemplate, Search, SlidersHorizontal } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { api, userCancelled } from "@/lib/api";
import { navButtonClass } from "@/lib/segmented";
import { uploadBusyLabel, useUploadProgress } from "@/lib/useUpload";
import { cn } from "@/lib/utils";
import { BackLink } from "@/components/BackLink";
import { SchoolCrest } from "@/components/SchoolCrest";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Label } from "@/components/ui/label";
import { LoadError } from "@/components/ui/load-error";
import { IntroTitle } from "@/components/ui/page-intro";
import { SearchBox } from "@/components/ui/search-box";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { TemplateCard } from "@/features/templates/TemplateCard";
import {
  DOCUMENT_TYPE_TABS,
  useTemplateLibrary,
  type DocumentTypeTab,
  type LibraryResponse,
  type TemplateRow,
} from "@/features/templates/templateApi";

/** 模板库：所有已共享的模板 + 我自己的。
 *
 * 2026-10-12 改版（用户：“格式的模版你要分分类，现在的怎么任务书开题报告论文的全混一起了，看看大厂的设计风格”），
 * 照 WPS 稻壳、Canva、Notion 模板库的做法：
 * - 顶上一排页签按文档类型分：论文全文 ｜ 任务书 ｜ 开题报告，各带套数（服务端 type_counts，别的筛选都算上）；
 *   这一类模板是什么、怎么来的，在页签下面说一次（以前每张卡都重复同一段说明）；
 * - 学校优先：客户来找的是自己学校的。列表最前面一段是“我的学校”，下面是其他学校（服务端按学校聚好，同校几套挨在一起）；
 *   选了某所学校（或认得出我的学校）时顶上一条“这所学校的全套”：全文 / 任务书 / 开题各几套，点一下切过去；
 * - 卡片（TemplateCard）：校徽 + 名字 + 学校 · 专业 · 年份（10-14 改回以校徽为主，缩略图看着都一样）；公开的模板不挂“所有人可用”，方案改成一行小字；
 * - 筛选（学校、专业、年份、方案）和搜索收进一条紧凑的工具条，手机上收成一个「筛选」按钮；条件都写在地址栏上
 *   （?type=proposal&school=…），刷新、返回、分享出去都还原。
 *
 * 服务端分页（一页 30 套）、筛选也在服务端做：以前一次拿回全部模板在浏览器里筛，等于把整个模板库交出去
 * （代理防爬 2026-10-06）。翻页点最下面的「加载更多」；改筛选、搜索时上一份结果先留着，新的回来再换。
 */

/** 标题旁 ⓘ 的说明：写给第一次来的人——这是什么、怎么用、拿去干什么 */
const TEMPLATES_INTRO = "格式模板就是一套排版要求：封面、目录、页眉页脚、各级标题、正文和参考文献的字体字号行距。按学校找到自己学校那一套，生成论文时选它，交付的 Word 就按它排好；学校的封面、声明页原样保留。找不到就把学校发的模板或格式规范传上来，系统认出格式存成你的模板；也可以照学校要求自己填一套参数。任务书、开题报告这类学校表格在论文的那一步上传。";

const ALL = "__all__";
type TypeValue = DocumentTypeTab["value"];
type Filters = { type: TypeValue; scope: "all" | "mine"; school: string; major: string; year: string; mode: string; q: string };
type FilterKey = keyof Filters;

const MODE_OPTIONS = [
  { value: ALL, label: "全部方案" },
  { value: "parameters", label: "参数预设" },
  { value: "recognized", label: "全文识别" },
];

function useLibraryFilters() {
  const [params, setParams] = useSearchParams();
  const rawType = params.get("type") || "";
  const type = (DOCUMENT_TYPE_TABS.some((tab) => tab.value === rawType) ? rawType : "thesis") as TypeValue;
  const filters: Filters = {
    type,
    scope: params.get("scope") === "mine" ? "mine" : "all",
    school: params.get("school") || "",
    major: params.get("major") || "",
    year: params.get("year") || "",
    // 方案只是论文全文的分法：别的页签上不带它
    mode: type === "thesis" ? params.get("mode") || "" : "",
    q: params.get("q") || "",
  };
  const set = (patch: Partial<Filters>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch) as [FilterKey, string][]) {
      const isDefault = !value || (key === "type" && value === "thesis") || (key === "scope" && value === "all");
      if (isDefault) next.delete(key);
      else next.set(key, value);
    }
    if (patch.type && patch.type !== "thesis") next.delete("mode");
    setParams(next, { replace: true });
  };
  /** 清除筛选（类型页签不动）；withScope：手机筛选面板里的「清除」连范围一起回到全部可用 */
  const clear = (withScope = false) => {
    const next = new URLSearchParams(window.location.search);
    for (const key of ["school", "major", "year", "mode", "q", ...(withScope ? ["scope"] : [])]) next.delete(key);
    setParams(next, { replace: true });
  };
  const active = Boolean(filters.school || filters.major || filters.year || filters.mode || filters.q);
  return { filters, set, clear, active };
}

/** 下拉选项：服务端给的这一类里出现过的值；地址栏里带着、但这一类里没有的值也留着，不然下拉显示空白 */
function facetOptions(values: string[], current: string, allLabel: string) {
  const list = current && !values.includes(current) ? [current, ...values] : values;
  return [{ value: ALL, label: allLabel }, ...list.map((value) => ({ value, label: value }))];
}

function FilterControls({
  filters,
  set,
  facets,
  stacked,
}: {
  filters: Filters;
  set: (patch: Partial<Filters>) => void;
  facets: LibraryResponse["facets"] | undefined;
  /** 手机上的筛选面板里：一项一行、带标题 */
  stacked?: boolean;
}) {
  const pick = (value: string) => (value === ALL ? "" : value);
  const select = (width: string) => cn("rounded-full border-border/60 shadow-none", stacked ? "w-full" : width);
  const controls: { key: string; label: string; node: React.ReactNode }[] = [
    {
      key: "scope",
      label: "范围",
      node: (
        <Segmented
          variant="tint"
          ariaLabel="看哪些模板"
          value={filters.scope}
          onChange={(scope) => set({ scope })}
          options={[{ value: "all", label: "全部可用" }, { value: "mine", label: "我的模板" }]}
          className={cn("glass-menu glass-flat rounded-full", stacked && "w-full rounded-2xl")}
          optionClassName={cn("whitespace-nowrap rounded-full", stacked && "flex-1")}
        />
      ),
    },
    {
      key: "school",
      label: "学校",
      node: <Select size="sm" value={filters.school || ALL} onValueChange={(value) => set({ school: pick(value) })}
        options={facetOptions(facets?.schools ?? [], filters.school, "全部学校")} className={select("w-[10rem]")} />,
    },
    {
      key: "major",
      label: "专业",
      node: <Select size="sm" value={filters.major || ALL} onValueChange={(value) => set({ major: pick(value) })}
        options={facetOptions(facets?.majors ?? [], filters.major, "全部专业")} className={select("w-[8.5rem]")} />,
    },
    {
      key: "year",
      label: "年份",
      node: <Select size="sm" value={filters.year || ALL} onValueChange={(value) => set({ year: pick(value) })}
        options={facetOptions(facets?.years ?? [], filters.year, "全部年份")} className={select("w-[7.5rem]")} />,
    },
  ];
  if (filters.type === "thesis") {
    controls.push({
      key: "mode",
      label: "方案",
      node: <Select size="sm" value={filters.mode || ALL} onValueChange={(value) => set({ mode: pick(value) })}
        options={MODE_OPTIONS} className={select("w-[7.5rem]")} />,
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

/** “这所学校的全套”：全文 / 任务书 / 开题各几套，点一下切到那一类。
 *  2026-10-14 没选学校时小字也写“这所学校的全套”（以前写“我的学校”，下面列表的分段标题又是“我的学校 · 某某大学”，同一屏两遍） */
function SchoolKit({
  kit,
  type,
  onPick,
}: {
  kit: NonNullable<LibraryResponse["school_kit"]>;
  type: TypeValue;
  onPick: (type: TypeValue) => void;
}) {
  return (
    <div className="view-enter flex flex-col gap-2.5 rounded-2xl bg-muted/50 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <SchoolCrest school={kit.school} className="size-9 text-sm" />
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">这所学校的全套</p>
          <p className="truncate text-body-lg font-medium leading-6">{kit.school}</p>
        </div>
      </div>
      <div className="-mx-1 flex flex-wrap items-center gap-1 sm:mx-0" role="group" aria-label="这所学校各类模板">
        {DOCUMENT_TYPE_TABS.map((tab) => {
          const count = kit.counts[tab.value] ?? 0;
          return (
            <button
              key={tab.value}
              type="button"
              disabled={!count}
              aria-pressed={tab.value === type}
              onClick={() => onPick(tab.value)}
              className={navButtonClass({ active: tab.value === type, className: "h-8 px-3 text-body-sm disabled:pointer-events-none disabled:opacity-40" })}
            >
              <span>{tab.label}</span>
              <span className="tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// 多列时同一行等高（sm:auto-rows-fr）；手机单列不等高——以前单列也 auto-rows-fr，每张卡都被拉到最高那张的高度（2026-10-14）
const GRID = "grid grid-cols-1 gap-3 sm:auto-rows-fr sm:grid-cols-2 sm:gap-4 xl:grid-cols-3";

function CardGrid({ rows, render, offset = 0 }: { rows: TemplateRow[]; render: (row: TemplateRow) => React.ReactNode; offset?: number }) {
  return (
    <div className={GRID}>
      {rows.map((row, index) => (
        <div key={row.id} className="view-enter min-w-0" style={{ animationDelay: `${Math.min((index + offset) % 30, 8) * 40}ms` }}>
          {render(row)}
        </div>
      ))}
    </div>
  );
}

function SectionTitle({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="flex min-w-0 items-baseline gap-2">
      <h2 className="shrink-0 text-body-lg font-medium">{title}</h2>
      {detail && <span className="truncate text-body-sm text-muted-foreground">{detail}</span>}
    </div>
  );
}

export function TemplateLibraryPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const { filters, set, clear, active } = useLibraryFilters();
  const [panelOpen, setPanelOpen] = useState(false);
  const tab = DOCUMENT_TYPE_TABS.find((item) => item.value === filters.type) ?? DOCUMENT_TYPE_TABS[0];

  const library = useTemplateLibrary({
    scope: filters.scope,
    document_type: filters.type,
    school: filters.school || undefined,
    major: filters.major || undefined,
    academic_year: filters.year || undefined,
    mode: filters.mode || undefined,
    q: filters.q || undefined,
  });

  // 任务书 / 开题报告 / 文献综述：学校发的表格直接在这里传（2026-11-29 客户找不到上传的地方——以前只能进论文的那一步传）
  const fileRef = useRef<HTMLInputElement>(null);
  // 按钮上报上传百分比，传完换成“正在识别”（2026-12 收拢：学校的表格常带图片，慢网上要传一阵）
  const upload = useUploadProgress();
  const uploadForm = useMutation({
    // 失败这里自己说（下面 onError），不让全局再弹一条同样的话（2026-11-29 客户截图里同一句弹了两条）
    meta: { quiet: true },
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return upload.track(file.name, (options) => api.upload<{ template: { id: string; name?: string } }>(`/stage-forms/templates/upload/${filters.type}`, form, options));
    },
    onSuccess: () => {
      toast.success(`${tab.label}表格已存进「我的模板」`, `写论文时在「${tab.label}」一步里选它，就按这张表的栏目填。`);
      client.invalidateQueries({ queryKey: ["template-library"] });
      set({ scope: "mine" });
    },
    onError: (error) => !userCancelled(error) && toast.error("没有传上去", error instanceof Error ? error.message : "请确认是学校的表格原件（Word 文件）后再传一次。"),
  });
  const uploadButton = filters.type !== "thesis" && (
    <Button className="press rounded-full px-5" loading={uploadForm.isPending} onClick={() => fileRef.current?.click()}>
      {uploadForm.isPending ? uploadBusyLabel(upload, "已上传，正在识别…") : `上传学校的${tab.label}表格`}
    </Button>
  );

  const share = useMutation({
    mutationFn: (id: string) => api.post<TemplateRow>(`/templates/${encodeURIComponent(id)}/share`),
    onSuccess: () => {
      toast.success("已提交共享申请", "管理员审核通过后所有用户都能选用这套模板。");
      client.invalidateQueries({ queryKey: ["template-library"] });
    },
  });
  const withdraw = useMutation({
    mutationFn: (id: string) => api.del<TemplateRow>(`/templates/${encodeURIComponent(id)}/share`),
    onSuccess: () => {
      toast.success("已撤回共享");
      client.invalidateQueries({ queryKey: ["template-library"] });
    },
  });

  const data = library.first;
  const rows = library.items;
  const counts = data?.type_counts;
  const mySchool = (data?.my_school ?? "").trim();
  const kit = data?.school_kit;
  const kitTotal = kit ? Object.values(kit.counts).reduce((sum, value) => sum + value, 0) : 0;
  const showKit = Boolean(kit && (filters.school || (filters.scope === "all" && kitTotal > 0)));
  // 学校优先：全部可用、没选学校、认得出我的学校时，最前面一段是我的学校（服务端已排在最前），其余是其他学校
  const sectioned = filters.scope === "all" && !filters.school && Boolean(mySchool);
  const isMine = (row: TemplateRow) => (row.school || "").trim() === mySchool;
  const mineRows = sectioned ? rows.filter(isMine) : [];
  const otherRows = sectioned ? rows.filter((row) => !isMine(row)) : rows;
  const filterCount = [filters.school, filters.major, filters.year, filters.mode, filters.scope === "mine" ? "mine" : ""].filter(Boolean).length;
  const busy = share.isPending || withdraw.isPending;

  const renderCard = (row: TemplateRow) => (
    <TemplateCard
      row={row}
      showStatus={filters.scope === "mine" || !(row.review_status === "approved" && row.visibility === "shared")}
      busy={busy}
      onOpen={() => navigate(`/templates/${encodeURIComponent(row.id)}`)}
      onShare={() => share.mutate(row.id)}
      onWithdraw={() => withdraw.mutate(row.id)}
    />
  );

  const typeOptions = DOCUMENT_TYPE_TABS.map((item) => ({
    value: item.value,
    label: (
      <span className="inline-flex items-center gap-1.5">
        <span>{item.label}</span>
        {typeof counts?.[item.value] === "number" && <span className="tabular-nums text-muted-foreground">{counts[item.value]}</span>}
      </span>
    ),
  }));

  return (
    <div className="space-y-6">
      <div>
        <BackLink title="格式模板库" />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            {/* 功能页标题旁的 ⓘ（components/ui/page-intro.tsx，每个功能页都有；2026-10-20 以前这一页是裸 h1） */}
            <IntroTitle pageKey="templates" title="格式模板库" intro={TEMPLATES_INTRO} />
            <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">按学校整理好的格式，选一套，生成时直接套用。</p>
          </div>
          {/* 论文全文页签：新建 / 识别；任务书、开题报告、文献综述页签：上传学校发的表格 */}
          <input ref={fileRef} type="file" className="hidden" data-testid="stage-form-upload-input"
            accept=".docx,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword"
            onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) uploadForm.mutate(file); }} />
          {uploadButton}
          {filters.type === "thesis" && (
            <div className="flex flex-wrap gap-2">
              <Link to="/templates/new?mode=parameters" className={cn(buttonVariants(), "press rounded-full px-5")}>新建参数模板</Link>
              <Link to="/templates/new?mode=recognized" className={cn(buttonVariants({ variant: "outline" }), "press rounded-full px-5")}>上传学校模板识别</Link>
            </div>
          )}
        </div>
      </div>

      {/* 文档类型页签：苹果式分段控件（磨砂轨道 + 一抹灰的选中态），手机上三格等分 */}
      <div className="space-y-2.5">
        <Segmented
          variant="tint"
          ariaLabel="模板类型"
          value={filters.type}
          onChange={(type) => set({ type })}
          options={typeOptions}
          className="glass-menu glass-flat w-full flex-nowrap rounded-full sm:w-auto"
          optionClassName="min-h-9 flex-1 whitespace-nowrap rounded-full px-3 text-sm sm:flex-none sm:px-5"
        />
        <p className="max-w-3xl text-body-sm leading-5 text-muted-foreground">{tab.hint}</p>
      </div>

      {/* 工具条：电脑上一行（范围、学校、专业、年份、方案，搜索在右边）；手机上只留搜索框，其余收进「筛选」面板 */}
      <div className="space-y-3" data-testid="template-filters">
        <div className="flex items-center gap-2 md:flex-wrap">
          <div className="hidden min-w-0 flex-wrap items-center gap-2 md:flex">
            <FilterControls filters={filters} set={set} facets={data?.facets} />
          </div>
          <SearchBox value={filters.q} onChange={(q) => set({ q })} placeholder="搜模板名、学校、专业" ariaLabel="搜索模板"
            className="flex-1 md:ml-auto md:w-60 md:flex-none" />
          <Button variant="outline" size="sm" className="press h-9 shrink-0 rounded-full border-border/60 shadow-none md:hidden" onClick={() => setPanelOpen(true)}>
            <SlidersHorizontal />
            {filterCount ? `筛选 · ${filterCount}` : "筛选"}
          </Button>
        </div>
        {active && data && (
          <p className="view-enter flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-muted-foreground" aria-live="polite">
            <span>{`找到 ${library.total} 套${tab.label}模板`}</span>
            <button type="button" onClick={() => clear()} className="underline-offset-4 hover:text-foreground hover:underline">清除筛选</button>
          </p>
        )}
      </div>
      <Sheet open={panelOpen} onOpenChange={setPanelOpen} title="筛选" description="条件会记在地址里，刷新、返回都还在"
        footer={
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => { clear(true); setPanelOpen(false); }}>清除</Button>
            <Button className="flex-1" onClick={() => setPanelOpen(false)}>{data ? `看 ${library.total} 套` : "完成"}</Button>
          </div>
        }
      >
        <FilterControls filters={filters} set={set} facets={data?.facets} stacked />
      </Sheet>

      {showKit && kit && <SchoolKit kit={kit} type={filters.type} onPick={(type) => set({ type })} />}

      {library.isLoading ? (
        <div className={GRID}>
          {Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="h-[8.5rem] rounded-xl" />)}
        </div>
      ) : library.isError && !library.data ? (
        // 和别的列表一样：读失败给“加载失败 + 重试”，不和“没有模板”混（2026-10-03 后台审计 P1-2）
        <LoadError title="模板库加载失败" error={library.error} retrying={library.isFetching} onRetry={() => void library.refetch()} />
      ) : rows.length === 0 ? (
        <LibraryEmpty tab={tab} scope={filters.scope} filtered={active} onClear={() => clear()} upload={uploadButton} />
      ) : (
        <div className={cn("space-y-8 transition-opacity duration-200", library.isPlaceholderData && "opacity-60")}>
          {mineRows.length > 0 && (
            <section className="space-y-3">
              <SectionTitle title="我的学校" detail={`${mySchool} · ${data?.my_school_total ?? mineRows.length} 套`} />
              <CardGrid rows={mineRows} render={renderCard} />
            </section>
          )}
          {otherRows.length > 0 && (
            <section className="space-y-3">
              {sectioned && (mineRows.length > 0
                ? <SectionTitle title="其他学校" />
                : !library.hasNextPage && <p className="text-body-sm text-muted-foreground">{`${mySchool}还没有${tab.label}模板，下面是其他学校的。`}</p>)}
              <CardGrid rows={otherRows} render={renderCard} offset={mineRows.length} />
            </section>
          )}
          {library.hasNextPage && (
            <div className="flex justify-center">
              <Button variant="outline" className="press rounded-full px-6" loading={library.isFetchingNextPage} onClick={() => void library.fetchNextPage()}>
                {`加载更多（还有 ${Math.max(0, library.total - rows.length)} 套）`}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function LibraryEmpty({ tab, scope, filtered, onClear, upload }: { tab: DocumentTypeTab; scope: "all" | "mine"; filtered: boolean; onClear: () => void; upload?: ReactNode }) {
  if (filtered) {
    return (
      <EmptyState icon={Search} title={`没有符合条件的${tab.label}模板`}
        actions={<Button variant="outline" className="press rounded-full px-5" onClick={onClear}>清除筛选</Button>}>
        换个关键词，或者清除筛选看全部。
      </EmptyState>
    );
  }
  return (
    <EmptyState icon={LayoutTemplate} title={scope === "mine" ? `你还没有${tab.label}模板` : `还没有${tab.label}模板`}
      actions={tab.value === "thesis" ? (
        <Link to="/templates/new?mode=recognized" className={cn(buttonVariants({ variant: "outline" }), "press rounded-full px-5")}>上传学校模板识别</Link>
      ) : upload}>
      {tab.value === "thesis" ? "上传学校模板，或自己填一套参数。" : tab.hint}
    </EmptyState>
  );
}
