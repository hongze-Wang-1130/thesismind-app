import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Check, Paperclip, Square, X } from "lucide-react";
import { FileGlyph } from "@/components/ui/icon-chip";

import { ApiError, api, userCancelled } from "@/lib/api";
import { useUploadProgress } from "@/lib/useUpload";
import { fmtBJ, fmtBJMonthDayTime, parseServerTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Markdown } from "@/components/Markdown";
import { StreamUnsupported, resumeChat, streamChat, type ChatStreamEvent } from "@/features/project/unitChatStream";
import { groupThoughts, tidyThoughts, type ThoughtLine } from "@/features/project/unitChatSteps";
import { ThoughtsBlock } from "@/features/project/UnitChatThoughts";
import { PANEL_GAP, stickyBottom, stickyTop, usePanelHeight, useSendOnce } from "@/features/project/unitChatLayout";
import { ChatOpenHost, EditedVersionBlock, openChatFile } from "@/features/project/chatOpen";
import { FALLBACK_RULES, checkUpload, uploadHint, type UploadRules } from "@/features/project/chatUpload";
import { clearAdvancedResume, handleAdvancedRequired, peekAdvancedResume } from "@/features/project/AdvancedGate";
import { PendingBar, UnitChatEmpty, usePendingCards, type ChatStarter } from "@/features/project/UnitChatEmpty";
import { ConfirmCard } from "@/features/project/ChatCard";
import { AttachmentBlock, FigureBlock, sizeLabel, type ChatAttachment, type ChatCard, type ChatFigure, type ChatFile } from "@/features/project/unitChatBlocks";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/ui/load-error";
import { Thinking } from "@/components/ui/thinking";
import { toast } from "@/components/ui/toast";
import { UploadProgress } from "@/components/ui/upload-progress";
import { takeChatFiles } from "@/features/start/startApi";

/** 论文单元的「对话」模式（后端 unit_chat：一篇论文一条对话线程）。
 *
 *  写论文的另一种方式：像开一个聊天框，一会儿让它写任务书、一会儿改开题、一会儿写论文、画图改图，随时问问题；
 *  学校的表格模板、老师发的 PPT 模板、老师批注过的稿子、自己写好的开题、截图、数据表……直接拖进对话框或粘贴
 *  （不另设上传按钮）。
 *  - 它自己决定先看什么：看了哪些东西显示成一行灰字（"读了开题报告"），像 agent 的思考过程；
 *  - 要动东西的（重新生成、按意见修改、改研究方法、这份文件用在哪）先回一张卡片，点了才做，「先不了」就不动；
 *  - 画的图直接出现在对话里，下载带水印（与绘图工具一致）；
 *  - 它做出来的文件（对比表、整理好的数据、导出的文档……）显示成下载卡片；从论文里取出来的原图直接显示，原样下载；
 *  - 对话里穿插时间线（任务书第 1 版已生成、上传初稿……），一眼看出走到哪了。
 *  - 边做边回（2026-11-22，unitChatStream）：发出去以后步骤一条条冒出来、正文一段段出现、卡片 / 图 / 文件按顺序出现，
 *    发送键变成“停止”；最后服务端给一份完整的对话，整块替换。服务端不支持就自动退回一次性接口，结果一样。
 *  - 它的回复按 Markdown 画（加粗、列表、表格、代码块、链接；components/Markdown，不渲染原始 HTML）；学生自己发的仍是纯文字。
 *  - 改稿的确认卡片逐条列出要改的要点；改完对话里出现一条“改了什么”的小结和新版本的文件卡片，可以接着说“第 2 条不要改”。
 *  动效：新的一条轻轻上浮淡入，在想的时候三个点轮流跳、字上一道淡淡的高光；关掉系统动效时静止。
 *  2026-11-23 老板试用：“输入框还要鼠标下翻才能找到，而且感觉很急，思考过程可以思考完做一下合并”——
 *  - 布局：对话是一块跟着窗口走的面板（高度 = 可视区高度 − 顶栏，按实际量；手机上随软键盘收起的可视区变），消息在面板里滚，
 *    输入框一直贴在面板底部；进页面、发出去以后把面板整块滚进可视区并聚焦输入框。只有本来就在底部时新内容才自动跟随，
 *    往上翻着看历史时不拽回去，右下出现“回到最新”。
 *  - 思考过程：发出去立刻出现“正在思考”区块，步骤在里面实时追加（同类连着的合成一行），做完合成一行可展开的摘要
 *    （UnitChatThoughts / unitChatSteps）；历史里每轮的步骤也一样收成一行。
 *  2026-11-30 双入口第 1 期：面板有了自己的整屏页（/projects/<编号>/chat，pages/ProjectChatPage.tsx），传 fill——
 *  高度由外壳定、面板填满，消息和输入框在中间一栏；手机上输入框左边多一枚回形针（手机拖不了文件）。量高度的钩子在 unitChatLayout.ts。 */

type ChatMessage = {
  id: string;
  role: "user" | "assistant" | "event" | "tool";
  text: string;
  at: string;
  card?: ChatCard;
  files?: ChatFile[];
  figure?: ChatFigure;
  attachment?: ChatAttachment;
  stage_name?: string;
  /** 边做边说的话（role 是 tool）：思考过程里淡一点的正文 */
  interim?: boolean;
  /** 这一轮没做完就停下了（到了时间 / 步数上限、这会儿忙）：它是最后一条时，下面放一个“继续” */
  resume?: boolean;
  /** 这条消息对应的事改了论文的数据（存了大纲、撤销、改了记下的设定……）：页面立刻重取对应的东西 */
  refresh?: string[];
};
type ChatView = {
  messages: ChatMessage[]; pending: ChatCard | null; suggestions: string[]; starters?: ChatStarter[];
  /** 能传什么文件、多大、一次几个（后端文件类型表，前后端同一份） */
  upload?: UploadRules;
  /** 有一轮正在进行（刷新页面、从别处回来时）：发的那句话、带的文件名、开始了多少秒。页面照它接上去接着看 */
  running?: { text: string; files: string[]; seconds: number } | null;
};

