import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { registerConfirmHost, type PendingConfirm } from "@/lib/confirm";

/** 全站的站内确认框（lib/confirm.ts 的 confirmAction）：和“删已购记录”“付费确认”同一个样子——标题一句、说明一两句、
 *  右下角“先不了 / 动作”。一次只问一件事；上一句还没答又来一句，上一句按“先不了”算。 */
export function ConfirmHost() {
  const [request, setRequest] = useState<PendingConfirm | null>(null);
  const [open, setOpen] = useState(false);
  const current = useRef<PendingConfirm | null>(null);

  useEffect(
    () =>
      registerConfirmHost((next) => {
        current.current?.resolve(false);
        current.current = next;
        setRequest(next);
        setOpen(true);
      }),
    [],
  );

  const answer = (ok: boolean) => {
    current.current?.resolve(ok);
    current.current = null;
    setOpen(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) answer(false);
      }}
      title={request?.title ?? ""}
      description={request?.description}
      size="md"
    >
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => answer(false)}>
          {request?.cancelLabel || "先不了"}
        </Button>
        <Button variant={request?.tone === "danger" ? "destructive" : "default"} onClick={() => answer(true)} data-testid="confirm-action">
          {request?.confirmLabel || "确定"}
        </Button>
      </div>
    </Dialog>
  );
}
