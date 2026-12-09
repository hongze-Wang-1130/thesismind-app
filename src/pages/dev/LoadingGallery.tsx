import { useEffect, useState } from "react";
import { Download, RefreshCw, Save, Sparkles } from "lucide-react";

import { BrandMark } from "@/brand";
import { LoadingTips } from "@/components/LoadingTips";
import { ActionError, LeaveHint } from "@/components/ui/action-feedback";
import { Button } from "@/components/ui/button";
import { FileDrop } from "@/components/ui/file-drop";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { UploadProgress } from "@/components/ui/upload-progress";
import { DataState, ListSkeletonRows, LoadingRegion } from "@/components/ui/data-state";
import { LoadError } from "@/components/ui/load-error";
import { LOADING_ART_USES, LoadingArt, type LoadingArtKind } from "@/components/ui/loading-art";
import { LongWait, WaitLine } from "@/components/ui/long-wait";
import { ProgressBar } from "@/components/ui/progress-bar";
import { ProgressStatus } from "@/components/ui/progress-status";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { TextButton } from "@/components/ui/text-button";
import { Thinking, ThinkingDots } from "@/components/ui/thinking";
import { BUSY } from "@/lib/busyCopy";
import { cn } from "@/lib/utils";

/** 加载与等待的样张页（只在开发环境有：App.tsx 里 import.meta.env.DEV 守着，生产构建里整页连同这个文件被摇掉）。
 *
 *  按“短等待 / 中等待 / 长等待 / 插画 / 失败与空态”摆出全部件，顶上能切浅色 / 深色、模拟“减少动效”、切定值 / 不定态。
 *  webapp/e2e/loading.spec.ts 在这一页上截图、量动画、查读屏属性。
 *
 *  模拟减少动效：把页面样式表里所有 @media (prefers-reduced-motion: reduce) 的规则抄一份，选择器前面加上
 *  [data-sim-reduce]，挂在这一页的根上——和系统真的关掉动效时走的是同一批规则，不另写一套。 */

const ART_KINDS = Object.keys(LOADING_ART_USES) as LoadingArtKind[];

function useSimulatedReducedMotion(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const rules: string[] = [];
    const scope = (selector: string) =>
      selector
        .split(",")
        .map((part) => `[data-sim-reduce] ${part.trim()}`)
        .join(", ");
    const walk = (list: CSSRuleList, inReduce: boolean) => {
      for (const rule of Array.from(list)) {
        if (rule instanceof CSSMediaRule) {
          walk(rule.cssRules, inReduce || /prefers-reduced-motion:\s*reduce/.test(rule.conditionText));
        } else if (rule instanceof CSSLayerBlockRule || rule instanceof CSSSupportsRule) {
          walk(rule.cssRules, inReduce);
        } else if (inReduce && rule instanceof CSSStyleRule) {
          rules.push(`${scope(rule.selectorText)} { ${rule.style.cssText} }`);
        }
      }
    };
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        walk(sheet.cssRules, false);
      } catch {
        /* 跨域样式表读不了 */
      }
    }
    const style = document.createElement("style");
    style.dataset.simReduce = "";
    style.textContent = rules.join("\n");
    document.head.appendChild(style);
    return () => style.remove();
  }, [on]);
}

function Section({ id, title, note, children }: { id: string; title: string; note: string; children: React.ReactNode }) {
  return (
    <section data-testid={`gallery-${id}`} className="space-y-4 rounded-2xl border border-border/70 bg-card p-4 sm:p-6">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p className="text-body-sm text-muted-foreground">{note}</p>
      </div>
      {children}
    </section>
  );
}

