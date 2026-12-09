import { useCallback, useEffect, useRef, useState } from "react";

import type { UploadOptions } from "@/lib/api";
import { BUSY } from "@/lib/busyCopy";

/** 一次上传此刻的样子：给 FileDrop / UploadProgress 画进度条用。
 *  ratio：0~1 的真实已传比例（按字节算）；1 = 字节传完了、服务端在读文件；null = 还没开始报。 */
export type UploadState = {
  active: boolean;
  ratio: number | null;
  fileName: string;
  cancel: () => void;
};

const IDLE = { active: false, ratio: null as number | null, fileName: "" };

/** 上传进度（2026-12 等待反馈补齐，审计 P0-1：以前 42 处上传全走 fetch，50MB 的 Word 在慢网上传一两分钟，只有一枚转圈，
 *  看起来就是卡住了）。用法——mutationFn 里把 api.upload 包一层：
 *
 *    const upload = useUploadProgress();
 *    const send = useMutation({ mutationFn: (file: File) => upload.track(file.name, (o) => api.upload(path, form, o)) });
 *    <FileDrop upload={upload} error={send.error} … />
 *
 *  track 同一时刻只跟一件：再传一个会先取消上一个。取消抛 UPLOAD_CANCELLED（userCancelled 认得，不弹“没有成功”）。
 *  组件卸载（离开页面）时没传完的一并取消。 */
export function useUploadProgress(): UploadState & {
  track: <T>(fileName: string, run: (options: UploadOptions) => Promise<T>) => Promise<T>;
} {
  const [state, setState] = useState(IDLE);
  const controller = useRef<AbortController | null>(null);

  const cancel = useCallback(() => controller.current?.abort(), []);
  useEffect(() => () => controller.current?.abort(), []);

  const track = useCallback(async <T,>(fileName: string, run: (options: UploadOptions) => Promise<T>): Promise<T> => {
    controller.current?.abort();
    const mine = new AbortController();
    controller.current = mine;
    setState({ active: true, ratio: null, fileName });
    try {
      return await run({
        signal: mine.signal,
        onProgress: (ratio) => {
          if (controller.current === mine) setState((prev) => (prev.ratio === ratio ? prev : { ...prev, ratio }));
        },
      });
    } finally {
      if (controller.current === mine) {
        controller.current = null;
        setState(IDLE);
      }
    }
  }, []);

  return { ...state, cancel, track };
}

/** 按钮上的上传进度（没地方摆进度条的上传按钮用：论文步骤里的“上传任务书”“换一份”这类）：
 *  还没报上来（或还是 0）“正在上传…”，传着“已上传 42%”，字节传完了 processing（“正在读文件…”）。 */
export function uploadBusyLabel(upload: Pick<UploadState, "ratio">, processing = "正在读文件…"): string {
  // 0% 不是进度，是“还没报上来”（和进度条的规矩一样）
  if (!upload.ratio) return BUSY.uploading;
  if (upload.ratio >= 1) return processing;
  return `已上传 ${Math.round(upload.ratio * 100)}%`;
}
