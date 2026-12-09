import { useCallback, useRef, useState } from "react";

import { toast } from "@/components/ui/toast";
import { userCancelled } from "@/lib/api";
import { downloadBusyLabel, type DownloadProgress } from "@/lib/download";

/** 一件下载此刻的进度：undefined 还没收到数据（服务端在打包 / 生成），null 在收但不知道总长，数字是 0~1 */
type Progress = number | null | undefined;

/** 下载 / 导出按钮的忙碌态（2026-12 等待反馈补齐，审计 P0-2 / P0-4：管理端 15 处 downloadWithToken、7 处导出 CSV，门户小工具的
 *  “下载 Excel / 下载 Word / 下载 PNG”点了以后按钮没有任何变化，文件大就一直没动静，客户以为没点上又点几次）。
 *
 *    const download = useDownload();
 *    <Button loading={download.busy("xlsx")} onClick={() => download.run("xlsx", () => downloadFigure(path, "结果.xlsx"))}>下载 Excel</Button>
 *
 *  - run(key, task)：同一个 key 正在下的时候再点不会再发；task 拿得到 onProgress（lib/download 的论文类下载会报真实进度）。
 *  - 成功：task 回了文件名就提示“已下载 文件名”，success 可以换成别的话，传 false 不提示（导出 CSV 自己会说导出了几行）。
 *  - 失败：提示“没有下载成功”+ 服务端那句话（客户自己取消的不提示）；errorTitle 可以换；页面自己把错误摆出来的传 onError
 *    （给了就不再弹提示，免得一句话说两遍）。失败不往外抛。
 *  - label(key, 平时的字)：知道进度时按钮上写“下载中 42%”，不知道时“准备中…”，不忙就是平时的字——只给本来就要显示进度的按钮用，
 *    其余按钮照规范只转圈、字不换。 */
export function useDownload() {
  const [progress, setProgress] = useState<Record<string, Progress>>({});
  const running = useRef(new Set<string>());

  const run = useCallback(
    async (
      key: string,
      task: (onProgress: DownloadProgress) => Promise<unknown>,
      options: { success?: string | false; errorTitle?: string; onError?: (error: Error) => void } = {},
    ): Promise<boolean> => {
      if (running.current.has(key)) return false;
      running.current.add(key);
      setProgress((prev) => ({ ...prev, [key]: undefined }));
      try {
        const result = await task((ratio) => setProgress((prev) => (key in prev ? { ...prev, [key]: ratio } : prev)));
        if (options.success !== false) {
          if (typeof options.success === "string") toast.success(options.success);
          else if (typeof result === "string" && result) toast.success("已下载", result);
          else toast.success("已下载");
        }
        return true;
      } catch (error) {
        if (userCancelled(error)) return false;
        if (options.onError) options.onError(error as Error);
        else toast.error(options.errorTitle ?? "没有下载成功", (error as Error)?.message || "网络不太好，请稍后再试");
        return false;
      } finally {
        running.current.delete(key);
        setProgress((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }
    },
    [],
  );

  const busy = useCallback((key?: string) => (key === undefined ? Object.keys(progress).length > 0 : key in progress), [progress]);
  const label = useCallback((key: string, idle: string) => (key in progress ? downloadBusyLabel(progress[key]) : idle), [progress]);

  return { run, busy, label };
}
