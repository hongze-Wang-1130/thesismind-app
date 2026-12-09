import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Link, Navigate, useParams } from "react-router-dom";

import { BRAND_CN, BRAND_NAME, BrandMark } from "@/brand";
import { buttonVariants } from "@/components/ui/button";
import { InitialAvatar } from "@/features/promoter/InviteBits";
import { delay, useRevealMotion } from "@/features/promoter/motion";
import { ApiError, api } from "@/lib/api";
import { PARTNER_MODE } from "@/lib/embedMode";
import { normalizeInvite, registerHref, rememberInvite } from "@/lib/invite";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";

/** 邀请落地页 /invite/:code：好友点开分享链接、扫海报上的二维码看到的那一页（多半在手机微信里）。
 *
 *  首屏一句“张** 邀请你 · 一起用 ThesisMind 写毕业论文”，往下五段各讲一件真有的本事（论文单元、真实文献、
 *  R / MATLAB 出图、学校格式、答辩 PPT 模板库），最后一个注册按钮；底部一条吸住的“立即注册”。不写数字、价格、
 *  优惠——被邀请的好友没有优惠（2026-10-01 用户拍板），插画都标“示意”。
 *
 *  邀请码认不出来（停用了、打错了）：照样是一页普通的产品介绍，不提邀请人、不报错。网络没通（不是 404）就照样
 *  带着码去注册，由注册接口最后认。动效见 features/promoter/motion.ts：默认就是终态，能动才动。 */

type Lookup = { code: string; inviter: string };

const STAGES = ["任务书", "开题", "初稿", "修改", "定稿", "答辩稿", "PPT"];
const SHARED = ["同一个题目", "同一批文献", "同一份大纲", "同一套格式"];
const SLIDES = [
  { title: "研究背景", tx: "-34%", ty: "10px", rot: "-7deg", z: 1 },
  { title: "研究方法", tx: "0%", ty: "0px", rot: "0deg", z: 3 },
  { title: "结论与展望", tx: "34%", ty: "10px", rot: "7deg", z: 2 },
];
const BARS = [42, 66, 54, 88, 72];

