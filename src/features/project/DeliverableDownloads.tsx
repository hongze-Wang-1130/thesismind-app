import { useState } from "react";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { downloadBusyLabel, downloadDeliverable, downloadThesis } from "@/lib/download";

/** 论文单元页的交付件 / 成稿下载按钮（文件过期时的说明）。 */

export function useDeliverableDownload(projectId: string, deliverableId: string) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null | undefined>(undefined);
  const [error, setError] = useState("");
  const run = async () => {
    setError("");
    setProgress(undefined);
    setBusy(true);
    try {
      await downloadDeliverable(projectId, deliverableId, setProgress);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, progress, error, run };
}

/** 文件过了保留期（本地和对象存储里一起清掉了）：照实说已经删了、能怎么办，不许诺找回——客服也找不回
 *  （2026-10-03 后台审计 P2-10：以前写“需要找回请联系客服”）。 */
function ExpiredFileNote({ what }: { what: string }) {
  return <p className="text-sm text-muted-foreground">{`${what}已按保留期删除，可以重新生成；有疑问可以联系客服了解。`}</p>;
}

export function DownloadDeliverableButton({ projectId, deliverableId, hasFile, title, primary }: { projectId: string; deliverableId: string; hasFile: boolean; title: string; primary: boolean }) {
  const download = useDeliverableDownload(projectId, deliverableId);
  if (!hasFile) {
    return <ExpiredFileNote what="文件" />;
  }
  return (
    <span className="flex flex-wrap items-center gap-3 max-sm:w-full">
      <Button variant={primary ? "default" : "outline"} loading={download.busy} onClick={download.run}>
        <Download className="size-4" />
        {download.busy ? downloadBusyLabel(download.progress) : `下载${title || "文件"}`}
      </Button>
      {download.error && <span className="text-sm text-destructive">{download.error}</span>}
    </span>
  );
}

export function DownloadThesisButton({ jobId, hasFile, title }: { jobId: string; hasFile: boolean; title: string }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null | undefined>(undefined);
  const [error, setError] = useState("");
  if (!hasFile) {
    return <ExpiredFileNote what="全文文件" />;
  }
  return (
    <span className="flex flex-wrap items-center gap-3 max-sm:w-full">
      <Button
        loading={busy}
        onClick={async () => {
          setError("");
          setProgress(undefined);
          setBusy(true);
          try {
            await downloadThesis(jobId, setProgress);
          } catch (caught) {
            setError((caught as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Download className="size-4" />
        {busy ? downloadBusyLabel(progress) : `下载${title || "全文"}`}
      </Button>
      {error && <span className="text-sm text-destructive">{error}</span>}
    </span>
  );
}
