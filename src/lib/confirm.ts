import { tr } from "@/lib/i18n";

/** “确定要这样做吗？”——全站一个站内确认框（components/ConfirmHost.tsx，2026-10-20 门户整理）。
 *
 *  以前删图、删模板、删域名、推广收益转余额、申请提现、画布替换前用的是浏览器自带的 window.confirm：灰色系统弹窗、按钮叫
 *  “确定 / 取消”、样子随浏览器变，和站里其他确认框（删已购记录、付费确认）不是一套。现在 `await confirmAction({...})`，
 *  拿到 true 才继续；不确定、点了外面、按 Esc 都是 false。
 *  没挂确认框的地方（管理端、单元测试）退回 window.confirm，行为不变。 */
export type ConfirmOptions = {
  title: string;
  /** 一两句：做了以后会怎样、能不能撤回 */
  description?: string;
  /** 确认按钮上的字（动作本身：“删除”“转入余额”），默认“确定” */
  confirmLabel?: string;
  /** 取消按钮上的字，默认“先不了” */
  cancelLabel?: string;
  /** danger：删除这类不可撤回的，确认按钮是红色 */
  tone?: "default" | "danger";
};

export type PendingConfirm = ConfirmOptions & { resolve: (ok: boolean) => void };

let host: ((request: PendingConfirm) => void) | null = null;

export function registerConfirmHost(show: (request: PendingConfirm) => void): () => void {
  host = show;
  return () => {
    if (host === show) host = null;
  };
}

export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  if (!host) return Promise.resolve(window.confirm(tr([options.title, options.description].filter(Boolean).join("\n"))));
  const show = host;
  return new Promise((resolve) => show({ ...options, resolve }));
}
