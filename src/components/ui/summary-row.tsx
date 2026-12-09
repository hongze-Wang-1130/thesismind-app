import { InfoTip } from "@/components/ui/infotip";
import { TextButton } from "@/components/ui/text-button";
import { cn } from "@/lib/utils";

/** 一行摘要 + 「更改」：有默认值的参数不摊成表单，先显示成一句话，点"更改"才出表单。
 *
 *  `<SummaryRow label="格式" action="用学校表格" onAction={…}>通用排版</SummaryRow>`
 *  info 给了就在值后面放一个 ⓘ（解释进 ⓘ，不占页面）。 */
export function SummaryRow({
  label,
  children,
  info,
  action,
  onAction,
  actionDisabled,
  extra,
  className,
}: {
  label?: React.ReactNode;
  children: React.ReactNode;
  info?: React.ReactNode;
  action?: React.ReactNode;
  onAction?: () => void;
  actionDisabled?: boolean;
  /** 行尾再放的东西（第二个文字动作） */
  extra?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-body-sm leading-5", className)}>
      {label && <span className="shrink-0 text-muted-foreground">{label}</span>}
      <span className="min-w-0 max-w-full truncate text-foreground">{children}</span>
      {info && <InfoTip text={info} />}
      {action && (
        <TextButton onClick={onAction} disabled={actionDisabled} className="shrink-0">
          {action}
        </TextButton>
      )}
      {extra}
    </div>
  );
}

export type DetailRow = {
  key: string;
  label: React.ReactNode;
  value: React.ReactNode;
  /** 值下面一行灰字 */
  sub?: React.ReactNode;
  /** 行尾"更改"：回到对应那一步 */
  onEdit?: () => void;
};

/** 汇总卡里的一行一项（确认页：题目、字数、格式、文献、图表各一行）。 */
export function DetailList({ rows, className }: { rows: DetailRow[]; className?: string }) {
  return (
    <dl className={cn("divide-y divide-border/60", className)}>
      {rows.map((row) => (
        <div key={row.key} className="flex items-start gap-4 py-3 first:pt-0 last:pb-0">
          <dt className="w-16 shrink-0 pt-px text-body-sm text-muted-foreground sm:w-20">{row.label}</dt>
          <dd className="min-w-0 flex-1 text-body-lg leading-6">
            <span className="break-words">{row.value}</span>
            {row.sub && <span className="block text-body-sm leading-5 text-muted-foreground">{row.sub}</span>}
          </dd>
          {row.onEdit && (
            // 叫"更改"不叫"修改"：英文词典里"修改"是环节名（Revision），动作要另起一个词
            <TextButton onClick={row.onEdit} className="mt-0.5 shrink-0">
              更改
            </TextButton>
          )}
        </div>
      ))}
    </dl>
  );
}
