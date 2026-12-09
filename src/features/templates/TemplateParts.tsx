import { useQuery } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import type { ParameterEvidenceHints } from "@/features/templates/TemplateFiles";
import {
  openAuthorizedPdf,
  useAuthImage,
  type Recognition,
  type RecognitionSlot,
  type SchemaField,
  type SchemaSection,
} from "@/features/templates/templateApi";

/** 模板向导与后台微调页共用的几块：参数表、识别结果确认、页面预览条、专业选择。
 *  放一起是因为前台客户和后台管理员看的是同一份识别结果、同一张参数表，两边各画一套迟早对不上。 */

// ---------- 参数表 ----------

export type ParameterValues = Record<string, unknown>;

// 第九十七批 B：部件先后。封面固定最前、正文固定中间；前置部分（声明、摘要、目录）和后置部分（参考文献、致谢、附录）各自上下调
const FRONT_PARTS = ["statement", "abstractCn", "abstractEn", "toc"];
const BACK_PARTS = ["references", "thanks", "appendix"];

function OrderControl({ field, value, onChange }: { field: SchemaField; value: unknown; onChange: (next: unknown) => void }) {
  const all = (Array.isArray(value) ? value : Array.isArray(field.default) ? field.default : []) as string[];
  const labels = Object.fromEntries((field.options ?? []).map((option) => [option.value, option.label]));
  const front = all.filter((part) => FRONT_PARTS.includes(part));
  const back = all.filter((part) => BACK_PARTS.includes(part));
  const move = (isFront: boolean, index: number, step: number) => {
    const group = [...(isFront ? front : back)];
    const target = index + step;
    if (target < 0 || target >= group.length) return;
    [group[index], group[target]] = [group[target], group[index]];
    onChange(["cover", ...(isFront ? group : front), "body", ...(isFront ? back : group)]);
  };
  const list = (group: string[], isFront: boolean) => (
    <ol className="space-y-1">
      {group.map((part, index) => (
        <li key={part} className="flex items-center gap-2 rounded-md border px-2 py-1 text-sm">
          <span className="flex-1">{labels[part] ?? part}</span>
          <Button size="sm" variant="ghost" className="h-6 px-2" disabled={index === 0} onClick={() => move(isFront, index, -1)}>上移</Button>
          <Button size="sm" variant="ghost" className="h-6 px-2" disabled={index === group.length - 1} onClick={() => move(isFront, index, 1)}>下移</Button>
        </li>
      ))}
    </ol>
  );
  return (
    <div className="space-y-2 sm:col-span-2">
      <Label className="text-xs text-muted-foreground">{field.label}</Label>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <p className="text-2xs text-muted-foreground">{`${labels.cover ?? "封面"}之后、${labels.body ?? "正文"}之前`}</p>
          {list(front, true)}
        </div>
        <div className="space-y-1">
          <p className="text-2xs text-muted-foreground">{`${labels.body ?? "正文"}之后`}</p>
          {list(back, false)}
        </div>
      </div>
      {field.hint && <p className="text-2xs text-muted-foreground">{field.hint}</p>}
    </div>
  );
}

