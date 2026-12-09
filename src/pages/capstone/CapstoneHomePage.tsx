import { useMutation } from "@tanstack/react-query";
import {
  ArrowRight, ArrowUp, BellRing, Check, ChevronRight, ClipboardList, MessagesSquare, PackageCheck, ReceiptText, RefreshCw, UserRound,
} from "lucide-react";
import { type CSSProperties, type FormEvent, type RefObject, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { TechLogos } from "@/components/TechLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/ui/load-error";
import { IntroTitle } from "@/components/ui/page-intro";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type HomeCategory, type HomeCopy, type HomeItem, type SuggestReply, handoffHref, isAuto, nextHref, suggestByTitle, useCapstoneHome,
  useOrders,
} from "@/features/capstone/capstoneApi";
import { BADGE_VARIANT, STATUS_TONE, handoffPage, useMyHandoffs } from "@/features/capstone/handoffApi";
import { MiniScene, SCENE_ACCENT } from "@/features/capstone/MiniScene";
import { DeliverableIcon, TILE, TILE_OFF } from "@/features/capstone/ui";
import { userCancelled } from "@/lib/api";
import { useHandoffAllowed } from "@/lib/partnerFeatures";
import { fmtBJMonthDay } from "@/lib/time";
import { cn } from "@/lib/utils";

/** 「毕业设计」首页（/capstone）。
 *
 *  用户 10-20 两次看首页：
 *  1.“一眼看过去全是字，用户还没用就烦了而且不用加这个选专业的……看看常见的是怎么做的，多用一些动效”——照“一句话开始”的做法
 *    （调研 scratchpad capstone_v2/research.md）：首屏一句大标题 + “说说你的毕设题目”输入框（手机上贴顶），占位举例逐字打出，
 *    下面 4 颗题目举例 + 换一批。回车后后端判断做成什么（POST /capstone/suggest：先问轻量模型、类别就是能力表；没答上按数据判），
 *    判得出亮一下就进下一步并预填，判不出给 2—3 个最像的；
 *  2.“太侧重计算机类的内容了……要做到各种专业平等”——不分“能直接开发 / 其他专业”，能力表全部交付物按门类摆成一组同样大小的卡，
 *    每张一个同样用心的会动小画面（features/capstone/MiniScene），卡上只有短名 + 常用软件 logo + 小状态（只是状态、不排主次）。
 *    点卡从侧边（手机从底部）出这一类下的具体交付物，能自动开发的进选技术栈，其余带题目进需求单。
 *    个人资料里有专业的，他那一类排第一（只是默认排序，不让客户选专业）；没填的用后台定的中性顺序（默认不按计算机优先）。
 *  3. 10-21“不要什么部分自动……不管是自动用户都有可能联系需要人来开发的，都要加上专人对接，写一些好听的话”——状态只有
 *    “自动开发 · 也可专人做”和“专人对接”两种；抽屉里能自动开发的一类先说自动开发交到手上的是什么，再给“交给专人”的入口；
 *    专人对接的一类先说这一类由谁来做（本专业硕博、在职工程师 / 设计师），再列交给专人的几条放心点。这些话都是后台「文案」配的。
 *  三步说“说清需求 → 报价开工 → 看过再确认”，两条路都成立（自动开发看演示再确认，专人做的交付后看过再确认完成）。
 *  门类顺序、短名、logo、题目举例是后台「毕业设计首页」配的。
 *  动效只动 transform / opacity，系统关了动效时全部静止（index.css「毕业设计首页」）。 */

type Vars = CSSProperties & Record<`--${string}`, string>;

const reducedMotion = () => typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

const EXAMPLES_PER_PAGE = 4;

const FLOW = [
  { icon: ClipboardList, label: "说清需求" },
  { icon: MessagesSquare, label: "报价开工" },
  { icon: PackageCheck, label: "看过再确认" },
];

/** 卡上和抽屉里的小状态点：能自动开发的绿、专人对接灰（只有两种） */
const STATE_TONE: Record<HomeCategory["state"], string> = {
  dev: "bg-success",
  handoff: "bg-muted-foreground/45",
};

