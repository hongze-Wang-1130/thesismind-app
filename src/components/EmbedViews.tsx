import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";

import { Button, buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { API_BASE, apiUrl, notifyUnauthorized, type SessionUser } from "@/lib/api";
import { useEmbed } from "@/lib/embed";
import { SHELL_CONFIG_ERROR, SHELL_MODE } from "@/lib/embedMode";
import { frameVerdict, normalizeBrand, safeImage, type EmbedBrand } from "@/lib/embedBrand";
import { useSession } from "@/lib/session";
import { bjNowParts } from "@/lib/time";
import { cn } from "@/lib/utils";

/** 白标嵌入与托管分站的几张整页与小件：换票页、登录过期页、来源不对时的品牌页、分站首页与分站打不开时的页、
 *  代理的标识和页脚。这里出现的名字、标识、颜色一律是代理的，不出现平台自己的品牌
 *  （docs/white_label_embed.md §4、docs/agent_program.md §3）。 */

/** 代理的标识：有 logo 用 logo，没有就用名字第一个字做一个主色圆角方块。 */
export function PartnerMark({ brand, className = "size-7" }: { brand: Pick<EmbedBrand, "name" | "logo_url"> | null; className?: string }) {
  // 加载失败的那个地址：换了 logo 就重新试
  const [broken, setBroken] = useState("");
  const logo = brand?.logo_url && brand.logo_url !== broken ? apiUrl(brand.logo_url) : "";
  if (logo) return <img src={logo} alt="" className={cn("shrink-0 rounded-md object-contain", className)} onError={() => setBroken(brand?.logo_url || "")} />;
  const letter = Array.from((brand?.name || "").trim())[0] || "";
  if (!letter) return <span aria-hidden className={cn("shrink-0 rounded-lg bg-muted", className)} />;
  return (
    <span aria-hidden className={cn("flex shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground", className)}>
      {letter}
    </span>
  );
}

/** 顶栏左上角：代理标识 + 代理名。名字不进翻译（代理名是专名）。 */
export function PartnerBrand() {
  const { brand } = useEmbed();
  return (
    <>
      <PartnerMark brand={brand} />
      <span className="max-w-48 truncate" data-no-convert>
        {brand?.name || ""}
      </span>
    </>
  );
}

/** 整页居中的品牌卡：换票中、过期、来源不对都用它。
 *  和冷启动的品牌页（入口页的 .boot-splash）同一套（index.css）：标识淡入、“正在打开…”时 0.6 秒后才淡出活动指示器——
 *  页面起来前后同一个位置、同一枚指示器，换过来不跳。 */
function BrandSplash({ brand, title, children }: { brand: Pick<EmbedBrand, "name" | "logo_url"> | null; title: string; children?: React.ReactNode }) {
  const loading = title === OPENING;
  return (
    <div className="brand-splash" role={loading ? "status" : undefined} aria-busy={loading || undefined}>
      <div className="flex max-w-md flex-col items-center gap-4 text-center">
        <span className="splash-in inline-flex">
          <PartnerMark brand={brand} className="size-14 text-2xl" />
        </span>
        {brand?.name && (
          <p className="text-lg font-semibold tracking-tight" data-no-convert>
            {brand.name}
          </p>
        )}
        <h1 className="text-[15px] text-muted-foreground">{title}</h1>
        {loading && <Spinner size="md" className="boot-late text-muted-foreground" />}
        {children}
      </div>
    </div>
  );
}

const OPENING = "正在打开…";

/** 回到代理网站：整个顶层页面跳过去（在代理网站的 iframe 里也一样），新开窗口没有意义。 */
function ReturnButton({ name, returnUrl }: { name: string; returnUrl: string }) {
  if (!returnUrl) return null;
  return (
    <a href={returnUrl} target="_top" rel="noopener" className={cn(buttonVariants({ size: "lg" }), "mt-2 rounded-full")}>
      {name ? `回到${name}` : "回到原网站"}
    </a>
  );
}

/** 嵌入模式下没有登录页：会话过期（或根本没有会话）就是这一页。
 *  reason：expired 会话过期；ticket 链接失效（用过了、不对）；ticket_expired 链接开得太晚、过了有效期。 */
export function EmbedExpired({ reason = "expired" }: { reason?: "expired" | "ticket" | "ticket_expired" }) {
  const { brand, name, returnUrl } = useEmbed();
  const where = name || "原网站";
  const title =
    reason === "ticket"
      ? `这个链接已经失效，请回到${where}重新打开`
      : reason === "ticket_expired"
        ? `这个链接已经过期，请回到${where}重新打开`
        : `登录已过期，请回到${where}重新打开`;
  return (
    <BrandSplash brand={brand} title={title}>
      <ReturnButton name={name} returnUrl={returnUrl} />
    </BrandSplash>
  );
}

/** 换票时临时出的问题（限流、服务暂时不可用、网络断了）：票据多半还没用掉，就地再试一次（有 Retry-After 就先倒数）。 */
function ExchangeTrouble({
  brand,
  failure,
  retryAfter,
  onRetry,
}: {
  brand: EmbedBrand | null;
  failure: "rate_limited" | "unavailable" | "network";
  retryAfter: number;
  onRetry: () => void;
}) {
  const { name, returnUrl } = useEmbed();
  const [wait, setWait] = useState(() => Math.max(0, Math.min(Math.round(retryAfter) || 0, 60)));
  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((left) => left - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);
  const title =
    failure === "rate_limited"
      ? "请求有点频繁，请稍等一下再试"
      : failure === "unavailable"
        ? "服务暂时不可用，请稍后再试"
        : "网络不太好，没能打开";
  return (
    <BrandSplash brand={brand} title={title}>
      <Button className="rounded-full" disabled={wait > 0} onClick={onRetry}>
        {wait > 0 ? `${wait} 秒后可以再试` : "再试一次"}
      </Button>
      <ReturnButton name={name} returnUrl={returnUrl} />
    </BrandSplash>
  );
}

/** 框着我们的页面不是这家代理登记过的网站：只给品牌页，不渲染工作台（防止被别人的网站框进去点按钮）。 */
function EmbedBlocked({ brand }: { brand: EmbedBrand | null }) {
  const where = brand?.name || "代理";
  return <BrandSplash brand={brand} title={`请从${where}的网站打开`} />;
}

/** 嵌入模式下整个工作台外面套这一层：没有会话 → 过期页；来源不对 → 品牌页；品牌还在读 → 先别露出工作台。 */
export function EmbedGate({ children }: { children: React.ReactNode }) {
  const { signedIn } = useSession();
  const { brand, loading, frame } = useEmbed();
  if (!signedIn) return <EmbedExpired />;
  if (loading) return <BrandSplash brand={brand} title={OPENING} />;
  if (frame === "blocked") return <EmbedBlocked brand={brand} />;
  return <>{children}</>;
}

type ExchangeReply = { token: string; user?: SessionUser | null; brand?: unknown; return_url?: string; features?: unknown };

/** 换票没换成是哪一种（门户对账 P2-24：以前不论什么错都说“链接已失效”）：
 *  invalid 用过 / 不对（401 ticket_invalid）、expired 开得太晚（401 ticket_expired）、rate_limited 太频繁（429）、
 *  unavailable 服务端出错或发版重启（5xx、回包不对）、network 根本没连上。后三种票据多半还没用掉，可以就地再试。 */
type ExchangeFailure = "invalid" | "expired" | "rate_limited" | "unavailable" | "network";

class ExchangeError extends Error {
  failure: ExchangeFailure;
  retryAfter: number;
  constructor(failure: ExchangeFailure, retryAfter = 0) {
    super(failure);
    this.failure = failure;
    this.retryAfter = retryAfter;
  }
}

function exchangeFailure(status: number, payload: unknown): ExchangeFailure {
  if (status === 429) return "rate_limited";
  const detail = (payload as { detail?: unknown } | null)?.detail;
  const code = detail && typeof detail === "object" ? String((detail as { code?: unknown }).code ?? "") : "";
  if (code === "ticket_expired") return "expired";
  if (status >= 400 && status < 500) return "invalid";
  return "unavailable";
}

// 一张票据只能换一次：开发模式下 StrictMode 会把副作用跑两遍，第二遍必须拿到同一个结果，而不是再换一次被拒
let exchanging: { ticket: string; promise: Promise<ExchangeReply> } | null = null;

function exchangeTicket(ticket: string): Promise<ExchangeReply> {
  if (exchanging?.ticket === ticket) return exchanging.promise;
  const promise = fetch(`${API_BASE}/embed/exchange`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticket }),
  }).then(
    async (response) => {
      const payload = await response.json().catch(() => null);
      if (response.ok && payload?.token) return payload as ExchangeReply;
      throw new ExchangeError(exchangeFailure(response.status, payload), Number(response.headers.get("Retry-After")) || 0);
    },
    () => {
      throw new ExchangeError("network");
    },
  );
  exchanging = { ticket, promise };
  return promise;
}