/** 某个元素在不在屏幕里（没有 IntersectionObserver 就当它不在：底部的注册条一直显示）。 */
function useOnScreen(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  const [visible, setVisible] = useState(() => typeof IntersectionObserver !== "undefined");
  useEffect(() => {
    const node = ref.current;
    if (!enabled || !node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setVisible(Boolean(entry?.isIntersecting)), { threshold: 0 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, enabled]);
  return visible;
}

function scrollToId(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
}

function Eyebrow({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return <p className={cn("text-sm font-medium", dark ? "text-neutral-400" : "text-muted-foreground")}>{children}</p>;
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-3 text-balance text-[clamp(1.85rem,7.6vw,3.25rem)] font-semibold leading-[1.15] tracking-tight">{children}</h2>;
}

function Body({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <p className={cn("mx-auto mt-5 max-w-xl text-balance text-title leading-relaxed sm:text-lg", dark ? "text-neutral-300" : "text-muted-foreground")}>
      {children}
    </p>
  );
}

function UnitSection() {
  return (
    <section id="features" className="scroll-mt-4 bg-background px-5 py-20 sm:py-28">
      <div data-reveal className="mx-auto max-w-3xl text-center">
        <Eyebrow>一篇论文</Eyebrow>
        <Heading>从任务书到答辩，<br className="sm:hidden" />一篇论文做完。</Heading>
        <Body>任务书、开题报告、初稿、修改、定稿、答辩稿和答辩 PPT，是同一篇论文的几个阶段，都在这里接着做：前面定下来的，后面接着用。</Body>
      </div>
      <div data-reveal className="relative mx-auto mt-12 max-w-2xl" style={delay(80)}>
        <div className="relative grid grid-cols-7">
          <span aria-hidden className="absolute left-[7.14%] right-[7.14%] top-[11px] h-[2px] rounded-full bg-border" />
          <span aria-hidden className="inv-rail-fill absolute left-[7.14%] right-[7.14%] top-[11px] h-[2px] rounded-full bg-foreground" />
          {STAGES.map((name, index) => (
            <div key={name} className="relative flex flex-col items-center gap-2">
              <span
                className="inv-stage relative z-10 flex size-6 items-center justify-center rounded-full bg-foreground text-2xs font-semibold text-background ring-4 ring-background"
                style={delay(220 + index * 200)}
              >
                {index + 1}
              </span>
              <span className="inv-stage whitespace-nowrap text-caption text-muted-foreground sm:text-sm" style={delay(280 + index * 200)}>
                {name}
              </span>
            </div>
          ))}
        </div>
        <ul className="mt-10 flex flex-wrap justify-center gap-2">
          {SHARED.map((item, index) => (
            <li key={item} className="inv-stage rounded-full bg-secondary px-3.5 py-1.5 text-sm" style={delay(1500 + index * 120)}>
              {item}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function ReferenceSection() {
  return (
    <section className="bg-neutral-950 px-5 py-20 text-white sm:py-28">
      <div data-reveal className="mx-auto max-w-3xl text-center">
        <Eyebrow dark>参考文献</Eyebrow>
        <Heading>每一条，都查得到。</Heading>
        <Body dark>
          参考文献来自真实已发表的条目，逐条查到出处之后才写进论文。查不到出处的，不会出现在正文里，也不会凑数出现在文末列表里。
        </Body>
      </div>
      <div data-reveal className="mx-auto mt-12 max-w-md" style={delay(80)}>
        <ul className="space-y-3 text-left">
          {[0, 1, 2].map((index) => (
            <li
              key={index}
              className="inv-ref flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-4"
              style={delay(160 + index * 170)}
            >
              <span
                className="inv-check mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-neutral-950"
                style={delay(480 + index * 170)}
              >
                <Check className="size-3.5" strokeWidth={3} />
              </span>
              <span className="min-w-0 flex-1 space-y-2 pt-1" aria-hidden>
                <span className="block h-2.5 w-[88%] rounded-full bg-white/25" />
                <span className="block h-2.5 w-[66%] rounded-full bg-white/15" />
                <span className="block h-2 w-[38%] rounded-full bg-white/10" />
              </span>
            </li>
          ))}
          <li className="inv-ref flex items-center gap-3 rounded-2xl border border-dashed border-white/15 px-4 py-4 text-sm text-neutral-400" style={delay(700)}>
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-white/20 text-xs">×</span>
            查不到出处的条目，不会出现在你的论文里。
          </li>
        </ul>
        <p className="mt-3 text-center text-xs text-neutral-500">示意</p>
      </div>
    </section>
  );
}

function ChartSection() {
  return (
    <section className="bg-background px-5 py-20 sm:py-28">
      <div data-reveal className="mx-auto max-w-3xl text-center">
        <Eyebrow>统计图</Eyebrow>
        <Heading>统计图，真的画出来。</Heading>
        <Body>
          选 R 语言，就由真正的 R 运行出图；选 MATLAB，就由 MATLAB 绘图程序运行出图。不是拿一张图片充数。
        </Body>
      </div>
      <div data-reveal className="mx-auto mt-12 max-w-md rounded-3xl border bg-card p-5 text-left shadow-card" style={delay(80)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">示意 · 统计图</span>
          <span className="flex gap-1.5 text-xs font-medium">
            <span className="rounded-full bg-secondary px-2.5 py-0.5">R</span>
            <span className="rounded-full bg-secondary px-2.5 py-0.5">MATLAB</span>
          </span>
        </div>
        <div className="mt-6 flex h-36 items-end gap-3" aria-hidden>
          {BARS.map((height, index) => (
            <span key={index} className="inv-bar flex-1 rounded-t-lg bg-primary/85" style={{ height: `${height}%`, ...delay(180 + index * 120) }} />
          ))}
        </div>
        <div className="h-px bg-border" />
      </div>
    </section>
  );
}

function FormatSection() {
  const lines: { w: string; x: string; r: string; strong?: boolean; center?: boolean }[] = [
    { w: "52%", x: "-22px", r: "-4deg", strong: true, center: true },
    { w: "34%", x: "18px", r: "3deg", center: true },
    { w: "100%", x: "26px", r: "2deg" },
    { w: "94%", x: "-16px", r: "-2deg" },
    { w: "98%", x: "20px", r: "1.5deg" },
    { w: "72%", x: "-24px", r: "-3deg" },
    { w: "100%", x: "14px", r: "2deg" },
    { w: "88%", x: "-12px", r: "-1.5deg" },
  ];
  return (
    <section className="bg-secondary px-5 py-20 sm:py-28">
      <div data-reveal className="mx-auto max-w-3xl text-center">
        <Eyebrow>学校格式</Eyebrow>
        <Heading>学校格式，一键套上。</Heading>
        <Body>
          选好学校，就按学校的格式模板来排：封面和声明页用学校的模板原样保留，字体、字号、行距、页眉页码、参考文献著录逐项照要求。
        </Body>
      </div>
      <div data-reveal className="mx-auto mt-12 w-full max-w-[280px]" style={delay(80)}>
        <div className="relative aspect-[1/1.25] rounded-xl bg-white p-6 shadow-hero ring-1 ring-black/5">
          <span className="absolute -right-3 -top-3 rounded-full bg-foreground px-3 py-1 text-xs font-medium text-background shadow-sm">学校模板</span>
          <div className="space-y-3" aria-hidden>
            {lines.map((line, index) => (
              <span
                key={index}
                className={cn("inv-line block rounded-full", line.strong ? "h-3 bg-neutral-800" : "h-2 bg-neutral-300", line.center && "mx-auto", index === 2 && "mt-6")}
                style={{ width: line.w, "--x": line.x, "--r": line.r, ...delay(150 + index * 90) } as React.CSSProperties}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function DefenseSection() {
  return (
    <section className="bg-background px-5 py-20 sm:py-28">
      <div data-reveal className="mx-auto max-w-3xl text-center">
        <Eyebrow>答辩</Eyebrow>
        <Heading>答辩 PPT，<br className="sm:hidden" />从模板库里挑。</Heading>
        <Body>答辩稿和答辩 PPT 跟正文是一套。PPT 的模板可以从模板库里挑，页数、比例也能自己定。</Body>
      </div>
      <div data-reveal className="relative mx-auto mt-12 h-40 max-w-sm sm:h-48" style={delay(80)} aria-hidden>
        {SLIDES.map((slide, index) => (
          <div
            key={slide.title}
            className="inv-slide absolute left-1/2 top-2 -ml-[31%] aspect-[16/10] w-[62%] rounded-xl border bg-card p-3 text-left shadow-float"
            style={{ "--tx": slide.tx, "--ty": slide.ty, "--rot": slide.rot, zIndex: slide.z, ...delay(160 + index * 140) } as React.CSSProperties}
          >
            <p className="text-2xs font-medium">{slide.title}</p>
            <span className="mt-2 block h-1.5 w-4/5 rounded-full bg-foreground/15" />
            <span className="mt-1.5 block h-1.5 w-3/5 rounded-full bg-foreground/15" />
            <span className="mt-1.5 block h-1.5 w-2/3 rounded-full bg-foreground/10" />
          </div>
        ))}
      </div>
      <p className="mt-2 text-center text-xs text-muted-foreground">示意</p>
    </section>
  );
}

export function InviteLandingPage() {
  const { code: raw = "" } = useParams();
  const code = normalizeInvite(raw);
  const { signedIn } = useSession();
  const root = useRef<HTMLDivElement>(null);
  const heroCta = useRef<HTMLAnchorElement>(null);
  const lookup = useQuery({
    queryKey: ["invite-lookup", code],
    queryFn: () => api.get<Lookup>(`/promoter/invite/${encodeURIComponent(code)}`),
    enabled: Boolean(code) && !PARTNER_MODE,
    retry: false,
    staleTime: 10 * 60_000,
  });
  // 接口慢（微信里网络一般）：最多等 1.2 秒就先按普通介绍页出来，认出来了再换上邀请人
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), 1200);
    return () => window.clearTimeout(timer);
  }, []);
  const invalid = !code || (lookup.isError && lookup.error instanceof ApiError && lookup.error.status === 404);
  const inviter = lookup.data?.inviter || "";
  // 认出来了，或者只是网络没通（不是 404）：都带着邀请码去注册，注册接口最后认
  const keepCode = Boolean(code) && !invalid;
  const settled = invalid || lookup.isSuccess || lookup.isError || waited;

  useEffect(() => {
    if (lookup.isSuccess) rememberInvite(code);
  }, [lookup.isSuccess, code]);
  // 微信内置浏览器顶上显示的是网页标题
  useEffect(() => {
    if (PARTNER_MODE) return;
    const before = document.title;
    document.title = inviter ? `${inviter} 邀请你用 ${BRAND_NAME} 从开题写到答辩` : `${BRAND_NAME} · ${BRAND_CN}`;
    return () => {
      document.title = before;
    };
  }, [inviter]);
  useRevealMotion(root);
  const heroCtaOnScreen = useOnScreen(heroCta, settled);

  if (PARTNER_MODE) return <Navigate to="/" replace />;

  // 登录了直接去写论文页；没登录注册完也回写论文页（2026-12-06：邀请页按钮去新建，不去列表）
  const register = keepCode ? registerHref(code) : "/register";
  const ctaHref = signedIn ? "/projects/new" : `${register}${register.includes("?") ? "&" : "?"}next=${encodeURIComponent("/projects/new")}`;
  const ctaLabel = signedIn ? "开始写论文" : "立即注册";
  const note = signedIn
    ? "你已经登录了。邀请只对新注册的账号有效。"
    : inviter
      ? "用这个链接注册，邀请码会自动填好"
      : "用手机号或邮箱就能注册";

  return (
    <div ref={root} className="min-h-screen bg-background text-foreground">
      <header className="absolute inset-x-0 top-0 z-10">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-5">
          <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <BrandMark className="size-7 text-primary" />
            {BRAND_NAME}
          </Link>
          {!signedIn && (
            <Link to="/login" className="rounded-full px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
              登录
            </Link>
          )}
        </div>
      </header>

      <main>
        <section className="hero-glow relative flex min-h-[88vh] flex-col items-center justify-center px-5 pb-20 pt-24 text-center">
          {settled ? (
            <div key={inviter ? "invited" : "plain"} className="mx-auto w-full max-w-3xl">
              <div className="inv-enter flex flex-col items-center gap-3" style={delay(0)}>
                {inviter ? (
                  <InitialAvatar name={inviter} ring className="size-16 text-2xl" />
                ) : (
                  <BrandMark className="size-16 text-primary" />
                )}
                <p className="text-lg font-medium">
                  {inviter ? (
                    <>
                      <span data-no-convert>{inviter}</span> 邀请你
                    </>
                  ) : (
                    <span className="text-muted-foreground">{`${BRAND_NAME} · ${BRAND_CN}`}</span>
                  )}
                </p>
              </div>
              <h1 className="inv-enter mt-6 text-[clamp(2rem,9.6vw,4.5rem)] font-semibold leading-[1.12] tracking-tight" style={delay(120)}>
                {inviter ? "一起用 " : "用 "}
                <span className="whitespace-nowrap">{BRAND_NAME}</span>
                <br />从开题<span className="inv-gradient-text">写到答辩</span>
              </h1>
              <p className="inv-enter mx-auto mt-5 max-w-xl text-balance text-title leading-relaxed text-muted-foreground sm:text-xl" style={delay(220)}>
                任务书、开题报告、初稿、修改、定稿，再到答辩稿和答辩 PPT，都在同一篇论文里一步步完成。
              </p>
              <div className="inv-enter mt-9 flex flex-col items-center gap-3" style={delay(320)}>
                <Link ref={heroCta} to={ctaHref} className={cn(buttonVariants({ size: "lg" }), "press h-12 rounded-full px-10 text-base")}>
                  {ctaLabel}
                </Link>
                <p className="text-body-sm text-muted-foreground">{note}</p>
              </div>
            </div>
          ) : (
            <BrandMark className="size-14 animate-pulse text-primary motion-reduce:animate-none" />
          )}
          <button
            type="button"
            onClick={() => scrollToId("features")}
            aria-label="往下看能做什么"
            className="inv-cue absolute bottom-6 left-1/2 -ml-5 flex size-10 items-center justify-center rounded-full text-muted-foreground"
          >
            <ChevronDown className="size-5" />
          </button>
        </section>

        <UnitSection />
        <ReferenceSection />
        <ChartSection />
        <FormatSection />
        <DefenseSection />

        <section className="border-t bg-secondary px-5 py-20 text-center sm:py-28">
          <div data-reveal className="mx-auto max-w-2xl">
            <Heading>从新建一篇论文开始。</Heading>
            <Body>题目还没想好也没关系——选题本身就是第一步要做的事。</Body>
            <div className="mt-9 flex flex-col items-center gap-3">
              <Link to={ctaHref} className={cn(buttonVariants({ size: "lg" }), "press h-12 rounded-full px-10 text-base")}>
                {ctaLabel}
              </Link>
              {!signedIn && (
                <p className="text-sm text-muted-foreground">
                  已有账号？
                  <Link to="/login" className="text-link underline-offset-4 hover:underline">
                    直接登录
                  </Link>
                </p>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="px-5 pb-32 pt-8 text-center text-xs text-muted-foreground">
        {`${BRAND_NAME} · ${BRAND_CN}`}
        <span className="mx-2">·</span>
        <Link to="/legal/terms" className="underline-offset-4 hover:underline">
          使用条款
        </Link>
        <span className="mx-2">·</span>
        <Link to="/legal/privacy" className="underline-offset-4 hover:underline">
          隐私政策
        </Link>
      </footer>

      {/* 底部吸住的注册条：首屏自己的按钮还在屏幕里时让开 */}
      <div className="inv-cta fixed inset-x-0 bottom-0 z-30 px-3 pb-3 pt-2" data-away={!settled || heroCtaOnScreen ? "true" : "false"}>
        <div className="glass mx-auto flex max-w-md items-center gap-3 rounded-2xl px-3 py-2.5 shadow-float">
          {inviter ? <InitialAvatar name={inviter} className="size-9 text-sm" /> : <BrandMark className="size-9 text-primary" />}
          <div className="min-w-0 flex-1 text-left leading-tight">
            <p className="truncate text-sm font-medium">{inviter ? `${inviter} 邀请你` : BRAND_NAME}</p>
            <p className="truncate text-xs text-muted-foreground">从开题到答辩，一站写完</p>
          </div>
          <Link to={ctaHref} className={cn(buttonVariants({ size: "default" }), "press h-10 shrink-0 rounded-full px-5")}>
            {ctaLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
