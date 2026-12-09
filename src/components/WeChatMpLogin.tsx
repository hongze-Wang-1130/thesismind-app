import { RotateCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { BRAND_NAME } from "@/brand";
import { ConsentCheckbox, consentLinks, consentMissingMessage, consentVersion } from "@/components/ConsentCheckbox";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { SmsCodeInput, plainPhone, useSmsCode } from "@/components/VerificationFields";
import { QrCode } from "@/features/promoter/ShareKit";
import { API_BASE, api, notifyAccountGate } from "@/lib/api";
import { EMBED_MODE, PARTNER_MODE } from "@/lib/embedMode";
import { safeNext } from "@/lib/safeNext";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import {
  MP_PROVIDER,
  MpError,
  autoTried,
  bindPhone,
  exchangeMp,
  inWeChatBrowser,
  markAutoTried,
  pollQr,
  silentStartUrl,
  startQr,
  type MpSignedIn,
  type QrStart,
} from "@/lib/wechatMp";

/** 用服务号登录 / 绑定的界面（lib/wechatMp.ts、backend/wechat_mp_login.py）：
 *
 *  - WeChatQrPanel：电脑上扫码。二维码 5 分钟有效，过期了蒙一层「刷新」；扫到了已绑账号的直接登录，第一次来的接着验手机号。
 *    绑定（账户页）用同一块，扫到就绑。
 *  - WeChatPhoneForm：第一次用微信登录时验手机号（号码有账号就绑到那个号，没有就新建）；微信里静默授权回来没绑的也用它。
 *  - WeChatAutoLogin：微信里打开、没登录、这个站点开了服务号登录 → 整页去静默授权一次（这个标签页只试一次）。
 */

const PHONE_RE = /^1[3-9]\d{9}$/;
const ON_PHONE = typeof navigator !== "undefined" && /Mobile|Android|iPhone|iPod|HarmonyOS/i.test(navigator.userAgent || "");
type Invite = { code: string; source: "link" | "code" } | null | undefined;

function mobileOf(raw: string): string {
  const digits = plainPhone(raw.trim()).replace(/^86(?=\d{11}$)/, "");
  return PHONE_RE.test(digits) ? digits : "";
}

/** 账号被停用：和密码登录一样去“账号已停用”说明页 */
function disabledAccount(error: unknown): boolean {
  if (!(error instanceof MpError) || error.code !== "account_disabled") return false;
  return notifyAccountGate(403, { code: "account_disabled", message: error.message });
}

/** 拿到令牌之后：存会话、说一声、回原处（登录页弹窗、回调页共用） */
export function useMpFinish() {
  const { signIn } = useSession();
  const navigate = useNavigate();
  return useCallback(
    (reply: MpSignedIn) => {
      signIn(reply.token, reply.user ?? null);
      toast.success(reply.created ? `欢迎来到${BRAND_NAME}` : "已登录", reply.created ? "账号建好了，微信和手机号都能登录。" : undefined);
      navigate(safeNext(reply.next), { replace: true });
    },
    [navigate, signIn],
  );
}

// ───────────────────────── 第一次来：验手机号 ─────────────────────────

const CONSENT = consentLinks();

export function WeChatPhoneForm({
  ticket,
  keyValue = "",
  invite,
  onSignedIn,
  onSkip,
  skipLabel = "暂不登录",
}: {
  ticket: string;
  keyValue?: string;
  invite?: Invite;
  onSignedIn: (reply: MpSignedIn) => void;
  onSkip?: () => void;
  skipLabel?: string;
}) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [consentMissing, setConsentMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const consentBox = useRef<HTMLInputElement>(null);
  const number = mobileOf(phone);
  const sms = useSmsCode({ phone: number || phone, purpose: "login" });
  useEffect(() => setCode(""), [number]);

  function needConsent(): boolean {
    if (!CONSENT.length || agreed) return false;
    setConsentMissing(true);
    consentBox.current?.focus();
    setError(consentMissingMessage(CONSENT));
    return true;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!number) return setError("请填写 11 位手机号");
    if (code.length !== 6) return setError("请填写 6 位验证码");
    if (needConsent()) return;
    setBusy(true);
    try {
      const reply = await bindPhone({ ticket, key: keyValue, phone: number, code, termsVersion: consentVersion(), invite });
      onSignedIn(reply);
    } catch (caught) {
      if (disabledAccount(caught)) return;
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="view-enter space-y-4" onSubmit={submit} noValidate data-testid="wechat-phone-form">
      <p className="text-sm text-muted-foreground">
        第一次用微信登录，验证一下手机号就好。这个手机号注册过的话，微信会绑到原来的账号上；没注册过会新建一个账号。
      </p>
      <div className="space-y-2">
        <Label htmlFor="wxmp-phone">手机号</Label>
        <div className="relative">
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground">
            +86
          </span>
          <Input
            id="wxmp-phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            autoFocus
            maxLength={20}
            placeholder="11 位手机号"
            className="pl-12 tabular-nums"
            value={phone}
            onChange={(event) => setPhone(event.target.value.replace(/[^\d\s+-]/g, ""))}
          />
        </div>
      </div>
      <SmsCodeInput sms={sms} code={code} onCode={setCode} id="wxmp-sms-code" label="验证码" onSend={() => !needConsent() && void sms.send()} />
      <ConsentCheckbox
        ref={consentBox}
        id="wxmp-consent"
        links={CONSENT}
        checked={agreed}
        invalid={consentMissing && !agreed}
        onChange={(value) => {
          setAgreed(value);
          if (value) {
            setConsentMissing(false);
            setError("");
          }
        }}
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" size="lg" loading={busy} disabled={!number || code.length !== 6}>
        验证并登录
      </Button>
      {onSkip && (
        <Button type="button" variant="ghost" className="w-full text-muted-foreground" onClick={onSkip}>
          {skipLabel}
        </Button>
      )}
    </form>
  );
}

// ───────────────────────── 电脑上扫码 ─────────────────────────

type Phase =
  | { kind: "loading" }
  | { kind: "waiting"; start: QrStart; left: number }
  | { kind: "expired"; start: QrStart | null }
  | { kind: "working"; start: QrStart }
  | { kind: "phone"; start: QrStart; ticket: string }
  | { kind: "linked" }
  | { kind: "error"; message: string; start: QrStart | null };

export function WeChatQrPanel({
  mode,
  next = "/projects",
  invite,
  onSignedIn,
  onLinked,
  onCancel,
}: {
  mode: "login" | "link";
  next?: string;
  invite?: Invite;
  onSignedIn?: (reply: MpSignedIn) => void;
  onLinked?: () => void;
  onCancel?: () => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const round = useRef(0);
  // 去哪、邀请码只在要码的那一刻读：父组件每次重画都给一个新的 invite 对象，不能因此重新要码
  const wanted = useRef({ next, invite });
  wanted.current = { next, invite };

  const load = useCallback(async () => {
    const id = ++round.current;
    setPhase({ kind: "loading" });
    try {
      const start = mode === "link"
        ? await api.post<QrStart>("/account/wechat-mp/qr")
        : await startQr(wanted.current.next, wanted.current.invite);
      if (id === round.current) setPhase({ kind: "waiting", start, left: start.expires_in });
    } catch (caught) {
      if (id === round.current) setPhase({ kind: "error", message: (caught as Error).message, start: null });
    }
  }, [mode]);

  /** 扫到了、已绑账号：拿票换登录态。放在轮询外面——切到“正在登录”时轮询那一轮已经收摊了 */
  const signInWith = useCallback(async (start: QrStart, ticket: string) => {
    const id = round.current;
    setPhase({ kind: "working", start });
    try {
      const done = await exchangeMp(ticket, start.key);
      if (id !== round.current) return;
      if ("token" in done) onSignedIn?.(done);
      else setPhase({ kind: "phone", start, ticket });
    } catch (caught) {
      if (id !== round.current || disabledAccount(caught)) return;
      setPhase({ kind: "error", message: (caught as Error).message, start });
    }
  }, [onSignedIn]);

  useEffect(() => {
    void load();
    return () => {
      round.current += 1;   // 关掉了：在路上的轮询回来也不再动界面
    };
  }, [load]);

  const start = phase.kind === "waiting" ? phase.start : null;
  useEffect(() => {
    if (!start) return;
    const id = round.current;
    let stopped = false;
    let timer = 0;
    const tick = async () => {
      if (stopped || id !== round.current) return;
      try {
        const reply = await pollQr(start.login_id, start.key);
        if (stopped || id !== round.current) return;
        if (reply.status === "waiting") {
          setPhase({ kind: "waiting", start, left: reply.expires_in });
          timer = window.setTimeout(tick, Math.max(1, start.interval) * 1000);
          return;
        }
        if (reply.status === "linked") {
          setPhase({ kind: "linked" });
          onLinked?.();
          return;
        }
        if (reply.status === "failed") {
          setPhase({ kind: "error", message: reply.message, start });
          return;
        }
        if (reply.status === "scanned") {
          if (reply.need_phone) {
            setPhase({ kind: "phone", start, ticket: reply.ticket });
            return;
          }
          void signInWith(start, reply.ticket);
          return;
        }
        setPhase({ kind: "expired", start });
      } catch (caught) {
        if (stopped || id !== round.current) return;
        if (disabledAccount(caught)) return;
        // 网络抖一下：接着问；码失效、被拒：说出来
        if (caught instanceof MpError && caught.status >= 400 && caught.status < 500 && caught.status !== 429) {
          setPhase({ kind: "error", message: caught.message, start });
          return;
        }
        timer = window.setTimeout(tick, 3000);
      }
    };
    timer = window.setTimeout(tick, Math.max(1, start.interval) * 1000);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
    // 只跟着这一张码走；剩余秒数变了不重来
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start?.login_id]);

  if (phase.kind === "phone") {
    return <WeChatPhoneForm ticket={phase.ticket} keyValue={phase.start.key} invite={invite} onSignedIn={(reply) => onSignedIn?.(reply)}
      onSkip={onCancel} skipLabel="换个方式登录" />;
  }

  const shown = phase.kind === "waiting" || phase.kind === "expired" || phase.kind === "working" || phase.kind === "error"
    ? phase.start : null;
  const dimmed = phase.kind !== "waiting";
  return (
    <div className="flex flex-col items-center gap-4 py-2 text-center" data-testid="wechat-qr">
      <div className="relative w-52 max-w-full">
        <div className={cn("rounded-2xl bg-white p-3 shadow-sm transition-opacity duration-300",
          dimmed && "opacity-30")}>
          {shown?.qr_rows?.length ? (
            <QrCode rows={shown.qr_rows} border={shown.qr_border ?? 4} className="block aspect-square w-full"
              title={mode === "link" ? "绑定微信的二维码" : "微信登录二维码"} />
          ) : (
            <div className="skeleton aspect-square w-full rounded-xl" aria-hidden />
          )}
        </div>
        {(phase.kind === "loading" || phase.kind === "working") && (
          <div className="absolute inset-0 flex items-center justify-center">
            <Spinner size="md" label={phase.kind === "working" ? "正在登录" : "正在生成二维码"} />
          </div>
        )}
        {(phase.kind === "expired" || (phase.kind === "error" && !shown)) && (
          <div className="absolute inset-0 flex items-center justify-center">
            <Button size="sm" className="press rounded-full px-4" onClick={() => void load()}>
              <RotateCw />
              刷新二维码
            </Button>
          </div>
        )}
        {phase.kind === "linked" && (
          <div className="absolute inset-0 flex items-center justify-center text-sm font-medium">已绑定</div>
        )}
      </div>
      <div className="min-h-10 space-y-1">
        {phase.kind === "waiting" && (
          <>
            <p className="text-sm font-medium">{mode === "link" ? "用微信扫一扫，绑定这个账号" : "用微信扫一扫，关注后自动登录"}</p>
            {ON_PHONE && <p className="text-xs text-muted-foreground">在手机上：截个图，打开微信「扫一扫」从相册里选这张图</p>}
            <p className="text-xs tabular-nums text-muted-foreground">{`${Math.max(0, Math.floor(phase.left / 60))}:${String(Math.max(0, phase.left % 60)).padStart(2, "0")} 后失效`}</p>
          </>
        )}
        {phase.kind === "loading" && <p className="text-sm text-muted-foreground">正在生成二维码…</p>}
        {phase.kind === "working" && <p className="text-sm text-muted-foreground">扫码成功，正在登录…</p>}
        {phase.kind === "expired" && <p className="text-sm text-muted-foreground">二维码已失效，刷新一下再扫</p>}
        {phase.kind === "linked" && <p className="text-sm text-muted-foreground">以后扫码就能直接登录这个账号</p>}
        {phase.kind === "error" && <p className="text-sm text-destructive">{phase.message}</p>}
        {phase.kind === "error" && shown && (
          <Button size="sm" variant="ghost" onClick={() => void load()}>
            <RotateCw />
            重新扫码
          </Button>
        )}
      </div>
    </div>
  );
}

/** 登录页「其他登录方式」里点「微信」：电脑上弹扫码框；在微信里直接走静默授权 */
export function WeChatLoginDialog({ open, onOpenChange, next, invite }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  next: string;
  invite?: Invite;
}) {
  const finish = useMpFinish();
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="微信登录" size="md">
      {open && (
        <WeChatQrPanel mode="login" next={next} invite={invite} onCancel={() => onOpenChange(false)}
          onSignedIn={(reply) => {
            onOpenChange(false);
            finish(reply);
          }} />
      )}
    </Dialog>
  );
}

