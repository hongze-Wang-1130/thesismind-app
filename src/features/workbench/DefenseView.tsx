import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Download, GraduationCap, MapPin, RotateCw } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/infotip";
import { Textarea } from "@/components/ui/textarea";
import { Thinking } from "@/components/ui/thinking";
import { toast } from "@/components/ui/toast";
import { useDownload } from "@/components/ui/use-download";
import { type DefenseAnswer, type DefenseQuestion, type DefenseSession, errorText, wbPath } from "@/features/workbench/workbenchApi";
import { api } from "@/lib/api";
import { downloadFigure } from "@/lib/download";
import { cn } from "@/lib/utils";
import type { Project } from "@/types";

/** 模拟答辩（工作台中间这一栏换成它，第 3 期）：按这篇论文出 8–10 个老师可能问的问题（分章节、难度），一题一题答，
 *  每题给点评和参考答法（只依据论文已有内容，论文没写的如实说明）；能导出问答清单（Word）。 */

const LEVEL_TONE: Record<string, string> = { 基础: "bg-muted text-muted-foreground", 进阶: "bg-foreground/10 text-foreground", 追问: "bg-foreground text-background" };
const VERDICT_TONE: Record<string, string> = { 好: "text-success", 还可以: "text-foreground", 要加强: "text-warning" };

export function DefenseView({ project, onClose, onLocate }: { project: Project; onClose: () => void; onLocate: (block: string) => void }) {
  const client = useQueryClient();
  const key = ["workbench-defense", project.id];
  const latest = useQuery({ queryKey: key, queryFn: () => api.get<{ session: DefenseSession | null }>(wbPath(project.id, "/defense")), meta: { quiet: true } });
  const start = useMutation({
    mutationFn: () => api.post<{ session: DefenseSession }>(wbPath(project.id, "/defense"), { count: 8 }),
    onSuccess: (data) => client.setQueryData(key, data),
    onError: (error) => toast.error("没出好题", errorText(error)),
    meta: { quiet: true },
  });
  const downloads = useDownload();
  const session = latest.data?.session ?? null;
  const [index, setIndex] = useState(0);
  const answered = session ? Object.keys(session.answers || {}).length : 0;

  return (
    <div className="flex h-full min-h-0 flex-col view-enter" data-testid="defense-view">
      <div className="flex shrink-0 items-center gap-2 border-b border-border/60 px-3 py-2 sm:px-4">
        <button type="button" onClick={onClose} className="press -ml-1 flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="回到文档" title="回到文档">
          <ChevronLeft className="size-4" />
        </button>
        <GraduationCap className="size-4" />
        <p className="text-body font-semibold">模拟答辩</p>
        <InfoTip text="题目和参考答法都只依据你论文里已有的内容；论文没写到的，参考答法会提醒你如实说明。" />
        <span className="flex-1" />
        {session && (
          <>
            <span className="text-caption text-muted-foreground max-sm:hidden">已答 {answered}/{session.questions.length}</span>
            <Button size="sm" variant="ghost" className="press" loading={start.isPending} onClick={() => start.mutate()}><RotateCw />换一套</Button>
            <Button size="sm" variant="outline" className="press" disabled={downloads.busy("defense")} data-testid="defense-export"
                    onClick={() => void downloads.run("defense", () => downloadFigure(wbPath(project.id, `/defense/${session.id}/export`), "模拟答辩问答清单.docx"))}>
              <Download />导出
            </Button>
          </>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto bg-muted/30 px-3 py-6 sm:px-8 sm:py-10">
        {latest.isLoading ? (
          <Thinking size="sm" label="正在打开" />
        ) : !session ? (
          <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-panel bg-card px-8 py-12 text-center shadow-card">
            <span className="flex size-12 items-center justify-center rounded-full bg-foreground text-background"><GraduationCap className="size-5" /></span>
            <p className="text-title font-semibold">像答辩现场一样练一遍</p>
            <p className="text-body-sm leading-6 text-muted-foreground">按你的论文出 8 个老师可能问的问题，答完每题都有点评和参考答法。</p>
            <Button className="press mt-2" loading={start.isPending} onClick={() => start.mutate()} data-testid="defense-start">开始模拟答辩</Button>
          </div>
        ) : (
          <div className="mx-auto grid max-w-[60rem] gap-4 lg:grid-cols-[15rem_1fr]">
            <ol className="flex gap-1.5 overflow-x-auto lg:flex-col lg:overflow-visible" data-testid="defense-list">
              {session.questions.map((question, n) => (
                <li key={question.id} className="shrink-0">
                  <button type="button" onClick={() => setIndex(n)}
                          className={cn("press flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-caption transition-colors",
                                        n === index ? "bg-card shadow-xs" : "hover:bg-card/60")}>
                    <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full text-2xs font-semibold",
                                        session.answers[question.id] ? "bg-success text-background" : "bg-muted text-muted-foreground")}>{n + 1}</span>
                    <span className="min-w-0 flex-1 truncate max-lg:hidden">{question.question}</span>
                  </button>
                </li>
              ))}
            </ol>
            <QuestionCard key={session.questions[index]?.id} project={project} session={session} question={session.questions[index]} n={index}
                          onNext={index < session.questions.length - 1 ? () => setIndex(index + 1) : undefined} onLocate={onLocate} />
          </div>
        )}
      </div>
    </div>
  );
}

