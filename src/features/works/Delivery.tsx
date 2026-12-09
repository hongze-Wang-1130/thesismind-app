import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Download, ExternalLink, FileArchive, HardDriveDownload, LifeBuoy, PauseCircle, PlayCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { PlatformBadge, PlatformGlyph, VideoLightbox } from "@/features/works/VideoEmbed";
import { DownloadNotice, downloadProblem } from "@/features/support/DownloadNotice";
import { supportHref } from "@/features/support/contacts";
import { downloadFile, type EmbedVideo, lectureUrl, mediaSrc, sizeText, type WorkNetdisk, type WorkPurchase } from "@/features/works/worksApi";
import { BUSY } from "@/lib/busyCopy";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/utils";

/** 付款成功的标记：一圈细线画满、对勾划出来（index.css「毕设成品」；关了动效就是画好的样子） */
export function DoneMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={cn("works-done", className)}>
      <circle cx="32" cy="32" r="28" />
      <path d="M20.5 33.5 L28.5 41 L44 24.5" />
    </svg>
  );
}

/** 一条复制按钮：点了图标换成对勾一秒半；done 给了就再弹一句提示（复制的东西该往哪粘） */
function CopyButton({ text, label, done: doneHint }: { text: string; label: string; done?: { title: string; message: string } }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyText(text)) {
          setDone(true);
          window.setTimeout(() => setDone(false), 1500);
          if (doneHint) toast.success(doneHint.title, doneHint.message);
        } else {
          toast.error("没有复制成功", "请长按手动复制");
        }
      }}
      className="press inline-flex h-8 items-center gap-1.5 rounded-full border border-border/80 px-3 text-caption transition-colors hover:bg-foreground/[0.04]"
    >
      {done ? <Check key="done" className="check-pop size-3.5" strokeWidth={2.5} /> : <Copy className="size-3.5" strokeWidth={1.75} />}
      {done ? "已复制" : label}
    </button>
  );
}

/** 讲解视频在线看：打开时签一条播放链接（不算下载次数），已购的不叠水印 */
export function LectureDialog({ purchaseId, lecture, onClose }: { purchaseId: number; lecture: { id: string; title: string } | null; onClose: () => void }) {
  const [src, setSrc] = useState("");
  const [error, setError] = useState("");
  const id = lecture?.id ?? "";
  useEffect(() => {
    setSrc("");
    setError("");
    if (!id) return;
    let alive = true;
    lectureUrl(purchaseId, id).then(
      (url) => alive && setSrc(url),
      (problem: Error) => alive && setError(problem.message),
    );
    return () => {
      alive = false;
    };
  }, [purchaseId, id]);
  return (
    <Dialog open={Boolean(lecture)} onOpenChange={(open) => { if (!open) onClose(); }} title={lecture?.title || "讲解视频"} wide>
      <div className="aspect-video overflow-hidden rounded-xl bg-black">
        {src ? (
          <video src={src} controls autoPlay playsInline controlsList="nodownload" className="size-full" />
        ) : (
          <div className="flex size-full items-center justify-center text-sm text-white/70">{error || BUSY.opening}</div>
        )}
      </div>
    </Dialog>
  );
}

/** 网盘链接那张卡（和站内文件同一等级）。用户 10-21 截图：“我复制链接和提取码直接去打开用不了，打开网页错乱的……改成跳转和
 *  复制链接和提取码两个按钮，不要这个单独的提取码”——以前复制的是“链接 提取码：xxxx”连成一串，贴进地址栏就是坏网址。现在：
 *  只写网盘名和一句短说明（长链接悬停看）；「打开网盘」新标签打开，支持的网盘（百度、夸克……）提取码已经拼进链接、打开即填好，
 *  不支持的点的同时把提取码复制到剪贴板；「复制链接和提取码」复制成网盘自己的分享格式，粘到网盘 App 里能直接认。
 *  暂停中（异常下载）网盘链接和站内下载一起收起来。 */