/** 账户页绑定微信：电脑上弹扫码框，扫到就绑 */
export function WeChatLinkDialog({ open, onOpenChange, onLinked }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLinked: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="绑定微信" size="md">
      {open && (
        <WeChatQrPanel mode="link" onLinked={() => {
          onLinked();
          window.setTimeout(() => onOpenChange(false), 900);
        }} />
      )}
    </Dialog>
  );
}

/** 登录页上点「微信」：微信里整页去静默授权，别处弹扫码框 */
export function startWeChatLogin(next: string, invite: Invite, openDialog: () => void): void {
  if (inWeChatBrowser()) {
    markAutoTried();
    window.location.assign(silentStartUrl(next, invite));
    return;
  }
  openDialog();
}

// ───────────────────────── 微信里打开：静默登录一次 ─────────────────────────

// 这几页不去自动登录：回调页本身、账号停用说明、法律条款（看条款的人不该被拽走）
const AUTO_SKIP = /^\/(?:oauth\/callback|account-disabled|legal)(?:[/?#]|$)/;

/** 放在路由里面一次：微信内置浏览器里打开、没登录、这个站点开了服务号登录 → 整页去静默授权（这个标签页只试一次）。
 *  已绑的回来就是登录状态；没绑的在回调页验手机号，或者点“暂不登录”接着逛。 */
export function WeChatAutoLogin() {
  const { signedIn } = useSession();
  const location = useLocation();
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current || signedIn || PARTNER_MODE || EMBED_MODE || !inWeChatBrowser() || autoTried()) return;
    if (AUTO_SKIP.test(location.pathname)) return;
    fired.current = true;
    fetch(`${API_BASE}/auth/oauth/providers`, { headers: { Accept: "application/json" } })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { providers?: { id: string }[] } | null) => {
        if (autoTried()) return;
        // 这个标签页里只问这一次：站点没开就记下，之后换页不再问
        markAutoTried();
        if (!payload?.providers?.some((item) => item.id === MP_PROVIDER)) return;
        // 回来落在当时所在的那一页；在登录 / 注册页上的，回它要去的那一页（?next=）
        const { pathname, search } = window.location;
        const target = /^\/(?:login|register)(?:\/|$)/.test(pathname)
          ? safeNext(new URLSearchParams(search).get("next"))
          : `${pathname}${search}`;
        window.location.replace(silentStartUrl(target));
      })
      .catch(() => undefined);
  }, [signedIn, location.pathname]);
  return null;
}
