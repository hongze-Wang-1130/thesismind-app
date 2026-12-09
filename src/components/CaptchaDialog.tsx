import { useCallback, useEffect, useRef, useState } from "react";
import { Check, RefreshCw, RotateCcw } from "lucide-react";

import { ApiError, api } from "@/lib/api";
import { Dialog } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { TextButton } from "@/components/ui/text-button";
import { BUSY } from "@/lib/busyCopy";
import { cn } from "@/lib/utils";

/** 图形验证弹窗（文字点选，后端 backend/click_captcha.py、verification.py）。
 *
 *  用户 2026-10-03 看了线上登录页：“这个图形验证也太丑了吧，而且这种一般我怎么记得是弹出式的那种”。现在照网易易盾、
 *  极验、腾讯天御的做法：表单里不嵌验证码；点「登录」「注册并登录」「获取验证码」时要验证就弹这个窗——
 *
 *  - 头部“安全验证” + 关闭；提示行“请依次点击” + 字块提示图 + 换一张；主图上点一下冒出带序号的圆点，能「重新点」；
 *  - 点满最后一个字自动交 ``POST /auth/captcha/verify``：通过 → 主图上盖绿色对勾“验证通过”，约 0.5 秒后关窗、
 *    把一次性的通过凭证（captcha_ticket）交给调用方接着登录 / 注册 / 发短信；没点对 → 整张图左右晃一下、红字
 *    “验证失败，请重新点击”，约 0.8 秒后自动换一张；过期 / 用过 → 盖一层“已过期，点击换一张”；
 *  - 关掉（×、Esc、点遮罩）就是取消这次操作。
 *
 *  要点哪几个字只在两张图里，页面上没有这几个字的文本；点的位置按显示尺寸换算回图本身的像素（接口回的 width × height）。
 *  调用方用 ``useCaptchaGate``：``const ticket = await gate.verify("login")``（取消了是 null），再把 ``gate.dialog`` 渲染出来。
 *  在别的弹窗里用（账号安全里绑手机）时，``gate.dialog`` 要渲染在那个弹窗的内容里，才算嵌套弹窗。 */

export type CaptchaPurpose = "login" | "register" | "sms";

type Captcha = {
  captcha_id: string;
  type: "click";
  image: string;
  hint_image: string;
  width: number;
  height: number;
  /** 图是几倍图（现在 2）：提示图按 hint_height / scale 显示 */
  scale?: number;
  hint_width: number;
  hint_height: number;
  count: number;
  expires_in: number;
};
type Point = { x: number; y: number };
type Phase = "loading" | "ready" | "verifying" | "passed" | "failed" | "expired" | "error";

/** 服务端错误里的 code（detail 是 {code, message} 时）。 */
export function apiErrorCode(error: unknown): string {
  const detail = error instanceof ApiError ? error.detail : null;
  if (detail && typeof detail === "object" && "code" in detail) return String((detail as { code: unknown }).code || "");
  return "";
}

