import { Segmented as SegmentedControl } from "@/components/ui/segmented";

/** 一组互斥的档位（题目字数、标点、学历……）：用全站同一个分段选择（components/ui/segmented.tsx），和答辩稿、论文页一个样子。
 *  2026-10-14 以前这里自己画一排描边小按钮（选中的是浅灰底），同一个工具页上分段选择长两种样子。值可以是数字：进出时按字符串对。 */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel = "选项",
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  ariaLabel?: string;
}) {
  return (
    <SegmentedControl<string>
      ariaLabel={ariaLabel}
      value={String(value)}
      options={options.map((item) => ({ value: String(item.value), label: item.label }))}
      onChange={(next) => {
        const hit = options.find((item) => String(item.value) === next);
        if (hit) onChange(hit.value);
      }}
    />
  );
}
