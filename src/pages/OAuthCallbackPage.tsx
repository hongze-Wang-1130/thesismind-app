import { ParticleField } from "@/components/ParticleField";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { BRAND_NAME, BrandMark } from "@/brand";
import { notifyAccountGate } from "@/lib/api";
import { safeNext } from "@/lib/safeNext";
import { useSession } from "@/lib/session";
import { callbackErrorMessage, exchangeTicket, providerName, ExchangeError, type ExchangeReply } from "@/lib/socialLogin";
import { ConsentCheckbox, consentLinks, consentMissingMessage, consentVersion } from "@/components/ConsentCheckbox";
import { ProviderIcon } from "@/components/SocialLogin";
import { WeChatPhoneForm, useMpFinish } from "@/components/WeChatMpLogin";
import { MP_PROVIDER, MpError, exchangeMp, markAutoTried } from "@/lib/wechatMp";
import { fetchSecurityPolicy } from "@/components/VerificationFields";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

/** 第三方登录回来落在这一页：`/oauth/callback#ticket=…`（登录）、`#linked=wechat`（个人中心绑定成功）、`#error=…`。
 *
 *  票据放在 # 片段里（不进服务器日志、不进 Referer），一进页面就从地址栏和历史记录里拿掉。
 *  - 这个第三方账号已经绑着账号：直接换登录令牌，回到原来要去的页面；
 *  - 第一次用它登录：先问一句——新建账号，还是“我已有账号，先登录再绑定”（已有账号的人点错了不会凭空多一个号；
 *    系统从不按邮箱把它自动并进老账号）。
 */

type Fragment = { ticket: string; error: string; linked: string; provider: string; mode: string };

function readFragment(): Fragment {
  const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  return {
    ticket: fragment.get("ticket") || "",
    error: fragment.get("error") || "",
    linked: fragment.get("linked") || "",
    provider: fragment.get("provider") || fragment.get("linked") || "",
    mode: fragment.get("mode") || "",
  };
}

type Pending = Extract<ExchangeReply, { pending: true }>;

// 第一次用第三方登录、新建账号：和密码注册一样要本人勾选同意条款（2026-10-03 后台审计 P2-14）。这一页只在平台直营站上
const CONSENT = consentLinks();

/** 账号被停用（换票时服务端回 403 oauth_account_disabled，或回调片段里 #error=account_disabled）：
 *  和密码登录一样去“账号已停用”说明页（lib/session.tsx 登记的 account_disabled 处理：清会话、整页跳转）。 */
function disabledAccount(code: string, message = ""): boolean {
  if (code !== "account_disabled" && code !== "oauth_account_disabled") return false;
  return notifyAccountGate(403, { code: "account_disabled", message });
}