/** 再试一次之前把上一次（失败的）结果忘掉，不然拿到的还是同一个失败 */
function forgetExchange(ticket: string) {
  if (exchanging?.ticket === ticket) exchanging = null;
}

/** 片段（#ticket=…&agent=…）里的东西。票据放片段里，不进服务器日志、不进 Referer。 */
function readFragment(): { ticket: string; agent: string } {
  const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const query = new URLSearchParams(window.location.search);
  return { ticket: fragment.get("ticket") || "", agent: fragment.get("agent") || query.get("agent") || "" };
}

/** /embed/start#ticket=…：换票 → 写会话 → 清掉片段 → 进 /embed/projects。
 *  代理在同一个 iframe 里换一张新票重开（只改了 #片段，浏览器不重新加载页面）也要接得住：盯着 hashchange。 */
export function EmbedStartPage() {
  const navigate = useNavigate();
  const { signIn, signedIn } = useSession();
  const { brand, remember } = useEmbed();
  const [state, setState] = useState<"working" | "failed" | "blocked" | "none">("working");
  const [failure, setFailure] = useState<{ kind: ExchangeFailure; retryAfter: number }>({ kind: "invalid", retryAfter: 0 });
  const [shown, setShown] = useState<EmbedBrand | null>(brand);
  // 已经处理过的票据（空串 = 这一页还什么都没处理过）
  const handled = useRef("");
  const [hashTick, setHashTick] = useState(0);
  // 「再试一次」：片段里的票据早就清掉了，拿 handled 里记着的那一张再换（限流、服务暂时不可用时票据多半还没用掉）
  const retrying = useRef(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    const onHash = () => setHashTick((value) => value + 1);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    const { ticket: fresh, agent } = readFragment();
    // 先把票据从地址栏和历史记录里拿掉：一次性的东西不留在任何地方（换没换成都一样）
    if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    const retry = retrying.current && !fresh && handled.current !== "" && handled.current !== "-";
    retrying.current = false;
    const ticket = fresh || (retry ? handled.current : "");
    if (!ticket) {
      if (handled.current) return;
      handled.current = "-";
      if (signedIn) navigate("/projects", { replace: true });
      else setState("none");
      return;
    }
    if (handled.current === ticket && !retry) return;
    handled.current = ticket;
    if (retry) forgetExchange(ticket);
    setState("working");
    // 换新票就不再沿用这台浏览器里上一次的嵌入会话：票据开给谁，进来的就是谁
    notifyUnauthorized();
    if (agent) {
      fetch(`${API_BASE}/embed/brand/public?agent=${encodeURIComponent(agent)}`)
        .then((response) => (response.ok ? response.json() : null))
        .then((value) => {
          const preview = normalizeBrand(value);
          if (preview) setShown((current) => current ?? preview);
        })
        .catch(() => {});
    }
    exchangeTicket(ticket)
      .then((reply) => {
        // 换票途中又来了一张新票：以新的为准，这一张的结果不要了
        if (handled.current !== ticket) return;
        // 「代理可用的功能」开关和品牌一起记下（毕设开发 / 成品显不显示看它）
        const brand = reply.brand && typeof reply.brand === "object" ? { ...(reply.brand as object), features: reply.features } : reply.brand;
        const next = remember(brand, reply.return_url);
        if (next) setShown(next);
        // 来源不对：令牌不落地、不进工作台
        if (frameVerdict(next?.allowed_origins ?? []) === "blocked") {
          setState("blocked");
          return;
        }
        signIn(reply.token, reply.user ?? null);
        navigate("/projects", { replace: true });
      })
      .catch((caught: unknown) => {
        if (handled.current !== ticket) return;
        setFailure(
          caught instanceof ExchangeError ? { kind: caught.failure, retryAfter: caught.retryAfter } : { kind: "unavailable", retryAfter: 0 },
        );
        setState("failed");
      });
  }, [navigate, remember, signIn, signedIn, hashTick, retryTick]);

  if (state === "failed") {
    if (failure.kind === "invalid") return <EmbedExpired reason="ticket" />;
    if (failure.kind === "expired") return <EmbedExpired reason="ticket_expired" />;
    return (
      <ExchangeTrouble
        key={retryTick}
        brand={shown}
        failure={failure.kind}
        retryAfter={failure.retryAfter}
        onRetry={() => {
          retrying.current = true;
          setRetryTick((value) => value + 1);
        }}
      />
    );
  }
  if (state === "none") return <EmbedExpired />;
  if (state === "blocked") return <EmbedBlocked brand={shown} />;
  return <BrandSplash brand={shown} title={OPENING} />;
}

