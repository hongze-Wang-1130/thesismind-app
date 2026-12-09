import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bell, BellRing, Check, ChevronDown, FileLock2, PenLine, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MoreMenu } from "@/components/ui/more-menu";
import { CheckDot, choiceClass } from "@/components/ui/choice";
import { Collapse } from "@/components/ui/collapse";
import { LoadError } from "@/components/ui/load-error";
import { LongWait } from "@/components/ui/long-wait";
import { LeaveHint } from "@/components/ui/action-feedback";
import { Skeleton } from "@/components/ui/skeleton";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { type CapstoneOrder, type Spec, patchOrder, resubmitOrder, useOrder, yuan } from "@/features/capstone/capstoneApi";
import { HandoffEntry } from "@/features/capstone/HandoffEntry";
import { DevProgress } from "@/features/capstone/Progress";
import { SpecEditor } from "@/features/capstone/SpecEditor";
import { DEV_STEPS, Steps } from "@/features/capstone/ui";
import { TopupAction } from "@/features/wallet/TopupAction";
import { useTopupPath, useWalletBalance } from "@/features/wallet/walletApi";
import { ApiError, api, userCancelled } from "@/lib/api";
import { BUSY } from "@/lib/busyCopy";
import { cn } from "@/lib/utils";
import { SpecSkeleton } from "@/pages/capstone/CapstoneNewPage";

/** 一份毕设开发单（/capstone/:id）：
 *
 *  需求确认书（角色 / 功能 / 页面 / 数据表逐项可改，停手一会儿自动保存、重新报价，价格条上的数跟着变；E-R 图预览；
 *  “系统反馈”卡片）→ 报价（一个总价，明细收在「明细」里，吸底的价格条）→ 付款确认 → 进度（阶段条，每一步亮起时浮现产物卡）
 *  → 交付（演示视频、截图、自测报告，确认后下载程序包 / 答辩材料包）。
 *  开发排期没开放时：价格条上没有付款按钮，换成“存好需求确认书、开放后通知我”。
 *  页头右边一颗“找专人做”（用户 10-21：自动开发的单子也可能想找人做）：题目、交付物、专业和需求确认书的摘要一起带进需求单。 */

/** 带进需求单的那段话：从哪一单来、技术栈、需求确认书的摘要（没解读出来就用客户写的描述） */
function carryNote(order: CapstoneOrder): string {
  const spec = order.spec;
  const parts = [
    `从开发单 ${order.id} 转来`,
    order.stack_line ? `技术栈：${order.stack_line}` : "",
    spec?.system_name ? `系统：${spec.system_name}` : "",
    spec?.summary || order.description,
    spec?.roles?.length ? `角色：${spec.roles.map((role) => role.name).join("、")}` : "",
  ];
  return parts.filter(Boolean).join("；");
}

/** 在 DEV_STEPS（写需求 · 确认需求书 · 下单开发 · 看演示 · 拿程序包）里走到哪一步：建了单就到“确认需求书”，交付了全亮 */
function stepOf(order: CapstoneOrder): number {
  if (order.status === "delivered") return DEV_STEPS.length;
  if (order.status === "demo_ready") return 3;
  if (order.status === "developing" || order.status === "failed" || order.status === "cancelled") return 2;
  return 1;
}

function PageSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-4 w-1/3" />
      <SpecSkeleton />
    </div>
  );
}

/** 页头「⋯」：改题目（还没下单时）、删除这一单（没在开发中）。后端早就支持（PATCH title、DELETE 只是隐藏），以前页面上没有入口：
 *  题目写错只能另建一单，错的草稿一直挂在列表里（2026-10-29 体检 B3） */
