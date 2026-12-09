import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { DeliveryPanel, DoneMark } from "@/features/works/Delivery";
import { mediaSrc, newRequestId, purchaseWork, type WorkDetail, type WorkPurchase, yuan } from "@/features/works/worksApi";
import { TopupAction } from "@/features/wallet/TopupAction";
import { useTopupPath, useWalletBalance } from "@/features/wallet/walletApi";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

/** 「数字内容不适用七日无理由退货」的确认框（《消保法实施条例》第 19 条：显著标注、购买时确认、不得默认勾选）。
 *  不预先勾选；没勾就点购买时整块轻轻提示一下。价格卡和付款框用同一份勾选状态。 */
export function NoReturnConfirm({
  id,
  checked,
  onChange,
  text,
  invalid = false,
  className,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  text: string;
  invalid?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-xl px-3 py-2.5 text-body-sm leading-5 transition-colors duration-300",
        invalid ? "bg-destructive/[0.06] ring-1 ring-destructive/40" : "bg-foreground/[0.035]",
        className,
      )}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        aria-invalid={invalid || undefined}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-[var(--primary)]"
      />
      <label htmlFor={id} className="cursor-pointer text-foreground/85">
        {text}
      </label>
    </div>
  );
}

type Stage = "confirm" | "done";

/** 付款：确认（这件、价格、余额、退货确认）→ 付款 → 完成（对勾动画，立刻给下载和讲解入口）。
 *  价变了：换成新价、让客户再点一次；余额不够：给去充值的路（预存代理的客户、在线支付没开通时按服务端口径）；已经买过：直接去已购。 */
export function PurchaseDialog({
  work,
  open,
  onOpenChange,
  accepted,
  onAccept,
}: {
  work: WorkDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accepted: boolean;
  onAccept: (checked: boolean) => void;
}) {
  const client = useQueryClient();
  const balance = useWalletBalance(open);
  const topup = useTopupPath(open);
  const [stage, setStage] = useState<Stage>("confirm");
  const [price, setPrice] = useState(work.price_yuan);
  const [problem, setProblem] = useState("");
  /** 服务端说“已经买过了”（already_purchased）：按钮换成“去已购成品” */
  const [owned, setOwned] = useState(false);
  const [needAccept, setNeedAccept] = useState(false);
  const [bought, setBought] = useState<WorkPurchase | null>(null);
  const requestId = useRef(newRequestId());

  useEffect(() => {
    if (!open) return;
    // 每次打开按页面上此刻的价重新来；付完关了再打开就是新的一单
    if (stage === "done") return;
    setPrice(work.price_yuan);
    setProblem("");
    setNeedAccept(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在打开时对一次价
  }, [open]);

  const pay = useMutation({
    mutationFn: () => purchaseWork(work.id, { request_id: requestId.current, expected_price_yuan: price, accept_no_return: accepted }),
    onSuccess: (reply) => {
      setBought(reply.purchase);
      setStage("done");
      requestId.current = newRequestId();
      client.invalidateQueries({ queryKey: ["works"] });
      client.invalidateQueries({ queryKey: ["wallet"] });
    },
    onError: (error) => {
      const detail = (error instanceof ApiError ? error.detail : null) as { code?: string; price_yuan?: string; purchase_id?: number } | null;
      if (detail?.code === "price_changed" && detail.price_yuan) {
        setPrice(detail.price_yuan);
        setProblem(`价格刚调整过，现在是 ${yuan(detail.price_yuan)}，确认后再付一次。`);
        requestId.current = newRequestId();
        return;
      }
      if (detail?.code === "no_return_confirm_required") {
        setNeedAccept(true);
        setProblem("");
        return;
      }
      if (detail?.code === "already_purchased") {
        client.invalidateQueries({ queryKey: ["works"] });
        setOwned(true);
        setProblem("这件你已经买过了，去「已购成品」里下载。");
        return;
      }
      setOwned(false);
      setProblem((error as Error).message);
    },
    meta: { quiet: true },
  });

  const balanceText = balance.data;
  const enough = balanceText == null ? true : Number(balanceText) >= Number(price);
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next && stage === "done") {
      // 关掉成功页以后再点“购买”的是另一回事：回到确认那一步
      window.setTimeout(() => {
        setStage("confirm");
        setBought(null);
      }, 250);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title={stage === "done" ? "付款成功" : "确认购买"}
      description={stage === "done" ? undefined : "用账户余额支付，付款后立即可以下载。"}
    >
      {stage === "confirm" ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            {work.cover_url ? (
              <img src={mediaSrc(work.cover_url)} alt="" className="h-14 w-[88px] shrink-0 rounded-xl object-cover" />
            ) : null}
            <div className="min-w-0">
              <p className="line-clamp-2 text-body font-medium leading-snug">{work.title}</p>
              <p className="mt-0.5 text-caption text-muted-foreground" data-no-convert>{`编号 ${work.code}`}</p>
            </div>
          </div>
          <div className="flex items-baseline justify-between rounded-xl bg-secondary/60 px-4 py-3">
            <span className="text-sm text-muted-foreground">应付</span>
            <span key={price} className="view-enter text-2xl font-semibold tabular-nums" data-no-convert>{yuan(price)}</span>
          </div>
          <p className="text-sm text-muted-foreground" data-no-convert>
            {balanceText != null ? `现在余额 ${yuan(balanceText)}。` : "正在读取余额…"}
          </p>
          {!enough && (
            <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning-foreground dark:text-warning" data-no-convert>
              {`余额不够，还差 ${yuan((Number(price) - Number(balanceText)).toFixed(2))}。`}
              <TopupAction href={topup.href} label={topup.label} className="ml-1" onLeave={() => close(false)} />
            </p>
          )}
          <NoReturnConfirm
            id="works-no-return-dialog"
            checked={accepted}
            onChange={(checked) => {
              onAccept(checked);
              if (checked) setNeedAccept(false);
            }}
            text={work.notices.no_return_confirm}
            invalid={needAccept && !accepted}
          />
          {problem && <p className="view-enter text-sm text-destructive" role="alert">{problem}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {/* 按服务端的错误码判断（already_purchased），不靠在提示文字里找字 */}
            {owned ? (
              <Link to="/works/purchases" className={buttonVariants()} onClick={() => close(false)}>
                去已购成品
              </Link>
            ) : (
              <>
                <Button variant="outline" onClick={() => close(false)}>
                  先不了
                </Button>
                <Button
                  loading={pay.isPending}
                  disabled={!enough}
                  onClick={() => {
                    if (!accepted) {
                      setNeedAccept(true);
                      return;
                    }
                    pay.mutate();
                  }}
                >
                  {`确认支付 ${yuan(price)}`}
                </Button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-col items-center gap-3 pt-1 text-center">
            <DoneMark />
            <div className="bubble-in space-y-1" style={{ animationDelay: "380ms" }}>
              <p className="text-body-lg font-medium">已经可以下载了</p>
              <p className="text-body-sm text-muted-foreground">购买记录长期保存，随时在「已购成品」里找到。</p>
            </div>
          </div>
          {bought && (
            <div className="bubble-in" style={{ animationDelay: "520ms" }}>
              <DeliveryPanel purchase={bought} compact />
            </div>
          )}
          <div className="bubble-in flex justify-end gap-2" style={{ animationDelay: "600ms" }}>
            <Link to={bought ? `/works/purchases?open=${bought.id}` : "/works/purchases"} className={buttonVariants({ variant: "outline" })}>
              去已购成品
            </Link>
            <Button onClick={() => close(false)}>完成</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