/** 一轮进行中、还没定稿的东西（服务端一条条推过来的）：灰字步骤、正在出的正文、已经定稿的消息。done 之后整块换成正式的对话。 */
type LiveItem =
  | { key: string; kind: "step"; text: string }
  | { key: string; kind: "text"; text: string; open: boolean; interim: boolean }
  | { key: string; kind: "message"; message: ChatMessage };

function lastOpenText(items: LiveItem[]): number {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item.kind === "text" && !item.interim) return index;
  }
  return -1;
}

function applyLive(items: LiveItem[], event: ChatStreamEvent<ChatView>, key: string): LiveItem[] {
  switch (event.type) {
    case "step":
      return [...items, { key, kind: "step", text: event.text }];
    case "proposal":
      return [...items, { key, kind: "step", text: `准备了一张确认卡片：${event.text}` }];
    case "text": {
      const last = items[items.length - 1];
      if (last && last.kind === "text" && last.open) return [...items.slice(0, -1), { ...last, text: last.text + event.text }];
      return [...items, { key, kind: "text", text: event.text, open: true, interim: false }];
    }
    case "text_end":
    case "text_reset": {
      const index = lastOpenText(items);
      if (index < 0) return event.type === "text_reset" ? [...items, { key, kind: "text", text: event.text, open: true, interim: false }] : items;
      const next = [...items];
      const item = next[index] as Extract<LiveItem, { kind: "text" }>;
      next[index] = event.type === "text_end" ? { ...item, open: false, interim: event.interim } : { ...item, text: event.text };
      return next;
    }
    case "reset":
      return [];
    case "message": {
      const message = event.message as unknown as ChatMessage;
      const index = event.adopt ? lastOpenText(items) : -1;
      if (index < 0) return [...items, { key, kind: "message", message }];
      const next = [...items];
      next[index] = { key: items[index].key, kind: "message", message };
      return next;
    }
    default:
      return items;
  }
}

/** 多久重读一次对话：有卡片正在办（服务端读对话时顺手往前推）、或者助手刚回过话（后台的事可能马上补一条）时勤一点。 */
function pollEvery(data: ChatView | undefined): number {
  const messages = data?.messages ?? [];
  if (messages.some((item) => item.card?.status === "running")) return 5000;
  const last = [...messages].reverse().find((item) => item.role === "assistant");
  const at = last ? parseServerTime(last.at) : null;
  return at && Date.now() - at.getTime() < 2 * 60 * 1000 ? 5000 : 15000;
}

/** 一条消息“动没动过”的记号：卡片状态原位变了、带了 refresh，都算一次新的变化。 */
function syncKey(item: ChatMessage): string {
  if (!item.card && !item.refresh?.length) return "";
  return `${item.id}:${item.card?.status ?? ""}:${(item.refresh ?? []).join(",")}`;
}

const FOLLOW_SLACK = 80;        // 离底部这么近算“在底部”：新内容到了跟着滚

/** 整屏时消息和输入框居中的一栏（最宽 48rem），两边至少留 1rem */
const FILL_GUTTER = "px-[max(1rem,calc(50%-24rem))]";

