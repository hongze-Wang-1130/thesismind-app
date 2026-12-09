import { toast } from "@/components/ui/toast";
import { copyTable as copyTablePlain, copyText as copyPlain, type CopyTable } from "@/lib/clipboard";

/** 复制一段字并提示（工具页的结果、历史记录里的题目和大纲都用它）。
 *  复制本身在 lib/clipboard.ts：http 站没有 navigator.clipboard，退回 execCommand 的老路。 */
export async function copyText(text: string, done = "已复制"): Promise<boolean> {
  const copied = await copyPlain(text);
  if (copied) toast.success(done);
  // 两条路都不行才说没成功——那会让人以为复制过了
  else toast.error("没有复制成功", "请手动选中复制。");
  return copied;
}

/** 复制一张表并提示：贴进 Word / WPS 是带三线表格式的表，贴进 Excel 是分好列的格子。 */
export async function copyTable(table: CopyTable, done = "已复制，粘贴到 Word、WPS 或 Excel 即成表格"): Promise<boolean> {
  const copied = await copyTablePlain(table);
  if (copied) toast.success(done);
  else toast.error("没有复制成功", "请手动选中复制。");
  return copied;
}
