import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, MessageSquare } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { api } from "@/lib/api";
import { useEmbed } from "@/lib/embed";
import { PARTNER_MODE } from "@/lib/embedMode";
import { useSession } from "@/lib/session";
import { fmtBJMonthDayTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { BackLink } from "@/components/BackLink";
import { SupportContact } from "@/components/SupportContact";
import { type ContactLineId, isContactLine, useContactLines } from "@/features/support/contacts";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadError } from "@/components/ui/load-error";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { Textarea } from "@/components/ui/textarea";
import { usePublicQuote, wordsLabel, yuanShort } from "@/features/billing/billingApi";

/** 客服（/support）：不登录也看得到（2026-10-03，C 端评审 P1-3）。
 *
 *  以前这一页要先登录、登录后只有一张工单表：想先问“能不能按我们学校的格式”“多少钱”的人被挡在门外，也找不到微信。
 *  现在最上面是联系方式（和页脚同一份：brand.tsx 的 FOOTER_CONTACTS，经 SupportContact）和常见问题；
 *  给客服留言（就是原来的工单，记录一直留着，也是售后和退款的依据）要登录，没登录的给登录 / 免费注册。
 *  托管分站、白标嵌入：客服是这家代理——联系方式是代理自己的，没有平台的留言，常见问题里不写平台的价格。
 *
 *  点开一条留言是 /support?ticket=<编号>（2026-10-06）：以前是页面里换了一块，浏览器后退直接离开了客服页，刷新也回到列表；
 *  现在后退、左上角的「返回」都回到我的留言，刷新还停在这一条。 */

type Message = {
  id: string;
  author_role: "user" | "admin";
  body: string;
  created_at: string | null;
};
type Ticket = {
  id: string;
  subject: string;
  category: string;
  status: "open" | "answered" | "closed";
  project_id: string;
  job_id: string;
  last_author: string;
  created_at: string | null;
  last_message_at: string | null;
  messages?: Message[];
};
type Category = { id: string; name: string };

const STATUS: Record<
  Ticket["status"],
  { label: string; variant: "secondary" | "success" | "muted" }
> = {
  open: { label: "等待客服", variant: "secondary" },
  answered: { label: "客服已回复", variant: "success" },
  closed: { label: "已结束", variant: "muted" },
};

/** 北京时间（不随浏览器时区） */
function when(value: string | null) {
  return fmtBJMonthDayTime(value);
}

// ── 常见问题 ─────────────────────────────────────────────────────────────────

type Faq = { q: string; a: string };

/** 生成的文件保存几天（公开能力接口，后台设置为准）；读不到就不写数字 */
function useRetentionDays(): number | null {
  const capabilities = useQuery({
    queryKey: ["capabilities"],
    queryFn: () => api.get<{ artifact_retention_days?: number }>("/capabilities"),
    staleTime: 10 * 60 * 1000,
  });
  const days = Number(capabilities.data?.artifact_retention_days);
  return Number.isFinite(days) && days > 0 ? days : null;
}

/** 常见问题（评审第六节的八条，按现在真实的规则写）：价格读报价接口、保存天数读能力接口，不写死。
 *  “导师意见修改不另收费”核过：修改轮次不走任何收费项（backend/price_items.py）。 */
