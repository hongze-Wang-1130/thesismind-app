import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiErrorCode, useCaptchaGate } from "@/components/CaptchaDialog";
import { cn } from "@/lib/utils";

/** 安全策略 + 短信验证码。策略由服务端 /auth/security-policy 决定要不要图形验证、注册要不要短信码；
 *  这里只负责"发码（先过图形验证弹窗）、倒计时、验码拿凭证"，不管业务。
 *
 *  图形验证是弹窗（components/CaptchaDialog.tsx，2026-10-03）：表单里不再嵌验证码，点「获取验证码」先弹窗点字，
 *  通过后拿一次性的通过凭证（captcha_ticket，purpose=sms）去发短信。 */

export type SecurityPolicy = {
  captcha_type?: "click";
  captcha_login: "off" | "after_failures" | "always";
  captcha_required_for_login: boolean;
  captcha_register?: "off" | "always";
  captcha_required_for_register?: boolean;
  sms_required_for_register: boolean;
  /** 验证码登录能不能用（后台开着、短信也发得出去；2026-10-03 起服务端两样一起看）：能用时登录页默认就是它 */
  sms_login: boolean;
  /** 短信验证码现在发得出去吗（通道配好了；生产环境的控制台通道不算）。老后端没有这一项，按发得出去处理 */
  sms_available?: boolean;
  sms_resend_seconds: number;
  code_ttl_seconds: number;
  /** 注册页收不收邮箱（2026-10-26 文献防爬，后台「邮箱自助注册」）：默认 false，注册页只收手机号，邮箱注册后在「账户」里绑定。
   *  老后端没有这一项也按 false。登录不受影响 */
  email_register?: boolean;
};

export async function fetchSecurityPolicy(account = ""): Promise<SecurityPolicy | null> {
  try {
    return await api.get<SecurityPolicy>(`/auth/security-policy${account ? `?account=${encodeURIComponent(account)}` : ""}`);
  } catch {
    return null;
  }
}

/** 服务端用 428 + code=captcha_required 说"这次要图形验证"。 */
export function isCaptchaRequiredError(error: unknown): boolean {
  const status = Number((error as { status?: number })?.status || 0);
  return apiErrorCode(error) === "captcha_required" || status === 428;
}

/** 通过凭证不能用了（过期、用过、用途不对）或者带过去的图形验证没过：重新弹窗验一次。 */
export function isCaptchaRetryError(error: unknown): boolean {
  const code = apiErrorCode(error);
  return code.startsWith("captcha_ticket_") || ["captcha_expired", "captcha_used", "captcha_invalid", "captcha_wrong",
    "captcha_too_fast", "captcha_locked"].includes(code);
}

export type SmsPurpose = "register" | "login" | "reset_password" | "bind_phone" | "sensitive";
type SendReply = { sent: boolean; retry_after: number; expires_in?: number; debug_code?: string; phone?: string };
type Note = { text: string; tone: "muted" | "error" | "success" };

const PHONE_RE = /^1[3-9]\d{9}$/;
export const plainPhone = (raw: string) => raw.replace(/[\s\-()]/g, "").replace(/^\+86/, "");

/** 发短信码、倒计时、验码。``own`` = 发到当前登录账号自己的手机（页面上只有打码号码，服务端按账号认号码，
 *  走 /account/phone/send-code、check-code，用途固定是"本人确认"）；否则发到 ``phone``（/auth/sms/send、/auth/sms/verify）。
 *  发码前先弹图形验证；``dialog`` 要渲染出来（在弹窗里用就渲染在那个弹窗的内容里）。 */