function FieldControl({ field, value, onChange }: { field: SchemaField; value: unknown; onChange: (next: unknown) => void }) {
  const id = `param-${field.key.replace(/\./g, "-")}`;
  if (field.type === "order") return <OrderControl field={field} value={value} onChange={onChange} />;
  if (field.type === "switch") {
    return (
      <div className="flex items-center justify-between gap-3 py-1">
        <Label htmlFor={id} className="text-sm font-normal">
          {field.label}
        </Label>
        <Switch id={id} checked={Boolean(value)} onCheckedChange={onChange} />
      </div>
    );
  }
  if (field.type === "select") {
    return (
      <div className="space-y-1">
        <Label htmlFor={id} className="text-xs text-muted-foreground">
          {field.label}
        </Label>
        <Select id={id} size="sm" value={String(value ?? field.default ?? "")} onValueChange={onChange} options={field.options ?? []} />
      </div>
    );
  }
  if (field.type === "number") {
    return (
      <div className="space-y-1">
        <Label htmlFor={id} className="text-xs text-muted-foreground">
          {field.label}
          {field.unit ? `（${field.unit}）` : ""}
        </Label>
        <Input
          id={id}
          type="number"
          className="h-8"
          value={value === undefined || value === null ? "" : String(value)}
          min={field.min}
          max={field.max}
          step={field.step}
          onChange={(event) => onChange(event.target.value === "" ? field.default : Number(event.target.value))}
        />
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {field.label}
      </Label>
      <Input id={id} className="h-8" value={String(value ?? "")} onChange={(event) => onChange(event.target.value)} />
      {field.hint && <p className="text-2xs text-muted-foreground">{field.hint}</p>}
    </div>
  );
}

/** 一个部位的“字体/字号/加粗/对齐/行距…”九个字段折成一行摘要，点开才是全部。不然一屏几十个参数。 */
function summarize(fields: SchemaField[], values: ParameterValues) {
  const get = (suffix: string) => {
    const field = fields.find((item) => item.key.endsWith(suffix));
    return field ? values[field.key] ?? field.default : undefined;
  };
  const parts = [get(".font"), get(".size"), get(".bold") ? "加粗" : "", get(".align") ? ({ justify: "两端对齐", left: "左对齐", center: "居中", right: "右对齐" } as Record<string, string>)[String(get(".align"))] : ""];
  const line = get(".lineValue");
  if (line !== undefined) parts.push(`${get(".lineRule") === "multiple" ? `${line} 倍` : `${line} 磅`}行距`);
  return parts.filter(Boolean).join(" · ");
}

// ── 第九十八批 F：多份文件合并识别 ──
/** 一项参数 + 它下面那行小号灰字“依据：格式规范（写明）”；几份文件对不上的那几项垫一层浅底、标一个细小的提示图标 */
function FieldWithEvidence({ field, value, onChange, hints }: {
  field: SchemaField; value: unknown; onChange: (next: unknown) => void; hints?: ParameterEvidenceHints;
}) {
  const control = <FieldControl field={field} value={value} onChange={onChange} />;
  if (!hints) return control;
  const text = hints.text(field.key);
  const conflicted = hints.conflicted(field.key);
  if (!text && !conflicted) return control;
  return (
    <div className={cn(field.type === "order" && "sm:col-span-2", conflicted && "-mx-2 rounded-lg bg-muted/50 px-2 py-1.5")}>
      {control}
      <p className="mt-0.5 flex items-center gap-1 text-2xs leading-4 text-muted-foreground">
        {conflicted && <CircleAlert className="size-3 shrink-0" strokeWidth={1.75} aria-label="几份文件对不上" />}
        <span className="truncate">{conflicted ? `${text ? `${text}；` : ""}几份文件对不上，在「识别依据」里选` : text}</span>
      </p>
    </div>
  );
}

export function ParameterSectionEditor({
  section,
  values,
  onChange,
  defaultOpen,
  hints,
}: {
  section: SchemaSection;
  values: ParameterValues;
  onChange: (key: string, value: unknown) => void;
  defaultOpen?: boolean;
  /** 第九十八批 F：这张表由几份文件识别而来时，每项依据哪份文件、哪几项对不上 */
  hints?: ParameterEvidenceHints;
}) {
  // 按 group 分块：没有 group 的散字段（开关、文字）排前面，样式组折叠
  const loose = section.fields.filter((field) => !field.group);
  const groups = useMemo(() => {
    const map = new Map<string, SchemaField[]>();
    section.fields.forEach((field) => {
      if (field.group) map.set(field.group, [...(map.get(field.group) ?? []), field]);
    });
    return [...map.entries()];
  }, [section]);
  return (
    // 卡片里的每一组参数是浅底的一块、不再描边（2026-10-14：格式参数卡里十几个描边框一个摞一个，框套框）
    <details className="group rounded-xl bg-muted/40" open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-center justify-between rounded-xl px-4 py-3 transition-colors hover:bg-muted/70">
        <div>
          <p className="font-medium">{section.label}</p>
          {section.hint && <p className="text-xs text-muted-foreground">{section.hint}</p>}
        </div>
        <span className="text-xs text-muted-foreground group-open:hidden">展开</span>
        <span className="hidden text-xs text-muted-foreground group-open:inline">收起</span>
      </summary>
      <div className="space-y-4 border-t border-border/60 px-4 py-4">
        {loose.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {loose.map((field) => (
              <FieldWithEvidence key={field.key} field={field} value={values[field.key]} hints={hints} onChange={(next) => onChange(field.key, next)} />
            ))}
          </div>
        )}
        {groups.map(([name, fields]) => (
          <details key={name} className="rounded-lg bg-background/70 px-3 py-2">
            <summary className="flex cursor-pointer list-none items-center justify-between text-sm">
              <span className="flex items-center gap-1.5">
                {name}
                {hints && fields.some((field) => hints.conflicted(field.key)) && (
                  <CircleAlert className="size-3 text-muted-foreground" strokeWidth={1.75} aria-label="有几份文件对不上的项" />
                )}
              </span>
              <span className="truncate pl-3 text-xs text-muted-foreground">{summarize(fields, values)}</span>
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {fields.map((field) => (
                <FieldWithEvidence key={field.key} field={field} value={values[field.key]} hints={hints} onChange={(next) => onChange(field.key, next)} />
              ))}
            </div>
          </details>
        ))}
      </div>
    </details>
  );
}

