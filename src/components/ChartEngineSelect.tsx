import { Select as Base } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { useCallback, useId, useState } from "react";

import { BRAND_NAME } from "@/brand";
import { InfoTip } from "@/components/ui/infotip";
import { cn } from "@/lib/utils";

/** 统计图的「出图软件」（产品负责人 2026-10-01 "加上出图软件自己选"）。只列真有工具在画的（2026-10-02："有能出图的工具
 *  那就可以叫单独的工具选择，没有就不要"）：Origin 接不了真软件，挪进配色当一种风格（服务端 chart_gallery 的「Origin 风格」）。
 *
 *  取值和服务端白名单一样（backend/chart_engines.py CHOICES）：auto = 不点名，按专业自动定（以前的行为）。
 *  R、MATLAB 由服务器上的绘图程序真画（对外只说 MATLAB）；它们画不了的图型或出错时改由系统按同样的样子画，
 *  结果旁如实写是谁画的（服务端的 engine_label）。
 *  只给统计图用：框架图、流程图、E-R 图不套工具样式，传了 kind 又不是 chart 就不显示。 */
export type ChartEngine = "auto" | "default" | "ggplot" | "matlab";

/** short：新建图页「样式」里那一排选项上的短名字（和配色、风格同一种控件，features/draw/workbench） */
export const CHART_ENGINES: ReadonlyArray<{ value: ChartEngine; label: string; short: string; hint: string }> = [
  { value: "auto", label: "自动（按专业）", short: "自动", hint: "按你的专业挑这一类写作常用的软件" },
  { value: "default", label: "系统默认", short: "系统默认", hint: "简洁的学术期刊样式" },
  { value: "ggplot", label: "R 语言（ggplot2）", short: "R 语言", hint: "由 R 真画，ggplot2 默认样式" },
  { value: "matlab", label: "MATLAB", short: "MATLAB", hint: "由 MATLAB 绘图程序真画，MATLAB 默认样式" },
];

// Base UI 按 items 同步内部状态：放在模块里，每次渲染都是同一个数组
const ITEMS = CHART_ENGINES.map((item) => ({ value: item.value, label: item.label }));
const STORAGE_KEY = "app.chart-engine";
// 2026-10-22 以前的键名带品牌名：按这套包的品牌名拼出来认老值（中性的部署包没有品牌名，也就没有老键）
const LEGACY_STORAGE_KEY = BRAND_NAME ? `${BRAND_NAME.toLowerCase()}.chart-engine` : "";
const INFO =
  "只换画图的软件，一个数都不动。R、MATLAB 由服务器上的绘图程序真实绘制；某种图它们画不了或出错时，改由系统按同样的样子画，图旁会如实写明。";
/** 有配色条的页面（科研统计图）用这句：Origin 只是配色风格，指给客户去配色里选。一站式画图没有配色条（配色按专业），不说 */
export const ENGINE_INFO_WITH_PALETTE =
  "只换画图的软件，一个数都不动。R、MATLAB 由服务器上的绘图程序真实绘制；某种图它们画不了或出错时，改由系统按同样的样子画，图旁会如实写明。想要 Origin 的样子，在「配色」里选「Origin 风格」——那是一种配色风格，不是出图软件。";

export function isChartEngine(value: unknown): value is ChartEngine {
  return typeof value === "string" && CHART_ENGINES.some((item) => item.value === value);
}

export function chartEngineLabel(value: unknown): string {
  return (CHART_ENGINES.find((item) => item.value === value) ?? CHART_ENGINES[0]).label;
}

function readRemembered(): ChartEngine {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY) ?? (LEGACY_STORAGE_KEY ? window.localStorage.getItem(LEGACY_STORAGE_KEY) : null);
    return isChartEngine(saved) ? saved : "auto";
  } catch {
    return "auto";
  }
}

/** 这台浏览器上次选的出图软件（画图、科研统计图共用一份）。读写 localStorage 都包着 try/catch：
 *  隐私模式、禁用了网站存储时照常从“自动”开始，只是下次记不住。 */
export function useRememberedChartEngine(): [ChartEngine, (next: ChartEngine) => void] {
  const [value, setValue] = useState<ChartEngine>(readRemembered);
  const update = useCallback((next: ChartEngine) => {
    setValue(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* 存不了就只在这一页记着 */
    }
  }, []);
  return [value, update];
}

export function ChartEngineSelect({
  value,
  onChange,
  kind,
  label = "出图软件",
  info = INFO,
  note,
  disabled,
  id,
  className,
}: {
  value: ChartEngine;
  onChange: (next: ChartEngine) => void;
  /** 当前这张图的类别：给了又不是 chart（统计图）就整个不显示 */
  kind?: string;
  label?: string;
  info?: string;
  /** 下拉下面那行灰字：给了就写它（如刚画的那张实际是谁画的），没给写所选那一项的说明 */
  note?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}) {
  const ownId = useId();
  if (kind && kind !== "chart") return null;
  const selectId = id ?? ownId;
  const current = CHART_ENGINES.find((item) => item.value === value) ?? CHART_ENGINES[0];
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <div className="flex items-center gap-1 text-body-sm text-muted-foreground">
        <label htmlFor={selectId}>{label}</label>
        <InfoTip text={info} />
      </div>
      <Base.Root
        value={current.value}
        disabled={disabled}
        items={ITEMS}
        onValueChange={(next) => {
          if (isChartEngine(next) && next !== value) onChange(next);
        }}
      >
        <Base.Trigger
          id={selectId}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none transition-colors",
            "hover:bg-accent/60 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
            "data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
          )}
        >
          <Base.Value className="truncate" />
          <Base.Icon className="shrink-0 text-muted-foreground">
            <ChevronDown className="size-4" />
          </Base.Icon>
        </Base.Trigger>
        <Base.Portal>
          <Base.Positioner sideOffset={6} className="z-50 outline-none">
            <Base.Popup className="glass-panel min-w-[var(--anchor-width)] max-w-[min(22rem,calc(100vw-2rem))] origin-[var(--transform-origin)] rounded-xl p-1 shadow-lg transition-[opacity,transform] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
              {CHART_ENGINES.map((item) => (
                <Base.Item
                  key={item.value}
                  value={item.value}
                  className="flex cursor-default items-start justify-between gap-3 rounded-lg px-3 py-2 text-sm outline-none transition-colors data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground"
                >
                  <span className="min-w-0">
                    <Base.ItemText className="block">{item.label}</Base.ItemText>
                    <span className="block text-caption leading-5 text-muted-foreground">{item.hint}</span>
                  </span>
                  <Base.ItemIndicator className="mt-0.5 shrink-0">
                    <Check className="size-4" />
                  </Base.ItemIndicator>
                </Base.Item>
              ))}
            </Base.Popup>
          </Base.Positioner>
        </Base.Portal>
      </Base.Root>
      <p className="text-caption leading-5 text-muted-foreground">{note || current.hint}</p>
    </div>
  );
}