function NetdiskCard({ netdisk, paused, onReport }: { netdisk: WorkNetdisk | null; paused: boolean; onReport?: () => void }) {
  const name = netdisk?.provider_name || "网盘";
  const label = netdisk?.code_label || "提取码";
  const code = netdisk?.code || "";
  const inLink = Boolean(netdisk?.code_in_link);
  const openUrl = netdisk?.open_url || netdisk?.url || "";
  const share = netdisk?.share_text || (netdisk ? (code ? `链接: ${netdisk.url} ${label}: ${code}` : `链接: ${netdisk.url}`) : "");
  return (
    <section className="space-y-2.5 rounded-2xl border border-border/70 p-3.5" aria-label="网盘链接">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="flex items-center gap-2 text-body font-medium">
          <HardDriveDownload className="size-4 text-muted-foreground" strokeWidth={1.6} aria-hidden />
          网盘链接
        </h3>
        {netdisk && <span className="rounded-full bg-foreground/[0.05] px-2 py-0.5 text-caption text-muted-foreground">{name}</span>}
      </div>
      {netdisk?.broken && !paused ? (
        // 网盘那边的分享失效了（体检查到的）：按钮先收起来，不给一条打开就是“已删除”的链接；站内文件不受影响
        <p className="flex items-start gap-1.5 rounded-xl bg-warning/10 px-3 py-2 text-caption leading-5 text-foreground">
          <PauseCircle className="mt-0.5 size-3.5 shrink-0 text-warning" strokeWidth={1.75} aria-hidden />
          {netdisk.message || "这条网盘链接正在补发，已通知客服。"}
        </p>
      ) : netdisk && !paused ? (
        <>
          <p className="text-caption text-muted-foreground">
            {code ? (inLink ? `打开就是这一单的分享页，${label}已经自动填好。` : `点“打开网盘”时${label}会先复制好，打开后粘贴即可。`) : "打开就是这一单的分享页，保存到自己的网盘或直接下载。"}
          </p>
          {netdisk.note && <p className="rounded-xl bg-foreground/[0.035] px-3 py-2 text-body-sm leading-5">{netdisk.note}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={openUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={netdisk.url}
              onClick={() => {
                if (code && !inLink) {
                  void copyText(code).then((ok) => ok && toast.success(`${label}已复制`, `打开后粘贴即可（${label} ${code}）`));
                }
              }}
              className={cn(buttonVariants({ size: "sm" }), "press rounded-full")}
            >
              <ExternalLink />
              打开网盘
            </a>
            <CopyButton
              label={code ? `复制链接和${label}` : "复制链接"}
              text={share}
              done={{ title: "已复制", message: "粘贴到网盘 App 或发给自己；别贴进浏览器地址栏。" }}
            />
          </div>
        </>
      ) : paused ? (
        <p className="flex items-start gap-1.5 text-caption leading-5 text-muted-foreground">
          <PauseCircle className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
          和站内下载一起暂停了，客服核实后恢复显示。
        </p>
      ) : null}
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/50 pt-2 text-caption text-muted-foreground">
        链接失效？
        {onReport && (
          <button type="button" onClick={onReport} className="inline-flex items-center gap-1 text-foreground underline-offset-4 hover:underline">
            <LifeBuoy className="size-3.5" strokeWidth={1.75} aria-hidden />
            申请补发
          </button>
        )}
        <Link to={supportHref("works_aftersale")} className="text-foreground underline-offset-4 hover:underline">联系客服</Link>
      </p>
    </section>
  );
}

/** 发货内容：两种方式同一等级、并排摆——站内文件（剩余次数）和网盘链接（打开 / 复制）；再是讲解视频、使用说明。
 *  已购页和付款成功都用这一块。onReport：网盘链接失效时“申请补发”（已购页传进来，打开售后单并选好“下载不了 / 网盘链接失效”）。 */
export function DeliveryPanel({ purchase, compact = false, onReport }: { purchase: WorkPurchase; compact?: boolean; onReport?: () => void }) {
  const client = useQueryClient();
  const [busy, setBusy] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [lecture, setLecture] = useState<{ id: string; title: string } | null>(null);
  // 讲解视频在平台上（只有买了的人拿得到这个地址）：点了在灯箱里直接内嵌播放
  const [linked, setLinked] = useState<EmbedVideo | null>(null);
  const closeLinked = useCallback(() => setLinked(null), []);
  const remaining = left ?? purchase.downloads.left;
  // 这一单整体下不了（异常下载暂停、退款）：接口说的，或者刚点下载被拦回来的
  const [blocked, setBlocked] = useState<{ title: string; message: string } | null>(null);
  const paused = Boolean(purchase.downloads_paused);
  const closed = paused || Boolean(blocked);
  const download = async (fileId: string) => {
    setBusy(fileId);
    try {
      const next = await downloadFile(purchase.id, fileId);
      setLeft(next);
      toast.success("开始下载", `链接 ${purchase.link_ttl_minutes} 分钟内有效，中断了可以接着下，不再算次数。`);
      client.invalidateQueries({ queryKey: ["works", "purchases"] });
    } catch (error) {
      const problem = downloadProblem(error);
      toast.error(problem.title, problem.message);
      if (problem.blocking) {
        setBlocked(problem);
        client.invalidateQueries({ queryKey: ["works", "purchases"] });
      }
    } finally {
      setBusy("");
    }
  };
  const ratio = purchase.downloads.limit ? Math.min(1, remaining / purchase.downloads.limit) : 0;
  const methods = purchase.delivery_methods ?? [...(purchase.files.length ? ["file" as const] : []), ...(purchase.netdisk ? ["netdisk" as const] : [])];
  const hasFile = purchase.files.length > 0;
  const hasNetdisk = Boolean(purchase.netdisk) || methods.includes("netdisk");
  return (
    <div className="space-y-4">
      {closed && (
        <DownloadNotice title={paused ? "这一单的下载暂停了" : blocked?.title} message={purchase.paused_message || blocked?.message || ""} line="works_aftersale" />
      )}
      {/* 两种发货方式同一等级（用户 10-21：“网盘和直接下载原文应该是一个等级，不应该是备用的”）：并排两张卡，不分主次 */}
      {(hasFile || hasNetdisk) && (
        <div className={cn("grid gap-3", hasFile && hasNetdisk && !compact && "lg:grid-cols-2")}>
          {hasFile && (
            <section className="space-y-2.5 rounded-2xl border border-border/70 p-3.5" aria-label="站内文件">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <h3 className="flex items-center gap-2 text-body font-medium">
                  <FileArchive className="size-4 text-muted-foreground" strokeWidth={1.6} aria-hidden />
                  站内文件
                </h3>
                <span className="flex items-center gap-2 text-caption text-muted-foreground" data-no-convert>
                  <span aria-hidden className="relative h-1 w-14 overflow-hidden rounded-full bg-foreground/10">
                    <span className="line-fill absolute inset-0 bg-foreground/70" style={{ transform: `scaleX(${ratio})` }} />
                  </span>
                  {`还能下载 ${remaining} / ${purchase.downloads.limit} 次`}
                </span>
              </div>
              <p className="text-caption text-muted-foreground">{`直接下载原文件：开始下载才算一次，链接 ${purchase.link_ttl_minutes} 分钟内断了能接着下。`}</p>
              <ul className="divide-y divide-border/60 rounded-xl bg-foreground/[0.025]">
                {purchase.files.map((file) => (
                  <li key={file.id} className="flex items-center gap-3 px-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body" title={file.name}>{file.name}</span>
                      <span className="block text-caption text-muted-foreground" data-no-convert>{[file.format, sizeText(file.size_bytes)].filter(Boolean).join(" · ")}</span>
                    </span>
                    <Button size="sm" variant={compact ? "default" : "outline"} loading={busy === file.id} disabled={remaining <= 0 || closed || Boolean(busy)} onClick={() => void download(file.id)}>
                      <Download />
                      下载
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {hasNetdisk && <NetdiskCard netdisk={purchase.netdisk} paused={paused} onReport={onReport} />}
        </div>
      )}
      {purchase.lectures.length > 0 && (
        <section className="space-y-2" aria-label="讲解视频">
          <h3 className="text-body-sm font-medium text-muted-foreground">讲解视频</h3>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {purchase.lectures.map((item, index) => (
              <li key={item.id}>
                <button
                  type="button"
                  // 站内的讲解要签播放链接，暂停时会被拦（平台外链的照常能看）
                  disabled={closed && item.source !== "link"}
                  onClick={() => {
                    if (item.source === "link" && item.embed_url) {
                      setLinked({ embed_url: item.embed_url, page_url: item.page_url || item.embed_url, platform: item.platform || "",
                        platform_name: item.platform_name || "", title: item.title, aspect: item.aspect, poster: mediaSrc(item.poster_url) });
                    } else {
                      setLecture(item);
                    }
                  }}
                  className="group press flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-foreground/[0.04] disabled:pointer-events-none disabled:opacity-50"
                >
                  {item.poster_url ? (
                    <span className="relative h-9 w-14 shrink-0 overflow-hidden rounded-lg bg-muted">
                      <img src={mediaSrc(item.poster_url)} alt="" className="size-full object-cover transition-transform duration-500 group-hover:scale-110 motion-reduce:transition-none" />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/20 text-white">
                        <PlayCircle className="size-4" strokeWidth={1.75} aria-hidden />
                      </span>
                    </span>
                  ) : item.source === "link" ? (
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-foreground/[0.05]">
                      <PlatformGlyph platform={item.platform || ""} className="size-4" />
                    </span>
                  ) : (
                    <PlayCircle className="size-5 shrink-0" strokeWidth={1.5} aria-hidden />
                  )}
                  <span className="min-w-0 flex-1 truncate text-body">{item.title || `第 ${index + 1} 讲`}</span>
                  {item.source === "link" && item.platform_name && <PlatformBadge platform={item.platform || ""} name={item.platform_name} className="hidden shrink-0 sm:inline-flex" />}
                  {item.duration && <span className="text-caption tabular-nums text-muted-foreground" data-no-convert>{item.duration}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {purchase.delivery_note && !compact && (
        <details className="group rounded-2xl border border-border/70 px-4 py-3">
          <summary className="cursor-pointer list-none text-body-sm font-medium">使用说明</summary>
          <p className="mt-2 whitespace-pre-line text-body-sm leading-6 text-muted-foreground">{purchase.delivery_note}</p>
        </details>
      )}
      <LectureDialog purchaseId={purchase.id} lecture={lecture} onClose={() => setLecture(null)} />
      <VideoLightbox video={linked} onClose={closeLinked} />
    </div>
  );
}