function useFaqs(): Faq[] {
  const { signedIn } = useSession();
  const { name } = useEmbed();
  // 代理的站点没登录时不报价：匿名报的是平台价，不是这家代理的价
  const quote = usePublicQuote(10000, !PARTNER_MODE || signedIn);
  const days = useRetentionDays();
  const price = quote.data ? `${wordsLabel(quote.data.word_count)}约 ¥${yuanShort(quote.data.price_yuan)}` : "";
  const who = PARTNER_MODE ? name || "客服" : "客服";
  return [
    {
      q: "多少钱？",
      a: price
        ? `全文按字数计价，${price}，下单前确认页会写清楚价格和明细；导师意见修改不另收费；没生成成功自动退款。`
        : "全文按字数计价，下单前确认页会写清楚价格和明细；导师意见修改不另收费；没生成成功自动退款。",
    },
    { q: "生成时要一直开着页面吗？", a: "不用。生成在服务器上进行，可以关掉页面，做好了会提醒你，回来下载就行。" },
    { q: "参考文献是真的吗？", a: "每一条都查得到出处，查不到的不会写进去；交稿前也建议你自己再核一遍。" },
    { q: "能按我们学校的格式吗？", a: "能。选学校模板，或者上传学校给的格式文件；封面和声明页原样保留。" },
    { q: "查重、检测能过吗？", a: "我们不承诺任何查重、检测或评审结果。生成的内容只是写作参考，交稿前请用学校指定的系统自查，并遵守学校的规定。" },
    {
      q: "导师提了意见怎么办？",
      a: "把意见打字、截图或者带批注的 Word 发上来，整理成修改清单，你确认后改出新的一版，旧版一直留着。导师意见修改不另收费。",
    },
    {
      q: "我的资料安全吗？",
      a: days
        ? `你上传的资料只用来为你生成内容，不公开、不出售；生成的文件保存 ${days} 天，到期清理，记得及时下载。`
        : "你上传的资料只用来为你生成内容，不公开、不出售；生成的文件保存一段时间后清理，记得及时下载。",
    },
    {
      q: "怎么付款？",
      a: PARTNER_MODE
        ? `用余额支付。怎么充值、遇到付款问题，请按上面的方式联系${who}。`
        : "用余额支付。余额只能在线充值（微信支付、支付宝），付完自动到账；在线支付开通前暂时还不能充值，有问题请联系客服。",
    },
  ];
}

function FaqList() {
  const faqs = useFaqs();
  return (
    <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border bg-card">
      {faqs.map((item) => (
        <li key={item.q}>
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-body-lg font-medium outline-none transition-colors hover:bg-accent/30 focus-visible:bg-accent/40 [&::-webkit-details-marker]:hidden">
              {item.q}
              <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" />
            </summary>
            <p className="px-5 pb-4 text-sm leading-6 text-muted-foreground">{item.a}</p>
          </details>
        </li>
      ))}
    </ul>
  );
}

// ── 给客服留言（要登录） ─────────────────────────────────────────────────────

