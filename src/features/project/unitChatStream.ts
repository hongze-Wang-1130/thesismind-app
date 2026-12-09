import { ApiError, requestRaw } from "@/lib/api";

/** 论文单元对话的“边做边回”（后端 POST /projects/{id}/chat/stream、/chat/files/stream，SSE）。
 *
 *  一轮里服务端一条条推事件；页面把它们画成：“正在思考”区块里步骤一条条冒出来（模型的思考内容有就淡淡地露在区块里） → 正文一段段出现 → 卡片 / 图片 / 文件按顺序出现，
 *  最后一条 done 带完整的对话视图，整块替换（和非流式接口的回包一样，所以流出来的东西和存下来的不会不一致）。
 *
 *  断线续接（2026-12-06）：一轮不跟发起它的那条连接绑在一起——连接断了（切后台、网络抖、代理掐线）服务端照常做完。
 *  每条事件带序号 seq；这边连接没收到 done / error 就断了，带着最后一个序号去 GET /projects/{id}/chat/stream?after=N
 *  接着收（先补发错过的），试几次都接不上才交回调用方（以服务端存下的为准）。刷新页面后看到这一轮还在进行，
 *  也是用 resumeChat 从头接上。 */

export type StreamMessage = Record<string, unknown> & { id: string; role: string; text: string; at: string };

export type ChatStreamEvent<View> =
  | { type: "step"; text: string }
  | { type: "thinking"; text: string }
  | { type: "thinking_reset" }
  | { type: "text"; text: string }
  | { type: "text_end"; interim: boolean }
  | { type: "text_reset"; text: string }
  | { type: "file"; name: string }
  | { type: "proposal"; text: string }
  /** 回复说完了、后面还在做（画图：每张开画前一条，text 如“正在画第 1 张图（共 2 张）”）：页面在回复下面显示它，出来了就清掉 */
  | { type: "working"; text: string }
  | { type: "reset" }
  | { type: "message"; message: StreamMessage; adopt?: boolean }
  /** 人多时在排队（后端 unit_chat_queue）：text 是给客户看的那句（前面还有几位，不报时长）；轮到了来一条 queue_end */
  | { type: "queue"; ahead: number; text: string }
  | { type: "queue_end" }
  /** unsent：排队时点了停止，这句话没有发出去（不进对话、不算次数），把字还回输入框 */
  | { type: "done"; view: View; stopped?: boolean; unsent?: boolean }
  /** unsent：排队超时，这句话没有发出去（不进对话、不算次数、不收费），把字还回输入框 */
  | { type: "error"; message: string; unsent?: boolean };

/** 这次请求服务端不会边做边回（老版本没有这个接口、中间有不透传 SSE 的代理）：调用方改走一次性接口。 */
export class StreamUnsupported extends Error {}

/** 发一句话（可带文件），逐条回调事件；收到 done / error 后结束。返回有没有正常收尾（收到过 done 或 error）。
 *  发请求走 requestRaw：登录过期、付费确认、上传超限这些和别的接口一个规矩；状态码不对抛 ApiError。 */
export async function streamChat<View>(
  projectId: string,
  message: string,
  attached: File[],
  onEvent: (event: ChatStreamEvent<View>) => void,
  signal?: AbortSignal,
): Promise<boolean> {
  let response: Response;
  try {
    if (attached.length) {
      const form = new FormData();
      form.append("text", message);
      for (const file of attached) form.append("files", file, file.name);
      response = await requestRaw(`/projects/${projectId}/chat/files/stream`, { method: "POST", headers: { Accept: "text/event-stream" }, body: form, signal });
    } else {
      response = await requestRaw(`/projects/${projectId}/chat/stream`, {
        method: "POST",
        headers: { Accept: "text/event-stream" },
        body: JSON.stringify({ text: message }),
        signal,
      });
    }
  } catch (error) {
    // 404 / 405 / 501：这台服务端还没有流式接口（老版本、对接方自己的后端）
    if (error instanceof ApiError && [404, 405, 501].includes(error.status)) throw new StreamUnsupported();
    throw error;
  }
  const type = response.headers.get("Content-Type") || "";
  if (!response.body || !type.includes("text/event-stream")) throw new StreamUnsupported();
  const cursor = { seq: 0 };
  let finished = false;
  try {
    finished = await pump(response, onEvent, cursor);
  } catch (error) {
    if (signal?.aborted) throw error;
    // 读到一半连接断了：下面接着收
  }
  if (finished || signal?.aborted) return finished;
  return follow(projectId, onEvent, cursor, signal);
}

/** 接着收正在进行的那一轮（刷新页面后、或者上面那条连接断了）。after：已经收到的最后一个事件序号，没收过填 0。
 *  返回有没有正常收尾（收到过 done 或 error）。 */
export async function resumeChat<View>(
  projectId: string,
  onEvent: (event: ChatStreamEvent<View>) => void,
  signal?: AbortSignal,
  after = 0,
): Promise<boolean> {
  return follow(projectId, onEvent, { seq: after }, signal);
}

const RETRY_WAITS = [400, 1000, 2000, 4000, 8000, 8000];

async function follow<View>(
  projectId: string,
  onEvent: (event: ChatStreamEvent<View>) => void,
  cursor: { seq: number },
  signal?: AbortSignal,
): Promise<boolean> {
  let misses = 0;
  while (misses < RETRY_WAITS.length) {
    if (signal?.aborted) return false;
    await new Promise((resolve) => window.setTimeout(resolve, RETRY_WAITS[misses]));
    if (signal?.aborted) return false;
    const before = cursor.seq;
    try {
      const response = await requestRaw(`/projects/${projectId}/chat/stream?after=${cursor.seq}`, {
        headers: { Accept: "text/event-stream" },
        signal,
      });
      const type = response.headers.get("Content-Type") || "";
      if (!response.body || !type.includes("text/event-stream")) return false;
      if (await pump(response, onEvent, cursor)) return true;
    } catch (error) {
      if (signal?.aborted) return false;
      // 服务端明确拒了（没登录、不是自己的论文、老版本没有这个接口）：不再试
      if (error instanceof ApiError) return false;
    }
    misses = cursor.seq > before ? 0 : misses + 1; // 这一次有收到新的：算接上过，重新计数
  }
  return false;
}

/** 把一条 SSE 响应读到头，事件逐条回调；返回有没有收到 done / error。收到过的序号记在 cursor 里（重复的不再回调）。 */
async function pump<View>(
  response: Response,
  onEvent: (event: ChatStreamEvent<View>) => void,
  cursor: { seq: number },
): Promise<boolean> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index: number;
    while ((index = buffer.indexOf("\n\n")) >= 0) {
      const chunk = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      const line = chunk.split("\n").find((part) => part.startsWith("data: "));
      if (!line) continue; // 保活的注释行
      let event: (ChatStreamEvent<View> & { seq?: number }) | null = null;
      try {
        event = JSON.parse(line.slice(6)) as ChatStreamEvent<View> & { seq?: number };
      } catch {
        event = null; // 半截数据忽略
      }
      if (!event) continue;
      if (typeof event.seq === "number") {
        if (event.seq <= cursor.seq) continue; // 重连时补发的、已经收过的
        cursor.seq = event.seq;
      }
      if (event.type === "done" || event.type === "error") finished = true;
      onEvent(event);
    }
    if (finished) {
      reader.cancel().catch(() => undefined);
      break;
    }
  }
  return finished;
}
