import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, FileSearch, GraduationCap, Lightbulb, MessagesSquare, PanelsTopLeft, Paperclip, PenLine, Presentation, X } from "lucide-react";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { yuanLabel } from "@/features/project/quickApi";
import { looksLikeTitle, saveChatFiles, saveChatOpening } from "@/features/start/startApi";
import type { WriteForm } from "@/features/start/writeForm";
import { TopupAction } from "@/features/wallet/TopupAction";
import { useTopupPath } from "@/features/wallet/walletApi";
import { ApiError, api, userCancelled } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { Project } from "@/types";

/** 写论文页的高级版入口：**只有一个对话框**（12-06 用户：“高级版就直接全部对话框里面对话式解决了，都高级版了还要填这多东西”）。
 *  像大厂助手的首页：一句招呼 + 一个大输入框（说需求、拖材料、看价、开始）+ 几个起手句 + 一行“开通后能做什么”。
 *  学历 / 专业 / 字数 / 学校都不在这里填——进了对话助手自己问；在普通版填过的照样带过去（两版共用一份 useWriteForm）。
 *  **先看价再建论文**：开通价来自 GET /home/advanced-quote（和建好论文后 commerce/advanced_access 同一口径），按开始时再报一次，
 *  余额不够不建、避免留空论文。建好后要收钱的当场开通，带着这句话和材料进整屏对话页（第一轮自动发出去）。 */

type AdvancedQuote = { free: boolean; price_yuan: string; mode: string; percent: number; normal_yuan?: string; balance_yuan?: string; enough_balance?: boolean };

const MAX_FILES = 5;
const MAX_BYTES = 50 * 1024 * 1024;

type Icon = React.ComponentType<{ className?: string; strokeWidth?: number }>;

/** 起手句：点一下填进输入框（不直接发），客户接着改 */
const STARTERS: { icon: Icon; tone: string; label: string; text: string }[] = [
  { icon: FileSearch, tone: "text-tint-blue", label: "先看我的任务书", text: "我把任务书传上来了，先帮我看看要求，再定怎么写。" },
  { icon: Lightbulb, tone: "text-tint-yellow", label: "帮我定题目", text: "我还没定题目，帮我按专业出几个能写的题目，说说各自怎么做。" },
  { icon: PenLine, tone: "text-tint-orange", label: "改我的初稿", text: "我已经有初稿了，帮我按老师意见改。" },
  { icon: Presentation, tone: "text-tint-pink", label: "准备答辩", text: "论文写完了，帮我准备答辩稿和答辩 PPT，再陪我模拟答辩。" },
];

/** 开通后能做什么：一行图标短语 */
const POINTS: { icon: Icon; label: string }[] = [
  { icon: MessagesSquare, label: "边聊边改，这篇不限次" },
  { icon: PanelsTopLeft, label: "目录 · 文档 · 助手三栏写作" },
  { icon: GraduationCap, label: "模拟答辩" },
];

export function useAdvancedQuote(major: string) {
  return useQuery({
    queryKey: ["advanced-quote", major.trim()],
    queryFn: () => api.get<AdvancedQuote>(`/home/advanced-quote?major=${encodeURIComponent(major.trim())}`),
    staleTime: 30 * 1000,
    placeholderData: (previous) => previous,
    meta: { quiet: true },
  });
}