function Thread({ ticketId }: { ticketId: string }) {
  const client = useQueryClient();
  const [body, setBody] = useState("");
  // 从列表点进来的：先拿列表里那一份摆出来，详情（来回的消息）回来再换上
  const listed = client.getQueryData<{ tickets: Ticket[] }>(["tickets"])?.tickets.find((item) => item.id === ticketId);

  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ["ticket", ticketId],
    queryFn: () => api.get<Ticket>(`/support/tickets/${encodeURIComponent(ticketId)}`),
    placeholderData: listed,
    // 客服回复不会推送到浏览器，隔一会儿看一眼。页面切走时 react-query 自己会停。
    refetchInterval: 30000,
  });

  const reply = useMutation({
    mutationFn: () => api.post<Ticket>(`/support/tickets/${encodeURIComponent(ticketId)}/messages`, { body }),
    onSuccess: (updated) => {
      setBody("");
      client.setQueryData(["ticket", ticketId], updated);
      client.invalidateQueries({ queryKey: ["tickets"] });
    },
  });

  const close = useMutation({
    mutationFn: () => api.post<Ticket>(`/support/tickets/${encodeURIComponent(ticketId)}/close`),
    onSuccess: (updated) => {
      client.setQueryData(["ticket", ticketId], updated);
      client.invalidateQueries({ queryKey: ["tickets"] });
    },
  });

  // 左上角全站同一个「返回」：从我的留言点进来的退回列表，直接打开的（刷新、通知里的链接）也回客服页的我的留言
  const back = <BackLink title={data?.subject || "留言详情"} parentLabel="我的留言" />;
  if (!data) {
    return (
      <div className="space-y-4">
        {back}
        {error ? (
          <LoadError title="留言加载失败" error={error} retrying={isFetching} onRetry={() => void refetch()} />
        ) : (
          <Skeleton className="h-40" />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {back}

      <Card className="gap-4">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            {data.subject}
            <Badge variant={STATUS[data.status].variant}>{STATUS[data.status].label}</Badge>
          </CardTitle>
          <CardDescription>
            {`${when(data.created_at)} 提交`}
            {data.project_id ? " · 已关联你的论文" : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {(data.messages ?? []).map((message) => (
            <div
              key={message.id}
              className={cn(
                "rounded-lg border px-3 py-2 text-sm",
                message.author_role === "admin" ? "bg-secondary" : "bg-card",
              )}
            >
              <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                <span>{message.author_role === "admin" ? "客服" : "我"}</span>
                <span>{when(message.created_at)}</span>
              </div>
              <p className="whitespace-pre-wrap">{message.body}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="gap-3 py-5">
        <CardContent className="space-y-3">
          <Label htmlFor="reply">补充说明</Label>
          <Textarea
            id="reply"
            rows={4}
            value={body}
            placeholder={
              data.status === "closed"
                ? "这条留言已结束，再发一条会重新打开它。"
                : "还有什么要补充的？"
            }
            onChange={(event) => setBody(event.target.value)}
          />
          {reply.isError && (
            <p className="text-sm text-destructive">{(reply.error as Error).message}</p>
          )}
          <div className="flex gap-2">
            <Button
              size="sm"
              loading={reply.isPending}
              disabled={!body.trim()}
              onClick={() => reply.mutate()}
            >
              发送
            </Button>
            {data.status !== "closed" && (
              <Button
                size="sm"
                variant="outline"
                loading={close.isPending}
                onClick={() => close.mutate()}
              >
                问题已解决
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/** 留言区（登录后）：我的留言 + 给客服留言。onOpen：点开一条留言，整页换成那一条。
 *  creating：写留言的那张表开没开——页面标题行右边的「给客服留言」（SupportPage）也能打开它，所以状态放在页面上 */
function TicketDesk({ onOpen, creating, setCreating }: {
  onOpen: (ticket: Ticket) => void;
  creating: boolean;
  setCreating: (next: boolean | ((current: boolean) => boolean)) => void;
}) {
  const client = useQueryClient();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("generation");

  const tickets = useQuery({
    queryKey: ["tickets"],
    queryFn: () => api.get<{ tickets: Ticket[] }>("/support/tickets"),
  });
  const categories = useQuery({
    queryKey: ["support-categories"],
    queryFn: () => api.get<{ categories: Category[] }>("/support/categories"),
    staleTime: Infinity,
  });

  const create = useMutation({
    mutationFn: () => api.post<Ticket>("/support/tickets", { subject, body, category }),
    onSuccess: (ticket) => {
      setSubject("");
      setBody("");
      setCreating(false);
      client.invalidateQueries({ queryKey: ["tickets"] });
      onOpen(ticket);
      toast.success("留言已提交", "回复后会显示在这里。");
    },
  });

  const rows = tickets.data?.tickets ?? [];

  return (
    <section id="support-desk-section" className="scroll-mt-20 space-y-4" aria-labelledby="support-desk">
      {/* 放不下就整个按钮换到下一行，不把说明挤成两行（10-16 折行体检：手机上“……都留在 / 这里。”） */}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 id="support-desk" className="text-title font-semibold tracking-tight">我的留言</h2>
          <p className="mt-1 text-sm text-muted-foreground">客服人工回复，来回的记录都留在这里。</p>
        </div>
        {/* 实心的「给客服留言」在页面标题行右边（一打开就看得到，2026-12-04）；这里描边，一屏只留一个实心主按钮 */}
        <Button className="shrink-0" variant="outline" onClick={() => setCreating((v) => !v)}>
          {creating ? "取消" : "给客服留言"}
        </Button>
      </div>

      {creating && (
        <Card className="gap-4 py-5">
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="ticket-category">哪方面的问题</Label>
              <Select
                id="ticket-category"
                value={category}
                onValueChange={setCategory}
                options={(categories.data?.categories ?? []).map((item) => ({ value: item.id, label: item.name }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ticket-subject">一句话说说</Label>
              <Input
                id="ticket-subject"
                value={subject}
                placeholder="比如：初稿下载不了"
                onChange={(event) => setSubject(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ticket-body">具体情况</Label>
              <Textarea
                id="ticket-body"
                rows={5}
                value={body}
                placeholder="什么时候、做了什么、看到了什么"
                onChange={(event) => setBody(event.target.value)}
              />
            </div>
            {create.isError && (
              <p className="text-sm text-destructive">{(create.error as Error).message}</p>
            )}
            <Button loading={create.isPending} onClick={() => create.mutate()}>
              提交
            </Button>
          </CardContent>
        </Card>
      )}

      {tickets.isLoading ? (
        <Skeleton className="h-28" />
      ) : tickets.isError && !tickets.data ? (
        // 读失败和“还没有”分开（2026-10-03 后台审计 P1-2）：以前这里也说“还没有提交过问题”，客户以为留言没了
        <LoadError title="留言加载失败" error={tickets.error} retrying={tickets.isFetching} onRetry={() => void tickets.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState icon={MessageSquare} title="还没有留言"
          // 页面标题行已经有实心的「给客服留言」：这里同名、描边，一屏只留一个实心主按钮（11-08 走查）
          actions={!creating && <Button variant="outline" className="press rounded-full px-5" onClick={() => setCreating(true)}>给客服留言</Button>}>
          有问题在这里留言，客服人工回复。
        </EmptyState>
      ) : (
        // 一组圆角列表、行与行之间一条细线（和我的论文、账单、常见问题同一种列表）；以前每条留言各是一张带投影的卡
        <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border bg-card">
          {rows.map((ticket) => (
            <li key={ticket.id}>
              <button
                type="button"
                onClick={() => onOpen(ticket)}
                className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-lg font-medium leading-6">{ticket.subject}</span>
                  <span className="block text-xs text-muted-foreground">
                    {`${when(ticket.last_message_at)} 更新`}
                  </span>
                </span>
                <Badge variant={STATUS[ticket.status].variant}>
                  {STATUS[ticket.status].label}
                </Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** 没登录时留言区的样子：说清楚登录后能做什么，给登录和免费注册（登录完回到这一页） */
function SignInToMessage() {
  const back = encodeURIComponent("/support");
  return (
    <section id="support-desk-section" className="scroll-mt-20 rounded-2xl border border-dashed px-6 py-8 text-center" aria-labelledby="support-desk">
      <MessageSquare className="mx-auto size-8 text-muted-foreground/50" strokeWidth={1.5} />
      <h2 id="support-desk" className="mt-3 text-body-lg font-medium">给客服留言</h2>
      <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-muted-foreground">
        登录后可以留言，着急请加客服微信。
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link to={`/login?next=${back}`} className={cn(buttonVariants({ variant: "outline" }), "rounded-full px-5")}>
          登录
        </Link>
        <Link to={`/register?next=${back}`} className={cn(buttonVariants(), "rounded-full px-5")}>
          免费注册
        </Link>
      </div>
    </section>
  );
}

/** 「联系客服」那一块：后台按业务线配了不止通用一组时（论文售后、毕设人工对接），一组一段、写上是哪条线；只有通用一组就和以前一样。
 *  从论文订单、交付这类地方带着 ?line= 进来的，那条线排最前；那条线没配就不单列（SupportContact 自己退回通用那组）。
 *  代理的站点没有这些线：客服是代理，只有一段。 */
function ContactGroups({ focus }: { focus: ContactLineId }) {
  const lines = useContactLines();
  const lead: ContactLineId = focus !== "default" && lines.some((line) => line.line === focus) ? focus : "default";
  const groups: { id: ContactLineId; name: string }[] = [
    ...(lead === "default" ? [] : [{ id: lead, name: lines.find((line) => line.line === lead)?.name || "" }]),
    { id: "default", name: "通用客服" },
    ...lines.filter((line) => line.line !== lead && isContactLine(line.line)).map((line) => ({ id: line.line as ContactLineId, name: line.name })),
  ];
  if (groups.length === 1) {
    return (
      <div className="rounded-2xl border bg-card p-5">
        <SupportContact />
      </div>
    );
  }
  return (
    <div className="divide-y divide-border/70 rounded-2xl border bg-card">
      {groups.map((group) => (
        <div key={group.id} className="space-y-2.5 p-5">
          <p className="text-body-sm font-medium text-muted-foreground">{group.name}</p>
          <SupportContact line={group.id} />
        </div>
      ))}
    </div>
  );
}

export function SupportPage() {
  const { signedIn } = useSession();
  const { name } = useEmbed();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const ticketId = searchParams.get("ticket") || "";
  // 带着业务线进来的（论文订单、交付页的“联系客服”：?line=thesis_aftersale）：那条线在后台配的那组排最前
  const lineParam = searchParams.get("line");
  const focus: ContactLineId = isContactLine(lineParam) ? lineParam : "default";
  // 点开一条留言：地址上记下是哪一条（往前叠一条记录），后退就回到列表
  const openTicket = (ticket: Ticket) => navigate({ search: `?ticket=${encodeURIComponent(ticket.id)}` });
  // 写留言的表开没开（标题行右边、留言区标题行各有一个「给客服留言」，开的是同一张表）
  const [creating, setCreating] = useState(false);
  // 标题行右边的「给客服留言」（2026-12-04 系统整理第②期：以前它在联系方式和常见问题下面，1366×768 的 y≈787–823，一屏看不到）：
  // 打开留言表、滚过去，焦点落到第一个输入框
  const startMessage = () => {
    setCreating(true);
    window.requestAnimationFrame(() => {
      document.getElementById("support-desk-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
      document.getElementById("ticket-subject")?.focus({ preventScroll: true });
    });
  };

  if (ticketId && signedIn && !PARTNER_MODE) return <Thread ticketId={ticketId} />;

  return (
    <div className="space-y-8">
      <header>
        {/* 页面叫「帮助与客服」（和头像菜单同名，2026-10-20 统一）；各处按钮照旧是动作名「联系客服」 */}
        <BackLink title="帮助与客服" />
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">帮助与客服</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">
              {PARTNER_MODE
                ? `有问题找${name || "客服"}。`
                : "加客服微信最快，也可以在下面留言。"}
            </p>
          </div>
          {/* 主操作在标题行右边：登录了直接打开留言表；没登录先登录，登录完回到这一页（代理的站点没有平台的留言） */}
          {!PARTNER_MODE && (signedIn ? (
            <Button className="press shrink-0 rounded-full px-5" onClick={startMessage}>
              <MessageSquare className="size-4" />
              给客服留言
            </Button>
          ) : (
            <Link to={`/login?next=${encodeURIComponent("/support")}`} className={cn(buttonVariants(), "press shrink-0 rounded-full px-5")}>
              <MessageSquare className="size-4" />
              登录后留言
            </Link>
          ))}
        </div>
      </header>

      {/* 两栏的标题都摆在框外、同一条线上（2026-10-14：以前“联系客服”写在卡片里面、“常见问题”在列表外面，两个标题一高一低） */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start">
        <section className="space-y-3" aria-labelledby="support-contact">
          <h2 id="support-contact" className="text-title font-semibold tracking-tight">联系客服</h2>
          <ContactGroups focus={focus} />
        </section>
        <section className="space-y-3" aria-labelledby="support-faq">
          <h2 id="support-faq" className="text-title font-semibold tracking-tight">常见问题</h2>
          <FaqList />
        </section>
      </div>

      {/* 留言（原来的工单）要登录；代理的站点没有平台的留言：客服就是代理 */}
      {!PARTNER_MODE && (signedIn ? <TicketDesk onOpen={openTicket} creating={creating} setCreating={setCreating} /> : <SignInToMessage />)}
    </div>
  );
}
