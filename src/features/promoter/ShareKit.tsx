import { Check, Copy, Download, ImageIcon, Link2, QrCode as QrIcon, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { BRAND_NAME } from "@/brand";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { toast } from "@/components/ui/toast";
import {
  blobToDataUrl,
  copyText,
  fetchPoster,
  inviteLink,
  inviteMessage,
  type PosterFormat,
  type PromoterOverview,
  useInviteQr,
} from "@/features/promoter/promoterApi";
import { inWeChat } from "@/lib/invite";
import { cn } from "@/lib/utils";

/** 分享的几件套：复制邀请文案（带链接和邀请码的一段话，2026-10-03）/ 只复制链接、生成分享海报（动图 GIF / 静态 PNG，
 *  backend/promoter_poster.py）、当面扫的二维码。推广中心、「邀请有礼」页、成稿后的提示都用它。
 *  白标嵌入与托管分站不会渲染到这里（入口那一层就挡了）。 */

/** 二维码：服务端给的模块矩阵画成 SVG（深色方块 + 四格白色静区），任何主题下都是白底黑码，扫得出来。 */
export function QrCode({ rows, border = 4, className, title }: { rows: string[]; border?: number; className?: string; title?: string }) {
  const size = rows.length;
  const path = useMemo(() => {
    const parts: string[] = [];
    rows.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        if (row[x] !== "1") {
          x += 1;
          continue;
        }
        let run = 1;
        while (row[x + run] === "1") run += 1;
        parts.push(`M${x + border} ${y + border}h${run}v1h-${run}z`);
        x += run;
      }
    });
    return parts.join("");
  }, [rows, border]);
  const full = size + border * 2;
  return (
    <svg viewBox={`0 0 ${full} ${full}`} className={className} role="img" aria-label={title || "邀请二维码"} shapeRendering="crispEdges">
      <rect width={full} height={full} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

type CopyButtonProps = {
  link: string;
  label?: string;
  variant?: "default" | "outline" | "secondary" | "ghost";
  size?: "default" | "sm" | "lg";
  className?: string;
  disabled?: boolean;
};

/** 复制按钮的外壳：点了复制、图标换成对勾 1.8 秒、弹提示。提示里放的就是复制走的那段字，发出去之前看得到发的是什么。
 *  要复制的字点的时候才算（getText）：中途切了界面语言，复制的也跟着是当前语言。 */
function CopyButton({
  getText,
  label,
  icon,
  copiedTitle,
  failedHint,
  variant = "default",
  size = "default",
  className,
  disabled,
}: Omit<CopyButtonProps, "link" | "label"> & {
  getText: () => string;
  label: string;
  icon: React.ReactNode;
  copiedTitle: string;
  failedHint: string;
}) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={cn("press", className)}
      disabled={disabled}
      onClick={async () => {
        const text = getText();
        if (await copyText(text)) {
          setDone(true);
          toast.success(copiedTitle, text);
          window.setTimeout(() => setDone(false), 1800);
        } else {
          toast.error("没能复制", failedHint);
        }
      }}
    >
      {done ? <Check className="check-pop" /> : icon}
      {done ? "已复制" : label}
    </Button>
  );
}

/** 主按钮「复制邀请文案」（用户 2026-10-03：“要求好友的时候复制链接，一般的大厂好像也不是这样做的吧…复制的内容不止只有链接还有一些说明”）：
 *  复制一段带说明的话——谁在用、能帮好友做什么、链接、邀请码（promoterApi.inviteMessage），粘到微信里好友一眼看懂是什么。 */
export function CopyInviteButton({ link, code, label = "复制邀请文案", disabled, ...rest }: CopyButtonProps & { code: string }) {
  return (
    <CopyButton
      {...rest}
      disabled={disabled || !link}
      getText={() => inviteMessage(link, code)}
      label={label}
      icon={<Copy />}
      copiedTitle="邀请文案已复制"
      failedHint="浏览器没有开放剪贴板权限，请手动选中复制。"
    />
  );
}