/** 一项交付物的状态（抽屉里、候选上） */
function itemState(item: HomeItem): { tone: string; label: string } {
  if (item.route === "dev") return { tone: STATE_TONE.dev, label: "自动开发" };
  // 自动开发类、现在走专人对接的：后台暂停的说“暂停自动开发”，开发引擎还做不了的（或代码里没开放的）说“即将开放”
  if (isAuto(item.tier)) return { tone: STATE_TONE.handoff, label: item.enabled ? "即将开放 · 先由专人做" : "暂停 · 先由专人做" };
  return { tone: STATE_TONE.handoff, label: "专人对接" };
}

/** 一条“放心点 / 自动开发给什么”：小圆勾 + 标题（+ 一句） */
function PointRow({ point, index, brief = false }: { point: HomeCopy["trust"][number]; index: number; brief?: boolean }) {
  return (
    <li className="bubble-in flex gap-2.5" style={{ animationDelay: `${160 + index * 45}ms` }}>
      <span className="mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full bg-foreground/[0.07]">
        <Check className="size-3" strokeWidth={2.6} />
      </span>
      <span className="min-w-0">
        <span className="block text-body-sm font-medium leading-5">{point.title}</span>
        {!brief && point.text && <span className="block text-caption leading-5 text-muted-foreground">{point.text}</span>}
      </span>
    </li>
  );
}

/** 门类抽屉下半截：能自动开发的一类——自动开发交到手上的是什么 + “交给专人”入口；专人对接的一类——放心点 */
function DrawerPitch({ category, copy, title }: { category: HomeCategory; copy: HomeCopy; title: string }) {
  const { texts } = copy;
  // 代理分站 / 白标嵌入里专人对接一期不开：不摆“交给专人”和专人那几句放心点
  const handoffAllowed = useHandoffAllowed();
  if (category.state === "dev") {
    const ids = category.items.map((item) => item.id);
    return (
      <div className="space-y-4">
        {copy.dev_points.length > 0 && (
          <section className="space-y-2.5 rounded-2xl bg-foreground/[0.03] p-3.5" aria-label={texts.dev_heading}>
            <h3 className="text-caption font-medium text-muted-foreground">{texts.dev_heading}</h3>
            <ul className="space-y-2.5">
              {copy.dev_points.map((point, index) => <PointRow key={point.title} point={point} index={index} />)}
            </ul>
          </section>
        )}
        {handoffAllowed && <section className="space-y-2.5 rounded-2xl border border-border/70 p-3.5" aria-label={texts.handoff_heading}>
          <h3 className="text-body font-semibold">{texts.handoff_heading}</h3>
          {category.pitch && <p className="text-body-sm leading-6 text-muted-foreground">{category.pitch}</p>}
          <Link
            to={handoffHref("", ids, title)}
            data-testid="drawer-handoff"
            className="press inline-flex h-9 items-center gap-1.5 rounded-full bg-card px-3.5 text-body-sm font-medium ring-1 ring-inset ring-border transition-colors hover:bg-foreground/[0.04]"
          >
            <UserRound className="size-4" strokeWidth={1.75} />
            {texts.handoff_cta}
            <ChevronRight className="size-3.5 text-muted-foreground" />
          </Link>
        </section>}
      </div>
    );
  }
  if (!copy.trust.length || !handoffAllowed) return null;
  return (
    <section className="space-y-2.5 rounded-2xl bg-foreground/[0.03] p-3.5" aria-label={texts.trust_heading}>
      <h3 className="text-caption font-medium text-muted-foreground">{texts.trust_heading}</h3>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-2.5">
        {copy.trust.map((point, index) => <PointRow key={point.title} point={point} index={index} brief />)}
      </ul>
    </section>
  );
}

/** 输入框空着时的占位：固定的“例如：”+ 一条题目举例逐字打出来、停一会儿、删回去换下一条（常见的“一句话开始”页的做法）。
 *  自己一个组件、自己管状态：每打一个字只重画这一小段。聚焦了、关了动效就停在一条完整的举例上。 */