/** 嵌入模式的页脚：只有代理名、代理自己的服务条款（填了才有）和语言。平台的联系方式、法律页、目录都不出现。 */
export function EmbedFooter() {
  const { brand } = useEmbed();
  const year = bjNowParts().year;
  return (
    <footer className="border-t bg-secondary text-xs text-muted-foreground">
      <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-4 sm:flex-row sm:items-center">
        <p>
          © {year} <span data-no-convert>{brand?.name || ""}</span>
        </p>
        {brand?.legal_url && (
          <a href={brand.legal_url} target="_blank" rel="noopener noreferrer" className="hover:text-foreground hover:underline underline-offset-4 sm:ml-6">
            服务条款
          </a>
        )}
        <LocaleSwitcher className="sm:ml-auto" />
      </div>
    </footer>
  );
}

/** 代理的联系方式：文字、二维码、链接，填了哪样显示哪样。个人中心「联系客服」（/account/service）、
 *  直营站上代理客户的“联系某某充值”抽屉都用它。 */
export function PartnerContact({ brand }: { brand: EmbedBrand | null }) {
  const contact = brand?.contact;
  const qr = apiUrl(safeImage(contact?.qr_url));
  const nothing = !contact?.text && !qr && !contact?.url;
  return (
    <div className="space-y-4 text-sm">
      {contact?.text && <p className="whitespace-pre-wrap text-[15px] leading-relaxed" data-no-convert>{contact.text}</p>}
      {qr && (
        <figure className="w-44">
          <img src={qr} alt="二维码" className="aspect-square w-full rounded-2xl border bg-white object-contain p-2" />
          <figcaption className="mt-2 text-center text-xs text-muted-foreground">扫码联系</figcaption>
        </figure>
      )}
      {contact?.url && (
        <a href={contact.url} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: "outline" }), "rounded-full px-5")}>
          打开联系页面 ›
        </a>
      )}
      {nothing && <p className="text-muted-foreground">{`请回到${brand?.name || "原网站"}联系客服充值。`}</p>}
    </div>
  );
}