export function AdvancedStart({ form }: { form: WriteForm }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const topup = useTopupPath();
  const quote = useAdvancedQuote(form.major);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const q = quote.data;
  const paid = Boolean(q && !q.free);
  const short = paid && q?.enough_balance === false;
  const priceNote = q && !q.free
    ? [q.mode === "percent" && q.normal_yuan ? `普通版 ${yuanLabel(q.normal_yuan)} 的 ${q.percent}%` : "", q.balance_yuan ? `余额 ¥${q.balance_yuan}` : ""].filter(Boolean).join(" · ")
    : "";

  const add = (list: FileList | File[] | null) => {
    const next = [...files];
    for (const file of Array.from(list ?? [])) {
      if (next.length >= MAX_FILES) {
        toast.error(`一次最多传 ${MAX_FILES} 个文件`);
        break;
      }
      if (file.size > MAX_BYTES) {
        toast.error(`${file.name} 超过 50 MB`);
        continue;
      }
      if (!next.some((item) => item.name === file.name && item.size === file.size)) next.push(file);
    }
    setFiles(next);
    setProblem("");
  };

  const start = async () => {
    if (busy || !q || short) return;
    setProblem("");
    setBusy(true);
    try {
      // 按此刻再报一次价：页面上写的就是要扣的
      const fresh = await client.fetchQuery({ queryKey: ["advanced-quote", form.major.trim()], queryFn: () => api.get<AdvancedQuote>(`/home/advanced-quote?major=${encodeURIComponent(form.major.trim())}`), staleTime: 0 });
      if (!fresh.free && fresh.enough_balance === false) {
        setProblem(`余额不够，开通要 ${yuanLabel(fresh.price_yuan)}。`);
        return;
      }
      if (!fresh.free && q && !q.free && fresh.price_yuan !== q.price_yuan) {
        setProblem(`价格刚调整过，现在是 ${yuanLabel(fresh.price_yuan)}，再确认一次。`);
        return;
      }
      const title = form.title.trim();
      const extra = {
        ...(form.major.trim() ? { major: form.major.trim() } : {}),
        ...(form.school.trim() ? { school: form.school.trim() } : {}),
        degree_level: form.degree,
        word_count_range: form.range,
      };
      let project: Project;
      try {
        project = await api.post<Project>("/projects", { title: looksLikeTitle(title) ? title : "", ...extra });
      } catch (error) {
        const code = error instanceof ApiError ? (error.detail as { code?: string } | null)?.code ?? "" : "";
        if (!code.startsWith("title_")) throw error;
        project = await api.post<Project>("/projects", { title: "", ...extra });
      }
      if (!fresh.free) {
        try {
          project = { ...project, advanced: await api.post(`/projects/${project.id}/advanced/unlock`, { expected_price_yuan: fresh.price_yuan }) };
        } catch (error) {
          // 开通没成（价刚变、余额刚被别处用掉）：论文已建好，进去后页面上照样能开通
          if (!userCancelled(error)) toast.error("高级版还没开通", (error as Error).message);
        }
      }
      const words = form.chatText.trim() || (title && !looksLikeTitle(title) ? title : "");
      const opening = words || (files.length ? "这是我的材料，先看一下。" : "");
      form.clear();
      client.invalidateQueries({ queryKey: ["projects"] });
      client.invalidateQueries({ queryKey: ["wallet"] });
      client.setQueryData(["project", project.id], project);
      // 第一句话和材料一律先存（不管进整屏对话页还是步骤页里的对话，进去都接得上）
      if (opening) saveChatOpening(project.id, opening);
      saveChatFiles(project.id, files);
      navigate(project.chat_route ? `/projects/${project.id}/chat` : `/projects/${project.id}`, { replace: true });
    } catch (error) {
      if (!userCancelled(error)) setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl pt-[7vh] sm:pt-[9vh]">
      <div className="text-center">
        <span className="bubble-in mx-auto mb-4 flex size-11 items-center justify-center rounded-2xl bg-tint-indigo-soft">
          <MessagesSquare className="size-5 text-tint-indigo" strokeWidth={1.75} />
        </span>
        <h2 className="text-display-sm font-semibold tracking-tight">说说你的论文</h2>
        <p className="mt-2 text-body-sm text-muted-foreground">题目、要求、材料直接给我，其余边聊边定</p>
      </div>

      {/* 对话框：说需求 + 拖材料 + 看价 + 开始 */}
      <div
        onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); add(event.dataTransfer.files); }}
        onClick={(event) => { if (event.target === event.currentTarget) box.current?.focus(); }}
        className={cn("field-lift mt-7 rounded-panel border bg-card px-4 pb-3 pt-4 surface-shadow transition-[border-color,background-color] duration-200",
          dragging && "border-tint-indigo bg-tint-indigo-soft")}
        data-testid="advanced-drop"
      >
        {files.length > 0 && (
          <ul className="mb-3 flex flex-wrap gap-1.5">
            {files.map((file) => (
              <li key={`${file.name}-${file.size}`} className="bubble-in inline-flex max-w-full items-center gap-1 rounded-full bg-foreground/[0.06] py-1 pl-3 pr-1 text-caption">
                <Paperclip className="size-3 shrink-0 text-muted-foreground" />
                <span className="truncate" data-no-convert>{file.name}</span>
                <button type="button" aria-label={`去掉 ${file.name}`} onClick={() => setFiles(files.filter((item) => item !== file))}
                  className="press rounded-full p-0.5 text-muted-foreground hover:text-foreground">
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <label htmlFor="start-chat" className="sr-only">想写什么</label>
        <textarea
          id="start-chat"
          ref={box}
          rows={3}
          maxLength={2000}
          autoFocus
          value={form.chatText}
          placeholder="比如：护理学本科，想写老年高血压患者服药依从性，老师要求做问卷……"
          onChange={(event) => { form.setChatText(event.target.value); setProblem(""); }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void start();
            }
          }}
          className="block max-h-60 min-h-[4.5rem] w-full resize-none border-0 bg-transparent px-1 text-body-lg leading-relaxed outline-none [field-sizing:content] placeholder:text-muted-foreground/60"
        />
        <div className="mt-2 flex items-center gap-2">
          <button type="button" onClick={() => picker.current?.click()} aria-label="添加材料" title="任务书、老师意见、数据都可以"
            className="press inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-body-sm text-muted-foreground ring-1 ring-inset ring-border transition-colors hover:bg-accent hover:text-foreground">
            <Paperclip className="size-4" strokeWidth={1.75} />
            <span className="hidden sm:inline">材料</span>
          </button>
          <input ref={picker} type="file" multiple hidden onChange={(event) => { add(event.target.files); event.target.value = ""; }} />
          <div className="ml-auto flex items-center gap-3" data-testid="advanced-price">
            <span className="text-body-sm tabular-nums text-muted-foreground" title={priceNote || undefined} data-no-convert>
              {!q ? "正在算价格…" : q.free ? "现在开通不收费" : `开通这篇 ${yuanLabel(q.price_yuan)}`}
            </span>
            <Button className="press h-9 rounded-full pl-4 pr-3" loading={busy} disabled={!q || short} onClick={() => void start()} data-testid="start-submit">
              {paid ? "开通并开始" : "开始"}
              <ArrowUp className="size-4" strokeWidth={2.25} />
            </Button>
          </div>
        </div>
      </div>

      {(short || problem) && (
        <p className="view-enter mt-3 text-center text-body-sm text-destructive" role="alert">
          {problem || `余额不够，开通要 ${yuanLabel(q!.price_yuan)}`}
          {short && !problem && <TopupAction href={topup.href} label={topup.label} className="ml-2" />}
        </p>
      )}

      {/* 起手句 */}
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {STARTERS.map((item, index) => {
          const Glyph = item.icon;
          return (
            <button key={item.label} type="button"
              onClick={() => { form.setChatText(item.text); if (item.label === "先看我的任务书" && !files.length) picker.current?.click(); box.current?.focus(); }}
              className="press bubble-in inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-body-sm text-foreground/80 ring-1 ring-inset ring-border transition-colors hover:bg-accent hover:text-foreground"
              style={{ animationDelay: `${80 + index * 50}ms` }}>
              <Glyph className={cn("size-4", item.tone)} strokeWidth={1.75} />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* 开通后能做什么 */}
      <ul className="mt-10 flex flex-wrap justify-center gap-x-6 gap-y-2 text-caption text-muted-foreground" data-testid="advanced-note">
        {POINTS.map((point) => {
          const Glyph = point.icon;
          return (
            <li key={point.label} className="inline-flex items-center gap-1.5">
              <Glyph className="size-3.5 text-tint-indigo" strokeWidth={1.75} />
              {point.label}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