/** 次要的「只复制链接」：只要一条链接的地方（自己的群公告、别的平台的简介）用。 */
export function CopyLinkButton({ link, label = "只复制链接", disabled, ...rest }: CopyButtonProps) {
  return (
    <CopyButton
      {...rest}
      disabled={disabled || !link}
      getText={() => link}
      label={label}
      icon={<Link2 />}
      copiedTitle="邀请链接已复制"
      failedHint="请长按链接手动复制"
    />
  );
}

type PosterState = { status: "idle" | "loading" | "ready" | "error"; url: string; blob: Blob | null; error: string };

/** 一张海报（某个格式）：第一次切到它时才去取，取过的留着（窗口关了再开、格式切来切去都不重取）；失败了点“再试一次”。 */
function usePoster(format: PosterFormat, active: boolean) {
  const [state, setState] = useState<PosterState>({ status: "idle", url: "", blob: null, error: "" });
  const [attempt, setAttempt] = useState(0);
  // 这一轮（attempt）取过没有：取的途中关掉窗口也不作废，结果回来照样存下
  const started = useRef(-1);
  useEffect(() => {
    if (!active || started.current === attempt) return;
    started.current = attempt;
    setState((prev) => ({ ...prev, status: "loading", error: "" }));
    fetchPoster(format)
      .then(async (blob) => setState({ status: "ready", url: await blobToDataUrl(blob), blob, error: "" }))
      .catch((caught) => setState({ status: "error", url: "", blob: null, error: (caught as Error).message || "海报生成失败" }));
  }, [active, format, attempt]);
  return { ...state, retry: () => setAttempt((value) => value + 1) };
}