function TypingHint({ examples, still }: { examples: string[]; still: boolean }) {
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(examples[0]?.length ?? 0);
  const [erasing, setErasing] = useState(false);
  const text = examples[index % Math.max(examples.length, 1)] ?? "";
  const frozen = still || examples.length < 2 || reducedMotion();
  useEffect(() => {
    if (frozen) {
      setShown(text.length);
      setErasing(false);
      return;
    }
    const full = shown >= text.length;
    const id = window.setTimeout(
      () => {
        if (!erasing && full) setErasing(true);
        else if (erasing && shown <= 0) {
          setErasing(false);
          setIndex((value) => (value + 1) % examples.length);
        } else setShown((value) => value + (erasing ? -1 : 1));
      },
      !erasing && full ? 1800 : erasing ? 28 : 75,
    );
    return () => window.clearTimeout(id);
  }, [frozen, shown, erasing, text.length, examples.length]);
  if (!examples.length) return <span className="truncate">说说你的毕设题目</span>;
  return (
    <span className="cap-hint truncate">
      例如：{text.slice(0, shown)}
      {!frozen && <span className="cap-caret" />}
    </span>
  );
}

/** 在视野里才让画面动（不在视野里的卡暂停，滚动不白耗） */
function useVisible(ref: RefObject<Element | null>) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: "80px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return visible;
}

/** 能自动开发的一类：一张横着的大卡（12-06 客户反馈“就一个能自动出，其他都是人工对接，都放出来像虚的”）——
 *  左边会动的画面，右边写清楚现在就能做哪几种、交到手上是什么。点一种直接进下一步。 */