const RETRY_CODES = new Set(["captcha_wrong", "captcha_too_fast"]);
const STALE_CODES = new Set(["captcha_expired", "captcha_used", "captcha_invalid", "captcha_locked"]);
const PASS_DELAY = 500;
const FAIL_DELAY = 800;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function CaptchaBody({ purpose, active, onPassed }: { purpose: CaptchaPurpose; active: boolean; onPassed: (ticket: string) => void }) {
  const [captcha, setCaptcha] = useState<Captcha | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [phase, setPhase] = useState<Phase>("loading");
  const [message, setMessage] = useState("");
  const [shake, setShake] = useState(0);
  const generation = useRef(0);
  const timers = useRef<number[]>([]);
  const alive = useRef(active);
  useEffect(() => {
    alive.current = active;
  }, [active]);

  const clearTimers = useCallback(() => {
    for (const timer of timers.current) window.clearTimeout(timer);
    timers.current = [];
  }, []);
  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(() => alive.current && fn(), ms));
  }, []);

  const load = useCallback(async () => {
    const mine = ++generation.current;
    clearTimers();
    setPhase("loading");
    setPoints([]);
    setMessage("");
    try {
      const next = await api.get<Captcha>(`/auth/captcha?purpose=${encodeURIComponent(purpose)}`);
      if (mine !== generation.current) return;
      setCaptcha(next);
      setPhase("ready");
    } catch (error) {
      if (mine !== generation.current) return;
      setCaptcha(null);
      setPhase("error");
      setMessage((error as Error).message || "");
    }
  }, [clearTimers, purpose]);

  useEffect(() => {
    if (!active) {
      // 关窗了：手上的计时（自动换一张、通过后交凭证）都不要了，还在路上的请求回来也不认
      clearTimers();
      generation.current += 1;
      return;
    }
    void load();
    return clearTimers;
  }, [active, clearTimers, load]);

  // 快到服务端的 5 分钟了：盖上“已过期”，交上去也是过期
  useEffect(() => {
    if (!captcha) return;
    const timer = window.setTimeout(
      () => setPhase((current) => (current === "ready" ? "expired" : current)),
      Math.max(10, captcha.expires_in - 10) * 1000,
    );
    return () => window.clearTimeout(timer);
  }, [captcha]);

  async function submit(all: Point[], current: Captcha) {
    const mine = generation.current;
    setPhase("verifying");
    try {
      const reply = await api.post<{ captcha_ticket: string }>("/auth/captcha/verify", {
        captcha_id: current.captcha_id,
        captcha_answer: all.map((point) => `${Math.round(point.x)},${Math.round(point.y)}`).join(";"),
        purpose,
      });
      if (mine !== generation.current) return;
      setPhase("passed");
      later(() => onPassed(reply.captcha_ticket), PASS_DELAY);
    } catch (error) {
      if (mine !== generation.current) return;
      const code = apiErrorCode(error);
      if (STALE_CODES.has(code)) {
        setPhase("expired");
        return;
      }
      setPhase("failed");
      setShake((n) => n + 1);
      setMessage(
        code === "captcha_too_fast"
          ? "点得太快了，请看清提示再点"
          : RETRY_CODES.has(code)
            ? "验证失败，请重新点击"
            : (error as Error).message || "网络不太稳定，换一张再试",
      );
      later(() => void load(), RETRY_CODES.has(code) ? FAIL_DELAY : FAIL_DELAY + 700);
    }
  }

  function pick(event: React.MouseEvent<HTMLDivElement>) {
    if (!captcha || phase !== "ready" || points.length >= captcha.count) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    // 图按弹窗宽度缩放显示：点的位置换算回图本身的像素（接口回的 width × height）
    const next = [
      ...points,
      {
        x: clamp(((event.clientX - rect.left) / rect.width) * captcha.width, 0, captcha.width),
        y: clamp(((event.clientY - rect.top) / rect.height) * captcha.height, 0, captcha.height),
      },
    ];
    setPoints(next);
    if (next.length === captcha.count) void submit(next, captcha);
  }

  const count = captcha?.count ?? 0;
  const scale = captcha?.scale || (captcha && captcha.width >= 640 ? 2 : 1);
  const status =
    phase === "loading"
      ? BUSY.loading
      : phase === "verifying"
        ? BUSY.verifying
        : phase === "passed"
          ? "验证通过"
          : phase === "failed"
            ? message
            : phase === "expired"
              ? "图片已过期"
              : phase === "error"
                ? "图片没加载出来"
                : `按提示顺序点击（${points.length}/${count}）`;

  return (
    <div className="space-y-3" data-testid="captcha-dialog">
      <div className="flex min-h-9 items-center gap-2.5">
        <span className="shrink-0 text-sm text-muted-foreground">请依次点击</span>
        {captcha ? (
          <img
            src={captcha.hint_image}
            alt=""
            draggable={false}
            className="block w-auto min-w-0 select-none"
            style={{ height: Math.round(captcha.hint_height / scale) }}
          />
        ) : (
          <span aria-hidden className="skeleton h-[34px] w-32 rounded-lg" />
        )}
        <button
          type="button"
          aria-label="换一张"
          title="换一张"
          disabled={phase === "loading" || phase === "verifying" || phase === "passed"}
          aria-busy={phase === "loading" || undefined}
          onClick={() => void load()}
          className="ml-auto shrink-0 rounded-full p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
        >
          {phase === "loading" ? <Spinner size="sm" /> : <RefreshCw className="size-4" aria-hidden />}
        </button>
      </div>

      <div key={shake} className={shake ? "captcha-shake" : undefined}>
        <div
          role="presentation"
          aria-label="验证图片：按上面提示的顺序点击图中的字"
          className={cn(
            "relative w-full touch-manipulation select-none overflow-hidden rounded-xl bg-muted ring-1 ring-black/5 dark:ring-white/10",
            phase === "ready" && "cursor-pointer",
          )}
          style={{ aspectRatio: captcha ? `${captcha.width} / ${captcha.height}` : "16 / 9" }}
          onClick={pick}
        >
          {captcha && (
            <img
              src={captcha.image}
              alt=""
              draggable={false}
              className={cn("absolute inset-0 size-full transition-[filter] duration-200", phase === "verifying" && "brightness-[0.92]")}
              style={{ WebkitTouchCallout: "none" }}
            />
          )}
          {phase === "loading" && <span aria-hidden className="skeleton absolute inset-0 rounded-none" />}
          {captcha &&
            phase !== "loading" &&
            points.map((point, index) => (
              <span
                key={index}
                className="captcha-pop pointer-events-none absolute flex size-7 items-center justify-center rounded-full bg-primary text-body-sm font-semibold text-primary-foreground shadow-float ring-2 ring-white/90 dark:ring-black/40"
                style={{ left: `${(point.x / captcha.width) * 100}%`, top: `${(point.y / captcha.height) * 100}%`, transform: "translate(-50%, -50%)" }}
              >
                {index + 1}
              </span>
            ))}
          {phase === "verifying" && (
            <span className="bubble-in pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-xs text-white backdrop-blur-sm">
              <Spinner size="sm" className="size-3.5" />
              正在验证…
            </span>
          )}
          {phase === "passed" && (
            <span className="bubble-in absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40 text-white backdrop-blur-[2px]">
              <span className="check-pop flex size-12 items-center justify-center rounded-full bg-success text-success-foreground shadow-lg">
                <Check className="size-7" strokeWidth={3} aria-hidden />
              </span>
              <span className="text-sm font-medium">验证通过</span>
            </span>
          )}
          {(phase === "expired" || phase === "error") && (
            <button
              type="button"
              className="bubble-in absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/75 text-sm text-foreground backdrop-blur-sm"
              onClick={(event) => {
                event.stopPropagation();
                void load();
              }}
            >
              <RefreshCw className="size-5 text-muted-foreground" aria-hidden />
              {phase === "expired" ? "已过期，点击换一张" : "图片没加载出来，点击重试"}
            </button>
          )}
        </div>
      </div>

      <div className="flex min-h-5 items-center justify-between gap-3">
        <p
          className={cn(
            "min-w-0 text-xs",
            phase === "failed" ? "text-destructive" : phase === "passed" ? "text-[var(--success)]" : "text-muted-foreground",
          )}
          aria-live="polite"
        >
          {status}
        </p>
        <TextButton onClick={() => setPoints([])} disabled={!points.length || phase !== "ready"}>
          <RotateCcw aria-hidden />
          重新点
        </TextButton>
      </div>
    </div>
  );
}

