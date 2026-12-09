import { Check, Database, Download, FileText, Image as ImageIcon, ListChecks, Loader2, Lock, Network, PlayCircle, Video, X } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import type { CapstoneOrder, FileView, StageView } from "@/features/capstone/capstoneApi";
import { LIFT } from "@/features/capstone/ui";
import { apiUrl, requestRaw } from "@/lib/api";
import { cn } from "@/lib/utils";
import { DownloadNotice, downloadProblem } from "@/features/support/DownloadNotice";

/** 开发进度与交付：阶段条（需求冻结 → 数据库 → 后端接口 → 前端页面 → 联调 → 自测 → 打包），每个阶段亮起时浮现这一步的产物卡；
 *  打包完先看演示视频、截图、自测报告，确认后才能下载程序包和答辩材料包（签名短链，限时限次）。 */

const KIND_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }> = {
  // 产品设计稿（PDF）：这一单的页面、流程、视觉怎么定的；看得见、能下载（不用等确认演示）
  design_doc: { label: "产品设计稿", icon: FileText },
  sql: { label: "建表脚本", icon: Database },
  er_diagram: { label: "E-R 图", icon: Network },
  api_list: { label: "接口清单", icon: ListChecks },
  screenshot: { label: "页面截图", icon: ImageIcon },
  test_report: { label: "自测报告", icon: FileText },
  demo_video: { label: "演示视频", icon: Video },
  code_guide: { label: "代码导读", icon: FileText },
  package: { label: "程序包", icon: Download },
  defense_package: { label: "答辩材料包", icon: Download },
};

/** 带登录令牌取一个文件（预览图、演示视频），转成页面能用的本地地址 */
export function useAuthedBlob(path: string | null) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    let made = "";
    setFailed(false);
    setUrl("");
    requestRaw(path)
      .then((response) => response.blob())
      .then((blob) => {
        if (!alive) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [path, attempt]);
  return { url, failed, retry: () => setAttempt((value) => value + 1) };
}

function Thumb({ orderId, file }: { orderId: string; file: FileView }) {
  const { url, failed } = useAuthedBlob(`/capstone/orders/${orderId}/files/${file.id}/preview`);
  if (failed) return <div className="flex aspect-[16/10] items-center justify-center bg-muted text-caption text-muted-foreground">预览不了</div>;
  if (!url) return <Skeleton className="aspect-[16/10] rounded-none" />;
  return <img src={url} alt={file.name} className="aspect-[16/10] w-full object-cover object-top" />;
}

function ArtifactCard({ orderId, file, index, onDownload, busy }: {
  orderId: string; file: FileView; index: number; onDownload?: () => void; busy?: boolean;
}) {
  const meta = KIND_META[file.kind] ?? { label: "文件", icon: FileText };
  const passed = Number(file.meta.passed ?? NaN);
  const total = Number(file.meta.total ?? NaN);
  return (
    <li className={cn("bubble-in overflow-hidden rounded-xl border border-border/70 bg-card", LIFT)} style={{ animationDelay: `${index * 70}ms` }}>
      {file.kind === "screenshot" || file.kind === "er_diagram" ? (
        <Thumb orderId={orderId} file={file} />
      ) : null}
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <meta.icon className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.7} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body-sm font-medium">{file.name || meta.label}</span>
          <span className="block text-caption text-muted-foreground">
            {meta.label}
            {Number.isFinite(passed) && Number.isFinite(total) ? ` · 通过 ${passed}/${total}` : ""}
            {file.meta.count !== undefined ? ` · ${file.meta.count} 个` : ""}
          </span>
        </span>
        {onDownload && (
          <Button variant="ghost" size="sm" className="shrink-0" loading={busy} onClick={onDownload}>下载</Button>
        )}
      </div>
    </li>
  );
}