function QuestionCard({ project, session, question, n, onNext, onLocate }: {
  project: Project; session: DefenseSession; question: DefenseQuestion; n: number; onNext?: () => void; onLocate: (block: string) => void;
}) {
  const client = useQueryClient();
  const saved = session.answers[question.id];
  const [text, setText] = useState(saved?.answer ?? "");
  const answer = useMutation({
    mutationFn: () => api.post<DefenseAnswer>(wbPath(project.id, `/defense/${session.id}/answer`), { question: question.id, answer: text.trim() }),
    onSuccess: (result) => client.setQueryData<{ session: DefenseSession | null }>(["workbench-defense", project.id], (current) =>
      current?.session ? { session: { ...current.session, answers: { ...current.session.answers, [question.id]: result } } } : current),
    onError: (error) => toast.error("没点评成", errorText(error)),
    meta: { quiet: true },
  });
  const result = answer.data ?? saved;
  return (
    <section className="rounded-panel bg-card p-6 shadow-card sm:p-8 view-enter" data-testid="defense-question">
      <div className="flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
        <span>第 {n + 1} 题</span>
        <span className={cn("rounded-full px-2 py-0.5 text-2xs font-medium", LEVEL_TONE[question.level])}>{question.level}</span>
        {question.chapter && <span className="truncate">{question.chapter}</span>}
        {question.block && (
          <button type="button" onClick={() => onLocate(question.block)} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 hover:bg-muted hover:text-foreground">
            <MapPin className="size-3" />看原文
          </button>
        )}
      </div>
      <h3 className="mt-3 text-heading font-semibold leading-snug tracking-tight">{question.question}</h3>
      {question.why && <p className="mt-2 text-body-sm text-muted-foreground">{question.why}</p>}
      <Textarea value={text} onChange={(event) => setText(event.target.value)} rows={5} maxLength={2000} className="mt-5 text-body"
                placeholder="像在答辩现场一样，用自己的话回答" data-testid="defense-answer" />
      <div className="mt-3 flex items-center gap-2">
        <Button className="press" disabled={text.trim().length < 2} loading={answer.isPending} onClick={() => answer.mutate()} data-testid="defense-submit">
          {result ? "重新点评" : "看点评"}
        </Button>
        {onNext && <Button variant="ghost" className="press" onClick={onNext}>下一题</Button>}
      </div>
      {result && (
        <div className="mt-6 space-y-4 border-t border-dashed border-border/70 pt-5 [animation:wb-card-in_260ms_var(--ease-apple)_both]" data-testid="defense-feedback">
          <p className="text-body-sm"><span className={cn("font-semibold", VERDICT_TONE[result.verdict])}>{result.verdict}</span>
            <span className="text-muted-foreground"> · </span>{result.comment}</p>
          <div className="rounded-2xl bg-muted/60 p-4">
            <p className="text-caption font-medium text-muted-foreground">参考答法</p>
            <p className="mt-1.5 whitespace-pre-wrap text-body leading-7">{result.reference}</p>
          </div>
        </div>
      )}
    </section>
  );
}