export function UnitChat({ projectId, onOpenStage, fill = false, opening = "", onOpeningSent, prefill, banner, onRefresh }: {
  projectId: string;
  /** 从开始框进来时自动发出的第一句（双入口第 2 期）：记录读到了、现在没在忙就发，只发一次 */
  opening?: string;
  onOpeningSent?: () => void;
  /** 别处（右栏步骤页签“让助手做”）往输入框里填一句可改的话：nonce 变了才填 */
  prefill?: { text: string; nonce: number };
  /** 消息区顶上贴着的一条（整屏工作台的后台任务条） */
  banner?: React.ReactNode;
  /** 助手做的事改了论文的数据（消息带 refresh）：告诉外面改了哪几样（"outline" | "project" | "memory"） */
  onRefresh?: (kinds: string[]) => void;
  onOpenStage?: (stage: string) => void;
  /** 整屏对话页：填满外壳给的高度（不自己量），不画卡片的边框圆角 */
  fill?: boolean;
}) {
  const client = useQueryClient();
  const [text, setText] = useState("");
  // 写论文页高级版建论文时拖进来的材料（startApi.takeChatFiles）：放进输入框，跟第一句一起发出去
  const [files, setFiles] = useState<File[]>(() => takeChatFiles(projectId));
  const [dragging, setDragging] = useState(false);
  // 边做边回的这一轮：发出去的那句话（先显示着）、服务端推过来的进展；null = 现在没有在流
  const [streaming, setStreaming] = useState<{ message: string; attached: File[]; stopping: boolean } | null>(null);
  const [live, setLive] = useState<LiveItem[]>([]);
  // 模型的思考内容（服务端过滤过的；运行时给了才有）：只在“正在思考”区块里显示，这一轮结束就清掉
  const [thinkingText, setThinkingText] = useState("");
  const [queueText, setQueueText] = useState(""); // 人多时在排队（queue 事件）：“正在思考”换成这句，轮到了清掉
  // 回复说完了、后面还在画图（working 事件）：回复下面一行“正在画图”，图出来（message 事件）就清掉。
  // 12-08 用户：“生成图的时候对话框也没个显示的标识，别人也不知道是停了还是怎么回事”
  const [workingText, setWorkingText] = useState("");
  const [startedAt, setStartedAt] = useState(0);
  const [replyAt, setReplyAt] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const liveSeq = useRef(0);
  const sectionRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  // 跟随：本来在底部就跟着新内容滚；学生往上翻了就不拽回去，显示“回到最新”
  const stickRef = useRef(true);
  const lastTopRef = useRef(0);
  const [showLatest, setShowLatest] = useState(false);
  const panel = usePanelHeight(sectionRef, fill);
  // 第一次打开时已经在的那些不做入场动画，之后新冒出来的才动
  const seen = useRef<Set<string> | null>(null);
  const key = ["unit-chat", projectId];
  const view = useQuery({
    queryKey: key,
    queryFn: () => api.get<ChatView>(`/projects/${projectId}/chat`),
    // 开着的时候隔一会儿刷一次：后台生成完的时间线事件会出现在对话里（一轮正在流的时候不刷，免得半截状态盖过来）
    // 有卡片正在办、助手刚回过话：5 秒一次（pollEvery）
    refetchInterval: (query) => (streaming ? false : pollEvery(query.state.data)),
  });
  // 消息带 refresh（存了大纲、撤销、后台出的大纲草案……）或者卡片办完了：让论文、大纲、资料的查询立刻失效。
  // 第一次读到的那些只记下不动（页面刚打开，数据本来就是新的）
  const synced = useRef<Set<string> | null>(null);
  const sync = (items: ChatMessage[], quiet = false) => {
    const done = (synced.current ??= new Set());
    const kinds = new Set<string>();
    let moved = false;
    for (const item of items) {
      const mark = syncKey(item);
      if (!mark || done.has(mark)) continue;
      done.add(mark);
      if (quiet) continue;
      for (const kind of item.refresh ?? []) kinds.add(kind);
      if (item.card && item.card.status !== "pending" && item.card.status !== "link") moved = true;
    }
    if (!kinds.size && !moved) return;
    client.invalidateQueries({ queryKey: ["project", projectId] });
    client.invalidateQueries({ queryKey: ["timeline", projectId] });
    if (!kinds.size) return;
    client.invalidateQueries({ queryKey: ["workflow"] });
    client.invalidateQueries({ queryKey: ["chat-library", projectId] });
    client.invalidateQueries({ queryKey: ["workbench-doc", projectId] });
    onRefresh?.([...kinds]);
  };
  const settle = (data: ChatView) => {
    client.setQueryData(key, data);
    client.invalidateQueries({ queryKey: ["project", projectId] });
    client.invalidateQueries({ queryKey: ["timeline", projectId] });
  };

  /** 把对话面板整块滚进可视区（顶边贴着顶栏下面）；已经整块看得见就不动。 */
  const bringIntoView = useCallback((smooth = true) => {
    const section = sectionRef.current;
    if (!section) return;
    // 按 offsetTop 算位置：外面一层正在做入场动画（位移）时 getBoundingClientRect 会差几十像素
    let offset = 0;
    for (let node: HTMLElement | null = section; node; node = node.offsetParent as HTMLElement | null) offset += node.offsetTop;
    const top = stickyTop();
    const visible = window.visualViewport?.height ?? window.innerHeight;
    const shownTop = offset - window.scrollY;
    if (shownTop >= top && shownTop + section.offsetHeight <= visible - stickyBottom() + 1) return;
    const quiet = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: Math.max(0, offset - top - PANEL_GAP), behavior: smooth && !quiet ? "smooth" : "auto" });
  }, []);
  /** 输入框拿到焦点；手机上进页面时不主动弹键盘（只有发送以后才聚焦）。 */
  const focusInput = useCallback((always = false) => {
    if (!always && !window.matchMedia?.("(pointer: fine)").matches) return;
    areaRef.current?.focus({ preventScroll: true });
  }, []);
  const followToBottom = useCallback((smooth = false) => {
    const list = listRef.current;
    if (!list) return;
    stickRef.current = true;
    setShowLatest(false);
    list.scrollTo({ top: list.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  // 带文件发消息时的上传进度（2026-12 等待反馈补齐）：输入框上面一条“文件名 · 已上传 x% · 取消”
  const progress = useUploadProgress();
  const say = useMutation({
    mutationFn: ({ message, attached }: { message: string; attached: File[] }) => {
      if (!attached.length) return api.post<ChatView>(`/projects/${projectId}/chat`, { text: message });
      const form = new FormData();
      form.append("text", message);
      for (const file of attached) form.append("files", file, file.name);
      const label = attached.length === 1 ? attached[0].name : `${attached[0].name} 等 ${attached.length} 个文件`;
      return progress.track(label, (options) => api.upload<ChatView>(`/projects/${projectId}/chat/files`, form, options));
    },
    // 一按发送就清空输入框、把这句话先显示出来（见 send）；这里只收结果。没发出去：把字和文件还回输入框，别让人重打
    onSuccess: (data) => settle(data),
    onError: (error, sent) => {
      setText((current) => current || sent.message);
      setFiles((current) => (current.length ? current : sent.attached));
      // 这篇还没开通高级版：页面就地换成开通卡，开通后接着发这句（不弹错）
      if (handleAdvancedRequired(client, projectId, error, sent.message)) return;
      if (!userCancelled(error)) toast.error("没发出去", (error as Error).message);
    },
    meta: { quiet: true },
  });
  const act = useMutation({
    mutationFn: ({ id, accept, choice }: { id: string; accept: boolean; choice?: string }) =>
      api.post<ChatView>(`/projects/${projectId}/chat/actions/${id}`, { accept, choice }),
    onSuccess: settle,
    onError: (error) => {
      if (handleAdvancedRequired(client, projectId, error)) return;
      if (!userCancelled(error)) toast.error("没做成", (error as Error).message);
    },
    meta: { quiet: true },
  });

  /** 边做边回地发一句。服务端不支持（老版本、代理不透传）就退回一次性接口；连接断了自动接着收（unitChatStream），
   *  实在接不上才以服务端存下的为准。attach：不发新的话，接上正在进行的那一轮（刷新页面后、发出去以后连接断了）。 */
  const runStream = async (message: string, attached: File[], attach?: { seconds: number }) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setLive([]);
    setThinkingText("");
    setQueueText("");
    setWorkingText("");
    setStartedAt(Date.now() - (attach ? attach.seconds * 1000 : 0));
    setStreaming({ message, attached, stopping: false });
    await client.cancelQueries({ queryKey: key });
    let received = 0;
    let failed = false;
    const finish = () => {
      if (abortRef.current === controller) abortRef.current = null;
      setStreaming(null);
      setLive([]);
      setThinkingText("");
      setQueueText("");
      setWorkingText("");
    };
    const restore = () => {
      setText((current) => current || message);
      setFiles((current) => (current.length ? current : attached));
    };
    try {
      const onEvent = (event: ChatStreamEvent<ChatView>) => {
          received += 1;
          if (event.type === "done") {
            // 这一轮的东西学生已经看着它们出来了：换成正式消息时不再做一遍入场动画
            for (const item of event.view.messages) seen.current?.add(item.id);
            settle(event.view);
            finish();
            if (event.unsent) restore(); // 排队时点了停止：这句话没发出去，字还回输入框
          } else if (event.type === "error") {
            failed = true;
            if (event.unsent) restore(); // 排队没排上：这句话没发出去（不算次数、不收费），字和文件还回输入框
            toast.error(event.unsent ? "没发出去" : "没做成", event.message);
          } else if (event.type === "queue" || event.type === "queue_end") {
            setQueueText(event.type === "queue" ? event.text : "");
          } else if (event.type === "thinking") {
            setThinkingText((current) => (current + event.text).slice(-2000));
          } else if (event.type === "thinking_reset") {
            setThinkingText("");
          } else if (event.type === "working") {
            setWorkingText(event.text);
          } else {
            if (event.type === "message") {
              sync([event.message as unknown as ChatMessage]);
              setWorkingText("");
            }
            liveSeq.current += 1;
            const itemKey = `live-${liveSeq.current}`;
            setLive((items) => applyLive(items, event, itemKey));
          }
      };
      const finished = attach
        ? await resumeChat<ChatView>(projectId, onEvent, controller.signal)
        : await streamChat<ChatView>(projectId, message, attached, onEvent, controller.signal);
      if (!finished || failed) await view.refetch(); // 重连几次都没接上 / 这一轮没做成：以服务端存下的为准
    } catch (error) {
      if (error instanceof StreamUnsupported) {
        finish();
        say.mutate({ message, attached });
        return;
      }
      if (controller.signal.aborted || received > 0 || attach) {
        await view.refetch();
      } else if (error instanceof ApiError) {
        // 服务端明确拒了（没登录、今天问太多、文件太大……）：字和文件还回输入框
        restore();
        if (handleAdvancedRequired(client, projectId, error, message)) return;
        if (!userCancelled(error)) toast.error("没发出去", error.message);
      } else {
        // 网络上的问题，不知道服务端收没收到：服务端说这一轮正在进行就是收到了（下面的 effect 会接上去接着看）；
        // 否则看一眼对话里有没有这句，没有就走一次性接口再发一次
        const fresh = (await view.refetch()).data;
        if (fresh?.running) return;
        const latest = fresh?.messages ?? [];
        const mine = [...latest].reverse().find((item) => item.role === "user");
        if (!(mine && mine.text === message && !seen.current?.has(mine.id))) {
          finish();
          say.mutate({ message, attached });
          return;
        }
      }
    } finally {
      finish();
    }
  };
  const stop = () => {
    if (!streaming || streaming.stopping) return;
    setStreaming({ ...streaming, stopping: true });
    const controller = abortRef.current;
    api.post(`/projects/${projectId}/chat/stop`).catch(() => undefined);
    // 正常情况下服务端收尾后会推来 done；8 秒还没来就断开，以服务端存下的为准
    window.setTimeout(() => {
      if (controller && abortRef.current === controller) controller.abort();
    }, 8000);
  };

  // 有一轮正在进行、而这个页面没在看它（刷新了、从别处回来、发出去以后连接断了）：接上去接着看。
  // 接不上（试了几次流都起不来）就不再试，每 15 秒照常刷对话，做完了自然看得到
  const running = view.data?.running ?? null;
  const attachTries = useRef(0);
  useEffect(() => {
    if (!running) {
      attachTries.current = 0;
      return;
    }
    if (abortRef.current || say.isPending || attachTries.current >= 3) return;
    attachTries.current += 1;
    const last = [...(view.data?.messages ?? [])].reverse().find((item) => item.role === "user");
    // 这句话已经在对话里了就不再另画一遍
    void runStream(last && last.text === running.text ? "" : running.text, [], { seconds: running.seconds });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, streaming]);

  const messages = useMemo(() => view.data?.messages ?? [], [view.data]);
  if (view.data && seen.current === null) seen.current = new Set(messages.map((item) => item.id));
  useEffect(() => {
    if (view.data) sync(messages, synced.current === null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);
  // 最新一张等确认的卡片：只有它听键盘
  const pendingCard = useMemo(() => [...messages].reverse().find((item) => item.card?.status === "pending")?.card?.id ?? "", [messages]);
  const rows = useMemo(() => groupThoughts(messages), [messages]);
  const busy = say.isPending || act.isPending || streaming !== null;
  const outgoing = streaming ?? (say.isPending ? say.variables ?? null : null);
  const sendingFiles = (outgoing?.attached.length ?? 0) > 0 && live.length === 0;
  // 这一轮进行中的东西分两份：思考过程（步骤、边做边说的话）收进“正在思考”区块；回复正文、卡片、文件排在区块后面
  const liveThoughts: ThoughtLine[] = tidyThoughts(
    live.flatMap((item): ThoughtLine[] =>
      item.kind === "step" ? [{ key: item.key, kind: "step", text: item.text }]
        : item.kind === "text" && item.interim ? [{ key: item.key, kind: "said", text: item.text }] : []),
  );
  const liveRest = live.filter((item) => item.kind === "message" || (item.kind === "text" && !item.interim));
  const replying = liveRest.length > 0;
  useEffect(() => {
    if (replying && !replyAt) setReplyAt(Date.now());
    if (!replying && replyAt) setReplyAt(0);
  }, [replying, replyAt]);
  const liveSize = live.length + live.reduce((sum, item) => sum + (item.kind === "text" ? item.text.length : 0), 0) + thinkingText.length;

  // 新内容到了：本来在底部才跟着滚（第一次打开直接到底）
  useEffect(() => {
    const list = listRef.current;
    if (!list || !stickRef.current) return;
    list.scrollTo({ top: list.scrollHeight, behavior: "auto" });
  }, [messages.length, busy, liveSize]);
  // 进这个页面：面板整块滚进可视区、到最新、聚焦输入框（电脑上）
  const entered = useRef(false);
  useEffect(() => {
    if (entered.current || !view.data || !panel) return;
    entered.current = true;
    followToBottom();
    focusInput();
    // 页面上别的块（步骤条、按需加载的部分、页脚）还在陆续撑开时滚不到位：头一秒里再对齐两次；学生自己动了滚轮 / 手指就不再管
    let moved = false;
    const onMove = () => { moved = true; };
    const events = ["wheel", "touchmove", "keydown"] as const;
    for (const name of events) window.addEventListener(name, onMove, { passive: true });
    for (const delay of [0, 350, 900]) {
      window.setTimeout(() => {
        if (!moved) bringIntoView(delay === 0);
        if (delay === 900) for (const name of events) window.removeEventListener(name, onMove);
      }, delay);
    }
  }, [view.data, panel, bringIntoView, focusInput, followToBottom]);
  // 手机软键盘弹起 / 收起（可视区变了）：正在打字时把面板重新对齐到可视区
  useEffect(() => {
    if (panel && document.activeElement === areaRef.current) bringIntoView(false);
  }, [panel, bringIntoView]);
  // 输入框跟着字长高（最多 6 行）
  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    area.style.height = "auto";
    area.style.height = `${Math.min(area.scrollHeight, 144)}px`;
  }, [text]);

  const pendingCards = usePendingCards(listRef, [view.data, busy]);
  useEffect(() => {
    if (!prefill?.text) return;
    setText(prefill.text);
    window.setTimeout(() => focusInput(true), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill?.nonce]);
  const onListScroll = () => {
    pendingCards.check();
    const list = listRef.current;
    if (!list) return;
    const near = list.scrollHeight - list.scrollTop - list.clientHeight < FOLLOW_SLACK;
    // 只有学生自己往上翻（scrollTop 变小）才停止跟随；内容变长、程序滚到底都不算
    if (near) stickRef.current = true;
    else if (list.scrollTop < lastTopRef.current - 2) stickRef.current = false;
    lastTopRef.current = list.scrollTop;
    setShowLatest(!near && !stickRef.current);
  };

  const rules = view.data?.upload ?? FALLBACK_RULES;
  const addFiles = (picked: FileList | File[] | null) => {
    if (!picked) return;
    // 拖进来、选文件、粘贴图片都走这里：不能传的当场说为什么（口径是后端的文件类型表，随对话视图下发）
    const next = [...files];
    for (const file of Array.from(picked)) {
      const reason = checkUpload(rules, file);
      if (reason) {
        toast.error(`${file.name} 传不了`, reason);
        continue;
      }
      if (next.length >= rules.max_files) {
        toast.error(`一次最多传 ${rules.max_files} 个文件`);
        break;
      }
      next.push(file);
    }
    setFiles(next);
  };
  const send = (message: string) => {
    const value = message.trim();
    if ((!value && !files.length) || busy) return;
    void runStream(value, files);
    // 2026-11-22 用户：“我都点了 enter 发送了，字还在对话框里”——以前等回复回来才清，回复要十几秒
    setText("");
    setFiles([]);
    // 发出去：跟到最新、面板整块看得见、焦点留在输入框
    followToBottom();
    bringIntoView();
    focusInput(true);
  };
  // 开通高级版前没发出去的那句（handleAdvancedRequired 存的）：开通后面板重新挂上，和开始框的第一句一样自动发一次
  const [resume] = useState(() => (opening ? "" : peekAdvancedResume(projectId)));
  useSendOnce(opening || resume, Boolean(view.data) && !busy, send, () => {
    clearAdvancedResume(projectId);
    onOpeningSent?.();
  });
  const talked = messages.some((item) => item.role !== "event");
  const isNew = (id: string) => seen.current !== null && !seen.current.has(id);
  const thinkingLabel = streaming?.stopping ? "正在停下" : queueText || (sendingFiles ? "正在读你传的文件" : "正在思考");
  // 窗口变了面板高度会重算、这里跟着重新取
  const wide = window.matchMedia?.("(min-width: 640px)").matches ?? true;

  return (
    <section
      ref={sectionRef}
      data-slot="surface"
      data-testid="unit-chat"
      className={cn(
        "relative flex flex-col overflow-hidden",
        fill ? "h-full min-h-0 bg-background" : "h-[calc(100dvh-6rem)] rounded-2xl border border-border/70 bg-card surface-shadow",
      )}
      style={panel && !fill ? { height: panel.height, scrollMarginTop: panel.top + PANEL_GAP } : undefined}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) {
          event.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        addFiles(event.dataTransfer.files);
      }}
    >
      {banner}
      <div className="relative min-h-0 flex-1">
        <div ref={listRef} onScroll={onListScroll} className={cn("h-full space-y-3 overflow-y-auto overscroll-contain py-5", fill ? FILL_GUTTER : "px-4 sm:px-6")} data-testid="unit-chat-list">
          {view.isLoading && (
            <div className="flex justify-center py-10">
              <Thinking size="sm" label="正在翻这篇论文的记录" />
            </div>
          )}
          {view.isError && !view.data && (
            // 对话记录没读到不画成“还没聊过”（2026-10-03 后台审计 P1-2：失败和空分开，不然以为记录没了）
            <LoadError compact className="mx-auto max-w-md" title="对话记录加载失败" error={view.error} retrying={view.isFetching} onRetry={() => void view.refetch()} />
          )}
          {!view.isLoading && !talked && !(view.isError && !view.data) && fill && (
            <UnitChatEmpty starters={view.data?.starters ?? []} onPick={(value) => { setText(value); focusInput(true); }} />
          )}
          {!view.isLoading && !talked && !(view.isError && !view.data) && !fill && (
            <div className="view-enter mx-auto max-w-md space-y-1.5 py-8 text-center">
              <p className="text-[15px] font-medium">问写作助手</p>
              <p className="text-[13px] leading-6 text-muted-foreground">
                让它写任务书、开题、文献综述、正文、答辩稿和答辩 PPT，按老师的意见改，画图改图，或者问问题都行；学校的模板、老师批注过的稿子直接拖进来。
              </p>
            </div>
          )}
          {rows.map((row) =>
            row.kind === "thoughts" ? (
              <ThoughtsBlock key={row.id} lines={row.lines} seconds={row.seconds} animate={isNew(row.lines[0]?.key ?? "")} />
            ) : (
              <MessageRow
                key={row.message.id}
                item={row.message}
                animate={isNew(row.message.id)}
                busy={busy}
                projectId={projectId}
                activeCard={pendingCard}
                onCardSettled={(say) => focusInput(say)}
                onAct={(id, accept, choice) => { if (!act.isPending) act.mutate({ id, accept, choice }); }}
                onOpenStage={(stage) => onOpenStage?.(stage)}
              />
            ),
          )}
          {outgoing && (outgoing.message || outgoing.attached.length > 0) && (
            <div className="bubble-in flex justify-end" style={{ transformOrigin: "bottom right" }}>
              <div className="flex max-w-[85%] flex-col items-end space-y-1.5">
                {outgoing.attached.length > 0 && (
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {outgoing.attached.map((file, index) => (
                      <span key={`${file.name}-${index}`} className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-background px-2 py-1 text-[12px]">
                        <FileGlyph name={file.name} />
                        <span className="min-w-0 max-w-[14rem] truncate">{file.name}</span>
                      </span>
                    ))}
                  </div>
                )}
                {outgoing.message && (
                  <div className="whitespace-pre-wrap rounded-2xl bg-primary px-3.5 py-2 text-sm leading-6 text-primary-foreground">
                    {outgoing.message}
                  </div>
                )}
              </div>
            </div>
          )}
          {streaming && (
            // 发出去立刻就有“正在思考”（不等第一步回来）；开始出回复了就合成一行摘要，排在回复前面
            <ThoughtsBlock
              lines={liveThoughts}
              live={!replying}
              startedAt={startedAt}
              seconds={replyAt && startedAt ? (replyAt - startedAt) / 1000 : null}
              thinking={thinkingText}
              label={thinkingLabel}
            />
          )}
          {liveRest.map((item) =>
            item.kind === "message" ? (
              <MessageRow
                key={item.key}
                item={item.message}
                animate
                busy
                projectId={projectId}
                onAct={() => undefined}
                onOpenStage={(stage) => onOpenStage?.(stage)}
              />
            ) : item.kind === "text" ? (
              <div key={item.key} className="bubble-in flex justify-start" style={{ transformOrigin: "bottom left" }}>
                <div className="settle-fade min-w-0 max-w-[85%] rounded-2xl bg-muted px-3.5 py-2 text-foreground">
                  <Markdown text={item.text} streaming={item.open} />
                </div>
              </div>
            ) : null,
          )}
          {streaming && !streaming.stopping && workingText && (
            <div className="bubble-in flex justify-start" data-testid="unit-chat-working">
              <div className="rounded-2xl bg-muted px-3.5 py-2.5">
                <Thinking size="sm" label={workingText} />
              </div>
            </div>
          )}
          {((busy && !streaming) || (streaming?.stopping && replying)) && (
            <div className="bubble-in flex justify-start">
              <div className="rounded-2xl bg-muted px-3.5 py-2.5">
                <Thinking size="sm" label={streaming?.stopping ? "正在停下" : sendingFiles ? "正在读你传的文件" : act.isPending ? "正在办" : "正在想"} />
              </div>
            </div>
          )}
          {!busy && !running && messages.length > 0 && messages[messages.length - 1].role === "assistant" && messages[messages.length - 1].resume && (
            // 上一轮没做完就停下了（到了时间 / 步数上限、这会儿忙）：点一下就是说一声“继续”，接着上次的做
            <div className="flex justify-start pl-1">
              <button
                type="button"
                onClick={() => send("继续")}
                data-testid="unit-chat-continue"
                className="bubble-in press rounded-full border border-border px-3.5 py-1.5 text-[13px] text-foreground transition-colors hover:bg-accent"
              >
                继续
              </button>
            </div>
          )}
          {!talked && !busy && (view.data?.suggestions ?? []).length > 0 && (
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              {(view.data?.suggestions ?? []).map((suggestion, index) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => send(suggestion)}
                  style={{ animationDelay: `${80 + index * 60}ms` }}
                  className="bubble-in press rounded-full border border-border px-3 py-1.5 text-[13px] text-foreground transition-colors hover:bg-accent"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
        </div>
        {showLatest && (
          // 往上翻着看历史时新内容不拽人回去：这里一点回到最新
          <button
            type="button"
            onClick={() => followToBottom(true)}
            className="glass-menu press absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border border-border/60 px-3 py-1.5 text-[12px] text-foreground shadow-sm [animation:fade-in_160ms_ease-out_both] motion-reduce:[animation:none]"
            data-testid="chat-latest"
          >
            <ArrowDown className="size-3.5" />
            回到最新
          </button>
        )}
      </div>

      <form
        className={cn("shrink-0", fill ? cn("bg-background pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-2", FILL_GUTTER) : "border-t border-border/60 bg-card px-3 pb-1 pt-3 sm:px-4")}
        onSubmit={(event) => {
          event.preventDefault();
          send(text);
        }}
      >
        <div className="flex justify-center"><PendingBar count={pendingCards.hidden} onJump={pendingCards.jump} /></div>
        {progress.active && progress.ratio !== 1 && <UploadProgress upload={progress} className="mb-2 rounded-lg bg-muted/60 px-3 py-2" />}
        {files.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {files.map((file, index) => (
              <span key={`${file.name}-${index}`} className="bubble-in inline-flex max-w-full items-center gap-1.5 rounded-lg bg-muted px-2 py-1 text-[12px]">
                <FileGlyph name={file.name} />
                <span className="min-w-0 max-w-[14rem] truncate">{file.name}</span>
                <span className="shrink-0 text-muted-foreground">{sizeLabel(file.size)}</span>
                {/* 能存、但助手读不了内容的（CAJ、rar……）：发之前就说，免得发完才知道 */}
                {uploadHint(rules, file.name) && <span className="shrink-0 text-tint-orange" data-testid="chat-file-hint">{uploadHint(rules, file.name)}</span>}
                <button
                  type="button"
                  aria-label={`去掉 ${file.name}`}
                  className="-mr-0.5 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  onClick={() => setFiles(files.filter((_, i) => i !== index))}
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2">
          {fill && (
            // 手机拖不了文件：输入框左边一枚回形针，走和拖拽、粘贴同一个 addFiles（电脑上不出现，照旧拖进来）
            <label className="press flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground sm:hidden" title="添加文件" data-testid="chat-attach">
              <Paperclip className="size-[18px]" />
              <span className="sr-only">添加文件</span>
              <input type="file" multiple className="sr-only" onChange={(event) => { addFiles(event.target.files); event.target.value = ""; }} />
            </label>
          )}
          <textarea
            ref={areaRef}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send(text);
              }
            }}
            onPaste={(event) => {
              if (event.clipboardData.files.length) {
                event.preventDefault();
                addFiles(event.clipboardData.files);
              }
            }}
            rows={1}
            maxLength={2000}
            // 手机上一行放不下长的提示（折成两行会把空输入框撑出滚动条）：只留前半句
            placeholder={files.length ? "说说这些文件是做什么用的（也可以不说）"
              : wide ? "让它写、改、画图，或者问点什么；文件直接拖进来" : "让它写、改、画图，或者问点什么"}
            className="max-h-36 min-h-10 flex-1 resize-none rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none transition-shadow focus-visible:ring-[3px] focus-visible:ring-ring/50"
            data-testid="chat-input"
            data-chat-input=""
          />
          {streaming ? (
            // 正在回：发送键变成“停止”。已经做完的步骤、发出来的文件、说到一半的话都留着
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="press rounded-full"
              disabled={streaming.stopping}
              onClick={stop}
              aria-label="停止"
              title="停止"
            >
              <Square className="size-3 fill-current" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              className="press rounded-full"
              disabled={(!text.trim() && !files.length) || busy}
              aria-label="发送"
            >
              <ArrowUp />
            </Button>
          )}
        </div>
        {/* 法定标识整个对话只放这一行、不能点（以前每条回复下面一行，还是链接，容易误触——用户 2026-11-23） */}
        {/* 方案 3.5：开始前说清——提问不收费、要花钱的事先问（整屏对话页） */}
        {fill && <p className="pt-1.5 text-center text-[11px] leading-4 text-muted-foreground">提问不收费 · 要花钱的事会先问你</p>}
      </form>

      <ChatOpenHost projectId={projectId} />
      {dragging && (
        <div className="pointer-events-none absolute inset-2 flex items-center justify-center rounded-xl border-2 border-dashed border-foreground/40 bg-background/85 text-sm backdrop-blur-sm [animation:fade-in_160ms_ease-out_both]">
          松手就交给助手
        </div>
      )}
    </section>
  );
}


function MessageRow({
  item,
  animate,
  busy,
  projectId,
  activeCard = "",
  onCardSettled,
  onAct,
  onOpenStage,
}: {
  item: ChatMessage;
  animate: boolean;
  busy: boolean;
  projectId: string;
  activeCard?: string;
  onCardSettled?: (say: boolean) => void;
  onAct: (id: string, accept: boolean, choice?: string) => void;
  onOpenStage: (stage: string) => void;
}) {
  const enter = animate ? "bubble-in" : "";
  if (item.role === "event") {
    return (
      <p className={cn("text-center text-[12px] leading-5 text-muted-foreground", enter)}>
        {item.stage_name ? `${item.stage_name} · ` : ""}
        {item.text}
      </p>
    );
  }
  if (item.role === "tool") {
    // agent 看了什么：一行灰字，像思考过程
    return (
      <p className={cn("flex items-center gap-1.5 pl-1 text-[12px] leading-5 text-muted-foreground", enter)}>
        <Check className="size-3 shrink-0 text-success" strokeWidth={2.5} />
        {item.text}
      </p>
    );
  }
  return <BubbleRow item={item} enter={enter} busy={busy} projectId={projectId} activeCard={activeCard}
                    onCardSettled={onCardSettled} onAct={onAct} onOpenStage={onOpenStage} />;
}

/** 学生和助手的一条消息。时间（北京时间，“12-09 21:40”）平时不占地方：鼠标放上去在下面展开，点一下气泡固定显示
 *  （手机没有悬停，点一下看）；选字、点链接和按钮不算（2026-12-09 用户：“鼠标放到这个对话上或者点一下才显示时间”）。 */
function BubbleRow({
  item,
  enter,
  busy,
  projectId,
  activeCard,
  onCardSettled,
  onAct,
  onOpenStage,
}: {
  item: ChatMessage;
  enter: string;
  busy: boolean;
  projectId: string;
  activeCard: string;
  onCardSettled?: (say: boolean) => void;
  onAct: (id: string, accept: boolean, choice?: string) => void;
  onOpenStage: (stage: string) => void;
}) {
  const [pinned, setPinned] = useState(false);
  const mine = item.role === "user";
  const when = fmtBJMonthDayTime(item.at);
  const togglePin = (event: React.MouseEvent) => {
    if (!when || window.getSelection()?.toString()) return;
    if ((event.target as HTMLElement).closest("a, button, input, textarea")) return;
    setPinned((value) => !value);
  };
  return (
    <div className={cn("group flex", mine ? "justify-end" : "justify-start", enter)} style={{ transformOrigin: mine ? "bottom right" : "bottom left" }}>
      <div className="relative min-w-0 max-w-[85%]">
      <div className={cn("min-w-0 space-y-1.5", mine && "flex flex-col items-end")}>
        {(item.files ?? []).length > 0 && (
          <div className={cn("flex flex-wrap gap-1.5", mine && "justify-end")}>
            {(item.files ?? []).map((file) => {
              const inner = (
                <>
                  <FileGlyph name={file.name} />
                  <span className="min-w-0 max-w-[14rem] truncate">{file.name}</span>
                  {file.kind_label && <span className="shrink-0 text-muted-foreground">{file.kind_label}</span>}
                </>
              );
              const chip = "inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-background px-2 py-1 text-[12px]";
              // 自己传的文件都能点开（Word / Excel / PPT 还能在线改；表格看前若干行、压缩包看清单，真看不了的给文件信息 + 下载）
              return (
                <button key={file.id} type="button" title="打开" className={cn(chip, "press text-foreground transition-colors hover:bg-muted/60")}
                        onClick={() => openChatFile({ projectId, source: "upload", id: file.id, title: file.name })}>
                  {inner}
                </button>
              );
            })}
          </div>
        )}
        {item.text &&
          (mine ? (
            <div onClick={togglePin} className="whitespace-pre-wrap break-words rounded-2xl bg-primary px-3.5 py-2 text-sm leading-6 text-primary-foreground">{item.text}</div>
          ) : (
            <div onClick={togglePin} className="min-w-0 max-w-full rounded-2xl bg-muted px-3.5 py-2 text-foreground">
              <Markdown text={item.text} />
            </div>
          ))}
        {item.figure && <FigureBlock projectId={projectId} figure={item.figure} />}
        {item.attachment &&
          (item.attachment.kind === "edited" ? (
            <EditedVersionBlock projectId={projectId} file={item.attachment} />
          ) : item.attachment.kind === "image" ? (
            <FigureBlock
              projectId={projectId}
              figure={{ id: item.attachment.id, caption: item.attachment.caption || item.attachment.name }}
              source="thesis-figures"
              downloadName={item.attachment.name}
            />
          ) : (
            <AttachmentBlock projectId={projectId} file={item.attachment} />
          ))}
        {item.card && (
          <ConfirmCard card={item.card} busy={busy} active={!busy && item.card.id === activeCard} onAct={onAct} onOpenStage={onOpenStage} onSettled={onCardSettled} />
        )}
      </div>
      {/* 时间浮在这条和下一条之间的空隙里（列表行距 12px）：不占位置，出现、消失都不挤动下面的对话
          （2026-12-09 用户：“下面的对话还被时间出来挤了一下”） */}
      {when && (
        <p
          className={cn("pointer-events-none absolute top-full px-1 text-[10.5px] leading-3 tabular-nums whitespace-nowrap text-muted-foreground transition-opacity duration-150 ease-out motion-reduce:transition-none",
                        mine ? "right-0" : "left-0", pinned ? "opacity-100" : "opacity-0 group-hover:opacity-100")}
          aria-label={fmtBJ(item.at)}
          data-testid="chat-message-time"
        >
          {when}
        </p>
      )}
      </div>
    </div>
  );
}
