import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Check, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LongWait } from "@/components/ui/long-wait";
import { toast } from "@/components/ui/toast";
import { useProfile } from "@/features/account/accountApi";
import { uploadedDeliverable } from "@/features/project/StageUpload";
import { type TopicAdjust, TopicAdjustBar, type TopicCandidate, TopicMeta } from "@/features/tools/topicAdjust";
import { ApiError, api, userCancelled } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { Project, SettingsChange, TitleUpdate } from "@/types";

/** 论文题目：补题目、改题目（2026-10-29）。
 *
 *  用户：“还有专业版，这里不设置题目后面点进去没地方再设置题目了”。专业版可以先空着题目建论文，以前进去以后没有任何地方补，
 *  任务书点了开始才在后台报“还没有题目”。现在：
 *  - 没题目：论文页顶上一块「先定题目」（TitlePrompt），就地填、回车保存；没想好点「帮我想题目」，按这篇的专业（和框里写的方向）
 *    出 3 个候选，点一个填进框里（和一键全出第 1 步、题目生成工具是同一个出题接口）。
 *  - 有题目：点题目或「⋯ → 改题目」打开 TitleDialog。改之前先说清楚会影响什么：已做好的几环按旧题目写的不作废、不另扣钱；
 *    初稿向导还没下单的，题目跟着改，已列好的大纲、备好的文献按新题目重新来。
 *  - 保存带 expected_title（开始改时看到的题目）：别的标签页、对话里刚改过就 409，不覆盖，页面刷新成最新的再让客户决定。
 *  题目只有一个来源（论文这一列，backend/project_title.py）：初稿向导第 1 步填的也写回来。 */

const TITLE_MAX = 200;
/** 要按题目写、做完了会提示“按旧题目写的”的几环（和服务端 project_title.TITLE_STAGES + 初稿） */
const TITLE_KINDS = ["task_book", "proposal", "lit_review", "draft", "defense_speech", "ppt"];

function stageName(project: Project, kind: string): string {
  return project.stages.find((stage) => stage.kind === kind)?.name ?? kind;
}

/** 改题目之前给客户看的：哪几环已经按现在的题目做好了、初稿向导里会不会跟着改 */
function impactLines(project: Project): string[] {
  const lines: string[] = [];
  const done = project.stages.filter((stage) =>
    TITLE_KINDS.includes(stage.kind) && stage.status === "done" && !uploadedDeliverable(stage.deliverables));
  if (done.length) {
    lines.push(`已经做好的${done.map((stage) => stage.name).join("、")}是按现在的题目写的：改了不作废、不另扣钱，需要的话在那一步按新题目重新生成。`);
  }
  const draft = project.stages.find((stage) => stage.kind === "draft");
  const wizard = draft?.deliverables.find((item) => item.workflow_id && !item.job_id);
  if (wizard) lines.push("初稿向导里的题目一起改；已经列好的大纲、备好的文献会按新题目重新来。");
  return lines;
}

/** 保存以后的一句：哪几环是按旧题目写的、向导里什么要重来 */
function savedNote(project: Project, update?: TitleUpdate): string {
  if (!update) return "";
  const parts: string[] = [];
  if (update.stale_stages.length) {
    parts.push(`${update.stale_stages.map((kind) => stageName(project, kind)).join("、")}还是按旧题目写的，需要的话在那一步按新题目重新生成。`);
  }
  if (update.outline_reset || update.references_reset) parts.push("初稿向导里按旧题目列的大纲、备的文献要重新来。");
  return parts.join("");
}

