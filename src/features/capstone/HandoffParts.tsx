import { Check, Copy, Minus, Plus } from "lucide-react";

import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import type { SpecField, SpecValue } from "@/features/capstone/handoffApi";
import { useSupportContacts } from "@/features/support/contacts";
import { chipClass } from "@/lib/segmented";
import { cn } from "@/lib/utils";

/** 毕设人工对接几页共用的小件：分步条、胶囊单选 / 多选、数量加减、规格填写项、客服联系卡。（展开收起用 components/ui/collapse） */

/** 分步条：电脑上五个圆点 + 名字，连线从左往右长过去、做完的那步换成对勾轻弹；手机上一行“2 / 5 · 要交的东西”+ 一条进度线 */
export function StepDots({ steps, current, onPick }: { steps: string[]; current: number; onPick?: (index: number) => void }) {
  return (
    <div>
      <ol className="hidden items-center sm:flex" aria-label="步骤">
        {steps.map((label, index) => {
          const done = index < current;
          const here = index === current;
          return (
            <li key={label} className={cn("flex items-center", index < steps.length - 1 && "flex-1")} aria-current={here ? "step" : undefined}>
              <button
                type="button"
                disabled={!done || !onPick}
                onClick={() => onPick?.(index)}
                className="flex items-center gap-2 rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default"
              >
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full text-caption font-medium tabular-nums transition-colors duration-300",
                    done || here ? "bg-foreground text-background" : "bg-muted text-muted-foreground",
                  )}
                >
                  {done ? <Check key="done" className="check-pop size-3.5" strokeWidth={3} /> : index + 1}
                </span>
                <span className={cn("whitespace-nowrap text-body-sm transition-colors duration-300", here ? "font-medium text-foreground" : "text-muted-foreground")}>
                  {label}
                </span>
              </button>
              {index < steps.length - 1 && (
                <span aria-hidden className="relative mx-3 h-px flex-1 overflow-hidden rounded-full bg-border">
                  <span className="line-fill absolute inset-0 bg-foreground" style={{ transform: `scaleX(${done ? 1 : 0})` }} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <div className="space-y-2 sm:hidden" aria-label="步骤">
        <p className="flex items-baseline justify-between text-body-sm">
          <span key={current} className="view-enter font-medium">{steps[current]}</span>
          <span className="tabular-nums text-muted-foreground">{`${current + 1} / ${steps.length}`}</span>
        </p>
        <span aria-hidden className="relative block h-[3px] overflow-hidden rounded-full bg-border">
          <span className="line-fill absolute inset-0 rounded-full bg-foreground" style={{ transform: `scaleX(${(current + 1) / steps.length})` }} />
        </span>
      </div>
    </div>
  );
}

/** 一排可点的胶囊：全站一套（lib/segmented.ts 的 chipClass，outlined：没选一圈发丝线、选了一抹浅灰 + 小勾）。
 *  门户体检：以前这里选中是黑底白字的实心胶囊（chipOn），和站里别处不是一套 */
const chip = (on: boolean) => chipClass({ active: on, outlined: true, className: "min-h-9 px-3.5 text-foreground" });

/** 胶囊单选（再点一下取消） */
export function ChipChoice({
  options,
  value,
  onChange,
  ariaLabel,
  allowEmpty = true,
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  allowEmpty?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(on && allowEmpty ? "" : option.value)}
            className={chip(on)}
          >
            {on && <Check className="check-pop size-3.5" strokeWidth={2.5} />}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** 胶囊多选 */
export function ChipMulti({ options, value, onChange, ariaLabel }: { options: string[]; value: string[]; onChange: (value: string[]) => void; ariaLabel: string }) {
  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const on = value.includes(option);
        return (
          <button
            key={option}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((item) => item !== option) : [...value, option])}
            className={chip(on)}
          >
            {on && <Check className="check-pop size-3.5" strokeWidth={2.5} />}
            {option}
          </button>
        );
      })}
    </div>
  );
}

/** 数量：− 数 +，也能直接输入 */
export function CountInput({ value, onChange, unit, max = 999, label }: { value: number | undefined; onChange: (value: number | undefined) => void; unit?: string; max?: number; label: string }) {
  const current = typeof value === "number" ? value : undefined;
  const set = (next: number) => onChange(Math.max(0, Math.min(max, next)));
  return (
    <div className="inline-flex h-9 items-center rounded-full border border-border/80 bg-card">
      <button type="button" aria-label={`${label}减一`} onClick={() => set((current ?? 0) - 1)} className="press flex size-9 items-center justify-center rounded-full text-muted-foreground hover:text-foreground">
        <Minus className="size-3.5" />
      </button>
      <input
        inputMode="numeric"
        aria-label={label}
        value={current === undefined ? "" : String(current)}
        placeholder="0"
        onChange={(event) => {
          const text = event.target.value.replace(/[^\d]/g, "");
          onChange(text === "" ? undefined : Math.min(max, Number(text)));
        }}
        className="h-9 w-12 bg-transparent text-center text-body-lg tabular-nums outline-none"
      />
      <button type="button" aria-label={`${label}加一`} onClick={() => set((current ?? 0) + 1)} className="press flex size-9 items-center justify-center rounded-full text-muted-foreground hover:text-foreground">
        <Plus className="size-3.5" />
      </button>
      {unit && <span className="pr-3.5 text-body-sm text-muted-foreground">{unit}</span>}
    </div>
  );
}