/** 受控的图形验证弹窗。``onPassed`` 拿到通过凭证；``onCancel`` 是用户关掉了（×、Esc、点遮罩）。 */
export function CaptchaDialog({
  open,
  purpose,
  onPassed,
  onCancel,
}: {
  open: boolean;
  purpose: CaptchaPurpose;
  onPassed: (ticket: string) => void;
  onCancel: () => void;
}) {
  // 每打开一次换一套新状态（新图、清掉点过的位置）；关窗动画期间里面的内容留着，不闪。
  // 在渲染时就按 open 的变化记一次（React 认的"由属性推出的状态"写法），打开的第一帧就有内容
  const [session, setSession] = useState(open ? 1 : 0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSession(session + 1);
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
      title="安全验证"
      size="sm"
    >
      {session > 0 && <CaptchaBody key={session} purpose={purpose} active={open} onPassed={onPassed} />}
    </Dialog>
  );
}

/** 要过图形验证的地方用它：``const ticket = await gate.verify("login")`` 弹窗、等用户点完（取消了是 null），
 *  再把 ``gate.dialog`` 渲染在页面里（在别的弹窗里用就渲染在那个弹窗的内容里）。 */
export function useCaptchaGate() {
  const [state, setState] = useState<{ open: boolean; purpose: CaptchaPurpose }>({ open: false, purpose: "login" });
  const pending = useRef<((ticket: string | null) => void) | null>(null);

  const settle = useCallback((ticket: string | null) => {
    const resolve = pending.current;
    pending.current = null;
    resolve?.(ticket);
  }, []);

  const verify = useCallback(
    (purpose: CaptchaPurpose) =>
      new Promise<string | null>((resolve) => {
        settle(null);
        pending.current = resolve;
        setState({ open: true, purpose });
      }),
    [settle],
  );

  useEffect(() => () => settle(null), [settle]);

  const close = useCallback(
    (ticket: string | null) => {
      setState((current) => ({ ...current, open: false }));
      settle(ticket);
    },
    [settle],
  );

  const dialog = (
    <CaptchaDialog
      open={state.open}
      purpose={state.purpose}
      onPassed={(ticket) => close(ticket)}
      onCancel={() => close(null)}
    />
  );
  return { verify, dialog, open: state.open };
}
