import { useState } from "react";

import { toast } from "@/components/ui/toast";

/** “没有数据？用示例数据试一试”：取站内的一份虚构数据，当成客户自己选的文件走同一条上传路（2026-11-11）。
 *
 * 示例数据是按固定种子模拟出来的（tools/make_sample_datasets.py），只用来体验功能；文件名和提示里都写明是虚构的、
 * 不能写进论文。放在选文件那一块的旁边，已经有数据时不再显示。 */
export function SampleDataButton({ src, fileName, busy, onFile }: {
  src: string;
  fileName: string;
  busy?: boolean;
  onFile: (file: File) => void;
}) {
  const [loading, setLoading] = useState(false);
  const load = async () => {
    if (loading || busy) return;
    setLoading(true);
    try {
      const reply = await fetch(src, { cache: "force-cache" });
      if (!reply.ok) throw new Error("示例数据没取到，请稍后再试");
      const blob = await reply.blob();
      onFile(new File([blob], fileName, { type: "text/csv" }));
      toast.info("正在载入示例数据", "这是虚构的数据，只用来体验功能，不能写进论文。");
    } catch (error) {
      toast.error("没有载入", (error as Error).message);
    } finally {
      setLoading(false);
    }
  };
  return (
    <button
      type="button"
      onClick={load}
      disabled={loading || busy}
      className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground disabled:opacity-60"
    >
      {loading ? "正在载入示例数据…" : "没有数据？用示例数据试一试"}
    </button>
  );
}
