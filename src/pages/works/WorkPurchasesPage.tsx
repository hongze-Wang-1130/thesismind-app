import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Heart, LifeBuoy, PackageOpen, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { LoadError } from "@/components/ui/load-error";
import { EmptyState } from "@/components/ui/empty-state";
import { PageIntro } from "@/components/ui/page-intro";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { DeliveryPanel } from "@/features/works/Delivery";
import { ReportDialog } from "@/features/works/ReportDialog";
import { WorkCard, WorkCardSkeleton } from "@/features/works/WorkCard";
import {
  EMPTY_FILTERS, mediaSrc, type ReportKind, useMyPurchases, useWorks, type WorkPurchase, yuan,
} from "@/features/works/worksApi";
import { api } from "@/lib/api";
import { fmtBJ } from "@/lib/time";
import { cn } from "@/lib/utils";

/** 我的已购成品（/works/purchases）：每一单的两种发货方式并列——站内文件（剩余次数）、网盘链接（打开 / 复制）——讲解视频在线看、使用说明、
 *  申请售后；“删除”只是从这里拿掉（订单和流水留在后台）。另一个页签是收藏。?open=<单号> 打开时滚到那一单、轻轻亮一下。 */

const INTRO =
  "买过的毕设成品都在这里：每件按页面上写的给站内文件、网盘链接其中一种或两种——站内文件点“下载”（每单有下载次数，链接一段时间内可以接着下、不重复算），" +
  "网盘链接点“打开网盘”或“复制链接和提取码”；讲解视频直接在线看。文件缺失、打不开、链接失效、按说明运行不起来，点“申请售后”，客服核实后补发或处理。";

function PurchaseCard({ purchase, kinds, highlight }: { purchase: WorkPurchase; kinds: ReportKind[]; highlight: boolean }) {
  const client = useQueryClient();
  const holder = useRef<HTMLElement>(null);
  const [reporting, setReporting] = useState<"" | "any" | "download">("");
  const [confirmHide, setConfirmHide] = useState(false);
  useEffect(() => {
    if (highlight) holder.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [highlight]);
  const hide = useMutation({
    mutationFn: () => api.del(`/works/purchases/${purchase.id}`),
    onSuccess: () => {
      setConfirmHide(false);
      client.invalidateQueries({ queryKey: ["works", "purchases"] });
      toast.success("已从列表里删掉", "订单记录还在，需要找回联系客服。");
    },
  });
  const refunded = purchase.state === "refunded";
  return (
    <article
      ref={holder}
      className={cn(
        "bubble-in scroll-mt-24 rounded-panel border bg-card p-4 transition-[border-color,box-shadow] duration-700 sm:p-5",
        highlight ? "border-foreground/40 shadow-[0_0_0_4px_oklch(0_0_0/0.04)] dark:shadow-[0_0_0_4px_oklch(1_0_0/0.06)]" : "border-border/70",
      )}
    >
      <header className="flex items-start gap-3.5">
        <Link to={`/works/${purchase.work_id}`} className="shrink-0">
          {purchase.cover_url ? (
            <img src={mediaSrc(purchase.cover_url)} alt="" className="h-16 w-24 rounded-xl object-cover sm:h-[72px] sm:w-28" />
          ) : (
            <span className="flex h-16 w-24 items-center justify-center rounded-xl bg-muted sm:h-[72px] sm:w-28">
              <PackageOpen className="size-6 text-muted-foreground" strokeWidth={1.4} />
            </span>
          )}
        </Link>
        <div className="min-w-0 flex-1">
          <Link to={`/works/${purchase.work_id}`} className="line-clamp-2 text-body-lg font-medium leading-snug underline-offset-4 hover:underline">
            {purchase.title}
          </Link>
          <p className="mt-1 text-caption text-muted-foreground" data-no-convert>
            {[purchase.major, purchase.deliverable_name].filter(Boolean).join(" · ")}
          </p>
          <p className="mt-1 text-caption text-muted-foreground" data-no-convert>
            {`${fmtBJ(purchase.purchased_at)} 购买 · 实付 ${yuan(purchase.amount_yuan)} · 订单号 ${purchase.order_no}`}
          </p>
        </div>
        {refunded ? (
          <Badge variant="muted">已退款</Badge>
        ) : !purchase.work_on_sale ? (
          <Badge variant="default" title="下架不影响已购：照样能下载、看讲解">已下架</Badge>
        ) : null}
      </header>
      <div className="mt-4">
        {refunded ? (
          <p className="rounded-xl bg-foreground/[0.035] px-4 py-3 text-body-sm text-muted-foreground">
            {`这一单已经退款（退回 ${yuan(purchase.refunded_yuan)} 到余额），不能再下载了。`}
          </p>
        ) : (
          <DeliveryPanel purchase={purchase} onReport={() => setReporting("download")} />
        )}
      </div>
      <footer className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/60 pt-3">
        {!refunded && (
          <TextButton tone="default" onClick={() => setReporting("any")}>
            <LifeBuoy />
            申请售后
          </TextButton>
        )}
        <TextButton tone="danger" className="ml-auto" onClick={() => setConfirmHide(true)}>
          <Trash2 />
          删除记录
        </TextButton>
      </footer>
      <ReportDialog open={reporting !== ""} onOpenChange={(open) => { if (!open) setReporting(""); }} workId={purchase.work_id} title={purchase.title}
        kinds={kinds} purchaseId={purchase.id} initialKind={reporting === "download" ? "download" : ""} />
      <Dialog open={confirmHide} onOpenChange={setConfirmHide} title="从列表里删掉这一单？" description="只是不在这里显示了，订单记录还在；删掉以后这里不能再下载，需要找回请联系客服。" size="md">
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmHide(false)}>先留着</Button>
          <Button variant="destructive" loading={hide.isPending} onClick={() => hide.mutate()}>删掉</Button>
        </div>
      </Dialog>
    </article>
  );
}

