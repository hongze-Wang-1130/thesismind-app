import { useEffect, useState } from "react";

import { LoadingTips, type TipTopic } from "@/components/LoadingTips";
import { type LoadingArtKind } from "@/components/ui/loading-art";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { OVERTIME_TEXT, SLOW_AFTER_SECONDS } from "@/lib/waitTime";

/** 等待的三档（2026-10-13 统一；样式与动效在 index.css「加载与等待」，样张在开发环境的 /dev/loading）：
 *
 *  - 短等待（不到 1 秒）：按钮里一枚活动指示器（Button 的 loading），列表、详情先出骨架（Skeleton / LoadingRegion）。
 *  - 中等待（1–10 秒，比如找文献）：WaitLine——指示器 + 一句在做什么。
 *  - 长等待（10 秒以上：出题、列大纲、出图、出问卷、识别模板……）：LongWait——指示器 + 在做什么 + 结果骨架，
 *    服务端报了真实进度才有一条细进度条，要等两分钟以上的给一行小贴士。
 *
 *  不编数字（用户反复说过的规矩）：服务端回报了真实进度才按比例走（value），没有就是不定态；绝不按经过的时间推算百分比，
 *  也不按定时器把“第一步、第二步”往前推——以前出题、列大纲按时间涨到 90%、一键画图按 0.65 秒 / 1.6 秒切步骤，客户以为真到了
 *  那一步。也不报时长（2026-10-15 用户看了右边那句“一般 30–90 秒”：“这个提示词全系统也不要加”）：以前的“已用 N 秒 ·
 *  一般 X–Y 秒/分钟”都去掉了，只有真等了很久（过了 2 分钟，或者这件事正常就要更久时过了那个时长）才淡淡出现一句
 *  “比平时久一些，还在进行”，不带秒数。 */

/** 等了很久没有：active 从 false 变 true 时开始算（给了 startedAt 就从那一刻算，比如服务端记的开始时间），过了
 *  max(2 分钟, slowAfter 秒) 变成 true；变回 false 就归零。只用一个定时器，不每秒重画。 */
export function useOvertime(active: boolean, startedAt?: number | null, slowAfter?: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!active) {
      setLate(false);
      return;
    }
    const limit = Math.max(SLOW_AFTER_SECONDS, slowAfter ?? 0) * 1000;
    const remaining = (startedAt ?? Date.now()) + limit - Date.now();
    if (remaining <= 0) {
      setLate(true);
      return;
    }
    setLate(false);
    const timer = window.setTimeout(() => setLate(true), remaining);
    return () => window.clearTimeout(timer);
  }, [active, startedAt, slowAfter]);
  return late;
}

/** “比平时久一些，还在进行”：很淡、淡入一次，不带秒数 */
function OvertimeNote({ className }: { className?: string }) {
  return (
    <span data-testid="wait-overtime" className={cn("text-caption text-muted-foreground/80 animate-in fade-in duration-700 motion-reduce:animate-none", className)}>
      {OVERTIME_TEXT}
    </span>
  );
}

/** 中等待：一行。指示器 + 在做什么（live region）；等了很久才多一句“比平时久一些” */
export function WaitLine({
  active,
  label,
  slowAfter,
  className,
}: {
  active: boolean;
  label: string;
  /** 这件事正常就要超过 2 分钟的，过了几秒才说“比平时久”；不给就是 2 分钟 */
  slowAfter?: number;
  className?: string;
}) {
  const late = useOvertime(active, null, slowAfter);
  if (!active) return null;
  return (
    <p data-slot="wait-line" className={cn("flex flex-wrap items-center gap-x-2 gap-y-0.5 text-body-sm leading-5", className)}>
      <Spinner size="sm" className="text-muted-foreground" />
      <span role="status">{label}</span>
      {late && <OvertimeNote />}
    </p>
  );
}

export type LongWaitProps = {
  /** 默认 true；false 时不显示、计时归零 */
  active?: boolean;
  /** 现在在做什么（读屏会念：只有这一句是 live region） */
  title: React.ReactNode;
  /** 一句话说全这一趟要做的事（不分步、不按时间切换；读屏和以后的说明用，界面上不摆这段字） */
  detail?: React.ReactNode;
  /** 这件事正常就要超过 2 分钟的（比如列大纲 3 分钟）：过了几秒才说“比平时久一些”；不给就是 2 分钟 */
  slowAfter?: number;
  /** 服务端回报的真实进度 0–100；没有就不传（不定态） */
  value?: number | null;
  /** 右上角的真实计数（“中文 8/15”） */
  meta?: React.ReactNode;
  /** 插画（这是哪一类任务） */
  art?: LoadingArtKind;
  /** 等的时候看的小贴士：给这一步的话题；true 就是通用的。只给要等两分钟以上的事（工具里一两分钟的等待不放） */
  tips?: TipTopic[] | boolean;
  /** 从什么时候开始算（毫秒时间戳，比如服务端记的开始时间）；不给就从出现那一刻算 */
  startedAt?: number | null;
  tone?: "default" | "warning";
  /** 进度条念给读屏的名字（title 不是纯文字时要给） */
  barLabel?: string;
  /** card：浅底圆角面板（默认，不加边框——放在工具卡片里不成框中框）；bare：连底色都不要，直接摆在已有的面板里 */
  variant?: "card" | "bare";
  className?: string;
  children?: React.ReactNode;
};

/** 结果骨架：结果将来出现在哪、长什么样，就先在那里画出同样形状的灰块（出题是三张题目卡、大纲是一棵树、找文献是几行
 *  引文、出图是一块画布……），结果回来原地换上。形状按任务种类（art）挑，没给就是几行字。对读屏隐藏。 */
