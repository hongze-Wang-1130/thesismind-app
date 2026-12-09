import { CircleAlert } from "lucide-react";
import { Link } from "react-router-dom";

import { type ContactLineId, supportHref } from "@/features/support/contacts";
import { ApiError } from "@/lib/api";

/** 下载被拦下来时说什么（2026-10-21，后端把“下载开始才计次、异常暂停、整单退款停下载”收成了几个错误码）：
 *  毕设成品（已购）、毕设开发的程序包、人工需求单的交付文件三处共用，按码给一个标题，正文用服务端那句话。
 *  blocking：这一单现在整体下不了（暂停、退款），页面上除了弹一下还要摆一块说明 + 联系客服，按钮跟着禁用。 */
export type DownloadProblem = { code: string; title: string; message: string; blocking: boolean };

const TITLES: Record<string, string> = {
  download_limit_reached: "下载次数用完了",
  downloads_paused: "这一单的下载暂停了",
  order_refunded: "这一单已经全额退款",
  handoff_refunded: "这张需求单已经全额退款",
  link_expired: "下载链接过期了",
  balance_due: "还没付清",
  demo_not_confirmed: "先确认演示再下载",
};
const BLOCKING = new Set(["downloads_paused", "order_refunded", "handoff_refunded"]);

export function downloadProblem(error: unknown): DownloadProblem {
  const detail = error instanceof ApiError ? (error.detail as { code?: string } | null) : null;
  const code = detail?.code || "";
  const message = error instanceof Error ? error.message : "";
  return { code, title: TITLES[code] || "没有下载成功", message: message || "网络不太好，稍后再试一次。", blocking: BLOCKING.has(code) };
}

/** 下载用不了的那一块：警告色浅底 + 一句为什么 + 去处（联系客服按业务线：成品走毕设成品那组，毕设开发走通用，人工需求单走毕设人工对接那组） */
export function DownloadNotice({
  title,
  message,
  line = "default",
  children,
}: {
  title?: string;
  message: string;
  line?: ContactLineId;
  /** 额外的去处（成品的“申请售后”） */
  children?: React.ReactNode;
}) {
  // 服务端那句话常以标题开头（“这一单的下载暂停了：……”）：标题照样加粗，正文去掉重复的那半句，不说两遍
  let body = message;
  if (title && body.startsWith(title)) body = body.slice(title.length).replace(/^[：:，,。.\s]+/, "");
  return (
    <div role="status" data-testid="download-notice" className="flex items-start gap-2.5 rounded-xl bg-warning/10 px-4 py-3 text-body-sm leading-5 text-warning-foreground dark:text-warning">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1.5">
        {title && <p className="font-medium">{title}</p>}
        {body && <p className="text-foreground/80">{body}</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-foreground">
          {children}
          <Link to={supportHref(line)} className="text-link font-medium">联系客服</Link>
        </div>
      </div>
    </div>
  );
}
