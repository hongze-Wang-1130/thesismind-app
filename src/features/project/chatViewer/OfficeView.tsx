import { useEffect, useRef, useState } from "react";
import { Save } from "lucide-react";

import { api } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { type Described, Loading, messageOf } from "@/features/project/chatViewer/shared";

/** Word / Excel / PPT：在线文档编辑器（改了存成新版本）。没开或没打开时交给 fallback（读出来的文字 / 表格预览）。 */
type OfficeSession = { documentServerUrl: string; config: Record<string, unknown> & { events?: Record<string, unknown> }; key: string; version: number };
type DocEditor = { destroyEditor?: () => void };
type DocsWindow = Window & { DocsAPI?: { DocEditor: new (id: string, config: unknown) => DocEditor } };

const scriptLoads = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  const known = scriptLoads.get(src);
  if (known) return known;
  const pending = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptLoads.delete(src);
      reject(new Error("在线编辑器没加载上"));
    };
    document.head.appendChild(script);
  });
  scriptLoads.set(src, pending);
  return pending;
}

let officeMounts = 0;

export function OfficeView({ data, base, onSaved, fallback }: {
  data: Described; base: string; onSaved: (version: number, stay?: boolean) => void;
  /** 在线编辑没开 / 没打开这个文件时改看什么（读出来的文字、表格前若干行，带下载） */
  fallback: (lead: string) => React.ReactNode;
}) {
  const { dark } = useTheme();
  const [mountId] = useState(() => `chat-office-${(officeMounts += 1)}`);
  const [state, setState] = useState<{ phase: "loading" | "ready" | "failed"; message: string }>({ phase: "loading", message: "" });
  const [saving, setSaving] = useState(false);
  const sessionRef = useRef<OfficeSession | null>(null);
  const available = data.office?.available !== false;

  useEffect(() => {
    if (!available) return;
    let alive = true;
    let editor: DocEditor | null = null;
    (async () => {
      try {
        const session = await api.post<OfficeSession>(`${base}/office-session`, { v: data.version, dark });
        if (!alive) return;
        sessionRef.current = session;
        await loadScript(`${session.documentServerUrl}/web-apps/apps/api/documents/api.js`);
        const docs = (window as DocsWindow).DocsAPI;
        if (!alive) return;
        if (!docs) throw new Error("在线编辑器没加载上");
        // 签过名的配置一个字不改，只挂事件
        const config = {
          ...session.config,
          width: "100%",
          height: "100%",
          events: {
            onDocumentReady: () => alive && setState({ phase: "ready", message: "" }),
            onError: () => alive && setState((current) => (current.phase === "ready" ? current : { phase: "failed", message: "在线编辑器没打开这个文件" })),
          },
        };
        editor = new docs.DocEditor(mountId, config);
        window.setTimeout(() => alive && setState((current) => (current.phase === "loading" ? { phase: "failed", message: "打开超时了" } : current)), 45000);
      } catch (error) {
        if (alive) setState({ phase: "failed", message: messageOf(error, "在线编辑暂时用不了") });
      }
    })();
    return () => {
      alive = false;
      try {
        editor?.destroyEditor?.();
      } catch {
        /* 已经关了 */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 一个版本开一次编辑器；换深浅色不重开
  }, [available, base, data.version, mountId]);

  const save = async () => {
    const session = sessionRef.current;
    if (!session || saving) return;
    setSaving(true);
    try {
      const reply = await api.post<{ saved?: boolean; unchanged?: boolean; pending?: boolean; version?: number }>(`${base}/office-save`, { key: session.key });
      if (reply.unchanged) toast.success("没有改动", "内容和上一次保存的一样。");
      else if (reply.saved && reply.version) onSaved(reply.version, true);
      else toast.success("正在保存", "存好以后对话里会出现新版本。");
    } catch (error) {
      toast.error("没存上", messageOf(error, "稍后再试"));
    } finally {
      setSaving(false);
    }
  };

  if (!available) return <>{fallback("在线编辑暂时用不了，这里先看内容")}</>;
  if (state.phase === "failed") return <>{fallback(`${state.message || "在线编辑没打开"}，这里先看内容`)}</>;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-1.5 text-caption text-muted-foreground">
        <span className="min-w-0 truncate">在线编辑：改动会自动保存，关掉面板后存成新版本；也可以点“保存”立刻存一版</span>
        <Button size="sm" variant="outline" onClick={save} loading={saving} disabled={state.phase !== "ready"}>
          <Save />
          保存
        </Button>
      </div>
      <div className="relative min-h-0 flex-1 bg-white">
        <div id={mountId} className="absolute inset-0" />
        {state.phase === "loading" && <div className="absolute inset-0 bg-background"><Loading label="正在打开在线编辑" /></div>}
      </div>
    </div>
  );
}