export function ResultSkeleton({ kind, className }: { kind?: LoadingArtKind; className?: string }) {
  const shape = kind ?? "lines";
  const lines = (widths: number[], height = "h-3.5") =>
    widths.map((width, index) => <Skeleton key={index} className={height} style={{ width: `${width}%` }} />);
  let body: React.ReactNode;
  switch (kind) {
    case "topic":
      // 和结果同形（2026-10-14）：候选题目是一组浅底列表、行间细线，不再是三个描边框
      body = (
        <div className="divide-y divide-border/60 overflow-hidden rounded-xl bg-muted/40">
          {[0, 1, 2].map((index) => (
            <div key={index} className="space-y-2.5 px-4 py-3.5">
              <Skeleton className="h-4" style={{ width: `${[74, 66, 70][index]}%` }} />
              <Skeleton className="h-3" style={{ width: `${[48, 40, 52][index]}%` }} />
            </div>
          ))}
        </div>
      );
      break;
    case "outline":
      body = (
        <>
          <Skeleton className="h-4 w-1/3" />
          {[0, 1, 2].map((index) => (
            <div key={index} className="space-y-2">
              <Skeleton className="h-3.5" style={{ width: `${[38, 44, 34][index]}%` }} />
              <div className="space-y-2 pl-5">{lines([[52, 46][0], [44, 50][1]])}</div>
            </div>
          ))}
        </>
      );
      break;
    case "references":
      body = lines([94, 86, 97, 80, 90]);
      break;
    case "chart":
      body = <Skeleton className="aspect-[16/9] w-full max-w-2xl rounded-xl" />;
      break;
    case "survey":
      body = [0, 1, 2].map((index) => (
        <div key={index} className="space-y-2">
          <Skeleton className="h-3.5" style={{ width: `${[58, 64, 52][index]}%` }} />
          <div className="flex gap-2">{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-6 w-14 rounded-full" />)}</div>
        </div>
      ));
      break;
    case "slides":
      body = (
        <div className="grid grid-cols-3 gap-3">
          {[0, 1, 2].map((index) => <Skeleton key={index} className="aspect-video w-full rounded-lg" />)}
        </div>
      );
      break;
    case "scan":
    case "form":
      body = (
        <div className="space-y-2.5 rounded-xl border border-border/60 px-5 py-4">
          <Skeleton className="mx-auto h-4 w-1/3" />
          {lines([100, 92, 96, 70])}
        </div>
      );
      break;
    default:
      body = lines([96, 90, 94, 72]);
  }
  return (
    <div data-slot="result-skeleton" data-shape={shape} aria-hidden="true" className={cn("space-y-3", className)}>
      {body}
    </div>
  );
}

/** 长等待（10 秒以上：出题、列大纲、出图、出问卷、识别模板……）：一行状态 + 结果骨架。
 *
 *  2026-10-14 第二次改版（用户："这种风格也不行，里面全是字，你看看常见的大厂是什么样子的"）。照主流做法：
 *  - 字只留一句：在做什么（指示器 + 带流光的短语，像对话产品的"正在思考"）；以前的说明段落、已用秒数、插画方块都去掉
 *    （Apple 的规范：指示器一般不配字，配也只配短标题）。右边以前还有一句很淡的"一般 30–90 秒"，2026-10-15 用户说全系统不要
 *    这句，也去掉了：右边只放服务端报的真实计数（meta，"中文 8/15"），真等了很久才淡淡出现"比平时久一些，还在进行"；
 *  - 结果出现的地方先画出同样形状的骨架（ResultSkeleton），不另起一张"等待卡"（插画留给空状态，不放在加载里）；
 *  - 服务端回报了真实进度（value > 0）才画一条细进度条；没有就不画（不定进度的一小截流到最右端，看着像"快好了"）；
 *  - 小贴士只在要等两分钟以上的任务里给一行（用户 10-07 要过生成时的小贴士，调用方给 tips），工具里一两分钟的等待不放。
 *  不编数字的规矩不变：不按时间推算百分比，也不按定时器推进"第几步"。 */
export function LongWait({
  active = true,
  title,
  slowAfter,
  value,
  meta,
  art,
  tips,
  startedAt,
  tone = "default",
  barLabel,
  variant = "card",
  className,
  children,
}: LongWaitProps) {
  const late = useOvertime(active, startedAt, slowAfter);
  if (!active) return null;
  const topics = Array.isArray(tips) ? tips : [];
  const progress = typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
  const name = barLabel ?? (typeof title === "string" ? title : "进度");
  const hasMeta = meta !== undefined && meta !== null && meta !== "";
  return (
    <div
      data-slot="long-wait"
      data-testid="long-wait"
      data-variant={variant}
      aria-busy="true"
      className={cn("view-enter space-y-4", variant === "card" && "pt-1", className)}
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p role="status" className={cn("flex min-w-0 items-center gap-2.5 text-body leading-6", tone === "warning" && "text-warning")}>
            <Spinner size="sm" className="text-muted-foreground" />
            <span className={cn("min-w-0", tone !== "warning" && "text-shimmer")}>{title}</span>
          </p>
          {hasMeta ? (
            <span className="text-caption tabular-nums text-muted-foreground" data-testid="long-wait-meta" data-no-convert>
              {meta}
            </span>
          ) : (
            late && <OvertimeNote />
          )}
        </div>
        {progress !== null && (
          <ProgressBar value={progress} label={name} size="sm" tone={tone === "warning" ? "warning" : "default"} />
        )}
        {tips && <LoadingTips topics={topics} />}
      </div>
      <ResultSkeleton kind={art} />
      {children}
    </div>
  );
}
