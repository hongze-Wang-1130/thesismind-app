import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { api } from "@/lib/api";
import { copyTable } from "@/features/tools/clipboard";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";

/** 信度 / 效度：在线统计工具常见的那种版式——信度一行“样本量 | 项目数 | Cronbach α 系数”，效度一张表（每题的旋转后
 *  因子载荷与共同度，下接特征根、方差解释率、KMO、巴特球形检验），载荷绝对值大于 0.4 的标红。
 *  算法在 backend/survey_stats.py（主成分提取 + 带 Kaiser 标准化的最大方差旋转）。因子个数缺省按特征根大于 1，可以改。 */

export type SpssTable = {
  id: string; title: string; columns: string[]; rows: string[][]; note?: string;
  item_rows?: number; factor_cols?: number; highlight_abs?: number;
};
export type Spss = { reliability: SpssTable[]; validity: SpssTable | null; n_factors?: number; auto_n_factors?: number; max_factors?: number };

export function SpssTables({ spss, basePath, chosen, onValidity }: {
  spss: Spss;
  /** 给了就能改因子个数（POST {basePath}/validity） */
  basePath?: string;
  /** 客户指定的因子个数；没指定是 null */
  chosen?: number | null;
  onValidity?: (reply: { validity: SpssTable; n_factors: number; auto_n_factors: number; chosen: number | null }) => void;
}) {
  const [picked, setPicked] = useState<string>(chosen ? String(chosen) : "auto");
  const recompute = useMutation({
    mutationFn: (value: string) => api.post<{ validity: SpssTable; n_factors: number; auto_n_factors: number; chosen: number | null }>(
      `${basePath}/validity`, { n_factors: value === "auto" ? 0 : Number(value) }),
    onSuccess: (reply) => onValidity?.(reply),
    onError: (error) => toast.error("没有算出来", (error as Error).message),
    meta: { quiet: true },
  });
  const max = Math.min(spss.max_factors ?? 8, 10);
  const options = [
    { value: "auto", label: `自动（特征根大于 1${spss.auto_n_factors ? `，${spss.auto_n_factors} 个` : ""}）` },
    ...Array.from({ length: max }, (_, i) => ({ value: String(i + 1), label: `${i + 1} 个因子` })),
  ];
  return (
    <div className="space-y-8">
      {spss.reliability.length > 0 && (
        <section className="space-y-5">
          <h3 className="text-sm font-medium">信度分析</h3>
          {spss.reliability.map((table) => <SpssTableView key={table.id} table={table} hideTitle={table.id === "spss_reliability"} />)}
        </section>
      )}
      {spss.validity && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-sm font-medium">效度分析</h3>
            {basePath && (
              <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                因子个数
                <Select size="sm" className="w-52" value={picked} options={options} disabled={recompute.isPending}
                  onValueChange={(value) => { setPicked(value); recompute.mutate(value); }} />
              </label>
            )}
          </div>
          <SpssTableView table={spss.validity} hideTitle zebra busy={recompute.isPending} />
        </section>
      )}
    </div>
  );
}

export function SpssTableView({ table, hideTitle, zebra, busy }: { table: SpssTable; hideTitle?: boolean; zebra?: boolean; busy?: boolean }) {
  const itemRows = table.item_rows ?? 0;
  const factorCols = table.factor_cols ?? 0;
  const limit = table.highlight_abs ?? 0;
  const strong = (ri: number, ci: number, cell: string) =>
    limit > 0 && ri < itemRows && ci >= 1 && ci <= factorCols && Math.abs(Number(cell)) > limit;
  return (
    <div className={cn("space-y-2 transition-opacity", busy && "opacity-50")}>
      <div className="flex items-center gap-2">
        {!hideTitle && <h4 className="text-body-sm text-muted-foreground">{table.title}</h4>}
        <button type="button" className="ml-auto text-xs text-muted-foreground underline underline-offset-4"
          onClick={() => void copyTable({ title: table.title, columns: table.columns, rows: table.rows, note: table.note })}>
          复制表格
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-y-2 border-foreground">
              {table.columns.map((column, index) => (
                <th key={index} className={cn("px-3 py-2 font-medium", index === 0 ? "text-left" : "text-center")}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, ri) => (
              <tr key={ri} className={cn(zebra && ri % 2 === 1 && "bg-muted/50", ri === table.rows.length - 1 && "border-b-2 border-foreground",
                itemRows > 0 && ri === itemRows && "border-t border-border")}>
                {row.map((cell, ci) => (
                  <td key={ci} className={cn("px-3 py-1.5 tabular-nums", ci === 0 ? "max-w-[20rem] text-left" : "text-center whitespace-nowrap",
                    strong(ri, ci, cell) && "font-medium text-red-600 dark:text-red-400")}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.note && <p className="text-xs leading-relaxed text-muted-foreground">{table.note}</p>}
    </div>
  );
}
