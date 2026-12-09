import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { DoneMark } from "@/features/works/Delivery";
import { reportWork, type ReportKind } from "@/features/works/worksApi";
import { chipClass } from "@/lib/segmented";

/** 报错 / 申请售后：选问题类型、写几句情况，转成一张客服工单（类别「毕设成品」），客服在「帮助与客服」里回复。
 *  “下载不了 / 文件缺失 / 打不开 / 运行不起来”是售后，只有买过的人能选（没买的人看不到这几项）。 */
export function ReportDialog({
  open,
  onOpenChange,
  workId,
  title,
  kinds,
  purchaseId,
  initialKind = "",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workId: number;
  title: string;
  kinds: ReportKind[];
  /** 买过的这一单（已购页、详情页认出来是买过的人） */
  purchaseId?: number | null;
  /** 打开时先选好的问题类型（网盘卡片上“链接失效？申请补发”带 download） */
  initialKind?: string;
}) {
  const owned = Boolean(purchaseId);
  const options = kinds.filter((item) => owned || !item.needs_purchase);
  const [kind, setKind] = useState(initialKind);
  useEffect(() => {
    if (open && initialKind) setKind(initialKind);
  }, [open, initialKind]);
  const [body, setBody] = useState("");
  const [ticket, setTicket] = useState("");
  const send = useMutation({
    mutationFn: () => reportWork(workId, { kind, body: body.trim(), ...(purchaseId ? { purchase_id: purchaseId } : {}) }),
    onSuccess: (reply) => setTicket(reply.ticket_id),
    meta: { quiet: true },
  });
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      window.setTimeout(() => {
        setTicket("");
        setKind("");
        setBody("");
        send.reset();
      }, 250);
    }
  };
  return (
    <Dialog open={open} onOpenChange={close} title={owned ? "申请售后" : "报错"} description={title}>
      {ticket ? (
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <DoneMark className="size-14" />
          <p className="text-body-lg font-medium">已经转给客服了</p>
          <p className="text-body-sm text-muted-foreground">客服核实后会在留言里回复你，也可以随时去看进度。</p>
          <div className="flex gap-2 pt-2">
            <Link to={`/support?ticket=${ticket}`} className={buttonVariants({ variant: "outline" })} onClick={() => close(false)}>
              看留言
            </Link>
            <Button onClick={() => close(false)}>好的</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-body-sm font-medium">遇到了什么问题</p>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="问题类型">
              {options.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={kind === item.id}
                  onClick={() => setKind(item.id)}
                  className={chipClass({ active: kind === item.id, outlined: true })}
                >
                  {item.name}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <label htmlFor="works-report-body" className="text-body-sm font-medium">具体情况</label>
            <Textarea
              id="works-report-body"
              rows={4}
              value={body}
              maxLength={2000}
              placeholder="哪个文件、什么提示、按说明做到了哪一步，写得越具体处理越快"
              onChange={(event) => setBody(event.target.value)}
            />
          </div>
          {send.isError && <p className="text-sm text-destructive" role="alert">{(send.error as Error).message}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => close(false)}>取消</Button>
            <Button loading={send.isPending} disabled={!kind || body.trim().length < 4} onClick={() => send.mutate()}>
              提交
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
