import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, BookOpen, Check, File, Folder, Layers, Sparkles, Upload } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { Button, buttonVariants } from "@/components/ui/button";
import { CheckDot } from "@/components/ui/choice";
import { EmptyState } from "@/components/ui/empty-state";
import { FileDrop } from "@/components/ui/file-drop";
import { UploadProgress } from "@/components/ui/upload-progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadError } from "@/components/ui/load-error";
import { LongWait } from "@/components/ui/long-wait";
import { PageIntro } from "@/components/ui/page-intro";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useProfile } from "@/features/account/accountApi";
import {
  type CapstoneOrder, type Stack, type StackOption, type StackPreview, type StackStep, createOrder, fetchPreview, handoffHref,
  newRequestId, uploadOrder, useStackOptions, yuan,
} from "@/features/capstone/capstoneApi";
import { TechLogo, TechLogos } from "@/components/TechLogo";
import { HandoffEntry } from "@/features/capstone/HandoffEntry";
import { DEV_STEPS, DeliverableIcon, ExtraIcon, Steps, TILE, TILE_OFF, TILE_ON } from "@/features/capstone/ui";
import { useWork } from "@/features/works/worksApi";
import { useDebouncedValue } from "@/features/draft/addons";
import { api, userCancelled } from "@/lib/api";
import { useUploadProgress } from "@/lib/useUpload";
import { cn } from "@/lib/utils";
import type { Project } from "@/types";

/** 写需求（/capstone/new，「毕设开发」下面一页）：需求从哪来，三条路（10-20 减字：能用 logo / 图标表达的不写句子，说明只在选中项下面出一行）——
 *
 *  1. **选技术栈**：不是下拉框，是分步卡片（① 做成什么 ② 后端 ③ 前端 ④ 数据库 ⑤ 附加能力），右侧（手机在下方）一张预览卡
 *     跟着变：将交付的工程目录逐行浮现、页面数估计、难度档、参考价区间；上面一排“热门组合”一键套用；题目里写了技术的自动预选
 *     （服务端按题目认出来，客户动过就不再改）。选项名都从接口来；
 *  2. **上传需求文件**：任务书、开题报告、老师给的需求说明（Word / PDF），拖进来就开始解析，解析时画一份需求确认书形状的骨架；
 *  3. **从我的论文带入**：题目、专业、任务书和开题的正文、论文那边定下的系统规格一起带过来。
 *  三条路都落到同一份需求确认书（/capstone/:id）。
 *  页头右边一颗“找专人做”（用户 10-21：能自动开发的也要能交给专人）：带上题目、选的形态和写过的需求描述进需求单。 */

type Source = "stack" | "upload" | "project";
const SOURCES: { value: Source; label: string }[] = [
  { value: "stack", label: "选技术栈" },
  { value: "upload", label: "上传文件" },
  { value: "project", label: "从论文带入" },
];
const STEP_NUMBERS = ["①", "②", "③", "④", "⑤"];
const offLabel = (option: StackOption) => (option.paused ? "暂停" : "即将开放");

/** ① 做成什么：图标 + 短名的卡片（说明放悬停提示）；还没开放的另起一行灰着摆 */
function FormCard({ option, on, onPick, index }: { option: StackOption; on: boolean; onPick: () => void; index: number }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      title={option.desc}
      className={cn("bubble-in press group flex w-full items-center gap-2.5 px-3 py-2.5", TILE, on ? TILE_ON : TILE_OFF)}
      style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}
    >
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-200",
        on ? "bg-background text-foreground shadow-xs dark:bg-white/10" : "bg-muted text-foreground/75")}>
        <DeliverableIcon name={option.icon ?? ""} className="size-4" />
      </span>
      <span className="min-w-0 flex-1 text-body-sm font-medium leading-5">{option.label}</span>
      <CheckDot on={on} className="size-4" />
      <span className="sr-only">{option.desc}</span>
    </button>
  );
}

