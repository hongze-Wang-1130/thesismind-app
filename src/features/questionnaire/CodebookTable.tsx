import { useMemo } from "react";

import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

/** 问卷编码表的核对表格：问卷数据分析工具页和论文单元“问卷与数据”这一步共用（第九十九批抽出来）。
 *
 *  题型、量程方向、反向题、维度归属这几件事系统猜不准，猜错了信度和均值全错，所以必须让客户过一眼。
 *  删题（excluded）只是不进量表统计，答卷不动；删了要写理由，论文里如实交代。形状以 backend/survey_stats.Variable 为准。 */

export type CodebookItem = {
  var_id: string;
  label: string;
  q_type: string;
  role: string;
  construct: string;
  scale_min: number | null;
  scale_max: number | null;
  reverse: boolean;
  value_labels: Record<string, string>;
  options: string[];
  source_column?: string;
  excluded?: boolean;
  exclude_reason?: string;
  q_no?: string;
  attention_expected?: string;
};

export const Q_TYPES = [
  { value: "likert", label: "量表题" }, { value: "single", label: "单选题" }, { value: "multiple", label: "多选题" },
  { value: "rating", label: "评分题" }, { value: "rank", label: "排序题" },
  { value: "numeric", label: "数值题" }, { value: "text", label: "开放题（不统计）" },
];

const LIKERT_ROLES = [
  { value: "item", label: "量表题项" }, { value: "iv", label: "自变量题项" }, { value: "dv", label: "因变量题项" },
  { value: "attention", label: "注意力检测题" }, { value: "ignore", label: "不分析" },
];
const CHOICE_ROLES = [
  { value: "demographic", label: "基本信息" }, { value: "question", label: "调查题" }, { value: "ignore", label: "不分析" },
];
// 开放题服务端标的角色是 text（survey_import）：下拉里没有这一项时显示成空、一改就被换掉（对账 P2-40）
const TEXT_ROLES = [{ value: "text", label: "开放题（不统计）" }, { value: "ignore", label: "不分析" }];

function rolesFor(item: CodebookItem) {
  if (item.q_type === "likert") return LIKERT_ROLES;
  if (item.q_type === "text") return TEXT_ROLES;
  return CHOICE_ROLES;
}

export function CodebookTable({
  codebook,
  onChange,
  allowExclude = false,
}: {
  codebook: CodebookItem[];
  onChange: (next: CodebookItem[]) => void;
  /** 论文里的分析：信度诊断后可以删题（不进量表统计，写理由） */
  allowExclude?: boolean;
}) {
  const update = (index: number, patch: Partial<CodebookItem>) =>
    onChange(codebook.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const constructs = useMemo(
    () => Array.from(new Set(codebook.filter((c) => c.q_type === "likert" && c.construct).map((c) => c.construct))),
    [codebook],
  );
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th className="px-2 py-2 text-left">题目</th>
            <th className="px-2 py-2 text-left">题型</th>
            <th className="px-2 py-2 text-left">角色</th>
            <th className="px-2 py-2 text-left">维度</th>
            <th className="px-2 py-2 text-left">量程</th>
            <th className="px-2 py-2 text-left">反向</th>
            {allowExclude && <th className="px-2 py-2 text-left">删题</th>}
          </tr>
        </thead>
        <tbody>
          {codebook.map((item, index) => (
            <tr key={item.var_id} className={`border-t align-top ${item.excluded ? "opacity-60" : ""}`}>
              <td className="max-w-[22rem] px-2 py-1.5">
                <div className="truncate" title={item.source_column || item.label}>
                  {item.q_no ? <span className="mr-1 text-muted-foreground tabular-nums">{item.q_no}</span> : null}
                  {item.label || item.var_id}
                </div>
                {item.q_type === "rating" && (
                  <div className="truncate text-xs text-muted-foreground">{`${item.scale_min ?? 1}～${item.scale_max ?? 10} 分，单独统计，不进量表的信度与维度`}</div>
                )}
                {item.q_type !== "likert" && item.q_type !== "text" && item.q_type !== "rating" && (
                  <div className="truncate text-xs text-muted-foreground">
                    {item.q_type === "multiple" ? item.options.slice(0, 5).join(" / ") : Object.values(item.value_labels).slice(0, 5).join(" / ")}
                  </div>
                )}
              </td>
              <td className="px-2 py-1.5">
                <Select size="sm" className="w-32" value={item.q_type} options={Q_TYPES}
                  onValueChange={(q_type) => update(index, {
                    q_type,
                    role: q_type === "likert" ? (["item", "iv", "dv", "attention"].includes(item.role) ? item.role : "item")
                      : q_type === "text" ? "text" : (["demographic", "question"].includes(item.role) ? item.role : "question"),
                    scale_min: q_type === "likert" || q_type === "rating" ? (item.scale_min ?? 1) : item.scale_min,
                    scale_max: q_type === "likert" ? (item.scale_max ?? 5) : q_type === "rating" ? (item.scale_max ?? 10) : item.scale_max,
                  })} />
              </td>
              <td className="px-2 py-1.5">
                <Select size="sm" className="w-32" value={item.role} options={rolesFor(item)} onValueChange={(role) => update(index, { role })} />
              </td>
              <td className="px-2 py-1.5">
                {item.q_type === "likert" && item.role !== "attention" ? (
                  <Input className="h-8 w-36 text-sm" value={item.construct} placeholder="如 购买意愿" list="codebook-constructs"
                    onChange={(e) => update(index, { construct: e.target.value })} />
                ) : <span className="text-xs text-muted-foreground">—</span>}
              </td>
              <td className="px-2 py-1.5">
                {item.q_type === "likert" || item.q_type === "rating" ? (
                  <div className="flex items-center gap-1">
                    <Input className="h-8 w-14 text-sm" type="number" value={item.scale_min ?? 1} onChange={(e) => update(index, { scale_min: Number(e.target.value) })} />
                    <span className="text-xs text-muted-foreground">～</span>
                    <Input className="h-8 w-14 text-sm" type="number" value={item.scale_max ?? 5} onChange={(e) => update(index, { scale_max: Number(e.target.value) })} />
                  </div>
                ) : <span className="text-xs text-muted-foreground">—</span>}
              </td>
              <td className="px-2 py-1.5">
                {item.q_type === "likert" && item.role !== "attention" ? (
                  <input type="checkbox" checked={item.reverse} onChange={(e) => update(index, { reverse: e.target.checked })} title="反向题：分值越大表示越不认同" />
                ) : <span className="text-xs text-muted-foreground">—</span>}
              </td>
              {allowExclude && (
                <td className="px-2 py-1.5">
                  {item.q_type === "likert" && item.role !== "attention" ? (
                    <div className="flex flex-col gap-1">
                      <label className="flex items-center gap-1 text-xs">
                        <input type="checkbox" checked={Boolean(item.excluded)} onChange={(e) => update(index, { excluded: e.target.checked })} />
                        不进统计
                      </label>
                      {item.excluded && (
                        <Input className="h-8 w-40 text-xs" value={item.exclude_reason ?? ""} placeholder="删题理由（论文里照写）"
                          onChange={(e) => update(index, { exclude_reason: e.target.value })} />
                      )}
                    </div>
                  ) : <span className="text-xs text-muted-foreground">—</span>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <datalist id="codebook-constructs">
        {constructs.map((c) => <option key={c} value={c} />)}
      </datalist>
    </div>
  );
}