function Row({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-2", className)}>
      <p className="text-caption text-muted-foreground">{label}</p>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

export default function LoadingGallery() {
  const [theme, setThemeChoice] = useState<"light" | "dark">(() => (document.documentElement.classList.contains("dark") ? "dark" : "light"));
  const [motion, setMotion] = useState<"on" | "reduce">("on");
  const [mode, setMode] = useState<"determinate" | "indeterminate">("indeterminate");
  const [value, setValue] = useState(42);
  const [busy, setBusy] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [startedAt] = useState(() => Date.now() - 12_000);
  const [overtimeStart] = useState(() => Date.now() - 125_000);
  useSimulatedReducedMotion(motion === "reduce");

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  const shown = mode === "determinate" ? value : null;

  return (
    <div data-sim-reduce={motion === "reduce" ? "" : undefined} className="min-h-screen bg-background text-foreground">
      <header className="glass-menu border-b border-border/60 px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="mr-auto text-base font-semibold">加载与等待 · 样张</h1>
          <Segmented ariaLabel="主题" value={theme} onChange={setThemeChoice} options={[{ value: "light", label: "浅色" }, { value: "dark", label: "深色" }]} />
          <Segmented ariaLabel="动效" value={motion} onChange={setMotion} options={[{ value: "on", label: "正常动效" }, { value: "reduce", label: "减少动效" }]} />
          <Segmented
            ariaLabel="进度"
            value={mode}
            onChange={setMode}
            options={[{ value: "indeterminate", label: "不定态" }, { value: "determinate", label: "定值" }]}
          />
          {mode === "determinate" && (
            <input
              type="range"
              min={0}
              max={100}
              value={value}
              aria-label="进度值"
              className="w-28"
              onChange={(event) => setValue(Number(event.target.value))}
            />
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <Section id="short" title="短等待（不到 1 秒）" note="按钮里一枚活动指示器（图标换成指示器、宽度不跳）；列表先出骨架，读屏只念一句“正在加载”。">
          <Row label="活动指示器 sm / md / lg（跟着文字色）">
            <Spinner size="sm" />
            <Spinner size="md" />
            <Spinner size="lg" />
            <span className="text-muted-foreground">
              <Spinner size="md" />
            </span>
          </Row>
          <Row label="按钮忙碌态（点“切换”看宽度不跳）">
            <Button loading={busy}>
              <Save />
              保存
            </Button>
            <Button variant="outline" loading={busy}>
              下一步
            </Button>
            <Button variant="secondary" size="sm" loading={busy}>
              <Download />
              下载
            </Button>
            <TextButton tone="default" loading={busy}>
              <Sparkles />
              帮我出题
            </TextButton>
            <Button variant="ghost" size="sm" onClick={() => setBusy((on) => !on)}>
              切换
            </Button>
          </Row>
          <Row label="忙碌态用词表（lib/busyCopy.ts）">
            <div className="flex flex-wrap gap-1.5">
              {Object.values(BUSY).map((text) => (
                <span key={text} className="rounded-full border px-2 py-0.5 text-caption text-muted-foreground">
                  {text}
                </span>
              ))}
            </div>
          </Row>
          <div className="grid gap-4 sm:grid-cols-2">
            <Row label="列表骨架（LoadingRegion + ListSkeletonRows）" className="[&>div]:block">
              <LoadingRegion>
                <ListSkeletonRows rows={3} />
              </LoadingRegion>
            </Row>
            <Row label="卡片骨架（按真实版面画）" className="[&>div]:block">
              <LoadingRegion label="正在加载卡片…">
                <div className="space-y-3 rounded-2xl border border-border/70 p-4">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-3.5 w-1/2" />
                  <Skeleton className="aspect-video w-full rounded-xl" />
                  <div className="flex justify-between">
                    <Skeleton className="h-3.5 w-24" />
                    <Skeleton className="h-8 w-20 rounded-full" />
                  </div>
                </div>
              </LoadingRegion>
            </Row>
          </div>
          <Row label="在想（对话、找文献补英文）">
            <Thinking label="正在想…" />
            <Thinking size="sm" label="还在补充检索，稍后自动补上" live={false} />
            <span className="inline-flex items-center gap-1 text-body-sm">
              出图
              <ThinkingDots />
            </span>
          </Row>
        </Section>

        <Section id="medium" title="中等待（1–10 秒）" note="指示器 + 在做什么（不报已用几秒、一般要多久）；有真实进度的用进度条（0 和没有数字走不定态，不编百分比）。">
          <WaitLine active label="正在检索文献" />
          <div className="grid gap-5 sm:grid-cols-2">
            <Row label={mode === "determinate" ? `进度条 · 定值 ${value}%` : "进度条 · 不定态"} className="[&>div]:block">
              <ProgressBar value={shown} label="样张进度" />
            </Row>
            <Row label="小号（列表卡片里）" className="[&>div]:block">
              <ProgressBar value={shown} size="sm" label="样张进度（小号）" />
            </Row>
            <Row label="用量条（meter：0 就是 0）" className="[&>div]:block">
              <ProgressBar kind="meter" value={mode === "determinate" ? value : 0} tone={value >= 85 ? "danger" : value >= 65 ? "warning" : "success"} label="磁盘用量" />
            </Row>
            <Row label="进度为 0：不显示“0%”，走不定态" className="[&>div]:block">
              <ProgressBar value={0} label="刚开始的进度" />
            </Row>
          </div>
          <ProgressStatus
            label="正在检索文献并查出处"
            meta={mode === "determinate" ? "中文 8/15 · 英文 2/5" : undefined}
            value={shown}
            details={<p className="text-body-sm text-muted-foreground">检索在服务器上进行，关闭页面也不会中断，会一直补到凑齐。</p>}
          />
        </Section>

        <Section id="long" title="长等待（10 秒以上）" note="指示器 + 在做什么（只有这一句是 live region）+ 结果骨架；有真实进度才有进度条和计数；真等了很久才淡淡说比平时久；两分钟以上的给小贴士。">
          <LongWait
            art="topic"
            title="正在出题"
            detail="按专业和方向想 3 个候选题目，再查一遍和已有题目重不重复。"
            startedAt={startedAt}
            value={shown}
          />
          <LongWait
            art="outline"
            title="正在列大纲"
            detail="读题目、文献和学校模板，起章节结构，再细化各节要点。"
            slowAfter={180}
            tips={["outline"]}
            value={shown}
          />
          <LongWait
            art="references"
            title="正在检索文献并查出处"
            meta="中文 8/15 · 英文 2/5"
            value={mode === "determinate" ? value : null}
            tips={["references"]}
          />
          <LongWait art="chart" title="正在出图" detail="真等了很久（过了 2 分钟）才淡淡说一句比平时久，不报秒数。" startedAt={overtimeStart} />
        </Section>

        <Section id="art" title="加载插画" note="单色线条、64–96px、一轮 3.6–4.2 秒，只动 transform / opacity；减少动效时停在代表帧。">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {ART_KINDS.map((kind) => (
              <figure key={kind} data-testid={`art-${kind}`} className="flex flex-col items-center gap-2 rounded-xl border border-border/60 px-2 py-4 text-center">
                <LoadingArt kind={kind} className="text-foreground/80" />
                <figcaption className="text-caption leading-4 text-muted-foreground">{LOADING_ART_USES[kind]}</figcaption>
              </figure>
            ))}
          </div>
          <Row label="尺寸 64 / 80 / 96">
            <LoadingArt kind="draft" size={64} />
            <LoadingArt kind="draft" size={80} />
            <LoadingArt kind="draft" size={96} />
          </Row>
          <Row label="冷启动品牌页（入口页 .boot-splash 的样子；代理站点只留指示器）">
            <div data-testid="boot-preview" className="flex h-40 w-44 flex-col items-center justify-center gap-7 rounded-xl border border-border/60 bg-background">
              <BrandMark className="boot-mark size-14" />
              <Spinner size="md" className="boot-late" />
            </div>
            <div className="flex h-40 w-44 flex-col items-center justify-center gap-7 rounded-xl border border-border/60 bg-background">
              <Spinner size="md" className="boot-late" />
            </div>
          </Row>
        </Section>

        <Section id="transfer" title="上传、下载、进页面、后台任务（2026-12 补齐）" note="上传报真实百分比（按字节算）、能取消，传完换成“已上传，正在读文件”；下载 / 导出按钮点了立刻转圈、不能重复点；进页面 200ms 后出页面骨架；后台任务说可以先离开；动作失败在原处留一行能重试。">
          <Row label="上传中（FileDrop 传了 upload）">
            <FileDrop label="选择文件" onFiles={() => undefined} upload={{ active: true, ratio: (shown ?? 37) / 100, fileName: "毕业论文-终稿.docx", cancel: () => undefined }} />
          </Row>
          <Row label="字节传完、服务端在读">
            <UploadProgress upload={{ active: true, ratio: 1, fileName: "毕业论文-终稿.docx", cancel: () => undefined }} processingLabel="已上传，正在读全文…" />
          </Row>
          <Row label="上传没成功（留一行、能重试）">
            <FileDrop label="选择文件" onFiles={() => undefined} error={new Error("文件超过 50 MB")} onRetry={() => undefined} />
          </Row>
          <Row label="下载 / 导出按钮">
            <Button variant="outline" loading={busy}>下载 Excel</Button>
            <Button variant="outline" loading={busy}>导出 CSV</Button>
          </Row>
          <Row label="后台任务：可以先离开">
            <LeaveHint where="这一页右上角的「历史记录」" />
          </Row>
          <Row label="动作没成功">
            <ActionError error={new Error("服务器正忙，请稍后再试")} onRetry={() => undefined} />
          </Row>
          <Row label="进页面（页面骨架）" className="block">
            <div className="overflow-hidden rounded-xl border border-border/60">
              <PageSkeleton delay={0} />
            </div>
          </Row>
        </Section>

        <Section id="error" title="失败与空态" note="读失败说读失败、给重试（重试中按钮带指示器），不能说成“还没有”；空要写清是哪一种“没有”。">
          <LoadError
            error={new Error("网络不太好，或者系统正在更新，请稍后再试。")}
            retrying={retrying}
            onRetry={() => {
              setRetrying(true);
              window.setTimeout(() => setRetrying(false), 2000);
            }}
          />
          <DataState loading={false} isEmpty empty={<EmptyNote />} />
          <div className="flex items-center gap-2 text-body-sm text-muted-foreground">
            <RefreshCw className="size-3.5" />
            停下来的任务：进度条不再流动（indeterminate=false）
          </div>
          <ProgressBar value={0} indeterminate={false} tone="danger" label="没做成的任务" />
          <LoadingTips topics={["draft"]} />
        </Section>
      </main>
    </div>
  );
}

function EmptyNote() {
  return (
    <div className="rounded-2xl border border-dashed px-6 py-10 text-center">
      <p className="text-sm text-muted-foreground">还没有生成过题目。填上专业，点「帮我出题」试试。</p>
    </div>
  );
}