/** ②③④ 后端 / 前端 / 数据库：logo + 名字的紧凑选项（分段控件式选中：浅灰着色 + 小圆勾）；说明只给选中的那一个，排在这一行下面 */
function LogoOption({ option, on, onPick, index }: { option: StackOption; on: boolean; onPick: () => void; index: number }) {
  const off = !option.live;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-disabled={off || undefined}
      disabled={off}
      onClick={onPick}
      title={off ? `${option.label}（${offLabel(option)}）` : option.desc}
      className={cn(
        "bubble-in press group inline-flex h-11 items-center gap-2 pl-2.5 pr-3",
        TILE,
        on ? TILE_ON : TILE_OFF,
        // 浮现动画的终态会盖掉按钮自己的透明度，所以灰掉的是里面的 logo 和字
        off && "cursor-not-allowed hover:bg-card dark:hover:bg-card [&>*]:opacity-45 [&>*]:grayscale-[0.4]",
      )}
      style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}
    >
      <TechLogo name={option.label} size={20} decorative />
      <span className="whitespace-nowrap text-body-sm font-medium">{option.label}</span>
      {off ? <span className="sr-only">{offLabel(option)}</span> : <CheckDot on={on} className="ml-0.5 size-4" />}
    </button>
  );
}

/** ⑤ 附加能力：带小图标的胶囊，可多选；选中是浅灰着色 + 对勾，不是黑底 */
function ExtraChip({ option, on, onToggle }: { option: StackOption; on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      disabled={!option.live}
      onClick={onToggle}
      aria-pressed={on}
      title={option.live ? option.desc : `${option.desc}（${offLabel(option)}）`}
      className={cn(
        "press inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-body-sm transition-colors duration-200",
        on ? "bg-[oklch(0_0_0/0.07)] text-foreground dark:bg-[oklch(1_0_0/0.12)]" : "bg-card text-foreground/85 ring-1 ring-inset ring-border/70 hover:bg-foreground/[0.04]",
        !option.live && "cursor-not-allowed opacity-45",
      )}
    >
      {on ? <Check className="check-pop size-3.5" strokeWidth={2.5} /> : <ExtraIcon id={option.id} className="size-3.5 text-muted-foreground" />}
      {option.label}
      {!option.live && <span className="sr-only">{offLabel(option)}</span>}
    </button>
  );
}