function PurchasesTab() {
  const purchases = useMyPurchases();
  const [params] = useSearchParams();
  const open = Number(params.get("open")) || 0;
  if (purchases.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        {[0, 1].map((index) => (
          <div key={index} className="rounded-panel border border-border/60 p-5">
            <div className="flex gap-3.5">
              <Skeleton className="h-16 w-24 rounded-xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
            <Skeleton className="mt-5 h-14 w-full rounded-2xl" />
          </div>
        ))}
      </div>
    );
  }
  if (purchases.isError) {
    return <LoadError title="已购成品加载失败" error={purchases.error} retrying={purchases.isFetching} onRetry={() => void purchases.refetch()} />;
  }
  const items = purchases.data?.items ?? [];
  if (!items.length) {
    return (
      <EmptyState icon={PackageOpen} title="还没有买过成品"
        actions={
          <Link to="/works" className={cn(buttonVariants(), "rounded-full px-5")}>
            去看看成品
            <ArrowRight className="size-4" />
          </Link>
        }>
        买过的成品会一直在这里，随时下载、看讲解。
      </EmptyState>
    );
  }
  return (
    <div className="space-y-4">
      {items.map((purchase) => (
        <PurchaseCard key={purchase.id} purchase={purchase} kinds={purchases.data?.report_kinds ?? []} highlight={purchase.id === open} />
      ))}
    </div>
  );
}

function FavoritesTab() {
  const favorites = useWorks({ ...EMPTY_FILTERS, favorites: true });
  if (favorites.isLoading) {
    return (
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((index) => <li key={index}><WorkCardSkeleton /></li>)}
      </ul>
    );
  }
  if (favorites.isError) {
    return <LoadError title="收藏加载失败" error={favorites.error} retrying={favorites.isFetching} onRetry={() => void favorites.refetch()} />;
  }
  const items = favorites.data?.items ?? [];
  if (!items.length) {
    return (
      <EmptyState icon={Heart} title="还没有收藏">在成品详情页点“收藏”，先放在这里慢慢比。</EmptyState>
    );
  }
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((work, index) => <li key={work.id}><WorkCard work={work} index={index} /></li>)}
    </ul>
  );
}

export function WorkPurchasesPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "favorites" ? "favorites" : "purchases";
  return (
    <div className="space-y-6">
      <div>
        <BackLink title="已购成品" />
        <PageIntro pageKey="works:purchases" title="已购成品" intro={INTRO} />
      </div>
      <Segmented
        variant="tint"
        ariaLabel="已购与收藏"
        value={tab}
        onChange={(next) => {
          const copy = new URLSearchParams(params);
          if (next === "favorites") copy.set("tab", "favorites");
          else copy.delete("tab");
          copy.delete("open");
          setParams(copy, { replace: true });
        }}
        options={[{ value: "purchases", label: "已购" }, { value: "favorites", label: "收藏" }]}
        className="glass-menu glass-flat rounded-full"
      />
      <div key={tab} className="view-enter">{tab === "favorites" ? <FavoritesTab /> : <PurchasesTab />}</div>
    </div>
  );
}
