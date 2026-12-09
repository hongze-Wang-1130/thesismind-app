import { ParticleField } from "@/components/ParticleField";
import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";

import { BRAND_NAME, BRAND_TAGLINE, BrandMark } from "@/brand";
import { InitialAvatar } from "@/features/promoter/InviteBits";
import { ApiError, api, request } from "@/lib/api";
import { useEmbed } from "@/lib/embed";
import { EMBED_MODE, PARTNER_MODE, siteCode } from "@/lib/embedMode";
import { PartnerBrand } from "@/components/EmbedViews";
import { BackLink } from "@/components/BackLink";
import { clearStoredInvite, normalizeInvite, readStoredInvite } from "@/lib/invite";
import { safeNext } from "@/lib/safeNext";
import { useSession } from "@/lib/session";
import { forgetSessionExpired, readSessionExpired } from "@/lib/sessionNotice";
import { ConsentCheckbox, ConsentDialog, consentLinks, consentMissingMessage, consentVersion } from "@/components/ConsentCheckbox";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { Segmented } from "@/components/ui/segmented";
import { ThemeToggle } from "@/components/ThemeToggle";
import { toast } from "@/components/ui/toast";
import { apiErrorCode, useCaptchaGate } from "@/components/CaptchaDialog";
import {
  SmsCodeField,
  SmsCodeInput,
  fetchSecurityPolicy,
  isCaptchaRequiredError,
  isCaptchaRetryError,
  plainPhone,
  useSmsCode,
  type SecurityPolicy,
} from "@/components/VerificationFields";
import { SocialLoginButtons } from "@/components/SocialLogin";

/** 登录 / 注册页。独立一页，不再嵌在业务页面里。
 *
 * 需要登录的页面（RequireAuth）把人送到这里，并带上 ?next=原地址；登录成功后回去。
 * 没登录的人在这套系统里**什么业务都做不了**：所有业务接口在服务端都要令牌，这一页只是
 * 把"先登录"说清楚，不是安全边界本身。
 *
 * 图形验证（2026-10-03）是弹窗：点「登录」「注册并登录」时，这次要验证（后台策略说要，或服务端回 428）就弹
 * components/CaptchaDialog，点完拿一次性的通过凭证 captcha_ticket 再提交；关掉弹窗就是取消这次提交。
 *
 * C 端评审 P0-6（2026-10-03）：没登录的人点主按钮一律先到注册页（/register?next=…）；被要登录的页面送到这里的，
 * 标题是「登录后继续」，下面一个「第一次来？免费注册」（带着 next 过去）。注册不再输两遍密码，密码框能点开看一眼。
 *
 * 验证码登录（2026-10-03，C 端第二批；照美团、京东、拼多多、小红书、抖音的登录页）：后台开了「短信验证码登录」、短信也
 * 发得出去时（安全策略的 sms_login），登录页有两个页签——默认「验证码登录」：手机号 + 验证码，没注册过的号码验证后自动注册
 * （POST /auth/login/sms，规矩在 backend/sms_login.py）；第二个「密码登录」就是原来的表单，一点没动。后台关着或发不出短信时
 * 整页照旧，只有密码登录。验证码登录也会建账号，所以和注册页一样要本人勾选同意条款：默认不勾，没勾就点「获取验证码」或
 * 「登录」，弹一个小框列出这几份条款（同意并继续 / 不同意），同意就替他勾上、接着做刚才那件事。勾了就把 agree 和条款版本
 * （consentVersion）一起交上去，服务端记在账号上（注册页同样）。
 *
 * 2026-10-04 前后端对账：注册时号码 / 邮箱已经注册过（409 phone_registered / email_registered）在账号框下给“去登录”；
 * 后台要求手机号注册先验短信、而短信发不出去时，直说手机号注册暂不可用、请用邮箱；密码登录填的不是手机号也不是邮箱
 * （QQ 号这类）被拒时，提示用注册时的手机号或邮箱；测试邮箱域名的判断和服务端一字不差（不再误拦 contest.com）。
 *
 * 2026-10-26 文献防爬：邮箱不用验证就能开号，是批量注册拿文献最省事的路。后台「邮箱自助注册」默认关（安全策略的
 * email_register=false）：注册页账号框只收手机号，填邮箱当场说“请用手机号注册；注册后可以在「账户」里绑定邮箱”，
 * 短信发不出去时不再给“请用邮箱注册”这条出路；服务端同样拦（400 email_register_closed，把那句话摆出来）。
 * 打开时照旧手机号或邮箱都收（测试邮箱域名那段校验只在这时用）。登录页不受影响：老邮箱账号照样用邮箱 + 密码登录。
 */

type LoginReply = { token?: string; access_token?: string; user?: unknown; created?: boolean };
type Method = "sms" | "password";

