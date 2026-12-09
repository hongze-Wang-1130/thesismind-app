import {
  AppWindow, Box, Brush, Building2, ChartColumn, Check, CircuitBoard, Cog, Cpu, Database, Ellipsis, FileSpreadsheet, Film, Globe,
  Map as MapIcon, MapPin, MessageCircleQuestionMark, MessagesSquare, MonitorDot, Music, Package, Palette, Ruler, ScanFace, ScanLine,
  ScanSearch, Search, ShieldCheck, Shirt, Sigma, Smartphone, Sofa, Sparkles, TabletSmartphone, Code, Trees, Wallet, Workflow, Wrench,
  Zap,
} from "lucide-react";

import { cn } from "@/lib/utils";

/** 毕设开发几页共用的小零件：交付物图标、附加能力图标、步骤条。（折叠、小圆勾用 components/ui 的 Collapse、CheckDot） */

type IconType = React.ComponentType<{ className?: string; strokeWidth?: number }>;

const ICONS: Record<string, IconType> = {
  browser: Globe, phone: Smartphone, python: Code, chart: ChartColumn, sparkles: Sparkles, android: TabletSmartphone,
  desktop: AppWindow, scan: ScanLine, database: Database, chip: Cpu, plc: Workflow, function: Sigma, gear: Cog, ruler: Ruler,
  building: Building2, map: MapIcon, trees: Trees, sofa: Sofa, cube: Box, circuit: CircuitBoard, monitor: MonitorDot,
  package: Package, palette: Palette, shirt: Shirt, film: Film, brush: Brush, music: Music, wrench: Wrench, more: Ellipsis,
};

export function DeliverableIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[name] ?? Package;
  return <Icon className={className} strokeWidth={1.6} />;
}

/** 选技术栈第⑤步“附加能力”的图标（按选项 id；技术名不写进前端，名字从接口来） */
const EXTRA_ICONS: Record<string, IconType> = {
  recommend: Sparkles, visual: ChartColumn, map: MapPin, realtime: MessagesSquare, pay: Wallet, excel: FileSpreadsheet,
  captcha: ShieldCheck, cache: Zap, search: Search, crawler: Globe, qa: MessageCircleQuestionMark, face: ScanFace, detect: ScanSearch,
};

export function ExtraIcon({ id, className }: { id: string; className?: string }) {
  const Icon = EXTRA_ICONS[id] ?? Sparkles;
  return <Icon className={className} strokeWidth={1.75} />;
}

/** 选项卡片的底色：没选是卡片底 + 发丝线，悬停淡淡着色；选中是一层浅灰着色（和候选题目、“这一套包括”同一套），不用粗黑框 */
export const TILE =
  "rounded-2xl text-left outline-none transition-[background-color,box-shadow,transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none";
export const TILE_OFF = "bg-card ring-1 ring-inset ring-border/70 hover:bg-[oklch(0_0_0/0.025)] dark:hover:bg-[oklch(1_0_0/0.04)]";
export const TILE_ON = "bg-[oklch(0_0_0/0.06)] ring-1 ring-inset ring-transparent dark:bg-[oklch(1_0_0/0.10)]";

/** 毕设开发的步骤：写需求页（/capstone/new）、开发单页（/capstone/:id）同一套、同一个顺序（门户体检：以前一处 4 步
 *  “写需求 · 确认书 · 开发 · 拿程序”、一处 4 步“需求确认书 · 下单 · 开发 · 看演示、拿程序”，步数对不上）。
 *  首页“怎么走”是两条路共用的三步概括（说清需求 → 报价开工 → 看过再确认），说的是同一件事。 */
export const DEV_STEPS = ["写需求", "确认需求书", "下单开发", "看演示", "拿程序包"];

/** 横向步骤条：做完的那步换成对勾（轻弹），两步之间的细线长过去 */
export function Steps({ labels, current, className }: { labels: string[]; current: number; className?: string }) {
  return (
    <ol className={cn("flex w-full items-center", className)} aria-label="步骤">
      {labels.map((label, index) => {
        const done = index < current;
        const here = index === current;
        return (
          <li key={label} className={cn("flex items-center", index < labels.length - 1 && "flex-1")} aria-current={here ? "step" : undefined}>
            <span className="flex items-center gap-2">
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full text-caption font-medium tabular-nums transition-colors duration-300",
                  done || here ? "bg-foreground text-background" : "bg-muted text-muted-foreground",
                )}
              >
                {done ? <Check key="done" className="check-pop size-3.5" strokeWidth={3} /> : index + 1}
              </span>
              <span className={cn("hidden whitespace-nowrap text-body-sm transition-colors duration-300 sm:inline", here ? "font-medium text-foreground" : "text-muted-foreground")}>
                {label}
              </span>
            </span>
            {index < labels.length - 1 && (
              <span aria-hidden className="relative mx-2 h-px flex-1 overflow-hidden rounded-full bg-border sm:mx-3">
                <span className="line-fill absolute inset-0 bg-foreground" style={{ transform: `scaleX(${done ? 1 : 0})` }} />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** 卡片悬停微微浮起（系统关动效时不动） */
export const LIFT =
  "transition-[transform,box-shadow,border-color,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-float motion-reduce:transition-none motion-reduce:hover:translate-y-0";