/** 一项交付物的一条规格 */
export function SpecFieldInput({ field, value, onChange }: { field: SpecField; value: SpecValue | undefined; onChange: (value: SpecValue | undefined) => void }) {
  if (field.type === "count") {
    return <CountInput label={field.label} value={value as number | undefined} onChange={onChange} unit={field.unit} max={field.max} />;
  }
  if (field.type === "area") {
    return (
      <div className="inline-flex h-9 items-center rounded-full border border-border/80 bg-card pl-3.5">
        <input
          inputMode="decimal"
          aria-label={field.label}
          value={value === undefined ? "" : String(value)}
          placeholder="0"
          onChange={(event) => {
            const text = event.target.value.replace(/[^\d.]/g, "");
            onChange(text === "" ? undefined : (text as unknown as number));
          }}
          className="h-9 w-24 bg-transparent text-body-lg tabular-nums outline-none"
        />
        <span className="pr-3.5 text-body-sm text-muted-foreground">㎡</span>
      </div>
    );
  }
  if (field.type === "choice") {
    return <ChipChoice ariaLabel={field.label} options={(field.options ?? []).map((item) => ({ value: item, label: item }))} value={(value as string) ?? ""} onChange={(next) => onChange(next || undefined)} />;
  }
  if (field.type === "multi") {
    return <ChipMulti ariaLabel={field.label} options={field.options ?? []} value={(value as string[]) ?? []} onChange={(next) => onChange(next.length ? next : undefined)} />;
  }
  if (field.type === "yesno") {
    return (
      <ChipChoice
        ariaLabel={field.label}
        options={[{ value: "yes", label: "要" }, { value: "no", label: "不要" }]}
        value={value === true ? "yes" : value === false ? "no" : ""}
        onChange={(next) => onChange(next === "yes" ? true : next === "no" ? false : undefined)}
      />
    );
  }
  return (
    <input
      aria-label={field.label}
      value={(value as string) ?? ""}
      maxLength={200}
      placeholder={field.placeholder || ""}
      onChange={(event) => onChange(event.target.value || undefined)}
      className="h-9 w-full rounded-xl border border-border/80 bg-card px-3.5 text-body outline-none transition-shadow focus-visible:border-foreground/30 focus-visible:ring-[3px] focus-visible:ring-ring/40"
    />
  );
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label}已复制`, text);
  } catch {
    toast.info(`${label}：${text}`, "复制没成功，长按选中手动复制。");
  }
}

/** 需求单号 + 毕设人工对接的客服（后台「客服联系方式」里那条线，没配用通用那组，再没有用内置的）：
 *  二维码、微信号一键复制、“添加时报需求单号”。提交成功页、需求单详情页用 */
export function HandoffContactCard({ code, compact = false }: { code: string; compact?: boolean }) {
  const { contact } = useSupportContacts("capstone_handoff");
  const qr = contact?.wechat_qr_url || contact?.work_wechat_qr_url || "";
  return (
    <div className={cn("grid gap-5", qr && "sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center")}>
      {qr && (
        <figure className={cn("mx-auto w-40", compact && "sm:w-32")}>
          <img src={qr} alt="客服微信二维码" className="aspect-square w-full rounded-2xl border bg-white object-contain p-1.5 shadow-float" />
          <figcaption className="mt-2 text-center text-caption text-muted-foreground">微信扫一扫，加专人</figcaption>
        </figure>
      )}
      <div className="min-w-0 space-y-3">
        <div className="rounded-2xl bg-muted/60 px-4 py-3">
          <p className="text-caption text-muted-foreground">需求单号</p>
          <div className="mt-0.5 flex items-center gap-3">
            <span className="font-mono text-heading font-semibold tracking-wider" data-no-convert>{code}</span>
            <TextButton tone="default" onClick={() => void copyText(code, "需求单号")} aria-label={`复制需求单号 ${code}`}>
              <Copy />
              复制
            </TextButton>
          </div>
          <p className="mt-1 text-caption leading-5 text-muted-foreground">添加客服时报这个号，客服直接调出你的需求，不用从头讲一遍。</p>
        </div>
        {contact?.wechat_id && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body">
            <span className="text-muted-foreground">客服微信</span>
            <span className="font-medium" data-no-convert>{contact.wechat_id}</span>
            <TextButton onClick={() => void copyText(contact.wechat_id, "微信号")}>
              <Copy />
              复制
            </TextButton>
          </p>
        )}
        {contact?.phone && (
          <p className="flex flex-wrap items-center gap-x-3 text-body">
            <span className="text-muted-foreground">电话</span>
            <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} className="font-medium" data-no-convert>{contact.phone}</a>
          </p>
        )}
        {!contact?.wechat_id && !qr && contact?.email && (
          <p className="flex flex-wrap items-center gap-x-3 text-body">
            <span className="text-muted-foreground">邮箱</span>
            <span className="font-medium" data-no-convert>{contact.email}</span>
          </p>
        )}
        {contact?.work_wechat_url && (
          <a href={contact.work_wechat_url} target="_blank" rel="noreferrer" className="inline-block text-body underline underline-offset-4">
            用企业微信联系
          </a>
        )}
        {(contact?.hours || contact?.note) && (
          <p className="text-caption leading-5 text-muted-foreground">{[contact?.hours && `服务时间：${contact.hours}`, contact?.note].filter(Boolean).join("；")}</p>
        )}
        {!contact && <p className="text-body-sm text-muted-foreground">在需求单页留言，客服会尽快联系你。</p>}
      </div>
    </div>
  );
}

/** ¥ 金额（整数不带 .00） */
export function yuan(value: string | number | null | undefined): string {
  const number = Number(value || 0);
  return `¥${Number.isInteger(number) ? number.toFixed(0) : number.toFixed(2)}`;
}