// 和服务端 account_identity.py 同一套规则：手机号（可带 +86、空格）或常见邮箱。
// 前端先拦一次是为了少一次往返，最终以服务端为准。
const PHONE_RE = /^1[3-9]\d{9}$/;
const EMAIL_RE = /^[A-Za-z0-9._%+-]{1,64}@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$/;
// 测试 / 保留的邮箱域名：和服务端 account_identity.py 的 _RESERVED_DOMAINS、_RESERVED_SUFFIXES 一字不差——整个域名对上，
// 或者以这几个后缀结尾。以前按“包含 test.”判断，contest.com 这类真邮箱也被拦（2026-10-04 前后端对账 P2-6）
const RESERVED_DOMAINS = new Set([
  "example.com", "example.org", "example.net", "example.edu",
  "test.com", "test.cn", "test.org", "test.net",
  "localhost", "localhost.localdomain", "invalid", "local",
  "email.com", "mail.com", "abc.com", "aaa.com", "qq.cn",
]);
const RESERVED_SUFFIXES = [".test", ".example", ".invalid", ".localhost", ".local"];
// 安全策略迟迟读不回来（网慢）：最多等这么久就先给密码登录，不让登录页一直空着
const POLICY_WAIT_MS = 1500;
// 注册时号码 / 邮箱已经有账号（服务端 409）：在账号框下给“去登录”
const REGISTERED_CODES = new Set(["phone_registered", "email_registered"]);

function reservedDomain(domain: string): boolean {
  const value = domain.toLowerCase();
  return RESERVED_DOMAINS.has(value) || RESERVED_SUFFIXES.some((suffix) => value.endsWith(suffix));
}

function normalizeIdentity(raw: string): { value: string; error: string } {
  let value = raw.trim();
  const digits = value.replace(/[\s\-()]/g, "").replace(/^\+86/, "").replace(/^86(?=\d{11}$)/, "");
  if (PHONE_RE.test(digits)) return { value: digits, error: "" };
  if (!value) return { value, error: "请填写手机号或邮箱" };
  if (!value.includes("@")) return { value, error: "请用手机号或常用邮箱注册，例如 138xxxxxxxx 或 name@qq.com" };
  value = value.toLowerCase();
  if (!EMAIL_RE.test(value)) return { value, error: "邮箱格式不对，请检查一下" };
  if (reservedDomain(value.split("@")[1])) {
    return { value, error: "这个邮箱域名是测试用的，请换成常用邮箱（如 qq.com、163.com）" };
  }
  return { value, error: "" };
}

/** 邮箱自助注册关着时（默认）注册页只收手机号：填了邮箱说清楚去哪绑 */
const PHONE_ONLY_EMAIL_HINT = "请用手机号注册；注册后可以在「账户」里绑定邮箱";

function normalizePhoneOnly(raw: string): { value: string; error: string } {
  const value = raw.trim();
  const digits = value.replace(/[\s\-()]/g, "").replace(/^\+86/, "").replace(/^86(?=\d{11}$)/, "");
  if (PHONE_RE.test(digits)) return { value: digits, error: "" };
  if (!value) return { value, error: "请填写手机号" };
  if (value.includes("@")) return { value, error: PHONE_ONLY_EMAIL_HINT };
  return { value, error: "请填写 11 位手机号" };
}

/** 手机号（可带 +86、空格、横线）→ 11 位；不是手机号返回空串 */
function mobileOf(raw: string): string {
  const digits = plainPhone(raw.trim()).replace(/^86(?=\d{11}$)/, "");
  return PHONE_RE.test(digits) ? digits : "";
}

/** 从注册页“去登录”带过来的号码（放在路由的 state 里，不进地址栏）。 */
function carriedAccount(state: unknown): string {
  const value = state && typeof state === "object" ? (state as { account?: unknown }).account : "";
  return typeof value === "string" && value.length <= 64 ? value : "";
}

type InviteCheck = { state: "idle" | "checking" | "ok" | "invalid"; inviter: string };

/** 注册页的邀请码（邀请码推广员，backend/promoters.py）：地址里的 ?invite= 优先，其次是之前点邀请链接时记下的。
 *  填了就去认一下是谁（只回打码的称呼），认不出来就提示，不让带着一个错码去注册。
 *  验证码登录也会给没注册过的号码建账号：登录页同样带着它（认得出的才交，见 AuthPage）。 */
