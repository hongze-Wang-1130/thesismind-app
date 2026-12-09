import type { JsapiParams, PayMethodId, PaymentMethods, TradeType } from "@/features/wallet/walletApi";

/** 付款环境（2026-11-02 多品牌第 5 批）：微信里打开 → 服务号里调起支付（JSAPI）；手机浏览器 → 跳到微信付（H5）；
 *  电脑 → 扫码（Native）。这一家没开那种方式就退回扫码。 */

export type PayEnv = "wechat" | "mobile" | "desktop";

export function payEnv(userAgent: string = typeof navigator === "undefined" ? "" : navigator.userAgent): PayEnv {
  if (/MicroMessenger/i.test(userAgent)) return "wechat";
  if (/Android|iPhone|iPad|iPod|HarmonyOS|Mobile/i.test(userAgent)) return "mobile";
  return "desktop";
}

type Method = PaymentMethods["online"][number];

export function pickTradeType(method: Method | undefined, env: PayEnv): TradeType {
  const types = method?.trade_types ?? ["native"];
  if (method?.id === "wechat" && env === "wechat" && types.includes("jsapi")) return "jsapi";
  if (method?.id === "wechat" && env === "mobile" && types.includes("h5")) return "h5";
  return "native";
}

/** 微信里调起支付。回 ok（付完了，到账以服务端为准）/ cancel（客户自己关了）/ fail。 */
export function invokeWechatPay(params: JsapiParams): Promise<"ok" | "cancel" | "fail"> {
  type Bridge = { invoke: (name: string, args: unknown, done: (res: { err_msg?: string }) => void) => void };
  const run = (resolve: (value: "ok" | "cancel" | "fail") => void) => {
    const bridge = (window as unknown as { WeixinJSBridge?: Bridge }).WeixinJSBridge;
    if (!bridge) {
      resolve("fail");
      return;
    }
    bridge.invoke("getBrandWCPayRequest", { ...params }, (res) => {
      const message = String(res?.err_msg || "");
      if (message === "get_brand_wcpay_request:ok") resolve("ok");
      else if (message === "get_brand_wcpay_request:cancel") resolve("cancel");
      else resolve("fail");
    });
  };
  return new Promise((resolve) => {
    if ((window as unknown as { WeixinJSBridge?: unknown }).WeixinJSBridge) {
      run(resolve);
      return;
    }
    const ready = () => {
      document.removeEventListener("WeixinJSBridgeReady", ready);
      run(resolve);
    };
    document.addEventListener("WeixinJSBridgeReady", ready, false);
    window.setTimeout(() => {
      document.removeEventListener("WeixinJSBridgeReady", ready);
      run(resolve);
    }, 3000);
  });
}

/** 跳去微信付款页（H5）：同一个窗口打开，带上本站的来源（页面整体是 no-referrer 时也照样带：链接自己写 referrerpolicy）。 */
export function openH5Pay(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.referrerPolicy = "strict-origin-when-cross-origin";
  link.rel = "external";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/** 去服务号授权前记下这一单（金额、付款方式、回到哪），授权回来接着下单。只放这个标签页的 sessionStorage，10 分钟内有效。 */
const RESUME_KEY = "recharge.resume";

export type RechargeResume = { amount: string; channel: PayMethodId; returnTo?: string; at: number };

export function saveResume(value: Omit<RechargeResume, "at">) {
  try {
    sessionStorage.setItem(RESUME_KEY, JSON.stringify({ ...value, at: Date.now() }));
  } catch {
    // 存不了就算了：授权回来让客户再点一次
  }
}

export function takeResume(): RechargeResume | null {
  try {
    const raw = sessionStorage.getItem(RESUME_KEY);
    sessionStorage.removeItem(RESUME_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as RechargeResume;
    return value && Date.now() - Number(value.at || 0) < 10 * 60 * 1000 ? value : null;
  } catch {
    return null;
  }
}
