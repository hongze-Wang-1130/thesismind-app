import { CircleCheck, Clock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { ApiError } from "@/lib/api";
import { newChargeRequestId } from "@/lib/chargeConfirm";
import { parseServerTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { CheckDot, choiceClass } from "@/components/ui/choice";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { DetailList } from "@/components/ui/summary-row";
import { QrCode } from "@/features/promoter/ShareKit";
import { CopyOrderNo } from "@/features/wallet/RechargeOrderCard";
import { invokeWechatPay, openH5Pay, payEnv, pickTradeType, saveResume } from "@/features/wallet/payEnv";
import {
  amountProblem,
  type PayInfo,
  type PayMethodId,
  type PaymentMethods,
  type TradeType,
  useCancelRecharge,
  useCreateRecharge,
  useRechargeOrder,
  useRefreshWallet,
  wechatAuthUrl,
  yuanText,
} from "@/features/wallet/walletApi";
import { PayMethodMark } from "@/features/wallet/PayMethodMark";

/** 充值（只有在线支付）：选金额（财务配的快捷金额，或者自己填）→ 选微信支付 / 支付宝（没开通的写“即将开通”）→ 点“去付款 ¥金额”直接下单付款（11-08 起去掉中间的确认屏）。
 *  怎么付按环境自动选（payEnv.ts）：电脑扫码（二维码由服务端给模块矩阵、这里画成 SVG）；微信里直接调起微信支付（第一次先跳一下
 *  服务号确认身份，回来接着付）；手机浏览器跳到微信付，付完回到钱包。每 3 秒问一次，付款通知一到就显示“已到账”。
 *  一家都没开通时只说“在线支付开通中，暂时还不能充值”，不给别的付款办法。不说“充值成功”：余额以到账为准。 */

const SCAN_WITH: Record<PayMethodId, string> = { wechat: "微信", alipay: "支付宝" };
const DEFAULT_METHODS: PaymentMethods["all"] = [
  { id: "wechat", label: "微信支付", available: false },
  { id: "alipay", label: "支付宝", available: false },
];
const WALLET_PATH = "/account/wallet";

type Step = "choose" | "confirm" | "pay";
/** 从别处直接进付款那一步：手机浏览器付完回来（orderNo），或者微信里确认身份回来接着下单（amount + channel） */
export type RechargeResumeInput = { orderNo?: string; amount?: string; channel?: PayMethodId; afterAuth?: boolean };

function errorCode(error: unknown): string {
  if (!(error instanceof ApiError) || !error.detail || typeof error.detail !== "object") return "";
  return String((error.detail as { code?: unknown }).code || "");
}

/** 二维码还剩几秒失效：按服务端给的 expires_at（下单后 30 分钟）倒着数；没有就是 null（不显示倒计时）。
 *  数到 0 也不在这里判过期——等服务端把单子标成 expired（每 3 秒问一次），付款通知晚到照样入账。 */
function useSecondsLeft(expiresAt: string | null | undefined): number | null {
  const deadline = parseServerTime(expiresAt)?.getTime() ?? null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);
  return deadline === null ? null : Math.max(0, Math.round((deadline - now) / 1000));
}

/** “二维码 29:41 后失效”（英文在 EN_PATTERNS） */
function expiryText(seconds: number): string {
  return `二维码 ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} 后失效`;
}

function PayPanel({ orderNo, channel, amount, pay, onAgain, onUseQr, returning, mobile }: {
  orderNo: string;
  channel: PayMethodId;
  /** 下单时填的金额（单子还没取回来时先显示它） */
  amount: string;
  pay: PayInfo | null;
  onAgain: () => void;
  /** 微信里调不起付款：改用扫码 */
  onUseQr?: () => void;
  /** 从别的页面来充值的（余额不够去充值）：到账后说一句“回去接着下单” */
  returning?: boolean;
  mobile?: boolean;
}) {
  const order = useRechargeOrder(orderNo, true);
  const refresh = useRefreshWallet();
  const status = order.data?.status ?? "pending";
  // 二维码过了有效期（status 仍是 pending，付款通知晚到照样入账）：不再摆二维码等付款（P2-11）
  const expired = status === "pending" && order.data?.stage === "expired";
  const secondsLeft = useSecondsLeft(order.data?.expires_at);
  const announced = useRef(false);
  const [bridge, setBridge] = useState<"idle" | "busy" | "ok" | "cancel" | "fail">("idle");
  const invoked = useRef(false);
  // 到账那一下把余额、明细都刷新一遍
  useEffect(() => {
    if (status !== "pending" && !announced.current) {
      announced.current = true;
      void refresh();
    }
  }, [status, refresh]);
  const callBridge = async () => {
    if (!pay?.jsapi) return;
    setBridge("busy");
    setBridge(await invokeWechatPay(pay.jsapi));
  };
  // 微信里：拿到参数就直接调起一次
  useEffect(() => {
    if (pay?.jsapi && !invoked.current) {
      invoked.current = true;
      void callBridge();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在拿到参数那一下调起
  }, [pay?.jsapi]);

  if (status === "done") {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center animate-in fade-in zoom-in-95 duration-300 motion-reduce:animate-none">
        <CircleCheck className="size-14 text-success" strokeWidth={1.6} />
        <p className="text-lg font-semibold">已到账 {yuanText(order.data?.received_yuan ?? order.data?.amount_yuan ?? amount)}</p>
        <p className="text-sm text-muted-foreground">{returning ? "余额已经更新，回到刚才的页面接着下单就行。" : "余额已经更新，可以直接用了。"}</p>
      </div>
    );
  }
  if (expired) {
    return (
      <div className="space-y-4 py-6 text-center animate-in fade-in duration-200 motion-reduce:animate-none">
        <p className="text-base font-medium">付款已过期</p>
        <p className="text-sm text-muted-foreground">已经付过款的，到账会自动更新；还没付的话重新下一张单。</p>
        <Button variant="outline" onClick={onAgain}>
          重新充值
        </Button>
      </div>
    );
  }
  if (status === "void") {
    return (
      <div className="space-y-4 py-6 text-center animate-in fade-in duration-200 motion-reduce:animate-none">
        <p className="text-base font-medium">这张单已关闭</p>
        <p className="text-sm text-muted-foreground">钱没有入账。要充值的话重新下一张单。</p>
        <Button variant="outline" onClick={onAgain}>
          重新充值
        </Button>
      </div>
    );
  }
  const viaJsapi = Boolean(pay?.jsapi);
  const viaH5 = Boolean(pay?.h5_url);
  const resumed = !pay;
  const heading = viaJsapi || viaH5 || resumed ? "在微信里完成付款" : `请用${SCAN_WITH[channel]}扫一扫付款`;
  return (
    <div className="space-y-5 animate-in fade-in slide-in-from-bottom-2 duration-300 motion-reduce:animate-none">
      <div className="text-center">
        <p className="text-sm text-muted-foreground">{resumed ? "正在确认付款结果" : heading}</p>
        <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">{yuanText(order.data?.amount_yuan ?? amount)}</p>
      </div>
      {viaJsapi ? (
        <div className="flex flex-col items-center gap-2">
          {bridge === "cancel" && <p className="text-sm text-muted-foreground">付款没完成，可以再付一次。</p>}
          {bridge === "fail" && <p className="text-sm text-muted-foreground">没能打开微信付款，请再试一次或换扫码付款。</p>}
          {bridge !== "ok" && (
            <Button className="press h-11 rounded-full px-8 text-body-lg" loading={bridge === "busy"} onClick={() => void callBridge()}>
              继续付款
            </Button>
          )}
          {bridge === "fail" && onUseQr && (
            <Button variant="ghost" className="text-muted-foreground" onClick={onUseQr}>
              改用扫码付款
            </Button>
          )}
        </div>
      ) : viaH5 ? (
        <div className="flex justify-center">
          <Button className="press h-11 rounded-full px-8 text-body-lg" onClick={() => pay?.h5_url && openH5Pay(pay.h5_url)}>
            打开微信付款
          </Button>
        </div>
      ) : pay?.qr_rows?.length ? (
        <>
          <div className="mx-auto w-56 rounded-2xl bg-white p-3 shadow-sm">
            <QrCode rows={pay.qr_rows} border={pay.qr_border ?? 4} className="block aspect-square w-full" title="付款二维码" />
          </div>
          {mobile && channel === "alipay" && pay.qr_code?.startsWith("https://") && (
            <div className="flex justify-center">
              <a href={pay.qr_code} className={cn(buttonVariants({ variant: "outline" }), "press rounded-full px-6")}>
                打开支付宝付款
              </a>
            </div>
          )}
        </>
      ) : pay?.pay_url ? (
        // 手机上跳去付款页付：这里没有二维码可看，“打开付款页面”就是这一屏的主按钮。2026-10-14 以前摆一枚“等付款”的小插画、
        // 链接是一行带下划线的小字——插画只用在空状态，等待中不摆；下面那行指示器 + “等待付款”已经说明在等
        <div className="flex justify-center">
          <a href={pay.pay_url} target="_blank" rel="noreferrer" className={cn(buttonVariants(), "press h-11 rounded-full px-8 text-body-lg")}>
            打开付款页面
          </a>
        </div>
      ) : pay?.qr_code ? (
        <p className="break-all rounded-md bg-secondary/60 px-3 py-2 font-mono text-xs" data-no-convert>
          {pay.qr_code}
        </p>
      ) : resumed ? (
        <div className="flex justify-center">
          <Button variant="outline" className="press rounded-full px-6" onClick={onAgain}>
            没付成，重新付款
          </Button>
        </div>
      ) : null}
      {/* 只有“等待付款”这一句是 live region；每秒跳的倒计时不放进去，免得读屏每秒念一次 */}
      <div className="space-y-1 text-center">
        <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
          <Spinner size="sm" />
          等待付款，付完自动到账
        </p>
        {secondsLeft !== null && !viaJsapi && !viaH5 && !resumed && (
          <p className="text-body-sm tabular-nums text-muted-foreground" data-testid="qr-expiry">
            {secondsLeft > 0 ? expiryText(secondsLeft) : "二维码快失效了，正在确认付款状态"}
          </p>
        )}
      </div>
      <p className="flex flex-wrap items-center justify-center gap-1 text-body-sm text-muted-foreground">
        订单号 <CopyOrderNo value={orderNo} />
      </p>
    </div>
  );
}

export function RechargeSheet({ open, onOpenChange, methods, returnTo, resume }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  methods?: PaymentMethods;
  /** 从哪一页来充值的（站内路径，walletApi.safeTopupReturn 核过）：到账后给“回到刚才的页面”（2026-10-29 体检 B7） */
  returnTo?: string;
  /** 打开时直接接着付：手机浏览器付完回来看结果，或者微信里确认身份回来接着下单 */
  resume?: RechargeResumeInput | null;
}) {
  const navigate = useNavigate();
  const here = useLocation();
  const env = useRef(payEnv()).current;
  const presets = methods?.presets?.length ? methods.presets : ["50.00", "100.00", "200.00", "500.00", "1000.00"];
  const options = methods?.all?.length ? methods.all : DEFAULT_METHODS;
  const firstAvailable = options.find((item) => item.available)?.id ?? null;
  const [step, setStep] = useState<Step>("choose");
  const [amount, setAmount] = useState(presets[1] ?? presets[0]);
  const [custom, setCustom] = useState(false);
  const [channel, setChannel] = useState<PayMethodId | null>(firstAvailable);
  const [orderNo, setOrderNo] = useState<string | null>(null);
  const [pay, setPay] = useState<PayInfo | null>(null);
  const [leaving, setLeaving] = useState(false);
  // 刚从微信确认身份回来：这一单不再跳去确认（服务端还说要确认就照实显示那句话，不来回跳）
  const [fromAuth, setFromAuth] = useState(false);
  const [authError, setAuthError] = useState("");
  // 微信里调不起付款 / 服务号确认身份没开：这一单改用扫码
  const [forceNative, setForceNative] = useState(false);
  // 这一单的请求号：打开面板时生成，金额 / 付款方式不变时网络重试用同一个（服务端回同一张单，不重复下单）
  const [requestId, setRequestId] = useState(() => newChargeRequestId());
  const create = useCreateRecharge();
  const cancel = useCancelRecharge();
  const order = useRechargeOrder(orderNo, false);
  const ready = Boolean(methods?.available && firstAvailable);
  const methodOf = (id: PayMethodId | null) => methods?.online.find((item) => item.id === id);
  const tradeOf = (id: PayMethodId | null, native: boolean = forceNative): TradeType =>
    native ? "native" : pickTradeType(methodOf(id), env);
  const switchToQr = () => {
    setForceNative(true);
    setAuthError("");
    setOrderNo(null);
    setPay(null);
    setRequestId(newChargeRequestId());
    create.reset();
    setStep("confirm");
  };

  const restart = () => {
    setStep("choose");
    setOrderNo(null);
    setPay(null);
    setCustom(false);
    setLeaving(false);
    setFromAuth(false);
    setAuthError("");
    setForceNative(false);
    setAmount(presets[1] ?? presets[0]);
    setChannel(firstAvailable);
    // 重新充值是新的一单：换请求号。以前只在金额 / 付款方式变了时换，金额没动就拿着旧号下单，
    // 服务端按请求号原样回那张已关闭的单，“重新充值”永远是“这张单已关闭”（2026-10-04 对账审计 P0-9）
    setRequestId(newChargeRequestId());
    create.reset();
    cancel.reset();
  };

  /** 微信里第一次付款：先跳服务号确认身份（静默，客户看不到弹窗），回来在钱包里接着下这一单 */
  const goAuthorize = async (value: string, method: PayMethodId) => {
    setLeaving(true);
    setAuthError("");
    try {
      saveResume({ amount: value, channel: method, returnTo });
      const { url } = await wechatAuthUrl(`${WALLET_PATH}?wxauth=1${returnTo ? `&return=${encodeURIComponent(returnTo)}` : ""}`);
      window.location.href = url;
    } catch (failure) {
      setLeaving(false);
      setAuthError(failure instanceof Error ? failure.message : "没能打开微信付款，请改用扫码付款");
    }
  };

  // 下单：同一个请求号是同一次充值（超时、断线重试回同一张单，不重复下单）。回来的单已经关闭 / 过期（这个号早先下过、
  // 后来取消或过期了），就是一次新的充值：换个号重下一张，只重下一次。已到账的照实显示，不再下新单
  const placeOrder = async (value: string = amount, method: PayMethodId | null = channel, afterAuth: boolean = fromAuth) => {
    if (!method) return;
    const tradeType = tradeOf(method);
    // 微信里调起付款只在钱包页做：商户平台登记的“支付授权目录”是钱包页所在的那一级（/account/），别的页面调不起来。
    // 在别的页面点的（余额不够弹出来的充值），记下这一单、到钱包页接着付
    if (tradeType === "jsapi" && here.pathname.replace(/\/+$/, "") !== WALLET_PATH) {
      const back = returnTo || `${here.pathname}${here.search}`;
      saveResume({ amount: value, channel: method, returnTo: back });
      onOpenChange(false);
      const query = new URLSearchParams({ resume: "1" });
      if (back) query.set("return", back);
      navigate(`${WALLET_PATH}?${query.toString()}`);
      return;
    }
    if (tradeType === "jsapi" && !methodOf(method)?.jsapi_authorized && !afterAuth) {
      await goAuthorize(value, method);
      return;
    }
    const body = { amount: value, channel: method, tradeType, returnPath: tradeType === "h5" ? WALLET_PATH : undefined };
    try {
      let reply = await create.mutateAsync({ ...body, requestId });
      if (reply.status === "void" || reply.stage === "expired") {
        const fresh = newChargeRequestId();
        setRequestId(fresh);
        reply = await create.mutateAsync({ ...body, requestId: fresh });
      }
      setOrderNo(reply.order_no);
      setPay(reply.pay ?? null);
      setStep("pay");
      if (reply.pay?.h5_url) openH5Pay(reply.pay.h5_url);
    } catch (failure) {
      if (errorCode(failure) === "wechat_auth_required" && !afterAuth) await goAuthorize(value, method);
      // 别的错由下面的 create.isError 显示服务端那句话
    }
  };

  // 每次打开从头来；关掉时丢下这次的单（单子本身在钱包上一直摆着，直到到账、关闭或取消）。带着 resume 打开的直接接着付
  useEffect(() => {
    if (!open) return;
    restart();
    if (resume?.orderNo) {
      setOrderNo(resume.orderNo);
      if (resume.channel) setChannel(resume.channel);
      setStep("pay");
    } else if (resume?.amount && resume.channel) {
      setAmount(resume.amount);
      setChannel(resume.channel);
      setFromAuth(Boolean(resume.afterAuth));
      setStep("confirm");
      void placeOrder(resume.amount, resume.channel, Boolean(resume.afterAuth));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在打开那一下重置
  }, [open]);
  // 打开面板、换了金额或付款方式：是新的一单，换一个请求号
  useEffect(() => {
    setRequestId(newChargeRequestId());
  }, [open, amount, channel]);

  const problem = amountProblem(amount, Number(methods?.amount_min ?? 1), Number(methods?.amount_max ?? 100000));
  const method = options.find((item) => item.id === channel);
  const tradeType = tradeOf(channel);
  const paying = step === "pay" && order.data?.status !== "done" && order.data?.status !== "void";
  const payChannel = (channel ?? (order.data?.channel as PayMethodId | undefined) ?? "wechat") as PayMethodId;
  const howToPay = (id: PayMethodId): string => {
    const kind = tradeOf(id);
    if (kind === "jsapi") return "在微信里直接付，付完自动到账";
    if (kind === "h5") return "跳到微信付款，付完自动到账";
    return "扫码付款，付完自动到账";
  };

  // 下单出错（选好就下单时在选择这一屏显示；从微信确认身份回来、改用扫码时在确认那一屏显示）
  const orderErrors = (
    <>
      {create.isError && (fromAuth || errorCode(create.error) !== "wechat_auth_required") && (
        <p className="text-sm text-destructive">{(create.error as Error).message}</p>
      )}
      {authError && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-destructive">{authError}</span>
          <Button size="sm" variant="ghost" onClick={switchToQr}>改用扫码付款</Button>
        </div>
      )}
    </>
  );

  const footer = !ready && step === "choose" && !resume ? (
    <Button className="w-full sm:w-auto" variant="outline" onClick={() => onOpenChange(false)}>
      好的
    </Button>
  ) : step === "choose" ? (
    // 选好金额和付款方式就直接下单：按钮上写着金额，不再多一屏“确认”（2026-11-08 走查：选金额 → 下一步 → 确认 → 去付款 多一步）
    <Button
      className="w-full sm:w-auto"
      loading={create.isPending || leaving}
      disabled={Boolean(problem) || !method?.available}
      onClick={() => void placeOrder()}
    >
      {problem ? "去付款" : `去付款 ${yuanText(amount)}`}
    </Button>
  ) : step === "confirm" ? (
    <>
      <Button variant="outline" onClick={() => setStep("choose")}>
        上一步
      </Button>
      <Button loading={create.isPending || leaving} disabled={!channel} onClick={() => void placeOrder()}>
        {`去付款 ${yuanText(amount)}`}
      </Button>
    </>
  ) : paying ? (
    <>
      <Button
        variant="ghost"
        className="text-muted-foreground"
        loading={cancel.isPending}
        disabled={!orderNo}
        onClick={() => orderNo && cancel.mutate(orderNo)}
      >
        取消订单
      </Button>
      <Button variant="outline" onClick={() => onOpenChange(false)}>
        关闭
      </Button>
    </>
  ) : returnTo && order.data?.status === "done" ? (
    <>
      <Button variant="outline" onClick={() => onOpenChange(false)}>
        留在钱包
      </Button>
      <Button onClick={() => { onOpenChange(false); navigate(returnTo); }}>
        回到刚才的页面
      </Button>
    </>
  ) : (
    <Button className="w-full sm:w-auto" onClick={() => onOpenChange(false)}>
      好的
    </Button>
  );

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={step === "pay" ? (pay?.qr_rows?.length ? "扫码付款" : "付款") : "充值"}
      description={undefined}
      footer={footer}
    >
      {step === "choose" && !ready && (
        <div className="flex flex-col items-center gap-3 py-10 text-center animate-in fade-in duration-200 motion-reduce:animate-none">
          <span className="flex size-12 items-center justify-center rounded-full bg-secondary">
            <Clock className="size-6 text-muted-foreground" />
          </span>
          <p className="text-base font-medium">{methods?.unavailable_message || "在线支付开通中，暂时还不能充值"}</p>
          <p className="max-w-xs text-sm text-muted-foreground">微信支付、支付宝开通后，这里就能充值，付完自动到账。</p>
        </div>
      )}

      {step === "choose" && ready && (
        <div className="space-y-6 animate-in fade-in duration-200 motion-reduce:animate-none">
          <section className="space-y-3">
            <p className="text-sm font-medium">充值金额</p>
            <div className="grid grid-cols-3 gap-2">
              {presets.map((value) => {
                const active = !custom && Number(value) === Number(amount);
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setCustom(false);
                      setAmount(value);
                    }}
                    className={choiceClass({ active, className: "rounded-xl px-2 py-3 text-center text-body-lg font-semibold tabular-nums" })}
                    aria-pressed={active}
                  >
                    ¥{Number(value)}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setCustom(true);
                  setAmount("");
                }}
                className={choiceClass({ active: custom, className: cn("rounded-xl px-2 py-3 text-center text-sm", !custom && "text-muted-foreground") })}
                aria-pressed={custom}
              >
                其他金额
              </button>
            </div>
            {custom && (
              <div className="space-y-1.5 animate-in fade-in slide-in-from-top-1 duration-200 motion-reduce:animate-none">
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">¥</span>
                  <Input
                    autoFocus
                    inputMode="decimal"
                    className="h-11 pl-7 text-lg tabular-nums"
                    placeholder={`${methods?.amount_min ?? "1"}–${Number(methods?.amount_max ?? 100000)}`}
                    value={amount}
                    onChange={(event) => setAmount(event.target.value.replace(/[^\d.]/g, ""))}
                  />
                </div>
                {amount && problem && <p className="text-xs text-destructive">{problem}</p>}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <p className="text-sm font-medium">付款方式</p>
            <div className="space-y-2" role="radiogroup" aria-label="付款方式">
              {options.map((item) => {
                const active = channel === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={!item.available}
                    onClick={() => setChannel(item.id)}
                    className={choiceClass({ active, disabled: !item.available, className: "flex w-full items-center gap-3 rounded-xl px-4 py-3" })}
                  >
                    <PayMethodMark id={item.id} className="size-6" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{item.label}</span>
                      <span className="block text-xs text-muted-foreground">{item.available ? howToPay(item.id) : "暂未开通"}</span>
                    </span>
                    {!item.available ? (
                      <Badge variant="muted">即将开通</Badge>
                    ) : (
                      <CheckDot on={active} />
                    )}
                  </button>
                );
              })}
            </div>
          </section>
          {orderErrors}
        </div>
      )}

      {step === "confirm" && (
        <div className="space-y-5 animate-in fade-in slide-in-from-right-2 duration-200 motion-reduce:animate-none">
          <div className="rounded-2xl bg-secondary/60 px-5 py-6 text-center">
            <p className="text-sm text-muted-foreground">充值金额</p>
            <p className="mt-1 text-4xl font-semibold tabular-nums tracking-tight">{yuanText(amount)}</p>
          </div>
          <DetailList
            rows={[
              { key: "method", label: "付款方式", value: method?.label ?? "" },
              {
                key: "arrive",
                label: "到账",
                value: "付款后自动进余额",
                sub: !channel ? undefined
                  : tradeType === "jsapi" ? "下一步在微信里直接付"
                  : tradeType === "h5" ? "下一步跳到微信付款，付完回到这里"
                  : `下一步出付款二维码，用${SCAN_WITH[channel]}扫一扫`,
              },
            ]}
          />
          {orderErrors}
        </div>
      )}

      {step === "pay" && orderNo && (
        <>
          <PayPanel orderNo={orderNo} channel={payChannel} amount={amount} pay={pay} onAgain={restart} onUseQr={switchToQr}
            returning={Boolean(returnTo)} mobile={env !== "desktop"} />
          {cancel.isError && <p className="mt-3 text-center text-sm text-destructive">{(cancel.error as Error).message}</p>}
        </>
      )}
    </Sheet>
  );
}