function savePoster(blob: Blob | null, format: PosterFormat) {
  if (!blob) return;
  if (inWeChat()) {
    toast.info("微信里请长按图片", "长按海报，选“保存图片”或“发送给朋友”。");
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${BRAND_NAME}-邀请海报.${format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function PosterDialog({
  open,
  onOpenChange,
  link,
  code,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  link: string;
  code: string;
}) {
  const [format, setFormat] = useState<PosterFormat>("gif");
  const gif = usePoster("gif", open && format === "gif");
  const png = usePoster("png", open && format === "png");
  const poster = format === "gif" ? gif : png;
  const wechat = inWeChat();

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="分享海报"
      description="二维码就是你的邀请链接。动图在聊天、群里会动；朋友圈只显示第一帧，建议发静态图。"
      className="max-w-md"
    >
      <div className="space-y-4">
        <div className="flex justify-center">
          <Segmented<PosterFormat>
            ariaLabel="海报格式"
            value={format}
            onChange={setFormat}
            options={[
              { value: "gif", label: "动图（GIF）" },
              { value: "png", label: "静态图（PNG）" },
            ]}
          />
        </div>
        {/* 宽度按屏幕高度收：整个弹窗（标题、切换、海报、按钮）一屏放得下，手机上不用在弹窗里再滚 */}
        <div
          className="relative mx-auto aspect-[9/16] overflow-hidden rounded-2xl bg-neutral-950 shadow-hero ring-1 ring-foreground/10"
          style={{ width: "max(150px, min(300px, calc((88vh - 310px) * 0.5625)))" }}
        >
          {poster.status === "ready" ? (
            // data: 地址：微信里长按能“保存图片 / 发送给朋友 / 识别图中二维码”
            <img
              key={format}
              src={poster.url}
              alt={`${BRAND_NAME} 邀请海报`}
              className="view-enter block size-full select-auto object-cover [-webkit-touch-callout:default]"
            />
          ) : poster.status === "error" ? (
            <div className="flex size-full flex-col items-center justify-center gap-3 px-6 text-center text-sm text-neutral-300">
              <p>{poster.error}</p>
              <Button size="sm" variant="secondary" onClick={poster.retry}>
                <RefreshCw />
                再试一次
              </Button>
            </div>
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-3 text-sm text-neutral-400" aria-live="polite">
              <span className="relative flex size-10">
                <span className="absolute inset-0 animate-ping rounded-full bg-white/15 motion-reduce:animate-none" />
                <span className="relative m-auto size-3 rounded-full bg-white/70" />
              </span>
              正在生成海报…
            </div>
          )}
        </div>
        <p className="text-center text-body-sm leading-5 text-muted-foreground">
          {wechat ? "长按图片，保存到手机或发给朋友" : "手机上长按图片保存 / 发送给朋友，电脑上点“保存图片”"}
        </p>
        {/* 海报配一段文案一起发：图上是二维码，文案里是能点的链接 */}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" disabled={poster.status !== "ready"} onClick={() => savePoster(poster.blob, format)}>
            <Download />
            保存图片
          </Button>
          <CopyInviteButton link={link} code={code} variant="secondary" />
        </div>
      </div>
    </Dialog>
  );
}

export function QrDialog({
  open,
  onOpenChange,
  link,
  code,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  link: string;
  code: string;
}) {
  const qr = useInviteQr(open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="当面扫码" description="让好友用微信“扫一扫”，打开的就是你的邀请页。" className="max-w-sm">
      <div className="space-y-4">
        <div className="mx-auto w-full max-w-[260px] rounded-3xl bg-white p-3 shadow-hero ring-1 ring-black/5">
          {qr.data ? (
            <QrCode rows={qr.data.rows} border={qr.data.border} className="view-enter block aspect-square w-full" />
          ) : qr.isError ? (
            <p className="flex aspect-square items-center justify-center px-4 text-center text-sm text-neutral-500">
              {(qr.error as Error).message || "二维码暂时生成不了"}
            </p>
          ) : (
            // 二维码垫在一张永远是白底的海报卡上：同一套骨架动效，底色就地压成浅灰（主题色变量在深色下是白的 7%，白底上看不见）
            <div aria-hidden className="skeleton aspect-square w-full rounded-2xl bg-neutral-100" />
          )}
        </div>
        <p className="truncate text-center font-mono text-xs text-muted-foreground" title={qr.data?.url || link} data-no-convert>
          {qr.data?.url || link}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <CopyInviteButton link={qr.data?.url || link} code={code} />
          <CopyLinkButton link={qr.data?.url || link} variant="outline" />
        </div>
      </div>
    </Dialog>
  );
}

/** 复制邀请文案（主按钮）/ 只复制链接 / 生成分享海报 / 显示二维码。推广资格暂停时都不能点（链接是失效的）。
 *  手机上两列：主按钮占满一行，下面两两并排，最后一个占满。 */
export function ShareActions({ data, className, compact }: { data: PromoterOverview; className?: string; compact?: boolean }) {
  const [poster, setPoster] = useState(false);
  const [qr, setQr] = useState(false);
  const link = inviteLink(data.invite_path);
  const code = data.code || "";
  const paused = data.status === "disabled";
  const size = compact ? "sm" : "lg";
  return (
    <div className={cn("grid grid-cols-2 gap-2 sm:flex sm:flex-wrap", className)}>
      <CopyInviteButton link={link} code={code} disabled={paused} size={size} className="col-span-2 max-sm:h-11" />
      <CopyLinkButton link={link} variant="outline" disabled={paused} size={size} className="max-sm:h-11" />
      <Button variant="outline" size={size} className="press max-sm:h-11" disabled={paused} onClick={() => setPoster(true)}>
        <ImageIcon />
        生成分享海报
      </Button>
      <Button variant="outline" size={size} className="press col-span-2 max-sm:h-11" disabled={paused} onClick={() => setQr(true)}>
        <QrIcon />
        显示二维码
      </Button>
      <PosterDialog open={poster} onOpenChange={setPoster} link={link} code={code} />
      <QrDialog open={qr} onOpenChange={setQr} link={link} code={code} />
    </div>
  );
}
