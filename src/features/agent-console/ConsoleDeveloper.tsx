import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { BRAND_NAME } from "@/brand";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Disclosure } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError } from "@/components/ui/load-error";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { CodeBlock, CopyButton, CopyLine, Section } from "@/features/agent-console/ConsoleParts";
import {
  type ConsoleAgent,
  DEVELOPER_KEY,
  type DocsLinkIssued,
  OVERVIEW_KEY,
  SANDBOX_KEY,
  downloadWithSession,
  useConsoleDeveloper,
  useConsoleSandbox,
  useDocsViewLink,
} from "@/features/agent-console/consoleApi";
import { ApiError, api, apiUrl } from "@/lib/api";
import { fmtBJMonthDayTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { chipClass } from "@/lib/segmented";

/** 开发对接：开发者文档（在线看 / 下载 / 给编程助手用的地址）、代理密钥（只显示前缀；生成 / 重置要再输一次登录密码，
 *  新密钥只显示一次）、自己网站的地址（允许的来源域名）、Webhook（由平台另一块功能提供，在才显示）、前端部署包。
 *  只用分站的代理不用看这一页：页头先说清楚，再按“先看文档 → 生成密钥 → 按需登记网站、配 Webhook”的顺序排。 */

/** 服务端说“这个账号还没设过登录密码”（auth.verify_user_password 回的 password_not_set）。 */
function isPasswordNotSet(caught: unknown): boolean {
  return caught instanceof ApiError && (caught.detail as { code?: unknown } | null)?.code === "password_not_set";
}

/** 再输一次登录密码：重置密钥这类一旦做了别人就进不来的操作，先确认是你本人。
 *  用微信 / QQ 这类第三方账号登录时建的号没有登录密码，怎么输都不对：打开时先看「账号与安全」那份资料（同一个缓存），
 *  没有密码就直接说清楚、带他去设；资料没读到时以服务端回的 password_not_set 为准（照 GitHub 的做法：没密码先去设一个）。 */
function PasswordDialog({
  open,
  title,
  description,
  confirmLabel,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: (password: string) => Promise<void>;
}) {
  const client = useQueryClient();
  const identity = useQuery({
    queryKey: ["account-identity"],
    queryFn: () => api.get<{ has_password?: boolean }>("/account/identity"),
    enabled: open,
    staleTime: 60 * 1000,
  });
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notSet, setNotSet] = useState(false);
  const missing = notSet || identity.data?.has_password === false;
  const close = () => {
    setPassword("");
    setError("");
    setNotSet(false);
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()} title={title} description={missing ? undefined : description}>
      {missing ? (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed">
            {"这个账号还没有设置登录密码（用第三方账号登录时建的号没有密码）。为了确认是你本人，请先到「账号与安全」设一个登录密码，再回来操作。"}
          </p>
          <div className="flex gap-2">
            <Link to="/account/security" className={buttonVariants()} onClick={close}>
              去设置登录密码
            </Link>
            <Button type="button" variant="ghost" onClick={close}>
              取消
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!password || busy) return;
            setBusy(true);
            setError("");
            try {
              await onConfirm(password);
              setPassword("");
            } catch (caught) {
              if (isPasswordNotSet(caught)) {
                // 页面上那份资料过时了（刚解绑 / 换了账号）：以服务端为准，顺手刷新
                setNotSet(true);
                setPassword("");
                client.invalidateQueries({ queryKey: ["account-identity"] });
              } else {
                setError((caught as Error).message);
              }
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="reauth-password">登录密码</Label>
            <Input id="reauth-password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(event) => setPassword(event.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" loading={busy} disabled={!password}>
              {confirmLabel}
            </Button>
            <Button type="button" variant="ghost" onClick={close}>
              取消
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

/** 新密钥只显示这一次：给复制按钮，关掉就再也取不回来。note 是这把密钥拿来做什么（签名密钥：验每次回调的签名）。 */
function RevealDialog({ secret, title, note, onClose }: { secret: string; title: string; note?: string; onClose: () => void }) {
  return (
    <Dialog open={Boolean(secret)} onOpenChange={(next) => !next && onClose()} title={title}>
      <div className="space-y-3">
        <p className="text-sm font-medium text-destructive">只显示这一次，关掉就取不回来了：现在复制，存到你的服务端配置里。</p>
        {note && <p className="text-body-sm leading-relaxed text-muted-foreground">{note}</p>}
        <Textarea readOnly rows={3} value={secret} className="font-mono text-xs" onFocus={(event) => event.currentTarget.select()} />
        <div className="flex flex-wrap items-center gap-2">
          <CopyButton text={secret} label="复制" />
          <span className="text-xs text-muted-foreground">只放在你自己的服务端，不要写进网页、config.js 或发给别人。</span>
        </div>
      </div>
    </Dialog>
  );
}

function ApiKeyCard({ agent }: { agent: ConsoleAgent }) {
  const client = useQueryClient();
  const developer = useConsoleDeveloper();
  const [asking, setAsking] = useState(false);
  const [secret, setSecret] = useState("");
  const key = developer.data?.api_key ?? agent.api_key;
  return (
    <Section
      title="代理密钥"
      tip="相当于你的服务器调平台接口时用的密码（请求头 X-Agent-Key）：替客户开号、换嵌入票据、划余额都要它。只用托管分站就不需要。"
      action={key.configured ? <Badge variant="success">已生成</Badge> : <Badge variant="muted">还没生成</Badge>}
    >
      <div className="space-y-3">
        {key.configured ? (
          <p className="text-sm">
            当前密钥 <span className="font-mono">{key.prefix}…</span>
            <span className="text-muted-foreground">（只显示开头，完整的只在生成那一次给过你）</span>
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">要嵌进自己的网站或自建前端，先生成一把。</p>
        )}
        <Button variant={key.configured ? "outline" : "default"} disabled={agent.disabled} onClick={() => setAsking(true)}>
          {key.configured ? "重置密钥" : "生成密钥"}
        </Button>
        {key.configured && <p className="text-xs text-muted-foreground">重置后旧密钥立刻失效：你的服务端要马上换成新的，不然会掉线。</p>}
      </div>
      <PasswordDialog
        open={asking}
        title={key.configured ? "重置代理密钥" : "生成代理密钥"}
        description="为了确认是你本人，请再输一次登录密码。"
        confirmLabel={key.configured ? "确认重置" : "生成"}
        onClose={() => setAsking(false)}
        onConfirm={async (password) => {
          const reply = await api.post<{ api_key: string; prefix: string }>("/agent-console/keys/rotate", { password });
          setAsking(false);
          setSecret(reply.api_key);
          client.invalidateQueries({ queryKey: DEVELOPER_KEY });
          client.invalidateQueries({ queryKey: OVERVIEW_KEY });
        }}
      />
      <RevealDialog secret={secret} title="你的代理密钥" onClose={() => setSecret("")} />
    </Section>
  );
}

/** 测试密钥（2026-10-21）：联调用。调用走测试模式——不真生成、不扣钱、不进正式台账、数据和正式隔离；字段和正式一样，
 *  跑通以后只把密钥换成正式的。测试密钥碰不到钱，不用再输密码；明文也只给这一次。 */
function TestKeyCard({ agent }: { agent: ConsoleAgent }) {
  const client = useQueryClient();
  const developer = useConsoleDeveloper();
  const key = developer.data?.test_key;
  const sandbox = useConsoleSandbox(Boolean(key?.configured));
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const issue = async () => {
    setBusy(true);
    try {
      const reply = await api.post<{ test_key: string; prefix: string }>("/agent-console/keys/test");
      setSecret(reply.test_key);
      client.invalidateQueries({ queryKey: DEVELOPER_KEY });
      client.invalidateQueries({ queryKey: SANDBOX_KEY });
    } catch (caught) {
      toast.error("没生成成功", (caught as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const push = sandbox.data?.settings.push_webhooks ?? false;
  return (
    <Section
      title="测试密钥（开发联调用）"
      tip="用它开发你自己的系统：接口、字段、状态、错误码和正式的一样，但不真生成、不扣钱、不进正式用量、数据和正式隔离（测试客户开号就有 5000 元测试余额，时间压缩过：全文约半分钟完成）。跑通以后只把密钥换成正式的。"
      action={key?.configured ? <Badge variant="success">已生成</Badge> : <Badge variant="muted">还没生成</Badge>}
    >
      <div className="space-y-3">
        {key?.configured ? (
          <p className="text-sm">
            当前测试密钥 <span className="font-mono">{key.prefix}…</span>
            <span className="text-muted-foreground">（近 30 天测试调用 {key.calls_30d} 次）</span>
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">开发自己的系统时先用测试密钥，联调不花钱。</p>
        )}
        <Button variant={key?.configured ? "outline" : "default"} loading={busy} disabled={agent.disabled} onClick={() => void issue()}>
          {key?.configured ? "重置测试密钥" : "生成测试密钥"}
        </Button>
        {key?.configured && sandbox.data && (
          <div className="space-y-2 rounded-xl bg-foreground/[0.03] p-3 text-body-sm">
            <p>测试客户 {sandbox.data.customers} 个 · 近 30 天测试调用 {sandbox.data.calls_30d} 次（出错 {sandbox.data.errors_30d}）</p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground">测试事件的签名密钥：</span>
              <span className="font-mono text-xs">{sandbox.data.webhook_test_secret.slice(0, 16)}…</span>
              <CopyButton text={sandbox.data.webhook_test_secret} label="复制" />
            </div>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={push}
                disabled={agent.disabled}
                onChange={async (event) => {
                  await api.put("/agent-console/sandbox/settings", { push_webhooks: event.target.checked });
                  client.invalidateQueries({ queryKey: SANDBOX_KEY });
                }}
              />
              测试事件也推到我登记的回调地址（不勾就只能用测试密钥拉取：GET /api/v1/agent/sandbox/events）
            </label>
            {sandbox.data.recent_events.length > 0 && (
              <ul className="space-y-0.5 text-xs text-muted-foreground">
                {sandbox.data.recent_events.map((item) => (
                  <li key={item.id}>
                    <span className="font-mono">{item.type}</span> · {item.object_id} · {fmtBJMonthDayTime(item.created_at)}
                    {item.push.status !== "not_pushed" ? ` · 推送 ${item.push.status}` : ""}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      <RevealDialog secret={secret} title="你的测试密钥"
        note="测试密钥只能调测试模式：不真生成、不扣钱。上线时换成正式的代理密钥。" onClose={() => setSecret("")} />
    </Section>
  );
}

/** 平台此刻对你开放了哪些功能（后台「代理可用的功能」）：关着的那一项，接口回 403，分站 / 嵌入 / 部署包上的入口也藏着。 */
function FeaturesCard() {
  const developer = useConsoleDeveloper();
  const features = developer.data?.features ?? [];
  if (!features.length) return null;
  return (
    <Section title="平台对你开放的功能" tip="关着的那一项：你和你的客户调“开始新的”接口回 403 partner_feature_closed，分站、嵌入、前端部署包上的入口自动藏起来；已下的单照常看、下载。专人对接一期只对平台直营客户。">
      <ul className="grid gap-2 sm:grid-cols-2">
        {features.map((item) => (
          <li key={item.key} className="rounded-xl border border-border/70 p-3">
            <p className="flex items-center gap-2 text-sm font-medium">
              {item.name}
              <Badge variant={item.enabled ? "success" : "muted"}>{item.enabled ? "开放" : "暂不开放"}</Badge>
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.summary}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function OriginsCard({ agent }: { agent: ConsoleAgent }) {
  const client = useQueryClient();
  const developer = useConsoleDeveloper();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (developer.data) setText(developer.data.allowed_origins.join("\n"));
  }, [developer.data]);
  const auto = developer.data?.automatic_origins ?? [];
  return (
    <Section
      title="你自己网站的地址（允许的来源域名）"
      tip="浏览器直接调平台接口的网站（自建前端——包括用前端部署包搭的——和嵌入页所在的网站）要登记在这里：登记过的才放行跨域请求，在这些网站上注册的客户自动算你的。只用托管分站就不用填。"
    >
      <form
        className="space-y-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            const reply = await api.put<{ allowed_origins: string[] }>("/agent-console/origins", { origins: text });
            setText(reply.allowed_origins.join("\n"));
            toast.success("已保存", "最多半分钟内生效。");
            client.invalidateQueries({ queryKey: DEVELOPER_KEY });
          } catch (caught) {
            setError((caught as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Textarea rows={3} placeholder={"https://lunwen.example.com\nhttps://m.example.com"} value={text} disabled={agent.disabled} onChange={(event) => setText(event.target.value)} />
        <p className="text-xs text-muted-foreground">每行一个，写成 https://域名，不带路径；最多 10 个。</p>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" size="sm" loading={busy} disabled={agent.disabled}>
          保存
        </Button>
      </form>
      {auto.length > 0 && (
        <div className="mt-4 space-y-1">
          <p className="text-xs text-muted-foreground">自动加入的（验证过的自有域名、你的子域名分站）：</p>
          {auto.map((origin) => (
            <p key={origin} className="break-all font-mono text-body-sm">
              {origin}
            </p>
          ))}
        </div>
      )}
    </Section>
  );
}

/** 可订阅的一类事件（backend/agent_webhooks.EVENTS：{type, title, description}）。 */
type WebhookEvent = { value: string; label: string; description: string };

/** 事件目录按后端给的 {type, title, description} 认；老格式 {value, label}、纯字符串也认，认不出的不显示。
 *  以前只认 value / key：后端给的是 type，选项一个都出不来，第一次保存带着空数组去，必回 400（审计 P0-4）。 */
function asOptions(raw: unknown): WebhookEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item): WebhookEvent => {
      if (typeof item === "string") return { value: item, label: item, description: "" };
      if (!item || typeof item !== "object") return { value: "", label: "", description: "" };
      const record = item as Record<string, unknown>;
      const value = String(record.type ?? record.value ?? record.key ?? "").trim();
      return { value, label: String(record.title ?? record.label ?? value), description: String(record.description ?? "") };
    })
    .filter((item) => item.value);
}

type WebhookConfig = {
  /** 配过没有：没配过时 url 是空串、events 是 [] */
  configured?: boolean;
  url?: string;
  events?: unknown;
  secret_prefix?: string;
  available_events?: unknown;
  stats?: { pending?: number; delivered_24h?: number; failed_24h?: number };
  /** 签名密钥明文：只在第一次保存（新建）的返回里出现这一次 */
  secret?: string;
};

/** 一条投递记录（agent_webhooks._delivery_view）：error 是平台写的中文原因，response_status 是你的服务器回的状态码。 */
type WebhookDelivery = {
  id?: string;
  type?: string;
  status?: string;
  test?: boolean;
  attempts?: number;
  max_attempts?: number;
  created_at?: string;
  next_attempt_at?: string;
  response_status?: number | null;
  duration_ms?: number | null;
  error?: string;
};

type DeliveryState = { label: string; variant: "success" | "warning" | "destructive" | "secondary" | "muted" };

/** 投递状态的中文（以前原样显示 delivered / failed / pending）。pending 还没发过是排队，发过没成是等着重试。 */
function deliveryState(row: WebhookDelivery): DeliveryState {
  switch (row.status) {
    case "delivered":
      return { label: "已送达", variant: "success" };
    case "failed":
      return { label: "没送达", variant: "destructive" };
    case "sending":
      return { label: "发送中", variant: "secondary" };
    case "skipped":
      return { label: "没有发送", variant: "muted" };
    case "pending":
      return Number(row.attempts || 0) > 0 ? { label: "等待重试", variant: "warning" } : { label: "排队中", variant: "secondary" };
    default:
      return { label: row.status ? "处理中" : "", variant: "muted" };
  }
}

/** 按你的服务器回的状态码补一句该查什么（原因本身由平台写好，见 agent_webhooks._https_post）。 */
function statusHint(status: number | null): string {
  if (status === null) return "";
  if (status === 401 || status === 403) return "多半是验签没通过：确认你的服务器用的是最新的签名密钥";
  if (status === 404 || status === 405) return "回调地址的路径不对，或者那个地址不收 POST";
  if (status === 408 || status === 429 || status >= 500) return "你的服务器出错或太忙了：看一下它的日志";
  return "";
}

/** 这一次为什么没送达：平台记下的原因 + 状态码 + 该查什么，拼成一句人话。 */
function deliveryProblem(row: WebhookDelivery): string {
  const status = typeof row.response_status === "number" ? row.response_status : null;
  const reason = String(row.error || "").trim();
  const parts: string[] = [];
  if (reason) parts.push(reason);
  else if (status !== null) parts.push(`你的服务器回了 HTTP ${status}，要回 2xx 才算送达`);
  if (reason && status !== null && !reason.includes(String(status))) parts.push(`HTTP ${status}`);
  const hint = statusHint(status);
  if (hint) parts.push(hint);
  return parts.join("；") || "没有送达，原因没有记下来，请稍后再发一次试试";
}

/** Webhook：由平台的 Webhook 功能提供（backend/agent_webhooks.py）；没上线时整块不显示。
 *  第一次保存：事件默认全选（不选就不带，后端新建时全订），返回里的签名密钥只给这一次，马上弹出来让代理存好（审计 P1-7）；
 *  测试事件按回包的 ok 说送没送到，没送到说原因（P1-8）；投递记录显示中文状态和失败原因（P2-19）。 */
function WebhookCard({ agent }: { agent: ConsoleAgent }) {
  const client = useQueryClient();
  const hook = useQuery({
    queryKey: ["agent-console", "webhook"],
    queryFn: () => api.get<{ available: boolean; config?: WebhookConfig }>("/agent-console/webhook"),
  });
  const deliveries = useQuery({
    queryKey: ["agent-console", "webhook-deliveries"],
    queryFn: () => api.get<{ items?: WebhookDelivery[] }>("/agent-console/webhook/deliveries?limit=10"),
    enabled: Boolean(hook.data?.available),
  });
  const config: WebhookConfig = hook.data?.config ?? {};
  const options = asOptions(config.available_events);
  const configured = Boolean(config.configured);
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [formError, setFormError] = useState("");
  const [asking, setAsking] = useState(false);
  const [reveal, setReveal] = useState<{ secret: string; title: string }>({ secret: "", title: "" });
  const [busy, setBusy] = useState("");
  useEffect(() => {
    const current = hook.data?.config;
    if (!current) return;
    setUrl(String(current.url ?? ""));
    // 还没配过：默认全选（和后端“新建时不传 events 就全订”一致）；配过了按存的来
    setEvents(current.configured ? asOptions(current.events).map((item) => item.value) : asOptions(current.available_events).map((item) => item.value));
  }, [hook.data]);
  if (hook.isLoading) return <Skeleton className="h-24" />;
  if (!hook.data?.available) return null;
  const rows = Array.isArray(deliveries.data?.items) ? deliveries.data.items : [];
  const titleOf = (type: string | undefined) => options.find((item) => item.value === type)?.label || (type === "webhook.test" ? "测试事件" : type || "");

  function refresh() {
    client.invalidateQueries({ queryKey: ["agent-console", "webhook"] });
    client.invalidateQueries({ queryKey: ["agent-console", "webhook-deliveries"] });
  }

  async function save() {
    const target = url.trim();
    if (!target) {
      setFormError("请填写回调地址（https 开头）。");
      return;
    }
    if (options.length > 0 && events.length === 0) {
      setFormError("至少选一类要接收的事件。");
      return;
    }
    setFormError("");
    setBusy("save");
    try {
      // 事件目录认不出时不带 events：新建全订、修改不变（后端的约定）
      const body: Record<string, unknown> = options.length > 0 ? { url: target, events } : { url: target };
      const reply = await api.put<{ config?: WebhookConfig }>("/agent-console/webhook", body);
      const secret = String(reply.config?.secret ?? "");
      if (secret) {
        setReveal({ secret, title: "Webhook 签名密钥" });
        toast.success("Webhook 已开通", "签名密钥只显示这一次，请马上复制存好。");
      } else {
        toast.success("Webhook 已保存");
      }
      refresh();
    } catch (caught) {
      setFormError((caught as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function sendTest() {
    setBusy("test");
    try {
      const reply = await api.post<{ ok?: boolean; delivery?: WebhookDelivery }>("/agent-console/webhook/test");
      const delivery = reply.delivery ?? {};
      if (reply.ok) {
        const status = typeof delivery.response_status === "number" ? `你的服务器回了 HTTP ${delivery.response_status}` : "你的服务器收到了";
        const took = typeof delivery.duration_ms === "number" ? `，用时 ${delivery.duration_ms} 毫秒` : "";
        toast.success("测试事件已送达", `${status}${took}。`);
      } else {
        toast.error("测试事件没有送达", deliveryProblem(delivery));
      }
      refresh();
    } catch (caught) {
      toast.error("测试事件没有发出", (caught as Error).message);
    } finally {
      setBusy("");
    }
  }

  const stats = config.stats;
  return (
    <Section
      title="Webhook"
      tip="订单状态变了、文献备好、任务书这类文件完成时，平台主动通知你的服务端（https 回调地址），不用一直轮询。"
      action={configured ? <Badge variant="success">已开通</Badge> : <Badge variant="muted">还没开通</Badge>}
    >
      <div className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="webhook-url">回调地址（只收 https）</Label>
          <Input id="webhook-url" placeholder="https://api.example.com/thesis/webhook" value={url} disabled={agent.disabled} onChange={(event) => setUrl(event.target.value)} />
        </div>
        {options.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">要接收的事件（点一下选中 / 取消）</p>
            <div className="flex flex-wrap gap-2">
              {options.map((item) => {
                const on = events.includes(item.value);
                return (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={on}
                    title={item.description || undefined}
                    disabled={agent.disabled}
                    onClick={() => setEvents(on ? events.filter((value) => value !== item.value) : [...events, item.value])}
                    className={chipClass({ active: on, outlined: true, className: "min-h-7 text-xs" })}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {configured && config.secret_prefix && (
          <p className="text-body-sm">
            当前签名密钥 <span className="font-mono">{config.secret_prefix}</span>
            <span className="text-muted-foreground">（只显示开头，完整的只在生成那一次给过你）</span>
          </p>
        )}
        {formError && <p className="text-sm text-destructive">{formError}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" loading={busy === "save"} disabled={agent.disabled || busy !== ""} onClick={() => void save()}>
            {configured ? "保存" : "保存并开通"}
          </Button>
          <Button size="sm" variant="outline" loading={busy === "test"} disabled={agent.disabled || busy !== "" || !configured} onClick={() => void sendTest()}>
            发一条测试事件
          </Button>
          <Button size="sm" variant="ghost" disabled={agent.disabled || busy !== "" || !configured} onClick={() => setAsking(true)}>
            换签名密钥
          </Button>
        </div>
        {!configured && <p className="text-xs text-muted-foreground">保存回调地址以后才能发测试事件、换签名密钥。</p>}
        {configured && stats && (
          <p className="text-xs text-muted-foreground tabular-nums">
            {`近 24 小时：送达 ${stats.delivered_24h ?? 0} 条 · 没送达 ${stats.failed_24h ?? 0} 条 · 等待发送 ${stats.pending ?? 0} 条`}
          </p>
        )}
        {rows.length > 0 && (
          <div className="space-y-1 pt-2">
            <p className="text-xs text-muted-foreground">最近的投递</p>
            <ul className="divide-y text-body-sm">
              {rows.slice(0, 10).map((row, index) => {
                const state = deliveryState(row);
                const attempts = Number(row.attempts || 0);
                const tried = row.status === "failed" || row.status === "skipped" || (row.status === "pending" && attempts > 0);
                return (
                  <li key={String(row.id ?? index)} className="space-y-1 py-2">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-medium">{titleOf(row.type)}</span>
                      {row.type && <span className="font-mono text-xs text-muted-foreground">{row.type}</span>}
                      {row.test && <Badge variant="muted">测试</Badge>}
                      {state.label && <Badge variant={state.variant}>{state.label}</Badge>}
                      <span className="ml-auto text-xs text-muted-foreground">{row.created_at ? fmtBJMonthDayTime(row.created_at) : ""}</span>
                    </div>
                    {tried && <p className={cn("text-xs", row.status === "skipped" ? "text-muted-foreground" : "text-destructive")}>{deliveryProblem(row)}</p>}
                    {row.status === "pending" && attempts > 0 && row.next_attempt_at && (
                      <p className="text-xs text-muted-foreground">{`已发 ${attempts} 次，${fmtBJMonthDayTime(row.next_attempt_at)} 再试`}</p>
                    )}
                    {row.status === "failed" && attempts > 0 && (
                      <p className="text-xs text-muted-foreground">{row.test ? "测试事件只发一次，不重试。" : `已发 ${attempts} 次，不再重试。`}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
      <PasswordDialog
        open={asking}
        title="换 Webhook 签名密钥"
        description="换了以后旧密钥签的请求就验不过了：你的服务端要马上换成新的。请再输一次登录密码。"
        confirmLabel="确认更换"
        onClose={() => setAsking(false)}
        onConfirm={async (password) => {
          const reply = await api.post<Record<string, unknown>>("/agent-console/webhook/rotate-secret", { password });
          setAsking(false);
          setReveal({ secret: String(reply.secret ?? reply.signing_secret ?? ""), title: "新的签名密钥" });
          client.invalidateQueries({ queryKey: ["agent-console", "webhook"] });
        }}
      />
      <RevealDialog
        secret={reveal.secret}
        title={reveal.title}
        note="你的服务器用它验证每次回调请求头里的 X-Signature（HMAC-SHA256），验不过的请求不要处理。"
        onClose={() => setReveal({ secret: "", title: "" })}
      />
    </Section>
  );
}

/** 这台浏览器上次看过的文档版本（看过最新那次就不再标“新”）。读写都包 try/catch：隐私模式下照常显示，只是每次都标“新”。 */
const DOCS_SEEN_KEY = "app.agent-docs-seen";
// 2026-10-22 以前的键名带品牌名：按这套包的品牌名拼出来认老值（中性的部署包没有品牌名，也就没有老键）
const LEGACY_DOCS_SEEN_KEY = BRAND_NAME ? `${BRAND_NAME.toLowerCase()}.agent-docs-seen` : "";

function readDocsSeen(): string {
  try {
    return window.localStorage.getItem(DOCS_SEEN_KEY) || (LEGACY_DOCS_SEEN_KEY && window.localStorage.getItem(LEGACY_DOCS_SEEN_KEY)) || "";
  } catch {
    return "";
  }
}

function markDocsSeen(version: string) {
  try {
    window.localStorage.setItem(DOCS_SEEN_KEY, version);
  } catch {
    /* 存不了就算了 */
  }
}

/** 发给编程助手的一段话：先读文档，再按文档写对接；地址只在生成 / 重置那一次拿得到，所以和地址一起给。 */
function aiPrompt(url: string) {
  return [
    `请先完整阅读这份对接文档：${url}`,
    "这是平台发给我（代理）的开发者文档（Markdown），随接口更新实时生成。太长一次读不完的话，把地址末尾的 .md 换成 /llms.txt 是按节读的目录；换成 /openapi.json 是机器可读的 OpenAPI 合同。",
    "请严格照文档实现，不要猜接口和字段：",
    "1. 代理密钥（请求头 X-Agent-Key）只放在服务端的环境变量里，绝不能写进浏览器、小程序或 App；",
    "2. 按文档「按功能的流程配方」的顺序调用，字段以「接口参考」为准；",
    "3. 耗时长的接口带 async=true 再轮询 /api/v1/tasks/{task_id}，或者接 Webhook 并验签；",
    "4. 按 detail.code 处理错误，429 按 Retry-After 等一会儿再试。",
    "我要做的是：（在这里写你要的功能，例如：会员在我的网站登录后，直接下单生成论文并查看进度）",
  ].join("\n");
}

/** 给编程助手用的文档地址：…/api/v1/agent-docs/<令牌>.md（整份文档）、/llms.txt（按节读的目录）、/openapi.json（合同）。
 *  平台只存令牌的指纹，所以完整地址只在生成 / 重置那一次显示（和代理密钥同一个做法）；重置后旧地址立刻失效。 */
function AiDocsLink({ agent }: { agent: ConsoleAgent }) {
  const client = useQueryClient();
  const developer = useConsoleDeveloper();
  const info = developer.data?.docs_link;
  const [issued, setIssued] = useState<DocsLinkIssued | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const exists = Boolean(info?.configured || issued);

  async function generate() {
    setBusy(true);
    try {
      const reply = await api.post<DocsLinkIssued>("/agent-console/docs-link");
      setIssued(reply);
      setConfirming(false);
      client.invalidateQueries({ queryKey: DEVELOPER_KEY });
    } catch (caught) {
      toast.error("没有生成成功", (caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium">给编程助手用的文档地址</p>
        {exists ? <Badge variant="success">已生成</Badge> : <Badge variant="muted">还没生成</Badge>}
      </div>
      <p className="text-body-sm leading-relaxed text-muted-foreground">
        把这个地址发给 Codex 这类编程助手，让它照着文档写对接代码；文档随接口更新实时变化。
      </p>
      {issued ? (
        <div className="announce-in space-y-3">
          <CopyLine value={issued.url} />
          <p className="text-xs font-medium text-destructive">
            完整地址只显示这一次：现在复制，或者把下面这段话整段发给编程助手。找不到了就点「重置链接」换一个，旧的会立刻失效。
          </p>
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">直接发给编程助手的一段话（地址已经填好）</p>
            <CodeBlock code={aiPrompt(issued.url)} label="复制这段话" />
          </div>
        </div>
      ) : info?.configured ? (
        <div className="space-y-1.5">
          <p className="break-all rounded-lg bg-muted px-3 py-2 font-mono text-body-sm">{info.masked_url}</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {info.created_at ? `生成于 ${fmtBJMonthDayTime(info.created_at)} · ` : ""}
            {`最近 30 天被读取 ${info.fetches_30d} 次${info.last_fetched_day ? `（最近一次 ${info.last_fetched_day}）` : ""}。完整地址只在生成那一次显示；找不到了就重置，换一个新的。`}
          </p>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">地址只属于你、别人猜不到；不想用了随时重置，旧地址立刻失效。</p>
      )}
      <div className="flex flex-wrap gap-2">
        {exists ? (
          <Button size="sm" variant="outline" disabled={agent.disabled || busy} onClick={() => setConfirming(true)}>
            重置链接
          </Button>
        ) : (
          <Button size="sm" loading={busy} disabled={agent.disabled} onClick={() => void generate()}>
            生成地址
          </Button>
        )}
      </div>
      <Dialog
        open={confirming}
        onOpenChange={(next) => !next && setConfirming(false)}
        title="重置给编程助手用的文档地址"
        description="重置后旧地址立刻失效：已经用着旧地址的编程助手要换成新的。新地址同样只显示一次。"
      >
        <div className="flex gap-2">
          <Button loading={busy} onClick={() => void generate()}>
            确认重置
          </Button>
          <Button variant="ghost" onClick={() => setConfirming(false)}>
            取消
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function DocsCard({ agent }: { agent: ConsoleAgent }) {
  const developer = useConsoleDeveloper();
  const viewLink = useDocsViewLink();
  const [busy, setBusy] = useState("");
  const docs = developer.data?.docs;
  const [seen, setSeen] = useState(readDocsSeen);
  const fresh = Boolean(docs?.updated) && seen !== docs?.updated;
  const href = viewLink.data ? apiUrl(viewLink.data.path) : "";

  function markSeen() {
    if (!docs?.updated) return;
    markDocsSeen(docs.updated);
    setSeen(docs.updated);
  }

  async function download(kind: "guide" | "openapi" | "bundle") {
    setBusy(kind);
    try {
      if (kind === "guide") await downloadWithSession("/agent-console/docs/integration-guide.html", `开发者文档-${agent.code}.html`);
      else if (kind === "bundle") await downloadWithSession("/agent-console/docs/developer-bundle.zip", `developer-bundle-${agent.code}.zip`);
      else await downloadWithSession("/agent-console/docs/openapi.json", `openapi-${agent.code}.json`);
    } catch (caught) {
      toast.error("下载没有成功", (caught as Error).message);
    } finally {
      setBusy("");
    }
  }

  return (
    <Section title="开发者文档" tip="只写接口合同：怎么开客户、拿令牌、调功能、看状态、处理错误。文档按你发放，带你的编号水印，不要转给别人。每次打开、下载或让编程助手读取，都是按当下的接口现生成的，平台更新后不用等谁再发给你。">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {/* 普通链接、新标签页打开：内置浏览器、拦弹窗的浏览器里也能开，开出来的页面能刷新、能收藏（30 分钟内） */}
          <a
            href={href || undefined}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={!href}
            className={cn(buttonVariants({ size: "sm" }), !href && "pointer-events-none opacity-50")}
            onClick={(event) => {
              if (!viewLink.data || !href) {
                event.preventDefault();
                return;
              }
              // 电脑睡过一觉、还没来得及换新链接：先换一个，请他再点一次（过期的链接只会打开一页“已过期”）
              if (Date.now() - viewLink.dataUpdatedAt > (viewLink.data.expires_in - 60) * 1000) {
                event.preventDefault();
                void viewLink.refetch();
                toast.info("链接刚过期，已经换了新的", "请再点一次「在线查看文档」");
                return;
              }
              markSeen();
            }}
          >
            <ExternalLink />
            {viewLink.isError ? "在线查看暂时打不开" : "在线查看文档"}
          </a>
          <Button size="sm" variant="outline" loading={busy === "guide"} disabled={busy !== ""} onClick={() => void download("guide")}>
            <Download />
            下载开发者文档
          </Button>
          <Button size="sm" variant="outline" loading={busy === "openapi"} disabled={busy !== ""} onClick={() => void download("openapi")}>
            OpenAPI（JSON）
          </Button>
          <Button size="sm" variant="outline" loading={busy === "bundle"} disabled={busy !== ""} onClick={() => void download("bundle")}
            title="手册、OpenAPI、Postman 集合、Webhook 示例，外加 Python / Node 完整示例代码（论文、毕设开发、毕设成品三条流程）">
            开发者包（含示例代码）
          </Button>
        </div>
        {developer.data?.api_base && (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">接口地址</p>
            <CopyLine value={developer.data.api_base} />
          </div>
        )}
        <AiDocsLink agent={agent} />
        {docs?.updated && (
          <Disclosure
            label={
              <span className="inline-flex items-center gap-2">
                最近更新：{docs.updated}（{docs.changes.length} 条）
                {fresh && <span className="rounded-full bg-primary px-2 py-0.5 text-2xs font-medium text-primary-foreground">新</span>}
              </span>
            }
            onOpenChange={(open) => open && markSeen()}
          >
            <ul className="list-disc space-y-1 pl-5 text-body-sm leading-relaxed text-muted-foreground">
              {docs.changes.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </Disclosure>
        )}
      </div>
    </Section>
  );
}

function ShellCard() {
  const developer = useConsoleDeveloper();
  const [busy, setBusy] = useState(false);
  const unavailable = developer.data?.shell_available === false;
  async function download() {
    setBusy(true);
    try {
      await downloadWithSession("/agent-console/shell.zip", "web.zip");
    } catch (caught) {
      toast.error("下载没有成功", (caught as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Section
      title="前端部署包"
      tip="打包好的客户端：放到你自己的服务器和域名上就能用，只改一个配置文件（已经填好你的编号）。里面没有管理后台、没有任何密钥。"
    >
      <div className="space-y-3">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>先在上面「你自己网站的地址」登记你要用的 https 地址。</li>
          <li>下载解压，整个目录放到网站根目录；nginx 示例和说明都在包里的 README.md。</li>
          <li>logo、颜色、名称在「站点 → 品牌」里改，不用重新部署。</li>
        </ol>
        <Button size="sm" loading={busy} disabled={unavailable} onClick={() => void download()}>
          <Download />
          下载前端部署包
        </Button>
        {unavailable && <p className="text-xs text-muted-foreground">前端部署包还在打包，晚点再来下载。</p>}
      </div>
    </Section>
  );
}

export function ConsoleDeveloper({ agent }: { agent: ConsoleAgent }) {
  const developer = useConsoleDeveloper();
  if (developer.isLoading) return <Skeleton className="h-64" />;
  if (developer.isError) return <LoadError title="开发对接设置读不到" error={developer.error} compact retrying={developer.isFetching} onRetry={() => void developer.refetch()} />;
  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-secondary/60 px-4 py-3 text-body-sm leading-relaxed text-muted-foreground">
        {/* 中文句子不在 JSX 里折行：折行会变成一个空格 */}
        {"只用托管分站的可以不看这一页。要把写作和生成功能接进你自己的网站、App 或系统：先看开发者文档（也可以把「给编程助手用的文档地址」交给编程助手帮你写），再生成代理密钥放在你的服务器上；自己做网页的登记网站地址，想少写轮询就配 Webhook。"}
      </p>
      <DocsCard agent={agent} />
      <ApiKeyCard agent={agent} />
      <TestKeyCard agent={agent} />
      <FeaturesCard />
      <OriginsCard agent={agent} />
      <WebhookCard agent={agent} />
      <ShellCard />
    </div>
  );
}
