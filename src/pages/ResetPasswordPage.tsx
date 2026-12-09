import { ParticleField } from "@/components/ParticleField";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Check, ChevronDown } from "lucide-react";

import { BRAND_NAME, BRAND_TAGLINE, BrandMark } from "@/brand";
import { api } from "@/lib/api";
import { PARTNER_MODE } from "@/lib/embedMode";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { PartnerBrand } from "@/components/EmbedViews";
import { BackLink } from "@/components/BackLink";
import { SupportContact } from "@/components/SupportContact";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { TextButton } from "@/components/ui/text-button";
import { ThemeToggle } from "@/components/ThemeToggle";
import { toast } from "@/components/ui/toast";
import { apiErrorCode } from "@/components/CaptchaDialog";
import { SmsCodeInput, fetchSecurityPolicy, plainPhone, useSmsCode } from "@/components/VerificationFields";

/** 找回密码（忘记密码）。登录页「忘记密码？」进来，照淘宝、京东、阿里云的做法分两步：
 *
 *  1. 验证手机号：填注册或绑定的手机号 →「获取验证码」先过图形验证弹窗 → 填短信码 →「下一步」（换一张 10 分钟内有效的凭证，
 *     /auth/sms/verify，purpose=reset_password）；
 *  2. 设置新密码：输两次 →「确认重置」（POST /auth/password/reset）。成功后不自动登录：提示“密码已重置，请用新密码登录”，
 *     回登录页、手机号填好。服务端同时吊销了这个账号的全部登录，别的设备也要用新密码重新登录。
 *
 *  第二步有「上一步」（2026-10-06）：回到第一步看看、改个号码。手机号没改就不用再收一次验证码（第一步换到的凭证还在、
 *  10 分钟内有效），直接「下一步」回来；改了号码才要重新获取。
 *
 *  发码时号码没注册（管理员的号也这么回，管理员不走自助找回）→ 手机号下面“这个手机号还没有注册”+「去注册」，不发短信。
 *  只绑了邮箱、没绑手机的账号找不回（还没有邮件通道）：给客服入口——直营是平台的邮箱、微信（和页脚同一份），
 *  托管分站的客服是这家代理。白标嵌入没有这一页（路由直接回工作台，账号由代理开、代理管）。
 */

const PHONE_RE = /^1[3-9]\d{9}$/;
const STEPS = ["验证手机号", "设置新密码"] as const;

type Step = "verify" | "password";

/** 登录页带过来的账号（放在路由的 state 里，不进地址栏）：是手机号就填上，邮箱不填（只能用手机号找回）。 */
function carriedPhone(state: unknown): string {
  const value = state && typeof state === "object" ? (state as { account?: unknown }).account : "";
  const phone = typeof value === "string" && value.length <= 64 ? plainPhone(value) : "";
  return PHONE_RE.test(phone) ? phone : "";
}