function OrderMenu({ order, editable }: { order: CapstoneOrder; editable: boolean }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [renaming, setRenaming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [title, setTitle] = useState(order.title);
  const [problem, setProblem] = useState("");
  const rename = useMutation({
    mutationFn: () => patchOrder(order.id, { title: title.trim() }),
    onSuccess: (next) => {
      client.setQueryData(["capstone", "order", order.id], next);
      client.invalidateQueries({ queryKey: ["capstone", "orders"] });
      setRenaming(false);
      toast.success("题目已改好");
    },
    onError: (error) => { if (!userCancelled(error)) setProblem((error as Error).message); },
    meta: { quiet: true },
  });
  const remove = useMutation({
    mutationFn: () => api.del(`/capstone/orders/${encodeURIComponent(order.id)}`),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["capstone"] });
      toast.success("这一单已删除");
      navigate("/capstone", { replace: true });
    },
    onError: (error) => { if (!userCancelled(error)) setProblem((error as Error).message); },
    meta: { quiet: true },
  });
  const deletable = !["developing", "demo_ready"].includes(order.status);
  if (!editable && !deletable) return null;
  return (
    <>
      <MoreMenu
        label="这一单的更多操作"
        items={[
          editable && { key: "rename", label: "改题目", icon: PenLine, onSelect: () => { setTitle(order.title); setProblem(""); setRenaming(true); } },
          deletable && { key: "delete", label: "删除这一单", icon: Trash2, destructive: true, onSelect: () => { setProblem(""); setRemoving(true); } },
        ]}
      />
      <Dialog open={renaming} onOpenChange={setRenaming} title="改题目" description="需求确认书、报价都不动，只换题目">
        <div className="space-y-4">
          <Input value={title} maxLength={120} onChange={(event) => { setTitle(event.target.value); setProblem(""); }}
            onKeyDown={(event) => { if (event.key === "Enter" && title.trim()) rename.mutate(); }} />
          {problem && <p className="text-body-sm text-destructive" role="alert">{problem}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRenaming(false)}>取消</Button>
            <Button loading={rename.isPending} disabled={!title.trim() || title.trim() === order.title} onClick={() => rename.mutate()}>保存</Button>
          </div>
        </div>
      </Dialog>
      <Dialog open={removing} onOpenChange={setRemoving} title="删除这一单？" description="它会从你的列表里消失；付过的钱、交付的文件都还在，有问题可以找客服。">
        <div className="space-y-4">
          {problem && <p className="text-body-sm text-destructive" role="alert">{problem}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRemoving(false)}>先留着</Button>
            <Button variant="destructive" loading={remove.isPending} onClick={() => remove.mutate()}>确认删除</Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

/** 没做成 / 已取消的单下面那一排动作（2026-10-29 体检 B2）：按原需求重新提交——复制出一张新单（新单号；这一单和它的退款原样留着），
 *  跳过去核对需求确认书、按现在的价格下单；已经重新提交过的给“去看新的一单”。 */
function EndedActions({ order }: { order: CapstoneOrder }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [problem, setProblem] = useState("");
  const resubmit = useMutation({
    mutationFn: () => resubmitOrder(order.id),
    onSuccess: (next) => {
      client.setQueryData(["capstone", "order", next.id], next);
      client.invalidateQueries({ queryKey: ["capstone", "orders"] });
      client.invalidateQueries({ queryKey: ["capstone", "order", order.id] });
      toast.success("已按原需求新建一单", "核对一遍需求确认书，确认后照常下单。");
      navigate(`/capstone/${encodeURIComponent(next.id)}`);
    },
    onError: (error) => { if (!userCancelled(error)) setProblem((error as Error).message); },
    meta: { quiet: true },
  });
  if (order.resubmitted_as) {
    return (
      <Link to={`/capstone/${encodeURIComponent(order.resubmitted_as)}`} className="inline-flex text-body-sm font-medium underline underline-offset-4">
        已按原需求重新提交 · 去看新的一单 ›
      </Link>
    );
  }
  if (!order.can_resubmit) return null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button className="press h-10 rounded-full px-5" loading={resubmit.isPending} onClick={() => { setProblem(""); resubmit.mutate(); }}>
        <RotateCcw className="size-4" />
        按原需求重新提交
      </Button>
      <span className="text-caption text-muted-foreground">需求确认书照原来的带过去，下单前还能改</span>
      {problem && <p className="w-full text-body-sm text-destructive" role="alert">{problem}</p>}
    </div>
  );
}

/** 换了一单（按原需求重新提交后跳到新单）整页从头来：草稿、版本号这些都是跟着一单走的 */
export function CapstoneOrderPage() {
  const { orderId = "" } = useParams();
  return <OrderPage key={orderId} orderId={orderId} />;
}