function AutoCard({ category, copy, hrefOf, onOpen }: {
  category: HomeCategory;
  copy?: HomeCopy;
  hrefOf: (item: HomeItem) => string;
  onOpen: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const play = useVisible(ref);
  const auto = category.items.filter((item) => item.route === "dev");
  return (
    <div
      ref={ref}
      data-play={play || undefined}
      data-category={category.id}
      className="cap-card cap-rise grid gap-4 rounded-panel border border-border/70 bg-card p-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-6"
      style={{ "--cap-accent": SCENE_ACCENT[category.scene] ?? "var(--cap-blue)", "--d": "180ms" } as Vars}
    >
      <button type="button" onClick={onOpen} aria-haspopup="dialog" aria-label={`${category.name}：全部`}
        className="cap-stage h-36 rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:h-full sm:min-h-44">
        <MiniScene scene={category.scene} />
      </button>
      <div className="min-w-0 space-y-3 px-2 pb-2 sm:py-3 sm:pl-0 sm:pr-4">
        <div className="flex items-center gap-2">
          <h3 className="text-lead font-semibold tracking-tight">{category.name}</h3>
          <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-caption font-medium text-success">
            <span aria-hidden className="size-1.5 rounded-full bg-success" />
            自动开发
          </span>
          <TechLogos names={category.logos} max={4} size={15} label="常用技术" className="ml-auto hidden shrink-0 flex-nowrap sm:inline-flex" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {auto.map((item) => (
            <Link key={item.id} to={hrefOf(item)}
              className="press inline-flex h-8 items-center gap-1.5 rounded-full bg-foreground/[0.05] px-3 text-body-sm transition-colors hover:bg-foreground/[0.09]">
              <DeliverableIcon name={item.icon} className="size-3.5 text-foreground/70" />
              {item.short}
            </Link>
          ))}
        </div>
        {copy && copy.dev_points.length > 0 && (
          <ul className="grid gap-x-4 gap-y-1.5 text-body-sm text-muted-foreground sm:grid-cols-2">
            {copy.dev_points.slice(0, 4).map((point) => (
              <li key={point.title} className="flex items-center gap-1.5">
                <Check className="size-3.5 shrink-0 text-success" strokeWidth={2.6} />
                <span className="truncate">{point.title}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** 专人对接的一类：一枚小标签（图标 + 名字 + 常用软件），点开还是那张抽屉。不再每类一张大卡写“专人对接” */
function HandoffChip({ category, onOpen }: { category: HomeCategory; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      data-category={category.id}
      aria-haspopup="dialog"
      className="press group flex h-11 min-w-0 items-center gap-2 rounded-xl bg-card px-3 text-left ring-1 ring-inset ring-border/70 transition-colors hover:bg-foreground/[0.04]"
    >
      <DeliverableIcon name={category.icon} className="size-4 shrink-0 text-foreground/70" />
      <span className="min-w-0 flex-1 truncate text-body-sm font-medium">{category.name}</span>
      <TechLogos names={category.logos} max={2} size={13} label="常用软件" className="hidden shrink-0 flex-nowrap sm:inline-flex" />
      <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground/60 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
    </button>
  );
}

/** 抽屉里的一项交付物：图标 + 短名 + 状态 + logo，点了进下一步（带上框里的题目） */
function ItemRow({ item, href, index }: { item: HomeItem; href: string; index: number }) {
  const state = itemState(item);
  return (
    <Link
      to={href}
      className={cn("bubble-in press group flex items-center gap-3 px-3 py-2.5", TILE, TILE_OFF)}
      style={{ animationDelay: `${120 + index * 45}ms` }}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground/80">
        <DeliverableIcon name={item.icon} className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-medium">{item.short}</span>
        <span className="flex items-center gap-1.5 text-caption text-muted-foreground">
          <span aria-hidden className={cn("size-1.5 rounded-full", state.tone)} />
          {state.label}
        </span>
      </span>
      <TechLogos names={item.logos?.length ? item.logos : item.software.slice(0, 3)} max={3} size={16} />
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
    </Link>
  );
}

/** 「我的订单」：开发单和需求单放在一处（门户体检：入口页以前找不到自己的单子，人工单的叫法也有四五种） */
function OrdersSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const orders = useOrders();
  const handoffAllowed = useHandoffAllowed();
  const handoffs = useMyHandoffs(handoffAllowed);
  const dev = orders.data?.items ?? [];
  const asks = handoffs.data?.items ?? [];
  const row = "flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-foreground/[0.04]";
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="我的订单"
           description={handoffAllowed ? "开发单是自动开发的，需求单是交给专人做的" : "自动开发的开发单"}>
      <div className="space-y-6">
        <section className="space-y-1.5" aria-label="开发单">
          <h3 className="px-1 text-body-sm font-medium text-muted-foreground">开发单</h3>
          {orders.isError ? (
            <LoadError compact title="开发单没读出来" error={orders.error} onRetry={() => void orders.refetch()} retrying={orders.isFetching} />
          ) : orders.isLoading ? (
            <Skeleton className="h-14 rounded-xl" />
          ) : dev.length === 0 ? (
            <p className="px-1 text-body-sm text-muted-foreground">还没有开发单</p>
          ) : (
            <ul>
              {dev.map((order) => (
                <li key={order.id}>
                  <Link to={`/capstone/${order.id}`} className={row}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body font-medium">{order.title}</span>
                      <span className="block truncate text-caption text-muted-foreground">{order.stack_line}</span>
                    </span>
                    <Badge variant={order.ready ? "success" : "muted"} className="text-caption font-normal">{order.status_label}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        {handoffAllowed && <section className="space-y-1.5" aria-label="需求单">
          <div className="flex items-baseline justify-between px-1">
            <h3 className="text-body-sm font-medium text-muted-foreground">需求单</h3>
            {asks.length > 0 && <Link to="/capstone/handoff" className="text-caption text-muted-foreground hover:text-foreground">全部 ›</Link>}
          </div>
          {handoffs.isError ? (
            <LoadError compact title="需求单没读出来" error={handoffs.error} onRetry={() => void handoffs.refetch()} retrying={handoffs.isFetching} />
          ) : handoffs.isLoading ? (
            <Skeleton className="h-14 rounded-xl" />
          ) : asks.length === 0 ? (
            <p className="px-1 text-body-sm text-muted-foreground">还没有需求单</p>
          ) : (
            <ul>
              {asks.slice(0, 6).map((item) => (
                <li key={item.id}>
                  <Link to={handoffPage(item.id)} className={row}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body font-medium">{item.title || `${item.major} 毕设`}</span>
                      <span className="block truncate text-caption text-muted-foreground">
                        {`${item.deliverables.join("、")}${item.created_at ? ` · ${fmtBJMonthDay(item.created_at)}` : ""}`}
                      </span>
                    </span>
                    <Badge variant={BADGE_VARIANT[STATUS_TONE[item.status]]} className="text-caption font-normal">{item.status_label}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>}
      </div>
    </Sheet>
  );
}

/** 判不出时的候选 */
function ChoiceTile({ item, href, index }: { item: HomeItem; href: string; index: number }) {
  const state = itemState(item);
  return (
    <Link
      to={href}
      className={cn("bubble-in press group flex items-center gap-2.5 px-3 py-2.5", TILE, TILE_OFF)}
      style={{ animationDelay: `${index * 60}ms` }}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground/80">
        <DeliverableIcon name={item.icon} className="size-4" />
      </span>
      <span className="min-w-0 flex-1 truncate text-body font-medium">{item.short}</span>
      <span aria-hidden title={state.label} className={cn("size-1.5 shrink-0 rounded-full", state.tone)} />
      <span className="sr-only">{state.label}</span>
      <TechLogos names={item.logos?.length ? item.logos : item.software.slice(0, 2)} max={2} size={15} />
    </Link>
  );
}

export function CapstoneHomePage() {
  const navigate = useNavigate();
  const home = useCapstoneHome();
  const orders = useOrders();
  const input = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [reply, setReply] = useState<SuggestReply | null>(null);
  const [going, setGoing] = useState<HomeItem | null>(null);
  const [problem, setProblem] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const handoffAllowed = useHandoffAllowed();
  const handoffs = useMyHandoffs(handoffAllowed);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const examples = home.data?.examples ?? [];
  const [focused, setFocused] = useState(false);
  // 题目举例一次摆 4 个，多的点“换一批”
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(examples.length / EXAMPLES_PER_PAGE));
  const shownExamples = examples.slice((page % pages) * EXAMPLES_PER_PAGE, (page % pages) * EXAMPLES_PER_PAGE + EXAMPLES_PER_PAGE);

  const ask = useMutation({
    mutationFn: (text: string) => suggestByTitle(text),
    onSuccess: (data) => {
      if (data.decided && data.pick) {
        // 判得出：先亮一下判成了什么（对勾轻弹），再进下一步
        const pick = data.pick;
        setGoing(pick);
        timer.current = window.setTimeout(() => navigate(nextHref(pick, data.title, handoffAllowed)), reducedMotion() ? 0 : 650);
        return;
      }
      setReply(data);
    },
    onError: (error) => {
      if (!userCancelled(error)) setProblem((error as Error).message);
    },
    meta: { quiet: true },
  });

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const text = title.trim();
    if (text.replace(/\s/g, "").length < 2) {
      setProblem("先写下毕设题目");
      input.current?.focus();
      return;
    }
    setProblem("");
    setReply(null);
    ask.mutate(text);
  };
  const edit = (value: string) => {
    setTitle(value);
    if (reply) setReply(null);
    if (problem) setProblem("");
  };

  const categories = home.data?.categories ?? [];
  const copy = home.data?.copy;
  const autoCategories = categories.filter((category) => category.state === "dev");
  const handoffCategories = categories.filter((category) => category.state !== "dev");
  const opened = categories.find((category) => category.id === openId) ?? null;
  const orderCount = (orders.data?.items.length ?? 0) + (handoffs.data?.items.length ?? 0);
  // 点过“开放后通知我”的单，开放下单后在这里提示（站内通知）；点进去就是那一份需求确认书
  const ready = (orders.data?.items ?? []).filter((order) => order.ready);
  const busy = ask.isPending || Boolean(going);

  return (
    <div className="mx-auto w-full max-w-5xl pb-24">
      {ready.length > 0 && (
        <Link
          to={`/capstone/${ready[0].id}`}
          className="view-enter group mb-4 flex items-center gap-3 rounded-2xl border border-foreground/15 bg-card px-4 py-3 text-body-sm transition-colors hover:border-foreground/30"
        >
          <BellRing className="size-4 shrink-0 text-success" />
          <span className="min-w-0 flex-1 leading-6">
            {ready.length > 1 ? `开放下单了：存好的 ${ready.length} 份需求确认书可以确认、付款` : `开放下单了：《${ready[0].title}》可以确认、付款`}
          </span>
          <ArrowRight className="size-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" />
        </Link>
      )}

      {/* 「我的订单」：开发单 + 需求单，一处找到（有单子才摆） */}
      {orderCount > 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setOrdersOpen(true)}
            aria-haspopup="dialog"
            className="press inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-body-sm text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground"
          >
            <ReceiptText className="size-4" strokeWidth={1.75} />
            我的订单
            <span className="rounded-full bg-foreground/[0.08] px-1.5 text-caption leading-[18px] text-foreground tabular-nums">{orderCount}</span>
          </button>
        </div>
      )}
      <OrdersSheet open={ordersOpen} onOpenChange={setOrdersOpen} />

      {/* 首屏：一句大标题（页面名跟菜单一样叫「毕设开发」，一级目录是「毕业设计」） */}
      <div className="pt-2 text-center sm:pt-10">
        <div className="cap-rise" style={{ "--d": "0ms" } as Vars}>
          <IntroTitle
            pageKey="capstone"
            title="毕设开发"
            className="justify-center text-body-lg font-medium tracking-normal text-muted-foreground"
            intro={
              <>
                除了论文还要交程序、图纸、设计或作品的，从这里开始：写下题目，系统判断做成什么，也可以直接点你的门类。
                能自动开发的按需求确认书开发，先看演示视频和自测报告再下载程序包；其余按你的专业找对口的人来做，
                能自动开发的也可以交给专人。专人做的先报价、可以分期付，进度和文件都在需求单页。
              </>
            }
          />
        </div>
        {copy ? (
          <>
            <p className="cap-rise mt-1.5 text-display-sm font-semibold leading-tight tracking-tight sm:mt-2 sm:text-display-lg" style={{ "--d": "70ms" } as Vars}>
              {copy.texts.home_title}
            </p>
            {copy.texts.home_subtitle && (
              <p className="cap-rise mx-auto mt-2 max-w-xl text-body leading-6 text-muted-foreground sm:mt-3 sm:text-lead" style={{ "--d": "110ms" } as Vars}>
                {copy.texts.home_subtitle}
              </p>
            )}
          </>
        ) : home.isError ? null : (
          <div className="mt-2 flex flex-col items-center gap-2.5 sm:mt-3" aria-hidden>
            <Skeleton className="h-8 w-60 rounded-xl sm:h-12 sm:w-[26rem]" />
            <Skeleton className="h-4 w-72 max-w-full rounded-lg sm:h-5" />
          </div>
        )}
      </div>

      {/* 输入框：手机上滚动时贴在顶栏下面 */}
      <form
        onSubmit={submit}
        className="cap-rise sticky top-[64px] z-20 mx-auto mt-5 max-w-2xl sm:static sm:mt-8"
        style={{ "--d": "140ms" } as Vars}
        role="search"
        aria-label="说说你的毕设题目"
      >
        <div className="cap-ask flex items-center gap-2 p-1.5 pl-4">
          <div className="relative min-w-0 flex-1">
            <input
              ref={input}
              value={title}
              onChange={(event) => edit(event.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              maxLength={200}
              aria-label="毕设题目"
              enterKeyHint="go"
              autoComplete="off"
              disabled={Boolean(going)}
              className="h-11 w-full bg-transparent text-lead outline-none placeholder:text-transparent sm:h-12 sm:text-title"
            />
            {!title && (
              <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center overflow-hidden text-lead text-muted-foreground sm:text-title">
                <TypingHint examples={examples} still={focused} />
              </span>
            )}
          </div>
          <Button type="submit" size="icon" className="press size-10 shrink-0 rounded-full sm:size-11" loading={busy} aria-label="开始">
            <ArrowUp className="size-5" strokeWidth={2.2} />
          </Button>
          {ask.isPending && <span className="cap-scan" aria-hidden />}
        </div>
      </form>

      {/* 输入框下面：在看题目 / 判成了什么 / 判不出时的候选 / 题目举例 */}
      <div className="mx-auto mt-3 min-h-[44px] max-w-2xl" aria-live="polite">
        {problem ? (
          <p className="view-enter text-center text-body-sm text-destructive" role="alert">{problem}</p>
        ) : ask.isPending ? (
          <p className="view-enter flex items-center justify-center gap-1.5 text-body-sm text-muted-foreground">
            在看题目
            <span className="inline-flex gap-0.5" aria-hidden>
              <span className="think-dot size-1 rounded-full bg-current" />
              <span className="think-dot size-1 rounded-full bg-current" />
              <span className="think-dot size-1 rounded-full bg-current" />
            </span>
          </p>
        ) : going ? (
          <p className="view-enter flex items-center justify-center gap-2 text-body">
            <span className="check-pop flex size-5 items-center justify-center rounded-full bg-foreground text-background">
              <Check className="size-3" strokeWidth={3} />
            </span>
            <DeliverableIcon name={going.icon} className="size-4 text-foreground/70" />
            <span className="font-medium">{going.short}</span>
            <TechLogos names={going.logos?.length ? going.logos : going.software.slice(0, 3)} max={3} size={15} />
          </p>
        ) : reply ? (
          reply.candidates.length > 0 ? (
            <div className="view-enter space-y-2">
              <p className="text-center text-body-sm text-muted-foreground">像哪一种？</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {reply.candidates.map((item, index) => (
                  <ChoiceTile key={item.id} item={item} index={index} href={nextHref(item, reply.title, handoffAllowed)} />
                ))}
              </div>
              <p className="text-center">
                <Link to={handoffAllowed ? handoffHref("", [], reply.title) : "/support"} className="text-caption text-muted-foreground hover:text-foreground">
                  {handoffAllowed ? "都不是，找专人看看 ›" : "都不是，联系客服 ›"}
                </Link>
              </p>
            </div>
          ) : (
            <p className="view-enter text-center text-body-sm text-muted-foreground">
              看不出要做成什么，从下面挑一类，或者{" "}
              <Link to={handoffAllowed ? handoffHref("", [], reply.title) : "/support"} className="text-foreground underline-offset-4 hover:underline">
                {handoffAllowed ? "找专人看看 ›" : "联系客服 ›"}
              </Link>
            </p>
          )
        ) : examples.length > 0 ? (
          <div key={page} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:justify-center sm:px-0">
            {shownExamples.map((text, index) => (
              <button
                key={text}
                type="button"
                onClick={() => {
                  edit(text);
                  input.current?.focus();
                }}
                className="cap-chip cap-rise h-8 shrink-0 whitespace-nowrap rounded-full bg-card px-3 text-body-sm text-foreground/80 ring-1 ring-inset ring-border/70 hover:bg-foreground/[0.04] hover:text-foreground"
                style={{ "--d": `${page ? index * 50 : 220 + index * 50}ms` } as Vars}
              >
                {text}
              </button>
            ))}
            {pages > 1 && (
              <button
                type="button"
                onClick={() => setPage((value) => value + 1)}
                aria-label="换一批"
                title="换一批"
                className="cap-chip cap-rise group flex size-8 shrink-0 items-center justify-center rounded-full bg-card text-muted-foreground ring-1 ring-inset ring-border/70 hover:bg-foreground/[0.04] hover:text-foreground"
                style={{ "--d": `${page ? 200 : 420}ms` } as Vars}
              >
                <RefreshCw className="size-3.5 transition-transform duration-500 group-hover:rotate-180 motion-reduce:transition-none" />
              </button>
            )}
          </div>
        ) : null}
      </div>

      {/* 门类：能自动开发的摆大卡写清楚能做什么；专人对接的收成一排小标签，单独一块说明是谁来做
          （12-06 客户反馈：就一类能自动出，其余全写“专人对接”还都摆大卡，看着像虚的）。分站不开专人对接时这块不出 */}
      <section className="mt-9 space-y-3 sm:mt-12" aria-label="按门类找">
        {home.isLoading && !home.data ? (
          <div className="space-y-3">
            <Skeleton className="h-48 rounded-panel" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="h-11 rounded-xl" />)}
            </div>
          </div>
        ) : home.isError ? (
          <LoadError title="门类没读出来" error={home.error} onRetry={() => void home.refetch()} retrying={home.isFetching} />
        ) : (
          <>
            {autoCategories.length > 0 && (
              <div className="space-y-3" data-testid="capstone-auto">
                <h2 className="cap-rise text-body-sm font-medium text-muted-foreground" style={{ "--d": "140ms" } as Vars}>现在就能自动开发</h2>
                {autoCategories.map((category) => (
                  <AutoCard key={category.id} category={category} copy={copy} hrefOf={(item) => nextHref(item, title, handoffAllowed)}
                    onOpen={() => setOpenId(category.id)} />
                ))}
              </div>
            )}
            {handoffAllowed && handoffCategories.length > 0 && (
              <div className="cap-rise space-y-3 pt-6" style={{ "--d": "260ms" } as Vars} data-testid="capstone-handoff">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h2 className="inline-flex items-center gap-1.5 text-body-sm font-medium text-muted-foreground">
                    <UserRound className="size-4" strokeWidth={1.75} />
                    其他专业 · 专人一对一做
                  </h2>
                  <span className="text-caption text-muted-foreground/80">本专业硕博接单，先报价、看过再确认</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {handoffCategories.map((category) => (
                    <HandoffChip key={category.id} category={category} onOpen={() => setOpenId(category.id)} />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* 怎么走：三个图标 + 几个字，连线依次长过去（对所有专业都成立） */}
      <ol className="cap-rise mx-auto mt-8 flex max-w-xl items-center px-1" aria-label="怎么走" style={{ "--d": "620ms" } as Vars}>
        {FLOW.map((step, index) => (
          <li key={step.label} className={cn("flex items-center", index < FLOW.length - 1 && "flex-1")}>
            <span className="flex items-center gap-1.5 sm:gap-2">
              <span className="cap-step-icon flex size-7 shrink-0 items-center justify-center rounded-full bg-muted sm:size-9">
                <step.icon className="size-3.5 sm:size-[18px]" strokeWidth={1.7} />
              </span>
              <span className="whitespace-nowrap text-caption font-medium sm:text-body">{step.label}</span>
            </span>
            {index < FLOW.length - 1 && (
              <span aria-hidden className="cap-step-line">
                <span className="cap-step-fill" style={{ "--d": `${1000 + index * 420}ms` } as Vars} />
                <span className="cap-step-run" style={{ "--d": `${2000 + index * 1400}ms` } as Vars} />
              </span>
            )}
          </li>
        ))}
      </ol>

      {/* 点了门类：这一类下的具体交付物（电脑从右边、手机从底部出来） */}
      <Sheet
        open={Boolean(opened)}
        onOpenChange={(open) => !open && setOpenId(null)}
        title={opened?.name ?? ""}
        description={opened ? `${opened.items.length} 种 · ${opened.state_label}` : undefined}
      >
        {opened && (
          <div className="space-y-4">
            <div className="cap-card pointer-events-none" data-play style={{ "--cap-accent": SCENE_ACCENT[opened.scene] ?? "var(--cap-blue)" } as Vars}>
              <div className="cap-stage h-36 rounded-2xl sm:h-40">
                <MiniScene scene={opened.scene} />
              </div>
            </div>
            {/* 专人对接的一类：先说这一类由谁来做 */}
            {opened.state === "handoff" && opened.pitch && handoffAllowed && (
              <p className="bubble-in flex gap-2 text-body-sm leading-6 text-foreground/85" style={{ animationDelay: "80ms" }}>
                <UserRound className="mt-1 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
                <span>{opened.pitch}</span>
              </p>
            )}
            <div className="space-y-2">
              {opened.items.map((item, index) => (
                <ItemRow key={item.id} item={item} index={index} href={nextHref(item, title, handoffAllowed)} />
              ))}
            </div>
            {copy && <DrawerPitch category={opened} copy={copy} title={title} />}
          </div>
        )}
      </Sheet>
    </div>
  );
}