// ── 托管分站（/s/<编号>/、子域名、自有域名、前端部署包） ─────────────────────────────────────

/** 分站外面套这一层：站点还在认 → 品牌页“正在打开”；没有这个站点 / 站点暂停 / config.js 写错 → 说清楚的整页。
 *  不是分站就原样渲染。 */
export function SiteGate({ children }: { children: React.ReactNode }) {
  const { site, siteStatus, brand } = useEmbed();
  if (!site || siteStatus === "ready") return <>{children}</>;
  if (siteStatus === "loading") return <BrandSplash brand={brand} title={OPENING} />;
  if (siteStatus === "config") return <BrandSplash brand={null} title={SHELL_CONFIG_ERROR || "config.js 配置不对"} />;
  if (siteStatus === "closed") return <BrandSplash brand={brand} title="这个网站暂停服务了，请联系提供这个网站的老师或客服" />;
  if (siteStatus === "error") {
    // 前端部署包连不上平台接口，十有八九是网站地址没登记进“允许的来源域名”（浏览器按跨域拦下了）
    const title = SHELL_MODE
      ? "连不上平台接口：请确认这个网站的 https 地址已经登记在代理后台「开发对接 → 允许的来源域名」里"
      : "网络不太好，没能打开这个网站";
    return (
      <BrandSplash brand={brand} title={title}>
        <Button className="rounded-full" onClick={() => window.location.reload()}>
          刷新再试
        </Button>
      </BrandSplash>
    );
  }
  return <BrandSplash brand={null} title="没有找到这个网站，请检查地址是否正确" />;
}