function useInvite(enabled: boolean, fromUrl: string) {
  const initial = enabled ? fromUrl || readStoredInvite() : "";
  const [code, setCode] = useState(initial);
  // link = 点邀请链接带来的；code = 自己手填 / 改过的
  const [source, setSource] = useState<"link" | "code">("link");
  const [check, setCheck] = useState<InviteCheck>({ state: "idle", inviter: "" });
  const normalized = normalizeInvite(code);

  useEffect(() => {
    if (!enabled || !code.trim()) {
      setCheck({ state: "idle", inviter: "" });
      return;
    }
    if (!normalized) {
      setCheck({ state: "invalid", inviter: "" });
      return;
    }
    let cancelled = false;
    setCheck({ state: "checking", inviter: "" });
    const timer = window.setTimeout(() => {
      api
        .get<{ code: string; inviter: string }>(`/promoter/invite/${encodeURIComponent(normalized)}`)
        .then((reply) => {
          if (!cancelled) setCheck({ state: "ok", inviter: reply.inviter });
        })
        .catch((caught) => {
          if (cancelled) return;
          // 只有明确的 404 才算“码不对”；网络抖一下不拦注册，交给服务端最后认
          setCheck(caught instanceof ApiError && caught.status === 404 ? { state: "invalid", inviter: "" } : { state: "idle", inviter: "" });
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, code, normalized]);

  return {
    code,
    normalized,
    source,
    check,
    fromLink: Boolean(initial) && source === "link",
    edit(next: string) {
      setCode(next);
      setSource("code");
    },
    clear() {
      setCode("");
      setSource("code");
      clearStoredInvite();
    },
  };
}

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const { signIn, signedIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  // 登录完去哪：lib/safeNext.ts（拒外站、反斜杠、控制字符和登录页自己；分站前缀照认，2026-10-03 后台审计 P1-1）
  const next = safeNext(params.get("next"));
  // 托管分站（代理的客户归代理）：没有邀请码，品牌和欢迎语是代理的
  const { brand: partnerBrand } = useEmbed();
  // 登录、注册两页是同一个组件（换页时不重建）：邀请码一开始就读好——验证码登录也会给新号码建账号，同样要带上它
  const invite = useInvite(!PARTNER_MODE, normalizeInvite(params.get("invite")));
  // 登录过期 / 被踢下线跳过来的（lib/session.tsx 记在这个标签页的 sessionStorage 里）：说一句为什么回到这里，
  // 账号替他填好（2026-10-03 后台审计 P2-13；以前后台有这句、客户端没有）。读一次就清，再刷新不再说
  const [expired] = useState(readSessionExpired);
  useEffect(() => forgetSessionExpired(), []);
  const [username, setUsername] = useState(() => carriedAccount(location.state) || expired?.account || "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // 安全策略（后台设置）：登录 / 注册要不要图形验证（文字点选弹窗）、注册要不要短信码、能不能验证码登录。服务端拒了（428）也会弹验证。
  const [policy, setPolicy] = useState<SecurityPolicy | null>(null);
  const [captchaNeeded, setCaptchaNeeded] = useState(false);
  const [smsToken, setSmsToken] = useState("");
  // 服务端说"这个号 / 邮箱已经注册过了"（发注册验证码时、或者注册时 409 phone_registered / email_registered）：
  // 在账号框下面提示，给“去登录”（带着这个账号过去）
  const [registeredAccount, setRegisteredAccount] = useState("");
  // 密码登录填的既不是手机号也不是邮箱（QQ 号这类）、被拒了：提示用注册时的手机号或邮箱登录（服务端只回“用户名或密码错误”）
  const [loginHint, setLoginHint] = useState(false);
  // 登录页先显示哪个页签：策略读回来那一刻定一次（验证码登录能用、带过来的账号不是邮箱 → 验证码登录），之后不再自己跳，
  // 免得人正在填密码，策略晚到一步把表单换掉。null = 还在等策略（最多 POLICY_WAIT_MS）
  const [firstMethod, setFirstMethod] = useState<Method | null>(null);
  const [chosenMethod, setChosenMethod] = useState<Method | null>(null);
  // 验证码登录：手机号（带过来的账号是手机号就替他填上）、验证码
  const [phone, setPhone] = useState(() => mobileOf(carriedAccount(location.state) || expired?.account || ""));
  const [code, setCode] = useState("");
  // 发码用统一后的 11 位（填成 86 138… 也认）；认不出来就原样交给它，「获取验证码」按不了
  const sms = useSmsCode({ phone: mobileOf(phone) || phone, purpose: "login" });
  // 注册要本人勾选同意条款（2026-10-03 后台审计 P2-14，components/ConsentCheckbox.tsx）：默认不勾，没勾点注册就说清楚、不提交。
  // 验证码登录同样要勾（会给新号码建账号）：没勾点「获取验证码」「登录」就弹 ConsentDialog，同意了接着做
  const smsLoginAvailable = mode === "login" && Boolean(policy?.sms_login) && policy?.sms_available !== false;
  const method: Method = smsLoginAvailable ? chosenMethod ?? firstMethod ?? "password" : "password";
  const smsMode = mode === "login" && method === "sms";
  const consent = mode === "register" || smsMode ? consentLinks(partnerBrand?.legal_url) : [];
  const [agreed, setAgreed] = useState(false);
  const [consentMissing, setConsentMissing] = useState(false);
  const consentBox = useRef<HTMLInputElement>(null);
  const [askConsent, setAskConsent] = useState(false);
  const afterConsent = useRef<(() => void) | null>(null);
  const gate = useCaptchaGate();
  useEffect(() => {
    let cancelled = false;
    // 登录、注册两页是同一个组件：换页时按这一页的策略重来；同意条款也要在这一页重新勾
    setCaptchaNeeded(false);
    setRegisteredAccount("");
    setLoginHint(false);
    setError("");
    setAgreed(false);
    setConsentMissing(false);
    const account = carriedAccount(location.state) || expired?.account || "";
    const preferPassword = Boolean(account) && !mobileOf(account);
    const timer = window.setTimeout(() => {
      if (!cancelled) setFirstMethod((current) => current ?? "password");
    }, POLICY_WAIT_MS);
    fetchSecurityPolicy().then((reply) => {
      if (cancelled) return;
      window.clearTimeout(timer);
      const smsReady = Boolean(reply?.sms_login) && reply?.sms_available !== false;
      // 带过来的账号是邮箱（登录过期、注册页“去登录”）：先给密码登录，邮箱不能收验证码
      setFirstMethod((current) => current ?? (smsReady && !preferPassword ? "sms" : "password"));
      if (!reply) return;
      setPolicy(reply);
      if (mode === "login" ? reply.captcha_login === "always" : reply.captcha_required_for_register) setCaptchaNeeded(true);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // 只在换页时重来；带过来的账号在下面另外跟
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
  // 注册页点“去登录”带着号码过来（同一个组件，换页时不重建）：填进账号框；是手机号也填进验证码登录，是邮箱就切到密码登录
  const carried = carriedAccount(location.state);
  useEffect(() => {
    if (!carried) return;
    setUsername(carried);
    const mobile = mobileOf(carried);
    if (mobile) setPhone(mobile);
    else setChosenMethod("password");
  }, [carried]);
  // 验证码登录的号码改了：填着的验证码是发给旧号码的，清掉（发码按钮、倒计时在 useSmsCode 里跟着号码重来）
  const smsNumber = mobileOf(phone);
  useEffect(() => setCode(""), [smsNumber]);
  // 账号框已经替他填好了（带着号码过来的、登录过期回来的）：光标直接落在密码框
  const prefilled = Boolean(carried || (mode === "login" && expired?.account));
  // 注册页收不收邮箱：后台「邮箱自助注册」开着才收（默认关，策略没读回来时也按关）；登录页一直两种都收
  const phoneOnly = mode === "register" && policy?.email_register !== true;
  const identityNow = phoneOnly ? normalizePhoneOnly(username) : normalizeIdentity(username);
  const isPhone = !identityNow.error && PHONE_RE.test(identityNow.value);
  // 注册页的短信凭证只对验过的那个号码有效：账号框换了号码、或者换成了邮箱，就清掉（验证码框自己也会回到没验证）
  const registerPhone = isPhone ? identityNow.value : "";
  useEffect(() => setSmsToken(""), [registerPhone]);
  // 后台要求手机号注册先验短信：短信发得出去就摆验证码框；发不出去（通道没配好）就直说手机号注册暂不可用、请用邮箱
  // （2026-10-04 前后端对账 P1-3：以前照样摆验证码框，点了只得到一句“服务暂未就绪”）
  const smsRequired = mode === "register" && Boolean(policy?.sms_required_for_register) && isPhone;
  const smsUnavailable = smsRequired && policy?.sms_available === false;
  const smsNeeded = smsRequired && !smsUnavailable;
  // 这次提交要不要先过图形验证：手机号注册走短信的，图形验证在发短信那一步已经过了（服务端认短信凭证，不再要第二次）
  const captchaForSubmit = captchaNeeded && !smsNeeded;
  const showRegistered = mode === "register" && Boolean(registeredAccount) && registeredAccount === identityNow.value;
  // 带着邀请来的（邀请链接、之前点过的）：注册页、验证码登录页上方写明是谁邀请的
  const showInvite = mode === "register" || smsMode;

  // 已经登录的人再进登录页：直接送去目的地。用 <Navigate>（在 effect 里跳），不在渲染里调 navigate()
  // （2026-10-03 后台审计 P1-1：渲染里跳转，目的地一出错整个应用就卸掉、白屏）
  if (signedIn) return <Navigate to={next} replace />;

  /** 拿到令牌之后：取资料、存会话、说一声、回原处。密码登录、注册、验证码登录共用 */
  async function finishSignIn(token: string, account: string, welcome: boolean) {
    if (!token) throw new Error("登录没有返回凭据，请稍后重试。");
    let user = null;
    try {
      // 令牌这时还没存进会话，要自己带上；不带的话 /auth/me 回 401，顶栏只能先显示账号名
      user = await request("/auth/me", { headers: { Authorization: `Bearer ${token}` } });
    } catch {
      // 拿不到资料不影响登录本身，顶栏先显示账号名即可
    }
    signIn(token, (user as never) ?? { id: 0, username: account });
    toast.success(welcome ? "注册成功，欢迎来到" + (PARTNER_MODE ? partnerBrand?.name || "" : BRAND_NAME) : "已登录");
    navigate(next, { replace: true });
  }

  /** 要先同意条款的动作：勾过了（或这个站点没有要同意的条款）直接做；没勾就弹框问，同意了再做 */
  function withConsent(action: () => void) {
    if (!consent.length || agreed) return action();
    afterConsent.current = action;
    setAskConsent(true);
  }

  function agreeAndContinue() {
    setAgreed(true);
    setConsentMissing(false);
    setError("");
    setAskConsent(false);
    const action = afterConsent.current;
    afterConsent.current = null;
    action?.();
  }

  function declineConsent() {
    afterConsent.current = null;
    setAskConsent(false);
  }

  function switchMethod(value: Method) {
    setChosenMethod(value);
    setError("");
    // 两边填过的号码互相带过去：验证码那边填了手机号，切到密码登录账号框就有它；反过来同理
    if (value === "password" && !username.trim() && mobileOf(phone)) setUsername(mobileOf(phone));
    if (value === "sms" && !phone.trim() && isPhone) setPhone(identityNow.value);
  }

  async function post(account: string, inviteCode: string, ticket: string): Promise<LoginReply> {
    const proof = ticket ? { captcha_ticket: ticket } : {};
    if (mode === "register") {
      // 注册接口直接回令牌：不再另调登录（登录再要一次图形验证就得让人点第二遍）
      const reply = await api.post<LoginReply>("/auth/register", {
        username: account,
        password,
        ...proof,
        ...(smsToken ? { verification_token: smsToken } : {}),
        ...(inviteCode ? { invite_code: inviteCode, invite_source: invite.source } : {}),
        // 分站里注册：带上分站编号，客户归这家代理（docs/agent_program.md §3）
        ...(siteCode() ? { site: siteCode() } : {}),
        // 本人勾了同意条款：服务端记下时间和这一版条款（backend/terms_consent.py）
        ...(consent.length && agreed ? { agree: true, terms_version: consentVersion() } : {}),
      });
      clearStoredInvite();
      if (!reply.token && !reply.access_token) return api.post<LoginReply>("/auth/login", { username: account, password });
      return reply;
    }
    return api.post<LoginReply>("/auth/login", { username: account, password, ...proof });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setLoginHint(false);
    const identity = phoneOnly ? normalizePhoneOnly(username) : normalizeIdentity(username);
    if (mode === "register") {
      if (identity.error) return setError(identity.error);
      if (password.length < 8) return setError("密码至少 8 位");
      if (consent.length && !agreed) {
        setConsentMissing(true);
        consentBox.current?.focus();
        return setError(consentMissingMessage(consent));
      }
    }
    const account = identity.error ? username.trim() : identity.value;
    if (smsUnavailable) return setError(phoneOnly ? "手机号注册暂不可用，请稍后再试或联系客服" : "手机号注册暂不可用，请用邮箱注册或联系客服");
    if (smsNeeded && !smsToken) return setError("请先完成手机验证码验证");
    const inviteCode = mode === "register" && invite.code.trim() ? invite.normalized : "";
    if (mode === "register" && invite.code.trim() && (!inviteCode || invite.check.state === "invalid")) {
      return setError("邀请码无效或已停用，请检查一下，或者清空邀请码直接注册");
    }
    setBusy(true);
    try {
      let ticket = "";
      if (captchaForSubmit) {
        ticket = (await gate.verify(mode)) || "";
        if (!ticket) return;   // 关掉了验证弹窗：这次不提交
      }
      let reply: LoginReply;
      try {
        reply = await post(account, inviteCode, ticket);
      } catch (caught) {
        // 服务端说这次要图形验证（连续失败几次后 / 后台刚打开）或凭证不能用了：弹窗验一次，再交一遍
        if (!isCaptchaRequiredError(caught) && !isCaptchaRetryError(caught)) throw caught;
        setCaptchaNeeded(true);
        const retry = await gate.verify(mode);
        if (!retry) return;
        reply = await post(account, inviteCode, retry);
      }
      await finishSignIn(String(reply.token || reply.access_token || ""), account, mode === "register");
    } catch (caught) {
      // 后台刚关了邮箱自助注册（页面是关之前打开的）：注册页换成只收手机号，话照说
      if (mode === "register" && apiErrorCode(caught) === "email_register_closed") {
        setPolicy((current) => (current ? { ...current, email_register: false } : current));
      }
      if (mode === "register" && REGISTERED_CODES.has(apiErrorCode(caught))) {
        // 号码 / 邮箱已经有账号：账号框下面那一行说清楚、给“去登录”，不再另起一行红字
        setRegisteredAccount(account);
        return;
      }
      // 密码登录填的不是手机号也不是邮箱（QQ 号这类），被拒了：多一句提示（老管理员的登录名照样能登，所以不在前面拦）
      if (mode === "login" && identity.error && caught instanceof ApiError && caught.status === 401) setLoginHint(true);
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** 验证码登录：号码注册过就登录，没注册过就当场注册（服务端回 created）。邀请码只交认得出的那个 */
  async function signInWithCode(number: string, smsCode: string) {
    setBusy(true);
    try {
      const inviteCode = invite.check.state === "ok" ? invite.normalized : "";
      const reply = await api.post<LoginReply>("/auth/login/sms", {
        phone: number,
        code: smsCode,
        // 只有同意了（勾过、或者在小框里点了「同意并继续」）才会走到这里；托管分站没有要同意的条款时，交的是 partner 这一版
        agree: true,
        terms_version: consentVersion(),
        ...(inviteCode ? { invite_code: inviteCode, invite_source: invite.source } : {}),
        // 分站里新注册的客户归这家代理（同注册页）
        ...(siteCode() ? { site: siteCode() } : {}),
      });
      if (reply.created) clearStoredInvite();
      await finishSignIn(String(reply.token || reply.access_token || ""), number, Boolean(reply.created));
    } catch (caught) {
      const failure = apiErrorCode(caught);
      // 后台刚关了验证码登录（或短信通道出了问题）：换到密码登录，话照说
      if (failure === "sms_login_disabled") setChosenMethod("password");
      // 这个号码在一个不能用验证码登录的账号上（管理员绑着它）：换到密码登录，账号替他填好
      if (failure === "phone_registered") {
        setUsername(number);
        setChosenMethod("password");
      }
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function submitSms(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const number = mobileOf(phone);
    if (!number) return setError("请填写 11 位手机号");
    if (code.length !== 6) return setError("请填写 6 位验证码");
    const smsCode = code;
    withConsent(() => void signInWithCode(number, smsCode));
  }

  const other = mode === "login" ? "/register" : "/login";
  const otherWithNext = `${other}${location.search}`;
  // 登录页还在等安全策略（定先显示哪个页签）：表单的位置先空着，策略回来了再淡入，不先画一个再换掉
  const waiting = mode === "login" && firstMethod === null;

  return (
    <div className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-16">
      <ParticleField center={[0.5, 0.5]} quiet={[0.2, 0.26]} density={0.85} />
      {/* 左上角的标识回首页。整页只有这张卡，没有导航和页脚；卡片左上角是全站同一个「返回」：
          被要登录的页面送来的、从顶栏点进来的，退回原来那一页；直接打开的回首页 */}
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
        {/* 登录 / 注册是过路页（pageMap 里没有上一层）：返回回到送你来的那一页（next），直接打开的回首页（2026-10-29 体检 B6：
            以前不给 parent，这个返回永远不显示） */}
        <BackLink className="-mt-2" breadcrumb={false} parent={params.get("next") ? next : "/"} />
        {/* 邀请人横幅（邀请码推广员）：带着邀请码来的，一眼看到是谁邀请的、码已经填好了 */}
        {showInvite && invite.check.state === "ok" ? (
          <div className="bubble-in mb-6 flex items-center gap-3 rounded-2xl bg-success/8 px-4 py-3 ring-1 ring-success/25" data-testid="invite-banner">
            <InitialAvatar name={invite.check.inviter} ring className="size-11 text-lg" />
            <div className="min-w-0">
              <p className="text-body-lg font-medium leading-snug">
                <span data-no-convert>{invite.check.inviter}</span> 邀请你加入 {BRAND_NAME}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">{invite.fromLink ? "邀请码已经帮你填好" : "邀请码有效"}</p>
            </div>
          </div>
        ) : showInvite && invite.fromLink && invite.check.state === "checking" ? (
          <div className="mb-6 flex items-center gap-3 rounded-2xl bg-muted/60 px-4 py-3">
            <span aria-hidden className="skeleton size-11 shrink-0 rounded-full" />
            <span className="text-sm text-muted-foreground" role="status">正在确认邀请人…</span>
          </div>
        ) : null}
        <h1 className="text-2xl font-semibold tracking-tight">{mode === "login" ? "登录后继续" : "免费注册"}</h1>
        {mode === "login" && expired && (
          <p role="status" className="bubble-in mt-4 rounded-2xl bg-warning/10 px-4 py-2.5 text-sm ring-1 ring-warning/30">
            登录已过期，请重新登录
          </p>
        )}

        {/* 两个页签：验证码登录（默认）/ 密码登录。短信发不出去时没有这一排，整页就是原来的密码登录 */}
        {smsLoginAvailable && !waiting && (
          <Segmented<Method>
            ariaLabel="登录方式"
            value={method}
            onChange={switchMethod}
            options={[
              { value: "sms", label: "验证码登录" },
              { value: "password", label: "密码登录" },
            ]}
            className="mt-6 flex w-full"
            optionClassName="min-h-9 flex-1 text-sm"
          />
        )}

        {waiting ? (
          <div className="mt-6 min-h-[17rem]" aria-busy="true" />
        ) : smsMode ? (
          <form className="view-enter mt-6 space-y-4" onSubmit={submitSms} noValidate data-testid="sms-login-form">
            <div className="space-y-2">
              <Label htmlFor="auth-phone">手机号</Label>
              {/* 只收中国大陆 11 位手机号：前面摆一个 +86 说清楚 */}
              <div className="relative">
                <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground">
                  +86
                </span>
                <Input
                  id="auth-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  autoFocus={!phone}
                  maxLength={20}
                  placeholder="11 位手机号"
                  className="pl-12 tabular-nums"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value.replace(/[^\d\s+-]/g, ""))}
                />
              </div>
            </div>
            <SmsCodeInput
              sms={sms}
              code={code}
              onCode={setCode}
              id="auth-sms-code"
              label="验证码"
              onSend={() => withConsent(() => void sms.send())}
            />
            <p className="text-xs text-muted-foreground">未注册的手机号验证后自动注册</p>
            <ConsentCheckbox
              ref={consentBox}
              id="auth-sms-consent"
              links={consent}
              checked={agreed}
              invalid={consentMissing && !agreed}
              onChange={(value) => {
                setAgreed(value);
                if (value && consentMissing) {
                  setConsentMissing(false);
                  setError("");
                }
              }}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full" size="lg" loading={busy} disabled={!mobileOf(phone) || code.length !== 6}>
              登录
            </Button>
          </form>
        ) : (
          <form className={cn("mt-6 space-y-4", smsLoginAvailable && "view-enter")} onSubmit={submit}>
            <div className="space-y-2">
              <Label htmlFor="auth-username">{phoneOnly ? "手机号" : "手机号或邮箱"}</Label>
              <Input
                id="auth-username"
                autoComplete="username"
                inputMode={phoneOnly ? "tel" : "email"}
                autoFocus={!prefilled}
                placeholder={phoneOnly ? "请输入手机号" : "请输入手机号或邮箱"}
                value={username}
                aria-invalid={showRegistered || undefined}
                onChange={(event) => setUsername(event.target.value)}
              />
              {showRegistered && (
                <p className="bubble-in text-xs text-destructive" data-testid="phone-registered">
                  {isPhone ? "这个手机号已经注册过了，可以直接登录" : "这个邮箱已经注册过了，可以直接登录"}
                  <Link
                    to={`/login${location.search}`}
                    state={{ account: registeredAccount }}
                    className="ml-2 font-medium text-link underline-offset-4 hover:underline"
                  >
                    去登录
                  </Link>
                </p>
              )}
              {/* 只收手机号时填了邮箱：当场说清楚邮箱去哪绑，不等点了注册才说 */}
              {phoneOnly && username.includes("@") && (
                <p className="bubble-in text-xs text-muted-foreground" data-testid="phone-only-email-hint">
                  {PHONE_ONLY_EMAIL_HINT}
                </p>
              )}
              {/* 后台要求手机号注册先验短信、短信却发不出去：直说，给出路，不摆一个点了也没用的验证码框。
                  邮箱注册开着时出路是邮箱；关着时（默认）没有别的路，只能稍后再试或找客服 */}
              {smsUnavailable && (
                <p className="bubble-in text-xs text-destructive" data-testid="phone-register-unavailable">
                  {phoneOnly ? "手机号注册暂不可用，请稍后再试或联系客服" : "手机号注册暂不可用，请用邮箱注册或联系客服"}
                </p>
              )}
            </div>
            <div className="relative space-y-2">
              <Label htmlFor="auth-password">密码</Label>
              <PasswordInput
                id="auth-password"
                // 带着账号过来的（找回密码成功、注册页“去登录”、登录过期回来）：账号已经填好，光标直接落在密码框
                autoFocus={prefilled}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                placeholder={mode === "register" ? "至少 8 位" : undefined}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              {/* 忘记密码 → 找回密码页（pages/ResetPasswordPage.tsx），填过的手机号带过去。看上去在“密码”那一行的右边，
                  DOM 里排在密码框后面：Tab 键先到密码框。白标嵌入没有登录页，这里再守一道 */}
              {mode === "login" && !EMBED_MODE && (
                <Link
                  to={`/reset-password${location.search}`}
                  state={{ account: isPhone ? identityNow.value : "" }}
                  className="absolute right-0 top-0 text-xs leading-none text-link underline-offset-4 after:absolute after:-inset-x-1.5 after:-inset-y-3 after:content-[''] hover:underline"
                >
                  忘记密码？
                </Link>
              )}
            </div>
            {/* 邀请码一直摆着（以前收在一个灰色小字“有邀请码？”后面，用户 2026-10-01：做得这么不明显别人看不见）。
                点邀请链接来的已经填好；手填的同样认，填错了拦下来并给“不用邀请码”。代理的分站没有邀请码。 */}
            {mode === "register" && !PARTNER_MODE && (
              <div className="space-y-2">
                <Label htmlFor="auth-invite">邀请码（选填）</Label>
                <Input
                  id="auth-invite"
                  autoComplete="off"
                  autoCapitalize="characters"
                  placeholder="好友发给你的邀请码"
                  value={invite.code}
                  aria-invalid={invite.check.state === "invalid" || undefined}
                  className={cn(
                    invite.code && "font-mono tracking-widest",
                    invite.check.state === "ok" && "border-success/60 bg-success/5",
                  )}
                  onChange={(event) => invite.edit(event.target.value)}
                />
                {invite.check.state === "checking" && <p className="text-xs text-muted-foreground">正在确认邀请码…</p>}
                {invite.check.state === "ok" && (
                  <p className="text-xs text-muted-foreground">
                    邀请人：<span className="font-medium text-foreground" data-no-convert>{invite.check.inviter}</span>
                    {invite.fromLink ? "（来自邀请链接）" : ""}
                  </p>
                )}
                {invite.check.state === "invalid" && (
                  <p className="text-xs text-destructive">
                    邀请码无效或已停用。
                    <button type="button" className="ml-1 underline underline-offset-4" onClick={invite.clear}>
                      不用邀请码
                    </button>
                  </p>
                )}
                {invite.check.state === "idle" && !invite.code && (
                  <p className="text-xs text-muted-foreground">有好友邀请你，就填上 TA 的邀请码；没有就空着。</p>
                )}
              </div>
            )}
            {smsNeeded && (
              <SmsCodeField
                phone={identityNow.value}
                purpose="register"
                onVerified={setSmsToken}
                onSendError={(caught) => {
                  if (apiErrorCode(caught) !== "phone_registered") return false;
                  setRegisteredAccount(identityNow.value);
                  return true;
                }}
              />
            )}
            {mode === "register" && (
              <ConsentCheckbox
                ref={consentBox}
                id="auth-consent"
                links={consent}
                checked={agreed}
                invalid={consentMissing && !agreed}
                onChange={(value) => {
                  setAgreed(value);
                  if (value && consentMissing) {
                    setConsentMissing(false);
                    setError("");
                  }
                }}
              />
            )}
            {error && <p className="text-sm text-destructive">{error}</p>}
            {loginHint && <p className="text-xs text-muted-foreground">请用注册时的手机号或邮箱登录</p>}
            <Button
              type="submit"
              className="w-full"
              size="lg"
              loading={busy}
              disabled={!username.trim() || !password || smsUnavailable || (smsNeeded && !smsToken)}
            >
              {mode === "login" ? "登录" : "注册并登录"}
            </Button>
          </form>
        )}
        {gate.dialog}
        <ConsentDialog open={askConsent} links={consent} onAgree={agreeAndContinue} onDecline={declineConsent} />

        {/* 微信 / QQ / Google 一键登录（后台打开、.env 配齐的才显示）；注册页带着认过的邀请码，新账号同样绑给邀请人。
            白标嵌入与代理分站不显示（组件里按 PARTNER_MODE 收起） */}
        {!PARTNER_MODE && !waiting && (
          <SocialLoginButtons
            next={next}
            invite={mode === "register" && invite.check.state === "ok" && invite.normalized ? { code: invite.normalized, source: invite.source } : null}
          />
        )}

        {mode === "login" ? (
          // 被要登录的页面送来的多半是第一次来的人：注册是一个看得见的次按钮，不是页底一行小字（带着 next，注册完回原处）。
          // 验证码登录页签上不摆：没注册的号码验证后自动注册，再摆一个「免费注册」反倒让人以为要先注册
          !smsMode && !waiting && (
            <Link
              to={otherWithNext}
              className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-6 w-full")}
            >
              第一次来？免费注册
            </Link>
          )
        ) : (
          <p className="mt-6 text-center text-sm text-muted-foreground">
            已有账号？{" "}
            <Link to={otherWithNext} className="text-link hover:underline underline-offset-4">
              去登录
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
