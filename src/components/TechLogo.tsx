import { useEffect, useId, useState, useSyncExternalStore } from "react";

import type { TechLogoDef } from "@/lib/techLogos";
import type { TechGlyph } from "@/lib/techLogoGlyphs";
import { cn } from "@/lib/utils";

/** 技术 / 软件 logo（客户端和管理端共用；映射表在 lib/techLogos.ts，图形在 src/assets/tech-logos/）。
 *
 *  - ``TechLogo``：一个 logo。认得的画官方 logo（官方彩色；深色主题下黑 / 太暗的换成生成好的深色版——反白或提亮），认不出的画
 *    灰色字母徽标，不报错。悬停有名字（title），读屏读名字（role=img）；放在已经写了名字的地方传 ``decorative``，读屏不重复。
 *  - ``TechLogos``：一排 logo（卡片底下的“常用软件”），多的收成“+N”，悬停 +N 列出剩下的名字。可以放进按钮里（全是 span）。
 *  - ``TechChip``：logo + 名字的小标签。
 *  - ``TechNameHint``：管理端填软件 / 技术栈名字的地方用：一串名字排出 logo + 名字，认不出来的标出来，提示“没有图标，会显示字母徽标”；
 *    名字里有问号这类乱码的单独提示。
 *
 *  懒加载两层：映射表（几百个名字）第一次要画 logo 时才下载；每个 logo 的图形各是一个小文件，要画哪个才下载哪个。没加载完时先画
 *  一块淡灰的圆角方块占位；加载失败就画字母徽标。尺寸：图形已按实际内容框归一（scripts/build-tech-logos.ts），这里只给方框大小。 */

type Registry = typeof import("@/lib/techLogos");
type Glyphs = typeof import("@/lib/techLogoGlyphs");

let registry: { logos: Registry; glyphs: Glyphs } | null = null;
let failed = false;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function loadRegistry() {
  loading ??= Promise.all([import("@/lib/techLogos"), import("@/lib/techLogoGlyphs")])
    .then(([logos, glyphs]) => {
      registry = { logos, glyphs };
    })
    .catch(() => {
      failed = true;
    })
    .finally(() => listeners.forEach((notify) => notify()));
  return loading;
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  void loadRegistry();
  return () => {
    listeners.delete(notify);
  };
}

/** 映射表：加载完是模块本身；还在加载是 null；加载失败是 "failed"（都画字母徽标） */
function useRegistry() {
  return useSyncExternalStore(subscribe, () => (registry ?? (failed ? "failed" : null)), () => null);
}

/** 一个 logo 的图形：下载过的直接给；没下载的先 undefined（画占位），下载完换上；没有这个文件是 null（画字母徽标） */
function useGlyph(def: TechLogoDef | null, glyphs: Glyphs | null): TechGlyph | null | undefined {
  const file = def?.file ?? "";
  const [loaded, setLoaded] = useState<{ file: string; glyph: TechGlyph | null } | null>(null);
  const cached = file && glyphs ? glyphs.cachedGlyph(file) : undefined;
  useEffect(() => {
    if (!file || !glyphs || cached) return;
    let alive = true;
    void glyphs.loadGlyph(file).then((glyph) => {
      if (alive) setLoaded({ file, glyph });
    });
    return () => {
      alive = false;
    };
  }, [file, glyphs, cached]);
  if (!file || !glyphs) return null;
  if (cached) return cached;
  return loaded?.file === file ? loaded.glyph : undefined;
}

/** 认不出来时字母徽标上写什么：首个字母 / 数字（大写），或首个汉字 */
function initialOf(name: string): string {
  const text = String(name ?? "").normalize("NFKC").trim();
  const cjk = text.match(/[一-鿿]/u);
  const latin = text.match(/[A-Za-z0-9]/);
  if (latin && (!cjk || (latin.index ?? 0) < (cjk.index ?? 0))) return latin[0].toUpperCase();
  return cjk ? cjk[0] : "?";
}

function Placeholder() {
  return (
    <svg viewBox="0 0 24 24" className="size-full" aria-hidden focusable="false">
      <rect x="1.5" y="1.5" width="21" height="21" rx="5.5" style={{ fill: "var(--muted)" }} />
    </svg>
  );
}

function LetterBadge({ name }: { name: string }) {
  const text = initialOf(name);
  return (
    <svg viewBox="0 0 24 24" className="size-full" aria-hidden focusable="false">
      <rect x="1.5" y="1.5" width="21" height="21" rx="5.5" style={{ fill: "var(--muted)", stroke: "var(--border)" }} strokeWidth="1" />
      <text x="12" y="12.6" textAnchor="middle" dominantBaseline="central" fontSize={/[一-鿿]/u.test(text) ? 11.5 : 12.5} fontWeight="600"
        style={{ fill: "var(--muted-foreground)" }}>{text}</text>
    </svg>
  );
}