const SITE_FEATURES = [
  { title: "按学校模板排版", body: "选好学校的格式模板，封面、目录、页眉页码按要求排好，交付可以直接改的 Word。" },
  { title: "参考文献真实可查", body: "文献来自学术平台上真实发表的条目，逐条查到出处后才写进正文和文末列表。" },
  { title: "要哪样做哪样", body: "任务书、开题报告、文献综述、正文、答辩 PPT 在同一篇论文里接着做，已经有的传上来，资料不用反复填。" },
];

/** 分站首页：代理的品牌 + 这里能做什么 + 注册 / 登录；登录了直接进论文单元。不出现平台的名字。 */
export function SiteHome() {
  const { brand } = useEmbed();
  const { signedIn } = useSession();
  if (signedIn) return <Navigate to="/projects" replace />;
  return (
    <section className="relative overflow-hidden">
      <div className="mx-auto flex max-w-3xl flex-col items-center px-4 pb-12 pt-14 text-center sm:pt-20">
        <PartnerMark brand={brand} className="announce-in size-16 text-2xl" />
        <h1 className="announce-in mt-5 text-3xl font-semibold tracking-tight sm:text-4xl" style={{ animationDelay: "60ms" }} data-no-convert>
          {brand?.name || ""}
        </h1>
        <p className="announce-in mt-3 max-w-xl text-[15px] leading-relaxed text-muted-foreground" style={{ animationDelay: "120ms" }}>
          从选题到答辩，在一个地方写完。
        </p>
        <div className="announce-in mt-7 flex w-full flex-col gap-2 sm:w-auto sm:flex-row" style={{ animationDelay: "180ms" }}>
          <Link to={`/register?next=${encodeURIComponent("/projects/new")}`} className={cn(buttonVariants({ size: "lg" }), "rounded-full px-7")}>
            开始写论文
          </Link>
          <Link to="/login" className={cn(buttonVariants({ size: "lg", variant: "outline" }), "rounded-full px-7")}>
            我有账号，登录
          </Link>
        </div>
      </div>
      <div className="mx-auto grid max-w-4xl gap-3 px-4 pb-20 sm:grid-cols-3">
        {SITE_FEATURES.map((item, index) => (
          <div
            key={item.title}
            className="announce-in rounded-2xl border bg-card/70 p-5 backdrop-blur"
            style={{ animationDelay: `${240 + index * 70}ms` }}
          >
            <p className="text-sm font-semibold">{item.title}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