export function OAuthCallbackPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const { signIn } = useSession();
  // 片段只读一次：StrictMode 下初始化函数跑两遍也都在清掉片段之前
  const [fragment] = useState(readFragment);
  const [state, setState] = useState<"working" | "confirm" | "creating" | "phone" | "error">(fragment.error ? "error" : "working");
  // 服务号登录（微信里静默授权回来，wechat_mp）：没绑过的先验手机号；“暂不登录”回原处接着逛
  const mpFinish = useMpFinish();
  const [mpNext, setMpNext] = useState("/");
  const [pending, setPending] = useState<Pending | null>(null);
  const [message, setMessage] = useState(fragment.error ? callbackErrorMessage(fragment.error, fragment.provider) : "");
  const [agreed, setAgreed] = useState(false);
  const [consentMissing, setConsentMissing] = useState(false);
  const consentBox = useRef<HTMLInputElement>(null);
  const handled = useRef(false);
  // 新账号建好后那句“绑手机，换设备时也能用短信登录”：只在验证码登录真能用时这么说（后台开着、短信发得出去，
  // 2026-10-04 前后端对账 P1-4）。进页面就去问，和换票同时进行
  const [policy] = useState(() => fetchSecurityPolicy());

  useEffect(() => {
    // 一次性的东西不留在地址栏和历史记录里（换没换成都一样）
    if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname);
  }, []);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    if (fragment.linked) {
      client.invalidateQueries({ queryKey: ["account-oauth"] });
      toast.success(`已绑定${providerName(fragment.linked)}`, "以后可以用它一键登录这个账号。");
      // 绑定是在「账号与安全」里发起的，绑完回到那一页（个人中心分页以后，回 /account 会落在概览上）
      navigate("/account/security", { replace: true });
      return;
    }
    if (fragment.error) {
      disabledAccount(fragment.error);
      return;
    }
    if (!fragment.ticket) {
      setMessage(callbackErrorMessage("state_invalid", fragment.provider));
      setState("error");
      return;
    }
    if (fragment.provider === MP_PROVIDER) {
      markAutoTried();
      exchangeMp(fragment.ticket)
        .then((reply) => {
          if ("token" in reply) {
            mpFinish(reply);
            return;
          }
          setMpNext(safeNext(reply.next, "/"));
          setState("phone");
        })
        .catch((caught: Error) => {
          if (caught instanceof MpError && disabledAccount(caught.code, caught.message)) return;
          setMessage(caught.message);
          setState("error");
        });
      return;
    }
    exchangeTicket(fragment.ticket)
      .then((reply) => {
        if (reply.pending) {
          setPending(reply);
          setState("confirm");
        } else {
          finish(reply);
        }
      })
      .catch((caught: Error) => {
        if (caught instanceof ExchangeError && disabledAccount(caught.code, caught.message)) return;
        setMessage(caught.message);
        setState("error");
      });
    // 只在进页面时跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function finish(reply: Exclude<ExchangeReply, { pending: true }>) {
    signIn(reply.token, reply.user ?? null);
    if (reply.created) {
      void policy.then((current) => {
        const smsLogin = Boolean(current?.sms_login) && current?.sms_available !== false;
        toast.success(
          `欢迎来到${BRAND_NAME}`,
          smsLogin ? "账号建好了。建议到个人中心绑定手机号，换设备时也能用短信登录。" : "账号建好了。建议到个人中心绑定手机号。",
        );
      });
    } else {
      toast.success("已登录");
    }
    if (reply.notice === "email_in_use") {
      toast.info("这个邮箱已经注册过账号", "新账号没有填这个邮箱。如果那是你以前的账号，可以退出后用原来的方式登录，再去绑定。");
    }
    navigate(safeNext(reply.next), { replace: true });
  }

  function create() {
    if (!fragment.ticket) return;
    // 新建账号前要本人勾选同意条款：没勾就说清楚、不建
    if (CONSENT.length && !agreed) {
      setConsentMissing(true);
      consentBox.current?.focus();
      return;
    }
    setState("creating");
    // 勾了同意条款：把那一版一起交上去，服务端和时间一起记在新账号上（和注册页、验证码登录同一套）
    exchangeTicket(fragment.ticket, true, CONSENT.length && agreed ? consentVersion() : "")
      .then((reply) => {
        if (reply.pending) throw new Error("这次登录已经失效，请回到登录页重新点一次");
        finish(reply);
      })
      .catch((caught: Error) => {
        if (caught instanceof ExchangeError && disabledAccount(caught.code, caught.message)) return;
        setMessage(caught.message);
        setState("error");
      });
  }

  const name = providerName(pending?.provider || fragment.provider);
  const linkMode = fragment.mode === "link";

  return (
    <div className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-16">
      <ParticleField center={[0.5, 0.5]} quiet={[0.2, 0.26]} density={0.85} />
      <Link to="/" className="absolute left-5 top-5 flex max-w-[60vw] items-center gap-2 font-semibold tracking-tight">
        <BrandMark className="size-7 text-primary" />
        {BRAND_NAME}
      </Link>
      <ThemeToggle className="absolute right-5 top-5" />
      <div className="glass-panel announce-in w-full max-w-md rounded-3xl p-6 sm:p-8" aria-live="polite">
        {state === "phone" && (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <ProviderIcon provider={MP_PROVIDER} framed className="size-11" />
              <h1 className="text-xl font-semibold tracking-tight">验证手机号</h1>
            </div>
            <WeChatPhoneForm ticket={fragment.ticket} onSignedIn={mpFinish} onSkip={() => navigate(mpNext, { replace: true })} />
          </div>
        )}

        {state === "working" && (
          <div className="flex flex-col items-center gap-4 py-6 text-center">
            <ProviderIcon provider={fragment.provider} framed className="size-14 animate-pulse motion-reduce:animate-none" />
            <p className="text-sm text-muted-foreground">正在用{name}登录…</p>
          </div>
        )}

        {(state === "confirm" || state === "creating") && pending && (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <ProviderIcon provider={pending.provider} framed className="size-11" />
              <div className="min-w-0">
                <h1 className="text-xl font-semibold tracking-tight">第一次用{name}登录</h1>
                {pending.display_name && (
                  <p className="truncate text-sm text-muted-foreground">
                    {name}昵称：<span data-no-convert>{pending.display_name}</span>
                  </p>
                )}
              </div>
            </div>
            <p className="text-sm text-muted-foreground">这个{name}还没有绑定账号。可以直接新建一个账号；如果你以前用手机号或邮箱注册过，建议先登录原账号，再到个人中心绑定{name}，论文和余额都在原账号里。</p>
            {pending.email_in_use && (
              <p className="rounded-xl bg-warning/10 px-3 py-2 text-sm ring-1 ring-warning/30">
                这个 {name} 邮箱已经注册过账号——多半是你以前用邮箱注册的。系统不会自动把它们并在一起：先登录原账号再绑定更合适。
              </p>
            )}
            <div className="space-y-2">
              <ConsentCheckbox
                ref={consentBox}
                id="oauth-consent"
                links={CONSENT}
                checked={agreed}
                invalid={consentMissing && !agreed}
                onChange={(value) => {
                  setAgreed(value);
                  if (value) setConsentMissing(false);
                }}
              />
              {consentMissing && !agreed && <p className="text-sm text-destructive">{consentMissingMessage(CONSENT)}</p>}
              <Button className="w-full" size="lg" loading={state === "creating"} onClick={create}>
                新建账号并登录
              </Button>
              <Link to="/login?next=%2Faccount" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full")}>
                我已有账号，先登录再绑定
              </Link>
            </div>
          </div>
        )}

        {state === "error" && (
          <div className="space-y-5">
            <h1 className="text-xl font-semibold tracking-tight">{linkMode ? `没有绑定${name}` : "没有登录成功"}</h1>
            <p className="text-sm text-muted-foreground">{message || callbackErrorMessage("", fragment.provider)}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              {linkMode ? (
                <Link to="/account/security" className={cn(buttonVariants({ size: "lg" }), "w-full sm:flex-1")}>
                  回账号与安全
                </Link>
              ) : (
                <Link to="/login" className={cn(buttonVariants({ size: "lg" }), "w-full sm:flex-1")}>
                  回到登录页
                </Link>
              )}
              <Link to="/" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full sm:flex-1")}>
                回首页
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