/** 存题目：PATCH /projects/{id}（带 expected_title）。成功后单元、列表、初稿向导都刷新 */
function useSaveTitle(project: Project, onSaved?: () => void) {
  const client = useQueryClient();
  const [problem, setProblem] = useState("");
  const save = useMutation({
    mutationFn: (title: string) => api.patch<Project>(`/projects/${project.id}`, { title, expected_title: project.title }),
    onSuccess: (data) => {
      setProblem("");
      client.setQueryData(["project", project.id], data);
      client.invalidateQueries({ queryKey: ["projects"] });
      // 还没下单的初稿向导跟着改了题目：向导里那一份重新读
      client.invalidateQueries({ queryKey: ["workflow"] });
      toast.success(project.title ? "题目已改好" : "题目定好了", savedNote(data, data.title_update) || undefined);
      onSaved?.();
    },
    onError: (error) => {
      if (userCancelled(error)) return;
      const detail = (error instanceof ApiError ? error.detail : null) as { code?: string } | null;
      if (detail?.code === "title_changed_elsewhere") client.invalidateQueries({ queryKey: ["project", project.id] });
      setProblem((error as Error).message);
    },
    meta: { quiet: true },
  });
  return { save, problem, setProblem };
}

/** 帮我想题目：按这篇的专业 + 框里写的方向出 3 个候选（POST /tools/topics，和一键全出的「帮我出题」同一个接口、同一套次数）。 */
function TopicIdeas({
  major,
  direction,
  picked,
  onPick,
  onNeedMajor,
}: {
  major: string;
  direction: string;
  picked: string;
  onPick: (title: string) => void;
  /** 这篇还没填专业：打开“改学校 / 专业” */
  onNeedMajor?: () => void;
}) {
  const profile = useProfile();
  const [topics, setTopics] = useState<TopicCandidate[]>([]);
  const [problem, setProblem] = useState("");
  // 挑中候选以后再点「换一批」：方向仍按挑之前写的那句（不拿候选题当方向）
  const chosen = topics.some((topic) => topic.title === picked.trim());
  const [lastDirection, setLastDirection] = useState("");
  const currentDirection = chosen ? lastDirection : direction.trim();
  const suggest = useMutation({
    mutationFn: (adjust?: TopicAdjust) =>
      api.post<{ topics: TopicCandidate[] }>("/tools/topics", {
        major: major.trim(),
        interests: currentDirection,
        degree_level: profile.data?.degree_level || "本科",
        title_length: "default",
        ...(adjust && topics.length ? { adjust, previous_titles: topics.map((topic) => topic.title) } : {}),
      }),
    onMutate: () => setLastDirection(currentDirection),
    onSuccess: (reply) => {
      setTopics((reply.topics || []).slice(0, 3));
      setProblem("");
    },
    onError: (error) => { if (!userCancelled(error)) setProblem((error as Error).message); },
    meta: { quiet: true },
  });
  const ask = () => {
    if (!major.trim()) {
      setProblem("先填专业：题目按专业出。");
      onNeedMajor?.();
      return;
    }
    suggest.mutate(topics.length ? "more" : undefined);
  };
  return (
    <div className="space-y-2.5">
      <button
        type="button"
        onClick={ask}
        disabled={suggest.isPending}
        className="press inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-body-sm text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground disabled:opacity-60"
        title="按专业（和框里写的方向）出 3 个候选题目"
        data-testid="title-suggest"
      >
        <Sparkles className={cn("size-4", suggest.isPending && "animate-pulse")} strokeWidth={1.75} />
        <span>{topics.length ? "换一批" : "帮我想题目"}</span>
      </button>
      <LongWait active={suggest.isPending} art="topic" title="正在出题" detail="按专业和框里写的方向想 3 个候选题目，再核对字数和难度。" />
      {topics.length > 0 && !suggest.isPending && (
        <ul className="grid gap-1.5" aria-label="候选题目">
          {topics.map((topic, index) => {
            const on = topic.title === picked.trim();
            return (
              <li key={topic.title} className="bubble-in" style={{ animationDelay: `${index * 70}ms` }}>
                <button
                  type="button"
                  onClick={() => onPick(topic.title)}
                  aria-pressed={on}
                  className={cn(
                    "press flex w-full items-start gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors",
                    on ? "bg-[oklch(0_0_0/0.06)] dark:bg-[oklch(1_0_0/0.10)]" : "hover:bg-[oklch(0_0_0/0.03)] dark:hover:bg-[oklch(1_0_0/0.05)]",
                  )}
                >
                  <span className={cn("mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors", on ? "border-foreground bg-foreground text-background" : "border-border")}>
                    {on && <Check className="check-pop size-3" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-body-lg leading-6">{topic.title}</span>
                    <TopicMeta topic={topic} compact />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {topics.length > 0 && !suggest.isPending && (
        <TopicAdjustBar hasDirection={Boolean(currentDirection)} pending={suggest.isPending} skip={["more"]} onAdjust={(adjust) => suggest.mutate(adjust)} />
      )}
      {problem && <p className="text-body-sm text-destructive" role="alert">{problem}</p>}
    </div>
  );
}

/** 题目输入框：和专业版入口、一键全出第 1 步同一个样子（大输入框 + 淡影），右下角字数 */
function TitleInput({
  id,
  value,
  onChange,
  onSubmit,
  inputRef,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  inputRef?: React.Ref<HTMLInputElement>;
  placeholder?: string;
}) {
  const length = value.trim().length;
  return (
    <div className="space-y-1">
      <div className="field-lift rounded-2xl border bg-card p-1.5 transition-shadow duration-300">
        <Input
          id={id}
          ref={inputRef}
          value={value}
          maxLength={TITLE_MAX + 20}
          placeholder={placeholder ?? "输入论文题目，或者写个方向再点「帮我想题目」"}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") onSubmit(); }}
          className="h-11 border-0 bg-transparent px-3.5 text-lead shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
      </div>
      {length > TITLE_MAX * 0.8 && (
        <p className={cn("px-1 text-right text-caption tabular-nums", length > TITLE_MAX ? "text-destructive" : "text-muted-foreground")}>
          {`${length} / ${TITLE_MAX}`}
        </p>
      )}
    </div>
  );
}

/** 没题目时论文页顶上的「先定题目」：就地填、回车保存；「帮我想题目」出候选。focusSignal 每变一次就滚过来、把光标放进框里
 *  （步骤卡片上“先定题目”的去处） */
export function TitlePrompt({
  project,
  focusSignal,
  onNeedMajor,
}: {
  project: Project;
  focusSignal: number;
  onNeedMajor?: () => void;
}) {
  const [value, setValue] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const { save, problem, setProblem } = useSaveTitle(project);
  useEffect(() => {
    if (!focusSignal) return;
    box.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    input.current?.focus({ preventScroll: true });
  }, [focusSignal]);
  const submit = () => {
    if (!value.trim()) {
      setProblem("先写下题目，或者点「帮我想题目」从候选里挑一个。");
      input.current?.focus();
      return;
    }
    save.mutate(value.trim());
  };
  return (
    <div ref={box} className="view-enter scroll-mt-24 space-y-3 rounded-2xl bg-muted/50 p-4 sm:p-5" data-testid="title-ask">
      <div className="space-y-0.5">
        <Label htmlFor="title-ask-input" className="text-body-lg font-medium">先定题目</Label>
        <p className="text-body-sm leading-5 text-muted-foreground">任务书、开题报告、文献综述和答辩都按题目写，定了才能开始这几步；以后随时能改。</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <TitleInput id="title-ask-input" value={value} onChange={(next) => { setValue(next); setProblem(""); }} onSubmit={submit} inputRef={input} />
        </div>
        <Button className="press h-12 rounded-2xl px-6 sm:mt-0" loading={save.isPending} onClick={submit} data-testid="title-save">
          保存题目
        </Button>
      </div>
      {problem && <p className="text-body-sm text-destructive" role="alert">{problem}</p>}
      <TopicIdeas major={project.major} direction={value} picked={value} onPick={(title) => { setValue(title); setProblem(""); }} onNeedMajor={onNeedMajor} />
    </div>
  );
}

/** 改题目（已有题目）：输入框 + 帮我想题目 + 改了会影响什么 */
export function TitleDialog({
  project,
  open,
  onOpenChange,
  onNeedMajor,
}: {
  project: Project;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNeedMajor?: () => void;
}) {
  const [value, setValue] = useState(project.title);
  const { save, problem, setProblem } = useSaveTitle(project, () => onOpenChange(false));
  // 每次打开都从现在的题目开始（别的标签页改过、刚 409 刷新过的，这里跟着是最新的）
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (open && openedFor !== project.title) {
    setOpenedFor(project.title);
    setValue(project.title);
    setProblem("");
  }
  if (!open && openedFor !== null) setOpenedFor(null);
  const lines = impactLines(project);
  const unchanged = value.trim() === project.title.trim();
  const submit = () => {
    if (!value.trim()) {
      setProblem("题目不能是空的");
      return;
    }
    if (unchanged) {
      onOpenChange(false);
      return;
    }
    save.mutate(value.trim());
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="论文题目" description="这篇论文里的每一样都按这个题目写">
      <div className="space-y-4">
        <TitleInput id="title-dialog-input" value={value} onChange={(next) => { setValue(next); setProblem(""); }} onSubmit={submit} placeholder="输入论文题目" />
        <TopicIdeas
          major={project.major}
          direction={unchanged ? "" : value}
          picked={value}
          onPick={(title) => { setValue(title); setProblem(""); }}
          onNeedMajor={onNeedMajor ? () => { onOpenChange(false); onNeedMajor(); } : undefined}
        />
        {!unchanged && lines.length > 0 && (
          <div className="space-y-1 rounded-xl bg-secondary/60 px-4 py-3 text-body-sm leading-6 text-muted-foreground" data-testid="title-impact">
            {lines.map((line) => <p key={line}>{line}</p>)}
          </div>
        )}
        {problem && <p className="text-body-sm text-destructive" role="alert">{problem}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>取消</Button>
          <Button loading={save.isPending} disabled={unchanged} onClick={submit}>保存</Button>
        </div>
      </div>
    </Dialog>
  );
}

/** 这一环现在用的那一份是按旧题目写的：一句话 + 去处（短文档按新题目重新生成，初稿去修改里提一条） */
/** 专业 / 学校 / 格式模板改过了：这一份是按旧的做的（和题目同一种黄条，只提示；2026-10-29 体检 A8）。
 *  格式模板只管全文：之后按意见改出的修改稿会按现在的模板统一排版，所以初稿那条换模板的提示说的是“下一版修改稿”。 */
export function SettingsChangedNotice({
  changes,
  stageName,
  action,
}: {
  changes: SettingsChange[];
  stageName: string;
  action?: React.ReactNode;
}) {
  const parts = changes.map((change) => `${change.label}由${change.was}改成了${change.now}`);
  const templateOnly = changes.every((change) => change.field === "format_preset_id");
  const tail = templateOnly
    ? "已经交付的这一版不动；按意见改出的下一版会按现在的格式模板统一排版。"
    : `这一份${stageName}是按原来的做的，需要的话按现在的重新做。`;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-warning/10 px-4 py-3 text-body-sm leading-6" data-testid="settings-changed">
      <span className="min-w-0 flex-1">{`${parts.join("，")}：${tail}`}</span>
      {action}
    </div>
  );
}

export function TitleChangedNotice({
  was,
  now,
  action,
}: {
  was: string;
  now: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-warning/10 px-4 py-3 text-body-sm leading-6" data-testid="title-changed">
      <span className="min-w-0 flex-1">{`题目改过了：这一份是按旧题目《${was}》写的，现在的题目是《${now}》。`}</span>
      {action}
    </div>
  );
}

