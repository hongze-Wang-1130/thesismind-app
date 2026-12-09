import { FileText, Sparkles } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { Segmented } from "@/components/ui/segmented";
import { usePublicQuote } from "@/features/billing/billingApi";
import { AdvancedStart } from "@/features/start/AdvancedStart";
import { NormalFlow } from "@/features/start/NormalFlow";
import { PriceDetails } from "@/features/start/PriceDetails";
import { type StartMode, initialMode, rememberMode, useHomeStart } from "@/features/start/startApi";
import { useWriteForm } from "@/features/start/writeForm";
import { PRO_TONE, TONE_CHIP } from "@/lib/tones";
import { cn } from "@/lib/utils";

/** 写论文（/projects/new）：全站唯一的新建论文入口（2026-12-06 用户定，入口收拢第 2 期）。
 *
 *  - 顶上一行：左返回、中间「普通版 | 高级版」胶囊切换、右收费标准（12-06 用户嫌标题 / 副标题各占一行、切换按钮粗糙）。
 *    随时可切，已填的东西两版共用、切换不丢（useWriteForm）。后台关了对话整屏页时只有普通版，没有切换。
 *  - 普通版两步（NormalFlow）：① 题目与要求（电脑上两栏，一屏放下不用往下翻）② 确认并付款（大纲可选、会员提示）。
 *  - 高级版（AdvancedStart）：只有一个对话框（12-06 用户：“高级版就直接全部对话框里面对话式解决了”）——
 *    说需求、拖材料，先看价再建论文，进整屏对话页，学历专业字数这些助手在对话里问。
 *  - 老地址：?mode=pro（原来的专业版）→ 高级版；?mode=chat → 高级版；?step=outline（原来的看大纲）→ 普通版第 ② 步。
 *  首页、顶栏「论文生成」、我的论文、工具页“用这个题目新建论文”、毕设“去写论文”、邀请页都进这里。 */
export function WritePage() {
  const setup = useHomeStart();
  const [params, setParams] = useSearchParams();
  const form = useWriteForm();
  // 先按“有高级版”算出想去哪一版（设置第一次还没读到时 chat 是 false，不能因此丢掉 ?mode=chat）；真没有高级版时只显示普通版
  const [picked, setPicked] = useState<StartMode>(() => initialMode({ ...setup, chat: true }, params.get("mode")));
  const mode: StartMode = setup.chat ? picked : "steps";
  const switchMode = (next: StartMode) => {
    setPicked(next);
    rememberMode(next);
    const copy = new URLSearchParams(window.location.search);
    copy.delete("mode");
    if (next === "chat") copy.delete("step");
    setParams(copy, { replace: true });
  };
  const [priceOpen, setPriceOpen] = useState(false);
  const quote = usePublicQuote(10000);

  return (
    <div className="mx-auto w-full max-w-5xl pt-1 sm:pt-2" data-testid="start-box">
      <h1 className="sr-only">写论文</h1>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <BackLink breadcrumb={false} parent="/" className="justify-self-start" />
        {setup.chat ? (
          <Segmented<StartMode>
            ariaLabel="选择版本"
            value={mode}
            onChange={switchMode}
            options={[
              {
                value: "steps",
                label: <span className="inline-flex items-center gap-1.5"><FileText className="size-4 opacity-70" strokeWidth={1.75} />普通版</span>,
              },
              {
                value: "chat",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="size-4 text-tint-indigo" strokeWidth={1.75} />
                    高级版
                    <span className={cn("rounded-full px-1.5 text-2xs font-semibold leading-4", TONE_CHIP[PRO_TONE])}>Pro</span>
                  </span>
                ),
              },
            ]}
            className="rounded-full bg-muted/80 p-1"
            optionClassName="h-9 px-4 text-body sm:px-6"
          />
        ) : <span className="text-body font-medium">写论文</span>}
        <button
          type="button"
          onClick={() => setPriceOpen(true)}
          className="press justify-self-end whitespace-nowrap rounded-full px-3 py-1.5 text-body-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          data-testid="write-price"
        >
          收费标准
        </button>
      </div>

      {mode === "steps" ? (
        <div key="steps" className="view-enter mt-5 rounded-panel border border-border/70 bg-card px-5 py-5 surface-shadow sm:px-8 sm:py-6">
          <NormalFlow form={form} setup={setup} />
        </div>
      ) : (
        <div key="chat" className="view-enter"><AdvancedStart form={form} /></div>
      )}
      <PriceDetails open={priceOpen} onOpenChange={setPriceOpen} quote={quote.data} />
    </div>
  );
}