function StageBar({ stages }: { stages: StageView[] }) {
  return (
    <ol className="grid gap-0 sm:grid-cols-7" aria-label="开发阶段">
      {stages.map((stage, index) => {
        const done = stage.state === "done";
        const running = stage.state === "running";
        const failed = stage.state === "failed";
        return (
          <li key={stage.key} className="relative flex gap-3 pb-5 last:pb-0 sm:flex-col sm:items-center sm:gap-2 sm:pb-0 sm:text-center">
            {index < stages.length - 1 && (
              <>
                <span aria-hidden className="absolute left-3 top-7 h-[calc(100%-1.75rem)] w-px overflow-hidden bg-border sm:hidden">
                  <span className="line-fill absolute inset-0 bg-foreground" style={{ transform: `scaleY(${done ? 1 : 0})`, transformOrigin: "top center" }} />
                </span>
                <span aria-hidden className="absolute left-[calc(50%+16px)] right-[calc(-50%+16px)] top-3 hidden h-px overflow-hidden bg-border sm:block">
                  <span className="line-fill absolute inset-0 bg-foreground" style={{ transform: `scaleX(${done ? 1 : 0})` }} />
                </span>
              </>
            )}
            <span
              className={cn(
                "relative z-[1] flex size-6 shrink-0 items-center justify-center rounded-full text-2xs font-medium transition-colors duration-300",
                done && "bg-foreground text-background",
                running && "bg-foreground/[0.1] text-foreground ring-2 ring-foreground/30",
                failed && "bg-destructive/15 text-destructive",
                stage.state === "waiting" && "bg-muted text-muted-foreground",
              )}
            >
              {done ? <Check className="check-pop size-3.5" strokeWidth={3} /> : failed ? <X className="size-3.5" /> :
                running ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" /> : index + 1}
            </span>
            <span className="min-w-0">
              <span className={cn("block text-body-sm", running || done ? "font-medium text-foreground" : "text-muted-foreground")}>{stage.name}</span>
              <span className="block text-caption leading-4 text-muted-foreground sm:px-1">{stage.message || stage.note}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

async function download(orderId: string, file: FileView): Promise<void> {
  const response = await requestRaw(`/capstone/orders/${orderId}/files/${file.id}/link`, { method: "POST", body: "{}" });
  const link = (await response.json()) as { url: string };
  const anchor = document.createElement("a");
  anchor.href = apiUrl(link.url);
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function DevProgress({ order, onConfirm, confirming, endedAction }: {
  order: CapstoneOrder;
  onConfirm: () => void;
  confirming: boolean;
  /** 没做成 / 已取消时说明下面的那一排动作（按原需求重新提交、去看新的一单） */
  endedAction?: React.ReactNode;
}) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState("");
  const visible = order.files.filter((file) => file.kind !== "package" && file.kind !== "defense_package");
  const packages = order.files.filter((file) => file.kind === "package" || file.kind === "defense_package");
  const video = order.files.find((file) => file.kind === "demo_video");
  const videoBlob = useAuthedBlob(video && order.status !== "developing" ? `/capstone/orders/${order.id}/files/${video.id}/preview` : null);
  const byStage = (key: string) => visible.filter((file) => file.stage === key);
  const reached = order.stages.filter((stage) => stage.state !== "waiting");

  // 整单退款（接口给的，或者刚点下载被 410 order_refunded 拦回来）：文件照常列，下载一律关掉，摆一块说明 + 联系客服
  const [closedBy, setClosedBy] = useState<{ title: string; message: string } | null>(null);
  const closedMessage = order.downloads_closed_message || closedBy?.message || "";
  const closed = Boolean(order.refunded) || Boolean(closedBy);
  const get = async (file: FileView) => {
    setProblem("");
    setBusy(file.id);
    try {
      await download(order.id, file);
    } catch (error) {
      const found = downloadProblem(error);
      if (found.blocking) setClosedBy(found);
      else setProblem(found.message);
    } finally {
      setBusy("");
    }
  };
  // 能不能点：接口给了 downloadable 就按它；老后端按“没锁、还有次数”
  const canDownload = (file: FileView) => !closed && (file.downloadable ?? (!file.locked && file.downloads_left > 0));
  const countLine = (file: FileView) =>
    file.locked ? "确认演示后可下载"
      : typeof file.downloads_limit === "number" && file.downloads_limit > 0
        ? `已下载 ${file.downloads_used ?? 0} / ${file.downloads_limit} 次`
        : `还能下载 ${file.downloads_left} 次`;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border/70 bg-card p-5 sm:p-6" aria-label="开发进度">
        <StageBar stages={order.stages} />
      </section>

      {order.status === "failed" || order.status === "cancelled" ? (
        <div className="view-enter space-y-3 rounded-2xl bg-muted/60 px-5 py-4 text-body">
          <p>
            {order.status === "failed"
              ? "这一单没做成，钱已经退回余额。需求确认书还在：可以按它重新提交一单，核对后照常下单开发；也可以找专人做。"
              : "这一单已取消，钱已经退回余额。还想做的话，可以按原来的需求重新提交一单。"}
          </p>
          {endedAction}
        </div>
      ) : null}

      {(order.status === "demo_ready" || order.status === "delivered") && (
        <section className="view-enter space-y-4 rounded-2xl border border-border/70 bg-card p-5 sm:p-6" aria-label="交付">
          <div className="flex items-center gap-2">
            <PlayCircle className="size-5" strokeWidth={1.6} />
            <h3 className="text-title font-semibold">{order.status === "demo_ready" ? "先看演示" : "交付"}</h3>
          </div>
          {video && (
            videoBlob.url ? (
              <video src={videoBlob.url} controls className="w-full rounded-xl bg-black" />
            ) : videoBlob.failed ? (
              // 读不出来：说清楚、给重试（门户体检：以前骨架一直转，看着像还在加载）
              <LoadError compact title="演示视频没读出来" onRetry={videoBlob.retry} />
            ) : (
              <Skeleton className="aspect-video w-full rounded-xl" />
            )
          )}
          {order.status === "demo_ready" ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-0 flex-1 text-body-sm leading-5 text-muted-foreground">
                看过演示视频、截图和自测报告，和需求确认书对得上，就确认交付：程序包和答辩材料包随即可以下载。
              </p>
              <Button className="press h-11 rounded-full px-6" loading={confirming} onClick={onConfirm}>演示没问题，确认交付</Button>
            </div>
          ) : null}
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {packages.map((file, index) => (
              <li key={file.id} className={cn("bubble-in flex items-center gap-3 rounded-xl border border-border/70 px-4 py-3", LIFT)} style={{ animationDelay: `${index * 80}ms` }}>
                {file.locked ? <Lock className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.6} /> : <Download className="size-5 shrink-0" strokeWidth={1.6} />}
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-medium">{KIND_META[file.kind]?.label ?? file.name}</span>
                  <span className="block text-caption text-muted-foreground" data-no-convert>{countLine(file)}</span>
                </span>
                <Button variant="outline" size="sm" disabled={!canDownload(file)} loading={busy === file.id} onClick={() => void get(file)}>
                  下载
                </Button>
              </li>
            ))}
          </ul>
          {closed && <DownloadNotice title={closedBy?.title || "这一单已经全额退款"} message={closedMessage || "这一单已经全额退款，不能再下载了"} />}
          {problem && <p className="text-sm text-destructive" role="alert">{problem}</p>}
        </section>
      )}
      {/* 每个阶段的产物卡：阶段亮起时浮现 */}
      {reached.map((stage) => {
        const files = byStage(stage.key);
        if (!files.length) return null;
        return (
          <section key={stage.key} className="view-enter space-y-2.5" aria-label={stage.name}>
            <h3 className="text-body-sm font-medium text-muted-foreground">{stage.name}</h3>
            <ul className="grid grid-cols-2 items-start gap-2.5 sm:grid-cols-4">
              {files.map((file, index) => (
                <ArtifactCard key={file.id} orderId={order.id} file={file} index={index} busy={busy === file.id}
                  onDownload={file.kind === "design_doc" && canDownload(file) ? () => void get(file) : undefined} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