/** 预览卡：工程目录逐行浮现（换了选择整棵重新浮现），下面是页面数、难度、参考价 */
function PreviewCard({ preview, loading, open }: { preview: StackPreview | undefined; loading: boolean; open: boolean }) {
  const signature = preview ? JSON.stringify(preview.stack) : "";
  return (
    <section className="glass-menu overflow-hidden rounded-2xl" aria-label="预览">
      <div className="flex items-center gap-2 border-b border-border/60 px-4 py-3">
        <Layers className="size-4" strokeWidth={1.7} />
        <h2 className="text-body font-medium">将交付的工程</h2>
        {loading && <span className="ml-auto size-1.5 animate-pulse rounded-full bg-foreground/40" aria-hidden />}
      </div>
      <div className="max-h-[340px] overflow-y-auto px-4 py-3 font-mono text-caption leading-6">
        {!preview ? (
          <div className="space-y-2 py-1">
            {[70, 55, 62, 48, 66, 40, 58].map((width, index) => (
              <Skeleton key={index} className="h-3.5" style={{ width: `${width}%`, marginLeft: `${(index % 3) * 14}px` }} />
            ))}
          </div>
        ) : (
          <ul key={signature} aria-label="工程目录">
            {preview.tree.map((line, index) => (
              <li
                key={`${line.path}-${index}`}
                className="bubble-in flex items-baseline gap-1.5 whitespace-nowrap"
                style={{ paddingLeft: `${line.depth * 14}px`, animationDelay: `${Math.min(index, 30) * 28}ms` }}
              >
                {line.dir ? <Folder className="size-3.5 shrink-0 translate-y-0.5 text-muted-foreground" /> : <File className="size-3.5 shrink-0 translate-y-0.5 text-muted-foreground/70" />}
                <span className={cn(line.dir ? "text-foreground" : "text-foreground/80")}>{line.path}</span>
                {line.note && <span className="truncate font-sans text-caption text-muted-foreground">{line.note}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <dl className="grid grid-cols-3 border-t border-border/60 text-center">
        {[
          { label: "页面", value: preview ? `约 ${preview.pages} 个` : "—" },
          { label: "难度", value: preview ? preview.difficulty : "—" },
          { label: "参考价", value: preview ? `${yuan(preview.price.min_yuan)}–${yuan(preview.price.max_yuan).slice(1)}` : "—" },
        ].map((item) => (
          <div key={item.label} className="px-2 py-3">
            <dt className="text-2xs text-muted-foreground">{item.label}</dt>
            <dd key={item.value} className="view-enter mt-0.5 text-body font-medium tabular-nums" data-no-convert>{item.value}</dd>
          </div>
        ))}
      </dl>
      {!open && (
        <p className="border-t border-border/60 bg-muted/40 px-4 py-2.5 text-caption leading-5 text-muted-foreground">
          排期已满：可以先存好需求确认书，开放后通知你
        </p>
      )}
    </section>
  );
}

/** 解析需求文件时的骨架：和需求确认书同形（角色卡、页面清单、数据表） */
export function SpecSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <Skeleton className="h-6 w-1/2" />
      <div className="grid gap-3 sm:grid-cols-2">
        {[0, 1].map((index) => (
          <div key={index} className="space-y-2.5 rounded-2xl bg-muted/40 p-4">
            <Skeleton className="h-4 w-20" />
            <div className="flex flex-wrap gap-1.5">
              {[64, 80, 56, 72].map((width, chip) => (
                <Skeleton key={chip} className="h-7 rounded-full" style={{ width }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="space-y-2 rounded-2xl bg-muted/40 p-4">
        {[80, 65, 72, 50].map((width, index) => (
          <Skeleton key={index} className="h-3.5" style={{ width: `${width}%` }} />
        ))}
      </div>
    </div>
  );
}

export function CapstoneNewPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const profile = useProfile();
  const wanted = useMemo(() => (params.get("deliverables") || "").split(",").filter(Boolean), [params]);
  const major = params.get("major") || profile.data?.major || "";
  const [source, setSource] = useState<Source>(() => {
    const value = params.get("source");
    return value === "upload" || value === "project" ? value : "stack";
  });
  // 从「毕设开发」首页来的：题目带过来，按题目判断好的形态（deliverables 第一项；勾了小程序按小程序）交给后端预选
  const [title, setTitle] = useState(() => (params.get("title") || "").slice(0, 200));
  const [description, setDescription] = useState("");
  // 从毕设成品详情“照这件起步”来的（?from_work=<编号>）：题目、形态、技术和功能照那件成品预填（门户体检：以前没人读这个参数，
  // 点进来是空白新建页）。那件不是这里能直接开发的（施工图、设计作品……），转去找专人做的需求单，带上题目和交付物
  const fromWork = Number(params.get("from_work") || 0);
  const work = useWork(fromWork);
  const [fromWorkApplied, setFromWorkApplied] = useState(false);
  const [requestId] = useState(newRequestId);
  const [problem, setProblem] = useState("");
  const settledTitle = useDebouncedValue(title.trim(), 500);
  const workForm = work.data?.deliverable ?? "";
  const formHint = wanted.includes("miniprogram") ? "miniprogram" : (wanted[0] ?? workForm);
  const settledDescription = useDebouncedValue(fromWork ? description.trim() : "", 500);
  const options = useStackOptions(settledTitle, formHint, settledDescription);
  const data = options.data;
  const [stack, setStack] = useState<Stack | null>(null);
  const [touched, setTouched] = useState(false);
  const [projectId, setProjectId] = useState("");

  useEffect(() => {
    const item = work.data;
    if (!item || fromWorkApplied || !options.data) return;
    setFromWorkApplied(true);
    const live = options.data.options.form.some((option) => option.id === item.deliverable && option.live);
    if (!live) {
      navigate(handoffHref("", item.deliverable ? [item.deliverable] : [], item.title), { replace: true });
      return;
    }
    setTitle((current) => current || item.title);
    const features = item.features.flatMap((group) => group.items).slice(0, 8);
    const parts = [`照成品「${item.title}」起步`, features.length ? `功能：${features.join("、")}` : "", item.tools.length ? `用到：${item.tools.join("、")}` : ""];
    setDescription((current) => current || parts.filter(Boolean).join("；"));
  }, [work.data, fromWorkApplied, options.data, navigate]);

  // 起始选择：题目里认出了技术就按它；没认出来按入口页勾的第一项形态（只在客户还没动过时）
  useEffect(() => {
    if (!data || touched) return;
    const pre = data.preselect;
    // 入口勾了小程序就按小程序形态（它本身带 Web 管理后台），否则按勾的第一项
    const liveForms = (wanted.length ? wanted : workForm ? [workForm] : []).filter((id) => data.options.form.some((option) => option.id === id && option.live));
    const firstForm = liveForms.includes("miniprogram") ? "miniprogram" : liveForms[0];
    if (pre.matched) setStack(pre.stack);
    else if (firstForm && data.defaults[firstForm]) setStack({ form: firstForm, ...data.defaults[firstForm] });
    else setStack((current) => current ?? pre.stack);
  }, [data, touched, wanted, workForm]);

  const settledStack = useDebouncedValue(stack, 250);
  const preview = useQuery({
    queryKey: ["capstone", "preview", settledStack],
    queryFn: () => fetchPreview(settledStack as Stack),
    enabled: Boolean(settledStack),
    placeholderData: (previous) => previous,
    staleTime: 30 * 1000,
  });

  const projects = useQuery({
    queryKey: ["projects", "capstone-pick"],
    queryFn: () => api.get<{ projects: Project[] }>("/projects?page=1&page_size=30&sort=updated"),
    enabled: source === "project",
  });

  const pick = (step: StackStep["key"], value: string) => {
    if (!data || !stack) return;
    setTouched(true);
    if (step === "form") {
      const defaults = data.defaults[value];
      setStack(defaults ? { form: value, ...defaults } : { ...stack, form: value });
      return;
    }
    if (step === "extras") {
      const has = stack.extras.includes(value);
      setStack({ ...stack, extras: has ? stack.extras.filter((item) => item !== value) : [...stack.extras, value] });
      return;
    }
    setStack({ ...stack, [step]: value });
  };

  const create = useMutation({
    mutationFn: async (): Promise<CapstoneOrder> => {
      const base = { title: title.trim(), major, description: description.trim(), deliverables: wanted, request_id: requestId };
      if (source === "project") return createOrder({ ...base, source: "project", project_id: projectId });
      return createOrder({ ...base, source: "stack", stack });
    },
    onSuccess: (order) => navigate(`/capstone/${order.id}`, { replace: true }),
    onError: (error) => { if (!userCancelled(error)) setProblem((error as Error).message); },
    meta: { quiet: true },
  });
  // 上传进度（文件名 · 已上传 x% · 取消）；传完才是“正在读文件、整理需求”（2026-12 等待反馈补齐）
  const progress = useUploadProgress();
  const upload = useMutation({
    mutationFn: (file: File) =>
      progress.track(file.name, (options) =>
        uploadOrder(file, { title: title.trim(), description: description.trim(), deliverables: wanted.join(","), major, request_id: requestId }, options)),
    onSuccess: (order) => navigate(`/capstone/${order.id}`, { replace: true }),
    onError: (error) => { if (!userCancelled(error)) setProblem((error as Error).message); },
    meta: { quiet: true },
  });

  const submit = () => {
    setProblem("");
    if (source === "stack" && !title.trim()) {
      setProblem("先写下题目：需求确认书按题目来写。");
      return;
    }
    if (source === "project" && !projectId) {
      setProblem("选一篇论文：题目和系统设计从它带过来。");
      return;
    }
    create.mutate();
  };

  const detected = data?.preselect.detected ?? [];
  const unavailable = data?.preselect.unavailable ?? [];
  const open = Boolean(data?.open);


  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-28">
      <BackLink />
      <div className="view-enter space-y-4">
        <PageIntro
          pageKey="capstone-new"
          title="写需求"
          intro={
            <>
              写下题目，选好技术栈（或者上传任务书、从你的论文带过来），系统先解读出一份需求确认书：有哪些角色、每个角色能做什么、
              有哪些页面和数据表，每一项都能改，改了价格跟着变。确认后开发，先看演示视频和自测报告，没问题再下载程序包。
              不想自己盯，也可以点“找专人做”，题目和写过的要求一起带过去。
            </>
          }
        >
          <HandoffEntry
            ids={stack?.form ? [stack.form] : wanted}
            title={title}
            major={major}
            note={description}
          />
        </PageIntro>
        <Steps labels={DEV_STEPS} current={0} className="max-w-2xl" />
        {work.data && fromWorkApplied && (
          <p className="view-enter flex items-center gap-1.5 text-body-sm text-muted-foreground">
            <Sparkles className="size-3.5" />
            照成品「{work.data.title}」起步：题目、技术和功能已经带过来，改成你自己的就行
          </p>
        )}
      </div>

      {/* 题目：一个大输入框 */}
      <div className="view-enter space-y-3" style={{ animationDelay: "60ms" }}>
        <Label htmlFor="capstone-title" className="sr-only">题目</Label>
        <div className="flex items-center gap-2 rounded-2xl border bg-card p-1.5 shadow-card transition-shadow focus-within:border-foreground/30 dark:shadow-none">
          <Input
            id="capstone-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={source === "stack" ? "毕设题目" : "题目（可不填）"}
            className="h-11 flex-1 border-0 bg-transparent px-3.5 text-lead shadow-none focus-visible:ring-0 dark:bg-transparent sm:text-title"
          />
        </div>
        {source === "stack" && detected.length > 0 && !touched && (
          <p className="view-enter flex items-center gap-1.5 px-1 text-body-sm text-muted-foreground">
            <Sparkles className="size-3.5" />
            按题目预选：{detected.join("、")}
            {unavailable.length > 0 && `（${unavailable.join("、")} 即将开放）`}
          </p>
        )}
        <Segmented<Source> variant="tint" ariaLabel="需求从哪来" value={source} onChange={(value) => { setSource(value); setProblem(""); }}
          options={SOURCES} className="glass-menu glass-flat" />
      </div>

      {source === "stack" && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-7">
            {data && data.popular.length > 0 && (
              <section className="space-y-2" aria-label="热门组合">
                <h2 className="text-body-sm font-medium text-muted-foreground">热门组合</h2>
                {/* 一键套用：每个组合是“做成什么”的图标 + 一排 logo（后端 · 前端 · 数据库），不写句子；全名放悬停提示和读屏 */}
                <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:flex-wrap sm:px-0">
                  {data.popular.map((combo, index) => {
                    const on = Boolean(stack) && JSON.stringify(combo.stack) === JSON.stringify(stack);
                    const names = (["backend", "frontend", "database"] as const)
                      .map((key) => data.options[key].find((option) => option.id === combo.stack[key])?.label ?? "")
                      .filter(Boolean);
                    return (
                      <button
                        key={combo.id}
                        type="button"
                        onClick={() => { setTouched(true); setStack(combo.stack); }}
                        aria-pressed={on}
                        aria-label={combo.label}
                        title={combo.label}
                        className={cn("bubble-in press group flex shrink-0 items-center gap-2.5 px-3 py-2", TILE, on ? TILE_ON : TILE_OFF)}
                        style={{ animationDelay: `${index * 50}ms` }}
                      >
                        <DeliverableIcon name={data.options.form.find((option) => option.id === combo.stack.form)?.icon ?? ""} className="size-4 text-foreground/70" />
                        <TechLogos names={names} max={3} size={18} label={combo.label} />
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {options.isError && !data ? (
              <LoadError title="技术栈选项没读出来" error={options.error} onRetry={() => void options.refetch()} retrying={options.isFetching} />
            ) : !data || !stack ? (
              <div className="space-y-6">
                {[0, 1, 2].map((index) => (
                  <div key={index} className="space-y-2">
                    <Skeleton className="h-4 w-24" />
                    <div className="grid gap-2 sm:grid-cols-3">
                      {[0, 1, 2].map((cell) => <Skeleton key={cell} className="h-[68px] rounded-xl" />)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              data.steps.map((step, stepIndex) => {
                const list = data.options[step.key].filter((option) => step.key === "form" || step.key === "extras" || !option.forms.length || option.forms.includes(stack.form));
                const chosen = step.key === "extras" ? undefined : list.find((option) => option.id === stack[step.key]);
                const live = list.filter((option) => option.live);
                const later = list.filter((option) => !option.live);
                return (
                  <section key={step.key} className="view-enter space-y-2.5" style={{ animationDelay: `${stepIndex * 60}ms` }} aria-label={step.title}>
                    <div className="flex items-baseline gap-2">
                      <span className="text-body-lg text-muted-foreground">{STEP_NUMBERS[stepIndex]}</span>
                      <h2 className="text-body-lg font-semibold">{step.title}</h2>
                      {step.key === "extras" && <span className="text-caption text-muted-foreground">可不选</span>}
                    </div>
                    {step.key === "extras" ? (
                      <div className="flex flex-wrap gap-2">
                        {list.map((option) => (
                          <ExtraChip key={option.id} option={option} on={stack.extras.includes(option.id)} onToggle={() => pick("extras", option.id)} />
                        ))}
                      </div>
                    ) : step.key === "form" ? (
                      <div className="space-y-2">
                        <div role="radiogroup" aria-label={step.title} className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-3">
                          {live.map((option, index) => (
                            <FormCard key={option.id} option={option} index={index} on={stack.form === option.id} onPick={() => pick("form", option.id)} />
                          ))}
                        </div>
                        {later.length > 0 && (
                          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-caption text-muted-foreground">
                            <span>即将开放</span>
                            {later.map((option) => (
                              <span key={option.id} title={option.desc} className="inline-flex items-center gap-1 opacity-75">
                                <DeliverableIcon name={option.icon ?? ""} className="size-3.5" />
                                {option.label}
                              </span>
                            ))}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div key={`${step.key}-${stack.form}`} role="radiogroup" aria-label={step.title} className="flex flex-wrap gap-2">
                          {[...live, ...later].map((option, index) => (
                            <LogoOption key={option.id} option={option} index={index} on={stack[step.key] === option.id} onPick={() => pick(step.key, option.id)} />
                          ))}
                        </div>
                        {chosen && (
                          <p key={chosen.id} className="view-enter px-1 text-caption text-muted-foreground">{chosen.desc}</p>
                        )}
                      </div>
                    )}
                  </section>
                );
              })
            )}

            <section className="space-y-1.5">
              <Label htmlFor="capstone-desc" className="text-body-sm text-muted-foreground">补充一句（可不填）</Label>
              <Textarea
                id="capstone-desc"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="例如：管理员审核发布的内容，要有数据统计"
                className="min-h-20 rounded-xl"
              />
            </section>
          </div>

          <div className="lg:sticky lg:top-20 lg:self-start">
            <PreviewCard preview={preview.data} loading={preview.isFetching} open={open} />
          </div>
        </div>
      )}

      {source === "upload" && (
        <div className="view-enter mx-auto max-w-2xl space-y-4">
          {progress.active && progress.ratio !== 1 ? (
            <div className="rounded-xl border border-dashed px-4 py-7">
              <UploadProgress upload={progress} className="mx-auto max-w-md" />
            </div>
          ) : upload.isPending ? (
            <div className="rounded-2xl border border-border/70 bg-card p-5">
              <LongWait title="正在读文件、整理需求" art="form" variant="bare" />
            </div>
          ) : (
            <FileDrop
              label={<span className="inline-flex items-center gap-1.5"><Upload className="size-4" />拖进任务书、开题报告或老师给的需求说明</span>}
              hint="Word（.docx）或 PDF，20 MB 内"
              accept=".docx,.pdf"
              onFiles={(files) => { setProblem(""); if (files[0]) upload.mutate(files[0]); }}
            />
          )}
          <Textarea value={description} onChange={(event) => setDescription(event.target.value)}
            placeholder="补充要求（可不填）：例如老师要求加一个数据统计页" className="min-h-20 rounded-xl" />
        </div>
      )}

      {source === "project" && (
        <div className="view-enter mx-auto max-w-2xl space-y-3">
          {projects.isLoading ? (
            <div className="space-y-2">{[0, 1, 2].map((index) => <Skeleton key={index} className="h-14 rounded-xl" />)}</div>
          ) : projects.isError ? (
            // 读失败不是“没有论文”（门户体检：以前读失败也说“还没有论文”，客户以为论文没了）
            <LoadError title="论文列表没读出来" error={projects.error} onRetry={() => void projects.refetch()} retrying={projects.isFetching} />
          ) : (projects.data?.projects ?? []).length === 0 ? (
            <EmptyState
              size="sm"
              icon={BookOpen}
              title="还没有论文"
              actions={<Link to="/projects/new" className={cn(buttonVariants({ variant: "outline" }), "press rounded-full")}>去写论文</Link>}
            >
              可以先选技术栈，或者上传任务书。
            </EmptyState>
          ) : (
            <ul className="space-y-2" aria-label="我的论文">
              {(projects.data?.projects ?? []).map((project, index) => {
                const on = projectId === project.id;
                return (
                  <li key={project.id} className="bubble-in" style={{ animationDelay: `${index * 40}ms` }}>
                    <button
                      type="button"
                      onClick={() => setProjectId(project.id)}
                      aria-pressed={on}
                      className={cn("press flex w-full items-center gap-3 px-4 py-3", TILE, on ? TILE_ON : TILE_OFF)}
                    >
                      <BookOpen className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-medium">{project.title || "（还没有题目）"}</span>
                        <span className="block truncate text-caption text-muted-foreground">{[project.major, project.school].filter(Boolean).join(" · ")}</span>
                      </span>
                      <CheckDot on={on} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="px-1 text-caption leading-5 text-muted-foreground">题目、任务书、开题和系统设计一起带过来，程序和论文对得上</p>
        </div>
      )}

      {problem && <p className="view-enter text-center text-sm text-destructive" role="alert">{problem}</p>}

      {source !== "upload" && (
        <div className="sticky bottom-3 z-10">
          <div className="glass-menu flex items-center gap-3 rounded-2xl px-4 py-3 sm:px-5">
            <div className="min-w-0 flex-1">
              <p className="text-caption text-muted-foreground">{source === "stack" ? "参考价" : "从论文带入"}</p>
              {source === "stack" && preview.data ? (
                <p key={preview.data.price.max_yuan} className="view-enter truncate text-lg font-semibold tabular-nums" data-no-convert>
                  {yuan(preview.data.price.min_yuan)}–{yuan(preview.data.price.max_yuan).slice(1)}
                </p>
              ) : (
                <p className="truncate text-body-sm text-muted-foreground">出确认书后报价</p>
              )}
            </div>
            <Button className="press h-11 shrink-0 rounded-full px-5 text-body-lg" loading={create.isPending} onClick={submit}>
              生成需求确认书
              <ArrowRight className="size-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
