import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { EMBED_MODE, PARTNER_MODE, SITE_SESSION_SUFFIX } from "@/lib/embedMode";
import { useSession } from "@/lib/session";

/** 写论文页（/projects/new，2026-12-06 入口收拢）的设置与本机记忆；后端 backend/thesis/home_start.py。
 *  首页不再放开始框（12-06 用户：首页回到纯介绍），写论文只一个入口，顶上「普通版 | 高级版」。 */

export type StartMode = "steps" | "chat";

export type HomeStart = {
  /** 老字段：首页放不放开始框。12-06 起后端恒为 false，前端不再读 */
  composer?: boolean;
  /** 有没有高级版可选（跟着后台「对话整屏页」开关；代理的页面另看这家代理开没开） */
  chat: boolean;
  default_mode: StartMode;
  /** 12 个门类各几条示例题目（题目库，一天一批），当题目框的提示字 */
  examples: { field: string; titles: string[] }[];
  my_field?: string;
  copy?: "classic" | "tiers";
};

const FALLBACK: HomeStart = { chat: false, default_mode: "steps", examples: [] };

// 路径分站（/s/<编号>/）和主站同源、本机存储是同一份：按形态、按编号分开放
const CACHE_KEY = PARTNER_MODE ? `home-start-v1:${EMBED_MODE ? "embed" : SITE_SESSION_SUFFIX}` : "home-start-v1";

function cached(): HomeStart | undefined {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    const value = raw ? (JSON.parse(raw) as HomeStart) : null;
    return value && typeof value.chat === "boolean" ? value : undefined;
  } catch {
    return undefined;
  }
}

/** 写论文页的设置。上次读到的存在本机当占位（不等这一次请求再画，也不在“有没有高级版”之间闪）；读不到按只有普通版。
 *  代理的页面后端按这家代理的开关回；白标嵌入按登录的人认代理，所以带上是谁。 */
export function useHomeStart(): HomeStart {
  const { user } = useSession();
  const query = useQuery({
    queryKey: ["home-start", PARTNER_MODE ? user?.id ?? 0 : 0],
    queryFn: async () => {
      const value = await api.get<HomeStart>("/home/start");
      try {
        window.localStorage.setItem(CACHE_KEY, JSON.stringify({ ...value, my_field: "" }));
      } catch {
        /* 存不了只是下次多等一下 */
      }
      return value;
    },
    staleTime: 5 * 60 * 1000,
    placeholderData: (previous) => previous ?? cached(),
    meta: { quiet: true },
  });
  return query.data ?? FALLBACK;
}

// ── 回访者记住上次选的版本（本机） ──────────────────────────────────────────

const MODE_KEY = "start-mode-v1";

function rememberedMode(): StartMode | null {
  try {
    const value = window.localStorage.getItem(MODE_KEY);
    return value === "chat" || value === "steps" ? value : null;
  } catch {
    return null;
  }
}

export function rememberMode(mode: StartMode) {
  try {
    window.localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* 存不了下次按后台默认 */
  }
}

/** 一开始在哪一版：地址上点名的（?mode=chat；老地址 ?mode=pro 是原来的“专业版”，和高级版建出来是同一种论文）> 上次选的 > 后台默认 */
export function initialMode(setup: HomeStart, asked?: string | null): StartMode {
  if (!setup.chat) return "steps";
  if (asked === "chat" || asked === "pro") return "chat";
  if (asked === "steps" || asked === "quick") return "steps";
  return rememberedMode() ?? setup.default_mode ?? "steps";
}

// ── 进对话时自动发出的第一句与材料（建好论文 → 整屏对话页发出去，只发一次） ──────────────────

const OPENING_PREFIX = "chat-opening:";

export function saveChatOpening(projectId: string, text: string) {
  try {
    window.sessionStorage.setItem(OPENING_PREFIX + projectId, text);
  } catch {
    /* 存不了：进了对话自己再说一遍 */
  }
}

export function peekChatOpening(projectId: string): string {
  try {
    return window.sessionStorage.getItem(OPENING_PREFIX + projectId) || "";
  } catch {
    return "";
  }
}

export function clearChatOpening(projectId: string) {
  try {
    window.sessionStorage.removeItem(OPENING_PREFIX + projectId);
  } catch {
    /* 没存过 */
  }
}

// 拖进来的材料只能放在内存里（文件存不进 sessionStorage）：同一个标签页里跳到对话页时取走；刷新了就没了，对话页里再拖一次
const pendingFiles = new Map<string, File[]>();

export function saveChatFiles(projectId: string, files: File[]) {
  if (files.length) pendingFiles.set(projectId, files);
}

export function takeChatFiles(projectId: string): File[] {
  const files = pendingFiles.get(projectId) ?? [];
  // 稍后再删：开发环境的严格模式会把初始化调两次，两次都要拿到同一份
  if (files.length) window.setTimeout(() => pendingFiles.delete(projectId), 2000);
  return files;
}

/** 写的像题目（一行、不太短不太长、不是一句话的口气）：建论文时当题目 */
export function looksLikeTitle(text: string): boolean {
  const value = text.trim();
  if (value.length < 6 || value.length > 60 || /\n/.test(value)) return false;
  if (/[？?！!。，,；;]/.test(value)) return false;
  return !/^(我|帮|请|能|想|怎么|如何|有没有|可以|麻烦|老师|导师)/.test(value);
}