function maskPhone(phone: string): string {
  return phone.length === 11 ? `${phone.slice(0, 3)}****${phone.slice(7)}` : phone;
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signedIn, signOut } = useSession();
  const [step, setStep] = useState<Step>("verify");
  const [phone, setPhone] = useState(() => carriedPhone(location.state));
  const [code, setCode] = useState("");
  const [token, setToken] = useState("");
  // 凭证是给哪个号换的：「上一步」回去没改号码，「下一步」就直接用它，不用再收一次验证码
  const [verifiedFor, setVerifiedFor] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const number = plainPhone(phone);
  const sms = useSmsCode({ phone: number, purpose: "reset_password" });
  // 短信通道没配好（或生产环境还是控制台假通道）：验证码发不出去，第一步就别让客户填号等短信，直接给客服入口
  const [smsAvailable, setSmsAvailable] = useState(true);
  useEffect(() => {
    let alive = true;
    fetchSecurityPolicy().then((policy) => {
      if (alive && policy && policy.sms_available === false) setSmsAvailable(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  // 发码时服务端说这个号没注册（409 phone_not_registered）：记下是哪个号，在手机号下面说、给「去注册」，
  // 不在验证码下面再说一遍；改了号码这句就收起
  const [unregistered, setUnregistered] = useState("");
  const latest = useRef(number);
  useEffect(() => {
    latest.current = number;
  }, [number]);
  const { sendError, setNote } = sms;
  useEffect(() => {
    if (apiErrorCode(sendError) !== "phone_not_registered") return;
    setUnregistered(latest.current);
    setNote(null);
  }, [sendError, setNote]);
  const showUnregistered = Boolean(unregistered) && unregistered === number;
  // 带着 ?next= 来的，回登录页时原样带回去：登录完照样去原来要去的地方
  const search = location.search;

  async function verifyPhone(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!PHONE_RE.test(number)) return setError("请填写 11 位手机号");
    if (token && verifiedFor === number) {
      setStep("password");
      return;
    }
    if (code.length !== 6) return setError("先获取并填写 6 位验证码");
    setBusy(true);
    try {
      setToken(await sms.verify(code));
      setVerifiedFor(number);
      setStep("password");
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function backToVerify(message = "") {
    setStep("verify");
    setToken("");
    setVerifiedFor("");
    setCode("");
    setPassword("");
    setConfirm("");
    setError(message);
  }

  async function resetPassword(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (password.length < 8) return setError("新密码至少 8 位");
    if (password !== confirm) return setError("两次输入的新密码不一样");
    setBusy(true);
    try {
      await api.post<{ ok: boolean }>("/auth/password/reset", { phone: number, verification_token: token, new_password: password });
      // 服务端吊销了这个账号的全部登录。本机要是还登着（登着也可能忘了密码），一起退出，登录页才不会把人直接送走
      if (signedIn) signOut();
      toast.success("密码已重置，请用新密码登录");
      navigate(`/login${search}`, { replace: true, state: { account: number } });
    } catch (caught) {
      // 凭证 10 分钟内有效、只能用一次：过期了回第一步重新获取验证码
      if (apiErrorCode(caught) === "verification_required") backToVerify("验证已过期，请重新获取验证码");
      else setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const stepIndex = step === "verify" ? 0 : 1;

  return (
    <div className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-16">
      <ParticleField center={[0.5, 0.5]} quiet={[0.2, 0.26]} density={0.85} />
      {/* 和登录页一样：整页只有这张卡，左上角回首页 */}
      <Link to="/" className="absolute left-5 top-5 flex max-w-[60vw] items-center gap-2 font-semibold tracking-tight">
        {PARTNER_MODE ? (
          <PartnerBrand />
        ) : (
          <>
            <BrandMark className="size-7 text-primary" />
            {BRAND_NAME}
            <span className="hidden text-xs font-normal text-muted-foreground sm:inline">· {BRAND_TAGLINE}</span>
          </>
        )}
      </Link>
      <ThemeToggle className="absolute right-5 top-5" />
      <div className="glass-panel announce-in w-full max-w-md rounded-3xl p-6 sm:p-8">
        {/* 全站同一个「返回」：从登录页「忘记密码？」点进来的退回登录页，直接打开的也去登录页 */}
        <BackLink className="-mt-2" breadcrumb={false} />
        <h1 className="text-2xl font-semibold tracking-tight">找回密码</h1>
        <ol className="mt-5 grid grid-cols-2 gap-3" aria-label="找回密码的步骤">
          {STEPS.map((label, index) => {
            const active = index === stepIndex;
            const done = index < stepIndex;
            return (
              <li key={label} aria-current={active ? "step" : undefined} className="space-y-1.5">
                <span className={cn("block h-1 rounded-full transition-colors duration-300", active || done ? "bg-primary" : "bg-muted")} />
                <span className={cn("flex items-center gap-1.5 text-xs", active ? "font-medium text-foreground" : "text-muted-foreground")}>
                  {done ? <Check className="size-3.5 text-[var(--success)]" aria-hidden /> : <span className="tabular-nums">{index + 1}</span>}
                  {label}
                </span>
              </li>
            );
          })}
        </ol>

        {step === "verify" && !smsAvailable ? (
          <div className="mt-6 space-y-3 text-sm" data-testid="reset-sms-unavailable">
            <p>短信验证暂时不可用，现在没法用手机号自助找回。请联系客服，说明要找回的账号，核实后帮你处理。</p>
            <div className="rounded-2xl bg-muted/60 p-4">
              <SupportContact />
            </div>
          </div>
        ) : step === "verify" ? (
          <form className="mt-6 space-y-4" onSubmit={verifyPhone}>
            <div className="space-y-2">
              <Label htmlFor="reset-phone">手机号</Label>
              <Input
                id="reset-phone"
                inputMode="tel"
                autoComplete="tel"
                autoFocus={!phone}
                maxLength={20}
                placeholder="注册或绑定的手机号"
                value={phone}
                aria-invalid={showUnregistered || undefined}
                onChange={(event) => setPhone(event.target.value)}
              />
              {showUnregistered && (
                <p className="bubble-in text-xs text-destructive" data-testid="phone-not-registered">
                  这个手机号还没有注册
                  <Link
                    to={`/register${search}`}
                    state={{ account: unregistered }}
                    className="ml-2 font-medium text-link underline-offset-4 hover:underline"
                  >
                    去注册
                  </Link>
                </p>
              )}
            </div>
            <SmsCodeInput
              sms={sms}
              code={code}
              onCode={setCode}
              id="reset-code"
              hint={sms.phoneOk ? undefined : "先填好 11 位手机号再获取验证码"}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button
              type="submit"
              className="w-full"
              size="lg"
              loading={busy}
              disabled={!sms.phoneOk || (code.length !== 6 && !(token && verifiedFor === number))}
            >
              下一步
            </Button>
          </form>
        ) : (
          <form className="mt-6 space-y-4" onSubmit={resetPassword}>
            {/* 浏览器的密码管理器按账号存密码：放一个看不见的用户名框，新密码记在这个手机号名下 */}
            <input type="text" autoComplete="username" className="hidden" tabIndex={-1} aria-hidden readOnly value={number} />
            <p className="text-sm text-muted-foreground">
              {`为 ${maskPhone(number)} 的账号设置新密码`}
              <TextButton className="ml-2 align-baseline text-link hover:text-link" onClick={() => backToVerify()}>
                换个手机号
              </TextButton>
            </p>
            <div className="space-y-2">
              <Label htmlFor="reset-new">新密码</Label>
              <PasswordInput
                id="reset-new"
                autoComplete="new-password"
                autoFocus
                placeholder="至少 8 位"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="reset-confirm">再输一次新密码</Label>
              <PasswordInput
                id="reset-confirm"
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            {/* 「上一步」回到验证手机号：填过的号码、验证码都还在，号码没改就直接「下一步」回来 */}
            <div className="flex gap-3">
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setStep("verify");
                }}
              >
                上一步
              </Button>
              <Button type="submit" className="flex-1" size="lg" loading={busy} disabled={!password || !confirm}>
                确认重置
              </Button>
            </div>
          </form>
        )}

        {step === "verify" && smsAvailable && <EmailOnlyHelp />}

        <p className="mt-6 text-center text-sm text-muted-foreground">
          想起密码了？{" "}
          <Link
            to={`/login${search}`}
            state={PHONE_RE.test(number) ? { account: number } : undefined}
            className="text-link underline-offset-4 hover:underline"
          >
            去登录
          </Link>
        </p>
      </div>
    </div>
  );
}

/** 只用手机号找回：邮箱注册、后来绑了手机的填那个手机号；只绑了邮箱的找不回，给客服入口（点开才铺出联系方式）。 */
function EmailOnlyHelp() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-6 space-y-1.5 border-t pt-4 text-xs leading-relaxed text-muted-foreground">
      <p>邮箱注册后又绑了手机的账号，填那个手机号即可。</p>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>只绑了邮箱的账号请联系客服</span>
        <TextButton tone="default" aria-expanded={open} aria-controls="reset-support" onClick={() => setOpen((value) => !value)}>
          {open ? "收起" : "查看联系方式"}
          <ChevronDown className={cn("transition-transform duration-200", open && "rotate-180")} aria-hidden />
        </TextButton>
      </p>
      {open && (
        <div id="reset-support" className="bubble-in mt-3 space-y-3 rounded-2xl bg-muted/60 p-4 text-sm text-foreground">
          <SupportContact note="说明要找回的账号（注册用的邮箱），客服核实后帮你处理。" />
          <p className="text-xs text-muted-foreground">还有设备登着这个账号的话，可以先去「账号安全」绑定手机，再回来用手机号找回。</p>
        </div>
      )}
    </div>
  );
}
