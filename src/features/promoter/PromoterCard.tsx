import { Check, Copy } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import {
  copyText,
  inviteLink,
  inviteMessageLines,
  type PromoterOverview,
  useJoinPromoter,
} from "@/features/promoter/promoterApi";

/** 推广（邀请码推广员）各处共用的小件：一句话说明、邀请文案预览 + 邀请码、暂停提示、开通按钮。
 *  个人中心「邀请好友」（pages/PromoterPage.tsx）和「邀请有礼」（pages/InviteHubPage.tsx）都用这几块。白标嵌入与托管分站没有推广。 */

/** 一句话讲清楚拿什么、怎么拿。比例和门槛来自接口，不写死。 */
export function PromoterPitch({ data }: { data: Pick<PromoterOverview, "rate_percent" | "withdraw_min_yuan" | "holding"> }) {
  return (
    <>
      好友每次付款，你得实付金额的
      <span className="font-medium text-foreground"> {data.rate_percent}% </span>
      ，满 {data.holding?.hold_days ?? 7} 天到账。
    </>
  );
}

function CopyCodeButton({ code }: { code: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="h-7 px-2"
      onClick={async () => {
        if (await copyText(code)) {
          setDone(true);
          toast.success("邀请码已复制");
          window.setTimeout(() => setDone(false), 1600);
        } else {
          toast.error("没能复制", "请长按或手动选中后复制");
        }
      }}
    >
      {done ? <Check /> : <Copy />}
      {done ? "已复制" : "复制"}
    </Button>
  );
}

/** 邀请文案的预览 + 邀请码。「复制邀请文案」复制的就是预览里这两行（一字不差，2026-10-03：发出去之前看得到发的是什么）；
 *  复制文案 / 只复制链接 / 海报 / 二维码的按钮在 ShareActions 里。 */
export function InviteBox({ data }: { data: PromoterOverview }) {
  const link = inviteLink(data.invite_path);
  const [pitch, signup] = inviteMessageLines(link, data.code || "");
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">好友收到的是这段话：</p>
      <div className="rounded-xl bg-muted px-3.5 py-3 text-sm leading-6" data-testid="invite-message">
        <p className="text-balance">{pitch}</p>
        {/* 链接很长：放不下就在链接中间折行，不撑出卡片 */}
        <p className="[overflow-wrap:anywhere]">{signup}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        邀请码
        <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-base tracking-widest text-foreground" data-no-convert>
          {data.code}
        </span>
        <CopyCodeButton code={data.code || ""} />
        <span className="text-xs">好友注册时手填邀请码也算</span>
      </div>
    </div>
  );
}

export function DisabledNotice() {
  return (
    <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning-foreground dark:text-warning">
      推广资格已暂停：邀请链接暂时失效，新的订单不计收益，已有的收益暂时不能转出。有疑问请联系客服。
    </p>
  );
}

export function JoinButton({ className, label }: { className?: string; label?: string }) {
  const join = useJoinPromoter();
  return (
    <Button
      className={className}
      loading={join.isPending}
      onClick={() =>
        join.mutate(undefined, {
          onSuccess: () => toast.success("已开通推广", "邀请链接、二维码和分享海报都准备好了。"),
        })
      }
    >
      {label || "开通推广，生成我的邀请链接"}
    </Button>
  );
}