// ---------- 页面预览条 ----------

function PageImage({ url, token, onOpen, label }: { url: string; token?: string; onOpen?: () => void; label?: string }) {
  const { src, failed } = useAuthImage(url, token);
  if (failed) return <div className="flex aspect-[1/1.41] w-full items-center justify-center rounded-md border text-xs text-muted-foreground">加载失败</div>;
  if (!src) return <Skeleton className="aspect-[1/1.41] w-full" />;
  const image = <img src={src} alt={label || ""} className="w-full rounded-md border shadow-sm" />;
  if (!onOpen) return image;
  return (
    <button
      type="button"
      onClick={onOpen}
      title="点开看大图"
      className="group relative block w-full overflow-hidden rounded-md text-left outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {image}
      {label && (
        <span className="absolute bottom-1 right-1 rounded bg-background/80 px-1.5 py-0.5 text-micro text-muted-foreground backdrop-blur">
          {label}
        </span>
      )}
    </button>
  );
}

/** 整页看图：左右翻页。缩略图看不清字号行距，这里按容器宽度铺满。 */
function PageLightbox({
  base, token, revision, count, page, onChange, title,
}: {
  base: string; token?: string; revision: string; count: number; page: number | null;
  onChange: (page: number | null) => void; title: string;
}) {
  useEffect(() => {
    if (page === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" && page > 1) onChange(page - 1);
      if (event.key === "ArrowRight" && page < count) onChange(page + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [page, count, onChange]);
  return (
    <Dialog open={page !== null} onOpenChange={(open) => { if (!open) onChange(null); }} title={title} wide description={page ? `第 ${page} / ${count} 页 · 左右方向键翻页` : undefined}>
      {page !== null && (
        <div className="space-y-3">
          <div className="mx-auto max-h-[70vh] max-w-3xl overflow-auto rounded-md border bg-white">
            <PageImage key={page} url={`${base}/page/${page}.png?rev=${revision}`} token={token} />
          </div>
          <div className="flex items-center justify-between">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onChange(page - 1)}>上一页</Button>
            <Button size="sm" variant="outline" disabled={page >= count} onClick={() => onChange(page + 1)}>下一页</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** 母版或样稿逐页缩略图。接口要 Bearer，所以每张图都 fetch 后转 blob。 */
export function PreviewStrip({
  base,
  token,
  title,
  emptyHint,
  enabled = true,
  allowPdf = true,
}: {
  /** 例如 /api/v1/templates/xxx/preview 或 /api/v1/templates/xxx/sample */
  base: string;
  token?: string;
  title: string;
  emptyHint?: string;
  enabled?: boolean;
  /** 母版整份 PDF 只给模板创建者和管理员：看别人的共享模板时不摆「打开 PDF」 */
  allowPdf?: boolean;
}) {
  const [limit, setLimit] = useState(4);
  const [openPage, setOpenPage] = useState<number | null>(null);
  const pages = useQuery({
    queryKey: ["template-preview", base],
    queryFn: () => api.get<{ pages: number; revision: string; audit_pass?: boolean }>(`${base}/pages`),
    enabled,
    retry: false,
  });
  const count = pages.data?.pages ?? 0;
  const revision = pages.data?.revision ?? "";
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{title}</p>
        <span className="flex items-center gap-2">
          {count > 0 && <span className="text-xs text-muted-foreground">{`共 ${count} 页`}</span>}
          {count > 0 && allowPdf && base.endsWith("/preview") && (
            <Button size="sm" variant="outline" onClick={() => void openAuthorizedPdf(`${base}.pdf?rev=${revision}`, token)}>
              打开 PDF
            </Button>
          )}
        </span>
      </div>
      {pages.isLoading ? (
        <div className="grid grid-cols-2 gap-3">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-[1/1.41]" />)}
        </div>
      ) : pages.error ? (
        // 出错就说服务端给的原因（以前一律显示 emptyHint，样稿出任何错都说“要在发布后才能生成”，对账 P2-45）
        <p className="text-xs text-muted-foreground">{(pages.error as Error).message || emptyHint}</p>
      ) : count === 0 ? (
        <p className="text-xs text-muted-foreground">{emptyHint || "还没有可预览的页面。"}</p>
      ) : (
        <>
          {/* 单列大图：缩略图要能看出字号、行距、下划线和页边距；点开整页看，或直接开 PDF。 */}
          <div className="grid grid-cols-1 gap-3">
            {Array.from({ length: Math.min(count, limit) }, (_, index) => (
              <PageImage
                key={`${index}-${revision}`}
                url={`${base}/page/${index + 1}.png?rev=${revision}`}
                token={token}
                label={`第 ${index + 1} 页`}
                onOpen={() => setOpenPage(index + 1)}
              />
            ))}
          </div>
          <PageLightbox base={base} token={token} revision={revision} count={count} page={openPage} onChange={setOpenPage} title={title} />
          {count > limit && (
            <Button size="sm" variant="ghost" onClick={() => setLimit(count)}>
              {`显示全部 ${count} 页`}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

// ---------- 识别结果确认 ----------

export type RecognitionDecision = {
  slots: Record<string, string>;
  headingModes: Record<string, string>;
  citationMode: string;
  fixedPagesConfirmed: boolean;
};

export function emptyDecision(): RecognitionDecision {
  return { slots: {}, headingModes: {}, citationMode: "", fixedPagesConfirmed: true };
}

function styleChips(slot: RecognitionSlot) {
  const first = slot.excerpt[0]?.style;
  if (!first) return null;
  return (
    <span className="text-2xs text-muted-foreground">
      {[first.font, first.size, first.bold ? "加粗" : "", first.align === "center" ? "居中" : ""].filter(Boolean).join(" · ")}
    </span>
  );
}

type CandidateOption = { candidateId: string; titleText: string; paragraphIndex: number | null };

function SlotCard({ slot, choice, onChoose, candidates }: {
  slot: RecognitionSlot;
  choice: string | undefined;
  onChoose: (candidateId: string) => void;
  /** 模板里所有能当标题的段落：最像的几个（alternatives）之外，客户也能从这里挑（对账 P1-27） */
  candidates: CandidateOption[];
}) {
  const [editing, setEditing] = useState(!slot.found && slot.required);
  // 点了“对”：把这个部位现在落在的那一段原样交回去确认（对账 P1-26：以前点“对”什么都不发，低置信度的部位一直没确认）
  const confirmedHere = Boolean(choice) && choice === slot.candidateId;
  const state = confirmedHere ? "success" : slot.found ? (slot.requiresReview ? "warning" : "success") : slot.required ? "destructive" : "muted";
  const stateLabel = confirmedHere ? "已确认" : slot.found ? (slot.requiresReview ? "请核对" : "已识别") : slot.required ? "没找到" : "模板里没有";
  const pool = useMemo(() => {
    const seen = new Set(slot.alternatives.map((item) => item.candidateId));
    return [...slot.alternatives, ...candidates.filter((item) => !seen.has(item.candidateId))];
  }, [slot.alternatives, candidates]);
  const chosen = choice && !confirmedHere ? pool.find((item) => item.candidateId === choice) : undefined;
  const label = (item: CandidateOption) => `${item.titleText}${item.paragraphIndex !== null ? `（第 ${item.paragraphIndex + 1} 段）` : ""}`;
  const options = [
    ...slot.alternatives.map((item) => ({ value: item.candidateId, label: label(item) })),
    ...pool.slice(slot.alternatives.length).map((item) => ({ value: item.candidateId, label: `其他：${label(item)}` })),
  ];
  return (
    <div className={cn("rounded-xl border p-4", state === "destructive" && "border-destructive/50", state === "warning" && "border-warning/60")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">
            {slot.label}
            {slot.required && <span className="ml-1 text-xs text-muted-foreground">必需</span>}
          </p>
          <p className="mt-1 truncate text-sm">
            {chosen ? <>改为：<span className="font-medium">{chosen.titleText}</span></> : slot.found ? <>这是「<span className="font-medium">{slot.titleText}</span>」</> : <span className="text-muted-foreground">—</span>}
          </p>
          {slot.found && !chosen && styleChips(slot)}
        </div>
        <Badge variant={state as "success" | "warning" | "destructive" | "muted"}>{stateLabel}</Badge>
      </div>
      {slot.found && !chosen && slot.excerpt.length > 1 && (
        <div className="mt-2 space-y-0.5 rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          {slot.excerpt.slice(1).map((row, index) => (
            <p key={index} className="truncate">{row.text}</p>
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {slot.found && !editing && (
          <>
            <Button size="sm" variant={chosen ? "outline" : "secondary"} onClick={() => { setEditing(false); onChoose(slot.candidateId || ""); }}>
              对
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              不对，我来改
            </Button>
          </>
        )}
        {(editing || (!slot.found && options.length > 0)) && (
          <div className="flex w-full flex-wrap items-center gap-2">
            <Select
              className="min-w-64 flex-1"
              size="sm"
              value={confirmedHere ? "" : choice ?? ""}
              placeholder="从模板里选真正的标题段落"
              onValueChange={(value) => onChoose(value)}
              options={options}
            />
            {slot.found && (
              <Button size="sm" variant="ghost" onClick={() => { setEditing(false); onChoose(""); }}>
                取消
              </Button>
            )}
          </div>
        )}
        {!slot.found && options.length === 0 && (
          <p className="text-xs text-muted-foreground">模板里没有像这个部位的段落。{slot.required ? "请检查上传的文件是否是完整模板。" : ""}</p>
        )}
      </div>
    </div>
  );
}

export function RecognitionReview({
  recognition,
  decision,
  onChange,
}: {
  recognition: Recognition;
  decision: RecognitionDecision;
  onChange: (next: RecognitionDecision) => void;
}) {
  if (!recognition.available) {
    // 给服务端写的那句话（以前直接显示内部代码 missing_word_master、甚至异常原文，对账 P2-42）
    return <p className="text-sm text-muted-foreground">识别结果不可用：{recognition.message || "请重新上传学校模板"}</p>;
  }
  const candidates = recognition.candidates ?? [];
  const headingRules = recognition.headingRules ?? [];
  const levels = headingRules.length ? headingRules.map((rule) => rule.level) : ["h1", "h2", "h3"];
  return (
    <div className="space-y-6">
      {recognition.documentKind?.label && (
        <p className="text-sm text-muted-foreground">
          <span>这份文件看起来是</span>
          <span className="font-medium text-foreground">{recognition.documentKind.label}</span>
        </p>
      )}
      <section className="space-y-3">
        <div>
          <p className="font-medium">1. 各部位在哪里</p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {recognition.slots.map((slot) => (
            <SlotCard
              key={slot.id}
              slot={slot}
              candidates={candidates}
              choice={decision.slots[slot.id]}
              onChoose={(candidateId) => {
                const slots = { ...decision.slots };
                if (candidateId) slots[slot.id] = candidateId;
                else delete slots[slot.id];
                onChange({ ...decision, slots });
              }}
            />
          ))}
        </div>
      </section>

      {(recognition.specimens?.length ?? 0) > 0 && (
        <section className="space-y-2">
          <p className="font-medium">2. 认出的样式样张</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {recognition.specimens!.map((item) => (
              <div key={item.role} className="rounded-lg border px-3 py-2">
                <p className="text-xs text-muted-foreground">{item.label}{item.styleName ? ` · ${item.styleName}` : ""}</p>
                <p className="truncate text-sm">{item.sampleText || "（无文字）"}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div>
          <p className="font-medium">3. 标题编号怎么写</p>
          <p className="text-xs text-muted-foreground">
            {recognition.headingNeedsConfirmation ? "系统没有十足把握，请按学校规范选一下。" : "按模板认出来的，不对可以改。"}
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {levels.map((level) => {
            const rule = headingRules.find((item) => item.level === level);
            return (
              <div key={level} className="space-y-1">
                <Label className="text-xs text-muted-foreground">
                  {({ h1: "一级标题", h2: "二级标题", h3: "三级标题", h4: "四级标题" } as Record<string, string>)[level] || level}
                  {rule?.sample ? `（模板里：${rule.sample}）` : ""}
                </Label>
                <Select
                  size="sm"
                  value={decision.headingModes[level] ?? rule?.manualMode ?? ""}
                  // 占位写“保持模板里的写法”，不再把内部模板串（{path} {title}）给客户看（对账 P2-46）
                  placeholder={rule?.sample || rule?.pattern ? "保持模板里的写法" : "按模板"}
                  onValueChange={(value) => onChange({ ...decision, headingModes: { ...decision.headingModes, [level]: value } })}
                  // 按层级给可选写法（二级起有 1.1 / 1.1.1、（一）这类，对账 P1-28）；老服务端没给就用通用那份
                  options={recognition.headingModeOptionsByLevel?.[level] ?? recognition.headingModeOptions ?? []}
                />
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <p className="font-medium">4. 正文引用怎么标</p>
          <p className="text-xs text-muted-foreground">
            {recognition.citation?.needsConfirmation
              ? "模板里没看出来，请选一个。"
              : `从模板认出：${recognition.citation?.notesMode && recognition.citation.notesMode !== "none" ? (recognition.citation.notesMode === "footnote" ? "页下脚注" : "文末尾注") : "顺序编码"}，不对可以改。`}
          </p>
        </div>
        <Select
          className="max-w-md"
          size="sm"
          value={decision.citationMode}
          placeholder="保持从模板认出的规则"
          onValueChange={(value) => onChange({ ...decision, citationMode: value })}
          options={recognition.citationModeOptions ?? []}
        />
      </section>

      {(recognition.fixedPages?.length ?? 0) > 0 && (
        <section className="space-y-2">
          <p className="font-medium">5. 原样保留的固定页</p>
          <div className="flex flex-wrap gap-2">
            {recognition.fixedPages!.map((page) => (
              <Badge key={page.instanceId} variant="outline">{page.title || page.role}</Badge>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <Switch id="fixed-confirm" checked={decision.fixedPagesConfirmed} onCheckedChange={(checked) => onChange({ ...decision, fixedPagesConfirmed: checked })} />
            <Label htmlFor="fixed-confirm" className="text-sm font-normal">这些页面按学校原件原样放进全文（封面上的题目、姓名等会自动填）</Label>
          </div>
        </section>
      )}
    </div>
  );
}

// ---------- 专业选择 ----------

export { MajorPicker } from "@/components/MajorPicker";