function OrderPage({ orderId }: { orderId: string }) {
  const client = useQueryClient();
  const order = useOrder(orderId);
  const data = order.data;
  const [draft, setDraft] = useState<Spec | null>(null);
  const [base, setBase] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [problem, setProblem] = useState("");
  const [showDetail, setShowDetail] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const timer = useRef<number | null>(null);
  const balance = useWalletBalance(confirmOpen);
  const topup = useTopupPath(confirmOpen);

  // 自动保存用的几样放在 ref 里：定时器触发时读最新的草稿和版本号；上一次还在存时等它存完再存（不拿旧版本号去撞 409）
  const baseRef = useRef(0);
  const draftRef = useRef<Spec | null>(null);
  const saving = useRef(false);
  const editSeq = useRef(0);
  const adopt = (spec: Spec | null, version: number) => {
    draftRef.current = spec;
    baseRef.current = version;
    setDraft(spec);
    setBase(version);
  };

  // 服务端的版本比手上的新（解读出来了、别处改过）：换成服务端的
  useEffect(() => {
    // 空对象不算有确认书（老后端解读失败时回 spec {}，当成有内容交给编辑器会整页出错，2026-10-29 体检 B1）
    if (!data?.spec || !Array.isArray((data.spec as Partial<Spec>).pages)) return;
    if (data.spec_version > baseRef.current || draftRef.current === null) adopt(data.spec, data.spec_version);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只认服务端版本号变化
  }, [data?.spec_version, data?.spec]);

  const put = (next: CapstoneOrder) => client.setQueryData(["capstone", "order", orderId], next);

  const save = useMutation({
    mutationFn: (payload: { spec: Spec; version: number; seq: number }) =>
      patchOrder(orderId, { spec: payload.spec, spec_version: payload.version }),
    onMutate: () => setSaveState("saving"),
    onSuccess: (next, sent) => {
      saving.current = false;
      baseRef.current = next.spec_version;
      setBase(next.spec_version);
      // 存的这一版之后没再改：换成服务端整理过的（新出现的系统反馈也显示出来）；又改过的留着手上的，下一次接着存
      if (sent.seq === editSeq.current && next.spec) adopt(next.spec, next.spec_version);
      put(next);
      setSaveState("saved");
      setProblem("");
    },
    onError: (error) => {
      saving.current = false;
      setSaveState("error");
      const detail = (error instanceof ApiError ? error.detail : null) as { code?: string } | null;
      if (detail?.code === "spec_version_conflict") {
        adopt(null, 0);
        void order.refetch();
        setProblem("需求确认书刚刚在别处改过，已经换成最新的一版。");
        return;
      }
      setProblem((error as Error).message);
    },
    meta: { quiet: true },
  });

  const fire = () => {
    if (saving.current) {
      timer.current = window.setTimeout(fire, 300);
      return;
    }
    timer.current = null;
    if (!draftRef.current) return;
    saving.current = true;
    save.mutate({ spec: draftRef.current, version: baseRef.current, seq: editSeq.current });
  };
  const onChange = (next: Spec) => {
    editSeq.current += 1;
    draftRef.current = next;
    setDraft(next);
    setSaveState("idle");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(fire, 700);
  };
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  const addons = useMutation({
    mutationFn: (next: string[]) => patchOrder(orderId, { addons: next }),
    onSuccess: put,
    onError: (error) => setProblem((error as Error).message),
    meta: { quiet: true },
  });
  // 存着现在选不了的技术栈（引擎做不了）：一键换成 stack_line 那一套（服务端已经按能做的补好了），再下单
  const restack = useMutation({
    mutationFn: () => patchOrder(orderId, { stack: data?.stack }),
    onSuccess: (next) => { put(next); setProblem(""); },
    onError: (error) => { if (!userCancelled(error)) setProblem((error as Error).message); },
    meta: { quiet: true },
  });
  const reinterpret = useMutation({
    mutationFn: () => api.post<CapstoneOrder>(`/capstone/orders/${orderId}/interpret`),
    onSuccess: (next) => { adopt(null, 0); put(next); },
    meta: { quiet: true },
  });
  const notify = useMutation({
    mutationFn: () => api.post<CapstoneOrder>(`/capstone/orders/${orderId}/notify`),
    onSuccess: (next) => { put(next); toast.success("需求确认书已存好", "开放下单后第一时间通知你。"); },
  });
  const checkout = useMutation({
    mutationFn: (expected: string) => api.post<CapstoneOrder>(`/capstone/orders/${orderId}/checkout`, { expected_price_yuan: expected, spec_version: base }),
    onSuccess: (next) => {
      put(next);
      setConfirmOpen(false);
      client.invalidateQueries({ queryKey: ["wallet"] });
      toast.success("已下单，开始开发", "每完成一步，这一页会亮起来；做好了会提醒你看演示。");
    },
    onError: (error) => {
      if (userCancelled(error)) return;
      const detail = (error instanceof ApiError ? error.detail : null) as { code?: string; can_resubmit?: boolean } | null;
      if (detail?.code === "price_changed" || detail?.code === "spec_version_conflict" || detail?.can_resubmit) void order.refetch();
      setProblem((error as Error).message);
    },
    meta: { quiet: true },
  });
  const confirmDemo = useMutation({
    mutationFn: () => api.post<CapstoneOrder>(`/capstone/orders/${orderId}/confirm-demo`),
    onSuccess: (next) => { put(next); toast.success("已确认交付", "程序包和答辩材料包可以下载了。"); },
  });

  if (order.isLoading) return <div className="mx-auto max-w-4xl space-y-6"><BackLink /><PageSkeleton /></div>;
  if (order.isError || !data) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <BackLink />
        <LoadError error={order.error} onRetry={() => void order.refetch()} />
      </div>
    );
  }

  const editing = !data.locked && (data.status === "draft" || data.status === "waitlist");
  const interpreting = data.interpret.status === "running";
  const quote = data.quote;
  const chosen = new Set(data.addons);
  const toggleAddon = (key: string) => {
    const next = chosen.has(key) ? data.addons.filter((item) => item !== key) : [...data.addons, key];
    addons.mutate(next);
  };
  const pendingSave = saveState === "saving" || Boolean(timer.current && saveState === "idle" && draft !== data.spec);
  const enough = balance.data !== undefined && quote ? Number(balance.data) >= Number(quote.total_yuan) : true;

  return (
    <div className={cn("mx-auto w-full max-w-4xl space-y-6", editing && "pb-32")}>
      <BackLink title={data.title} />
      <header className="view-enter space-y-4">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-caption text-muted-foreground">开发单 · {data.status_label}</p>
            <h1 className="mt-1 text-xl font-semibold leading-snug tracking-tight sm:text-2xl">{data.title}</h1>
            <p className="mt-1.5 text-body-sm text-muted-foreground">
              {[data.deliverables.map((item) => item.name).join("、"), data.stack_line].filter(Boolean).join(" · ")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data.locked && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-caption text-muted-foreground" title={data.locked_hash}>
                <FileLock2 className="size-3.5" />
                需求已定稿 · {data.locked_hash.slice(0, 8)}
              </span>
            )}
            <HandoffEntry
              ids={data.deliverables.length ? data.deliverables.map((item) => item.id) : [data.stack.form].filter(Boolean)}
              title={data.title}
              major={data.major}
              note={carryNote(data)}
            />
            <OrderMenu order={data} editable={editing} />
          </div>
        </div>
        <Steps labels={DEV_STEPS} current={stepOf(data)} />
      </header>

      {/* 开放后通知过、现在可以下单：站内这一条提示（和毕业设计页、个人中心的提示是同一件事） */}
      {data.notice && !interpreting && (
        <div className="view-enter flex items-start gap-3 rounded-2xl border border-foreground/15 bg-foreground/[0.03] px-4 py-3 text-body-sm leading-6" role="status">
          <BellRing className="mt-1 size-4 shrink-0" />
          <span className="min-w-0 flex-1">{data.notice}</span>
        </div>
      )}

      {/* 退回需求确认的单（上一次没做成、钱已退回）；按别的单的原需求重新提交来的：说一句，指回原单 */}
      {editing && !interpreting && (data.retry_notice || data.resubmitted_from) && (
        <div className="view-enter flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-muted/60 px-4 py-3 text-body-sm leading-6" role="status">
          <RotateCcw className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            {data.retry_notice || "按原来的需求重新提交的一单：核对一遍需求确认书，确认后按现在的价格下单。"}
          </span>
          {data.resubmitted_from && (
            <Link to={`/capstone/${encodeURIComponent(data.resubmitted_from)}`} className="text-muted-foreground underline underline-offset-4 hover:text-foreground">
              看原来那一单
            </Link>
          )}
        </div>
      )}

      {interpreting ? (
        // 长等待（components/ui/long-wait）：一句在做什么 + 需求确认书形状的骨架；真等了很久才淡淡说一句“比平时久”
        <section className="rounded-2xl border border-border/70 bg-card p-5 sm:p-6">
          <LongWait title="正在解读需求，整理角色、功能、页面和数据表" art="form" variant="bare" />
          {/* 解读在服务器上跑（页面轮询结果）：关掉页面也照样在做（审计 P1-8） */}
          <LeaveHint where="这一单的页面" className="mt-3" />
        </section>
      ) : editing ? (
        <>
          {(data.stack_unsupported?.length ?? 0) > 0 && (
            <div className="view-enter flex flex-wrap items-center gap-3 rounded-2xl bg-warning/10 px-4 py-3 text-body-sm" role="status">
              <span className="min-w-0 flex-1">{`${data.stack_unsupported?.join("、")} 即将开放：换成「${data.stack_line}」就能下单`}</span>
              <TextButton onClick={() => restack.mutate()} loading={restack.isPending}>换成这一套</TextButton>
            </div>
          )}
          {(data.addons_unsupported?.length ?? 0) > 0 && (
            <div className="view-enter flex flex-wrap items-center gap-3 rounded-2xl bg-warning/10 px-4 py-3 text-body-sm" role="status">
              <span className="min-w-0 flex-1">{`「${data.addons_unsupported?.join("」「")}」即将开放：去掉才能下单`}</span>
              <TextButton
                loading={addons.isPending}
                onClick={() => {
                  const blocked = new Set(data.addon_offers.filter((offer) => offer.live === false).map((offer) => offer.key));
                  addons.mutate(data.addons.filter((key) => !blocked.has(key)));
                }}
              >
                去掉
              </TextButton>
            </div>
          )}
          {data.interpret.status === "failed" && (
            <div className="view-enter flex flex-wrap items-center gap-3 rounded-2xl bg-muted/60 px-4 py-3 text-body-sm">
              <span className="min-w-0 flex-1">{data.interpret.error || "没解读出来"}：可以再试一次，或者直接在下面自己填。</span>
              <TextButton onClick={() => reinterpret.mutate()} loading={reinterpret.isPending}>
                <RotateCcw />
                重新解读
              </TextButton>
            </div>
          )}
          <section className="view-enter rounded-2xl border border-border/70 bg-card p-5 sm:p-6" aria-label="需求确认书">
            <div className="mb-5 flex items-center gap-2">
              <h2 className="text-title font-semibold">需求确认书</h2>
              <span key={saveState} className="view-enter ml-auto text-caption text-muted-foreground" aria-live="polite">
                {saveState === "saving" ? BUSY.saving : saveState === "saved" ? "已保存" : saveState === "error" ? "没保存上" : ""}
              </span>
            </div>
            {draft && <SpecEditor spec={draft} onChange={onChange} pageKinds={data.page_kinds} />}
          </section>

          {data.addon_offers.length > 0 && (
            <section className="view-enter space-y-2.5" aria-label="加项">
              <h2 className="text-body-lg font-semibold">加项</h2>
              <div className="grid gap-2 sm:grid-cols-2">
                {data.addon_offers.map((offer) => {
                  const on = chosen.has(offer.key);
                  // 开发引擎现在做不了的加项：“即将开放”、选不了（已经勾上的老单可以取消）
                  const soon = offer.live === false;
                  return (
                    // 全站一套选中态（components/ui/choice）：一抹浅灰 + 小圆勾，不是 2px 黑框（门户体检）
                    <button key={offer.key} type="button" onClick={() => toggleAddon(offer.key)} aria-pressed={on}
                      disabled={addons.isPending || (soon && !on)} aria-disabled={soon && !on ? true : undefined}
                      className={choiceClass({ active: on, disabled: soon && !on, className: "press flex items-start gap-3 rounded-xl px-4 py-3" })}>
                      <CheckDot on={on} className="mt-0.5" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-body font-medium">
                            {offer.name}
                            {soon && <span className="rounded-full bg-muted px-1.5 text-2xs font-normal leading-[18px] text-muted-foreground">即将开放</span>}
                          </span>
                          <span className="shrink-0 text-body-sm tabular-nums text-muted-foreground" data-no-convert>
                            {offer.kind === "percent" ? `+${offer.percent}%` : `+${yuan(offer.price_yuan)}`}
                          </span>
                        </span>
                        {offer.description && <span className="mt-0.5 block text-caption leading-5 text-muted-foreground">{offer.description}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </>
      ) : (
        <>
          <DevProgress order={data} onConfirm={() => confirmDemo.mutate()} confirming={confirmDemo.isPending}
            endedAction={<EndedActions order={data} />} />
          {data.spec && (
            <details className="group rounded-2xl border border-border/70 bg-card p-5 sm:p-6">
              <summary className="flex cursor-pointer list-none items-center gap-2 text-body-lg font-semibold">
                需求确认书（已定稿，验收以它为准）
                <ChevronDown className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <div className="pt-5"><SpecEditor spec={data.spec} readOnly pageKinds={data.page_kinds} /></div>
            </details>
          )}
        </>
      )}

      {problem && <p className="view-enter text-sm text-destructive" role="alert">{problem}</p>}

      {/* 吸底的价格条：一个总价，明细收起；开放了是“确认需求并下单”，没开放是“存好、开放后通知我” */}
      {editing && !interpreting && quote && (
        <div className="sticky bottom-3 z-10">
          <div className="glass-menu rounded-2xl px-4 py-3 sm:px-5">
            <Collapse open={showDetail}>
              <ul className="divide-y divide-border/60 pb-3 pt-1">
                {quote.lines.map((line) => (
                  <li key={line.key} className="flex items-baseline justify-between gap-4 py-2 first:pt-0">
                    <span className="min-w-0">
                      <span className="block text-body">{line.name}</span>
                      {line.note && <span className="block text-caption leading-5 text-muted-foreground">{line.note}</span>}
                    </span>
                    <span className="shrink-0 text-body tabular-nums" data-no-convert>{yuan(line.amount_yuan)}</span>
                  </li>
                ))}
              </ul>
            </Collapse>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="min-w-0">
                <p className="text-caption text-muted-foreground">
                  {`${quote.tier.name}档 · ${quote.metrics.functions} 个功能 · ${quote.metrics.pages} 个页面`}
                </p>
                <p key={quote.total_yuan} className={cn("view-enter text-2xl font-semibold tabular-nums leading-tight", pendingSave && "opacity-60")} data-no-convert>
                  {yuan(quote.total_yuan)}
                </p>
              </div>
              <TextButton tone="muted" onClick={() => setShowDetail((open) => !open)} aria-expanded={showDetail}>
                明细
                <ChevronDown className={cn("transition-transform duration-300", showDetail && "rotate-180")} />
              </TextButton>
              <div className="ml-auto flex items-center gap-2">
                {data.open ? (
                  <Button className="press h-11 rounded-full px-6 text-body-lg" disabled={pendingSave} onClick={() => { setProblem(""); setConfirmOpen(true); }}>
                    确认需求，去付款
                  </Button>
                ) : data.waitlist ? (
                  <span className="inline-flex h-11 items-center gap-1.5 rounded-full bg-muted px-4 text-body-sm text-muted-foreground">
                    <Check className="size-4" />
                    已存好，开放后通知你
                  </span>
                ) : (
                  <Button className="press h-11 rounded-full px-5 text-body" loading={notify.isPending} onClick={() => notify.mutate()}>
                    <Bell className="size-4" />
                    存好需求确认书，开放后通知我
                  </Button>
                )}
              </div>
            </div>
            {!data.open && <p className="mt-2 text-caption leading-5 text-muted-foreground">{data.closed_message}</p>}
          </div>
        </div>
      )}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen} title="确认下单" description={data.title}>
        {quote && (
          <div className="space-y-5">
            <ul className="grid grid-cols-4 gap-2 text-center">
              {[["角色", quote.metrics.roles], ["功能", quote.metrics.functions], ["页面", quote.metrics.pages], ["数据表", quote.metrics.tables]].map(([label, value]) => (
                <li key={String(label)} className="rounded-xl bg-muted/50 px-2 py-2.5">
                  <span className="block text-lg font-semibold tabular-nums">{value}</span>
                  <span className="block text-2xs text-muted-foreground">{label}</span>
                </li>
              ))}
            </ul>
            <div className="flex items-baseline justify-between rounded-xl bg-secondary/60 px-4 py-3">
              <span className="text-sm text-muted-foreground">毕设开发</span>
              <span className="text-2xl font-semibold tabular-nums" data-no-convert>{yuan(quote.total_yuan)}</span>
            </div>
            <p className="text-body-sm leading-6 text-muted-foreground">
              下单后需求确认书定稿，不能再改。
            </p>
            {balance.data !== undefined && (
              <p className="text-sm text-muted-foreground" data-no-convert>{`现在余额 ¥${balance.data}`}</p>
            )}
            {!enough && (
              <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning-foreground dark:text-warning" data-no-convert>
                余额不够。
                <TopupAction href={topup.href} label={topup.label} className="ml-1" onLeave={() => setConfirmOpen(false)} />
              </p>
            )}
            {problem && <p className="text-sm text-destructive" role="alert">{problem}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmOpen(false)}>先不了</Button>
              <Button loading={checkout.isPending} disabled={!enough} onClick={() => checkout.mutate(quote.total_yuan)}>
                {`确认支付 ${yuan(quote.total_yuan)}`}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