export function useSmsCode({ phone, purpose, own = false }: { phone: string; purpose: SmsPurpose; own?: boolean }) {
  const gate = useCaptchaGate();
  const [countdown, setCountdown] = useState(0);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [debugCode, setDebugCode] = useState("");
  const [sendError, setSendError] = useState<ApiError | null>(null);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((n) => n - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  // 号码改了：上一条码是发给旧号码的，“已发送”、倒计时、提示、联调码都从头来（2026-10-04 前后端对账 P2-3）。
  // 服务端按号码各算各的发码间隔，新号码可以马上发；发给自己手机（own）的号码是服务端按账号取的，不会变
  const target = own ? "" : plainPhone(phone);
  useEffect(() => {
    setSent(false);
    setCountdown(0);
    setNote(null);
    setDebugCode("");
    setSendError(null);
  }, [target]);

  const phoneOk = own || PHONE_RE.test(plainPhone(phone));

  const send = useCallback(async (): Promise<boolean> => {
    setNote(null);
    setSendError(null);
    const ticket = await gate.verify("sms");
    if (!ticket) return false;   // 关掉了验证弹窗：这次不发
    setSending(true);
    try {
      const reply = own
        ? await api.post<SendReply>("/account/phone/send-code", { captcha_ticket: ticket })
        : await api.post<SendReply>("/auth/sms/send", { phone: plainPhone(phone), purpose, captcha_ticket: ticket });
      setSent(true);
      setCountdown(reply.retry_after || 60);
      setDebugCode(reply.debug_code || "");
      setNote({ text: reply.debug_code ? `联调通道：验证码 ${reply.debug_code}` : "验证码已发送，5 分钟内有效", tone: "muted" });
      return true;
    } catch (error) {
      setSendError(error instanceof ApiError ? error : null);
      setNote({ text: (error as Error).message, tone: "error" });
      return false;
    } finally {
      setSending(false);
    }
  }, [gate, own, phone, purpose]);

  /** 验码 → verification_token（10 分钟内交给绑定 / 注册 / 改密码接口用一次）。错了抛 ApiError。 */
  const verify = useCallback(
    async (code: string): Promise<string> => {
      const reply = own
        ? await api.post<{ verification_token: string }>("/account/phone/check-code", { code })
        : await api.post<{ verification_token: string }>("/auth/sms/verify", { phone: plainPhone(phone), purpose, code });
      return reply.verification_token;
    },
    [own, phone, purpose],
  );

  return { send, verify, sending, sent, countdown, note, setNote, debugCode, sendError, phoneOk, dialog: gate.dialog };
}

export type SmsCode = ReturnType<typeof useSmsCode>;

/** 验证码输入框 + 「获取验证码」按钮 + 一行提示。联调通道（console）回来的码自动填上。 */
export function SmsCodeInput({
  sms,
  code,
  onCode,
  id = "sms-code",
  label = "手机验证码",
  disabled,
  hint,
  onSend,
}: {
  sms: SmsCode;
  code: string;
  onCode: (code: string) => void;
  id?: string;
  label?: React.ReactNode;
  disabled?: boolean;
  /** 发码之前、按钮旁边那句说明（例如"验证码发到 138****8000"） */
  hint?: React.ReactNode;
  /** 点「获取验证码」时先做的事（登录页：没勾同意条款先弹框问，同意了再发）。不给就直接发 */
  onSend?: () => void;
}) {
  useEffect(() => {
    if (sms.debugCode) onCode(sms.debugCode);
    // 只在拿到新的联调码时填一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sms.debugCode]);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="6 位数字"
          value={code}
          disabled={disabled}
          onChange={(event) => onCode(event.target.value.replace(/\D/g, ""))}
        />
        <Button
          type="button"
          variant="outline"
          className="shrink-0"
          loading={sms.sending}
          disabled={disabled || sms.countdown > 0 || !sms.phoneOk}
          onClick={() => (onSend ? onSend() : void sms.send())}
        >
          {sms.countdown > 0 ? `${sms.countdown} 秒后重发` : sms.sent ? "重新发送" : "获取验证码"}
        </Button>
      </div>
      {sms.note ? (
        <p className={cn("text-xs", sms.note.tone === "error" ? "text-destructive" : sms.note.tone === "success" ? "text-[var(--success)]" : "text-muted-foreground")}>
          {sms.note.text}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
      {sms.dialog}
    </div>
  );
}

/** 手机验证码（注册页）：先过图形验证弹窗再发码；60 秒倒计时；填满 6 位点「验证」拿 verification_token 交给调用方。
 *  ``onSendError`` 返回 true 表示调用方自己处理了这次发码的错误（例如号码已注册，注册页给“去登录”），这里就不再显示。 */
export function SmsCodeField({
  phone,
  purpose,
  onVerified,
  onSendError,
  className,
}: {
  phone: string;
  purpose: SmsPurpose;
  onVerified: (token: string) => void;
  onSendError?: (error: ApiError) => boolean;
  className?: string;
}) {
  const sms = useSmsCode({ phone, purpose });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  // 验过的是哪个号码：号码一改，“已验证”就不算了（2026-10-04 前后端对账 P2-3）——以前改了号码还显示已验证，
  // 拿着旧号码的凭证去注册，服务端回“请先完成手机验证”，页面上却没有能再验的按钮
  const [verifiedFor, setVerifiedFor] = useState("");
  const number = plainPhone(phone);
  const verified = Boolean(verifiedFor) && verifiedFor === number;
  const { sendError, setNote } = sms;
  // 调用方的回调常是每次渲染新建的：放进 ref，只在发码出错的那一次问它
  const handler = useRef(onSendError);
  const verifiedHandler = useRef(onVerified);
  useEffect(() => {
    handler.current = onSendError;
    verifiedHandler.current = onVerified;
  });
  useEffect(() => {
    if (sendError && handler.current?.(sendError)) setNote(null);
  }, [sendError, setNote]);
  useEffect(() => {
    if (!verifiedFor || verifiedFor === number) return;
    // 号码改了：旧号码的凭证作废（交给调用方清掉），验证码框清空，重新发码、重新验
    setVerifiedFor("");
    setCode("");
    verifiedHandler.current("");
  }, [number, verifiedFor]);

  async function verify() {
    setBusy(true);
    try {
      const token = await sms.verify(code);
      setVerifiedFor(number);
      sms.setNote({ text: "手机已验证", tone: "success" });
      onVerified(token);
    } catch (error) {
      sms.setNote({ text: (error as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor="sms-code">手机验证码</Label>
      <div className="flex items-center gap-2">
        <Input
          id="sms-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="6 位数字"
          value={code}
          disabled={verified}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
        />
        {!verified && code.length === 6 ? (
          <Button type="button" variant="outline" className="shrink-0" loading={busy} onClick={verify}>
            验证
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="shrink-0"
            loading={sms.sending}
            disabled={busy || verified || sms.countdown > 0 || !sms.phoneOk}
            onClick={() => void sms.send()}
          >
            {verified ? "已验证" : sms.countdown > 0 ? `${sms.countdown} 秒后重发` : sms.sent ? "重新发送" : "获取验证码"}
          </Button>
        )}
      </div>
      {sms.note && (
        <p className={cn("text-2xs", sms.note.tone === "error" ? "text-destructive" : sms.note.tone === "success" ? "text-[var(--success)]" : "text-muted-foreground")}>
          {sms.note.text}
        </p>
      )}
      {!sms.phoneOk && <p className="text-2xs text-muted-foreground">先在上面填好 11 位手机号</p>}
      <DebugCodeFill sms={sms} onCode={setCode} />
      {sms.dialog}
    </div>
  );
}

/** 联调通道回来的码自动填进输入框（真通道没有 debug_code，这里什么都不做）。 */
function DebugCodeFill({ sms, onCode }: { sms: SmsCode; onCode: (code: string) => void }) {
  useEffect(() => {
    if (sms.debugCode) onCode(sms.debugCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sms.debugCode]);
  return null;
}