/** 生成好的 SVG 直接内联（是我们自己构建时清洗过的文件，不是用户内容）；id 前缀换成这一处独一份，同一页多次出现不串 */
function InlineSvg({ svg }: { svg: string }) {
  const prefix = `tl${useId().replace(/[^A-Za-z0-9]/g, "")}`;
  return <span className="tech-logo-glyph" aria-hidden dangerouslySetInnerHTML={{ __html: svg.replaceAll("__tl__", prefix) }} />;
}

function Glyph({ glyph }: { glyph: TechGlyph }) {
  if ("svg" in glyph) return <InlineSvg svg={glyph.svg} />;
  return (
    <span className="tech-logo-glyph" aria-hidden>
      <img src={glyph.png} alt="" draggable={false} className={glyph.darkPng ? "tl-l" : undefined} decoding="async" />
      {glyph.darkPng && <img src={glyph.darkPng} alt="" draggable={false} className="tl-d" decoding="async" />}
    </span>
  );
}

export function TechLogo({ name, size = 18, decorative = false, className }: {
  name: string;
  size?: number;
  /** 旁边已经写了名字：读屏不再读一遍 */
  decorative?: boolean;
  className?: string;
}) {
  const state = useRegistry();
  const loaded = state && state !== "failed" ? state : null;
  const def = loaded ? loaded.logos.findTechLogo(name) : null;
  const glyph = useGlyph(def, loaded?.glyphs ?? null);
  const status = state === null || (def && glyph === undefined) ? "loading" : def && glyph ? (def.title || "known") : "fallback";
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative || undefined}
      title={name}
      data-tech={status}
      className={cn("tech-logo inline-flex shrink-0", className)}
      style={{ width: size, height: size }}
    >
      {status === "loading" ? <Placeholder /> : def && glyph ? <Glyph glyph={glyph} /> : <LetterBadge name={name} />}
    </span>
  );
}

/** 一排 logo：最多 ``max`` 个，多的收成“+N”（悬停列出剩下的） */
export function TechLogos({ names, max = 4, size = 16, label = "常用软件", className }: {
  names: string[];
  max?: number;
  size?: number;
  label?: string;
  className?: string;
}) {
  const clean = [...new Set(names.map((item) => item.trim()).filter(Boolean))];
  if (!clean.length) return null;
  const shown = clean.length > max ? clean.slice(0, max - 1) : clean;
  const rest = clean.slice(shown.length);
  return (
    <span role="list" aria-label={label} className={cn("tech-logos inline-flex flex-wrap items-center gap-1.5", className)}>
      {shown.map((name) => (
        <span role="listitem" key={name} className="inline-flex">
          <TechLogo name={name} size={size} />
        </span>
      ))}
      {rest.length > 0 && (
        <span role="listitem" title={rest.join("、")} aria-label={`还有 ${rest.join("、")}`}
          className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-muted px-1 text-micro font-medium tabular-nums text-muted-foreground"
          data-no-convert>
          {`+${rest.length}`}
        </span>
      )}
    </span>
  );
}

/** logo + 名字的小标签（成品详情“工具 / 软件”、需求单里选好的软件） */
export function TechChip({ name, className, children }: { name: string; className?: string; children?: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", className)}>
      <TechLogo name={name} size={15} decorative />
      <span>{name}</span>
      {children}
    </span>
  );
}

/** 管理端：填了一串软件 / 技术名，下面排出 logo 预览；认不出来的单独提示（会显示字母徽标），方便改成认得的写法；
 *  名字里有问号、替换符这类乱码的另外提示（线上出现过“MySQL??”：多半是录入时经过的工具把全角字符换成了问号） */
export function TechNameHint({ names, className }: { names: string[]; className?: string }) {
  const state = useRegistry();
  const clean = [...new Set(names.map((item) => item.trim()).filter(Boolean))];
  if (!clean.length) return null;
  // 映射表还没加载完时先不下结论（不提示“没有图标”）；加载失败时也不提示（那是网络问题，不是名字写法问题）
  const loaded = state && state !== "failed" ? state.logos : null;
  const unknown = loaded ? clean.filter((name) => !loaded.findTechLogo(name)) : [];
  const garbled = loaded ? clean.filter((name) => loaded.looksGarbled(name)) : [];
  const warn = "text-[color-mix(in_oklch,var(--warning)_55%,var(--foreground))]";
  return (
    <div className={cn("space-y-1", className)}>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
        {clean.map((name) => (
          <TechChip key={name} name={name} className={cn((unknown.includes(name) || garbled.includes(name)) && warn)} />
        ))}
      </div>
      {unknown.length > 0 && (
        <p className={cn("text-xs", warn)}>
          {`${unknown.join("、")}：没有图标，会显示字母徽标（对照「产品配置 → 毕设开发 → 图标库」改成认得的写法）`}
        </p>
      )}
      {garbled.length > 0 && (
        <p className={cn("text-xs", warn)}>{`${garbled.join("、")}：名字里有问号，像是乱码，请改成正确写法（例如 MySQL 8.0）`}</p>
      )}
    </div>
  );
}
