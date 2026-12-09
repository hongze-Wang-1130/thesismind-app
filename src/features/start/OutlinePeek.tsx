import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, PenLine, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Collapse } from "@/components/ui/collapse";
import { LongWait } from "@/components/ui/long-wait";
import { TextButton } from "@/components/ui/text-button";
import { hasSummaries, OutlineFacts, OutlineView } from "@/features/draft/quick/OutlineView";
import { QuickMethods } from "@/features/draft/quick/QuickParts";
import { fetchOutlineProgress, fetchQuickOutline, mergeEnrichment, outlineCounts } from "@/features/project/quickApi";
import type { WriteForm } from "@/features/start/writeForm";
import { userCancelled } from "@/lib/api";
import { cn } from "@/lib/utils";

/** 第 ② 步里可展开的「先看大纲（免费）」（2026-12-06 用户：“免费看大纲这个其实也可以看看改的不要也行”）。
 *  收着时不出大纲；点开才按这一组参数免费出一份（每人每天有上限），能换一版、能把章节搬回第 ① 步改；研究方法也在这里。
 *  看过、没改参数：付款时初稿照这份大纲写（带 workflow_id）；没看或改过：初稿生成时自己规划。 */
export function OutlinePeek({ form, onEdit }: { form: WriteForm; onEdit: () => void }) {
  const { outline, setOutline, outlineFresh, signature, title } = form;
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState("");
  const [openChapters, setOpenChapters] = useState<number[]>([0]);
  const [openTouched, setOpenTouched] = useState(false);

  const make = useMutation({
    mutationFn: (regenerate: boolean) =>
      fetchQuickOutline({
        ...form.extra,
        title: title.trim(), major: form.major.trim(), school: form.school.trim(), word_count_range: form.range,
        ...(form.methodChoice ? { methods: form.methodChoice } : {}),
        ...(outline?.workflow_id ? { workflow_id: outline.workflow_id } : {}),
        ...(regenerate ? { regenerate: true } : {}),
      }),
    onMutate: () => ({ signature }),
    onSuccess: (reply, _regenerate, context) => {
      setOutline(reply);
      setOpenChapters(outlineCounts(reply).detailed ? [0] : reply.chapters.map((_, index) => index));
      setOpenTouched(false);
      form.setOutlineFor(context?.signature ?? signature);
      setProblem("");
    },
    onError: (error) => { if (!userCancelled(error)) setProblem((error as Error).message); },
    meta: { quiet: true },
  });

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !outlineFresh && !make.isPending) make.mutate(false);
  };

  // 章节先回、每节写什么在后台补：展开着时每 3 秒问一次，补上的贴进来；补完、收起、换一版、超过三分钟都停
  const pollId = open && outline?.enriching && !make.isPending ? outline.workflow_id : "";
  const progress = useQuery({
    queryKey: ["quick-outline-progress", pollId, outline?.outline_generation ?? 0],
    queryFn: () => fetchOutlineProgress(pollId),
    enabled: Boolean(pollId),
    refetchInterval: 3000,
    gcTime: 0,
    meta: { quiet: true },
  });
  useEffect(() => {
    const reply = progress.data;
    if (!reply || !pollId || !outline || outline.workflow_id !== pollId || !outline.enriching) return;
    const stored = reply.outline;
    if (stored && (stored.outline_generation ?? 0) !== (outline.outline_generation ?? 0)) return;
    const merged = mergeEnrichment(outline, stored);
    const done = !reply.outline_enriching;
    if (merged === outline && !done) return;
    if (!openTouched && !hasSummaries(outline) && hasSummaries(merged)) setOpenChapters([0]);
    setOutline(done ? { ...merged, enriching: false } : merged);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress.data]);
  useEffect(() => {
    if (!pollId) return;
    const timer = window.setTimeout(() => {
      setOutline(outline && outline.workflow_id === pollId && outline.enriching ? { ...outline, enriching: false } : outline);
    }, 3 * 60 * 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollId, outline?.outline_generation]);

  // 大纲的章名搬回第 ① 步的自定义大纲，在那里改
  const editChapters = () => {
    if (outline) {
      form.setCustomOn(true);
      form.setChapters(outline.chapters.map((chapter) => chapter.title.replace(/^第?\s*[0-9一二三四五六七八九十]+\s*[章.、]?\s*/, "")).join("\n"));
    }
    onEdit();
  };

  const counts = outline ? outlineCounts(outline) : null;
  const allOpen = Boolean(outline) && outline!.chapters.every((chapter, index) => !chapter.sections?.length || openChapters.includes(index));
  const stale = Boolean(outline && !outlineFresh && !make.isPending);

  return (
    <section className="rounded-2xl border border-border/70 bg-card" data-testid="outline-peek">
      <button type="button" onClick={toggle} aria-expanded={open}
        className="press flex w-full items-center gap-3 rounded-2xl px-5 py-4 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span className="min-w-0 flex-1">
          <span className="text-body font-medium">先看大纲</span>
          <span className="ml-2 rounded-full bg-foreground/[0.06] px-2 py-0.5 text-caption text-muted-foreground">免费</span>
        </span>
        <span className="text-caption text-muted-foreground">{outlineFresh ? "已出好" : "不看也能直接付款"}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-300", open && "rotate-180")} />
      </button>
      <Collapse open={open}>
        <div className="space-y-5 px-5 pb-5">
          {make.isPending ? (
            <LongWait active title="正在按题目排章节" detail="定研究对象和方法，再一章一章排出大纲。" art="outline" variant="bare" slowAfter={180} />
          ) : outline && !stale ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <p className="text-body-sm tabular-nums text-muted-foreground">
                  {[`${counts!.chapters} 章`, counts!.sections ? `${counts!.sections} 节` : "", counts!.subsections ? `${counts!.subsections} 小节` : ""].filter(Boolean).join(" · ")}
                </p>
                <div className="flex items-center gap-4">
                  {counts!.detailed && (
                    <TextButton tone="muted" onClick={() => { setOpenTouched(true); setOpenChapters(allOpen ? [] : outline.chapters.map((_, index) => index)); }}>
                      {allOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}
                      {allOpen ? "全部收起" : "全部展开"}
                    </TextButton>
                  )}
                  <TextButton tone="muted" onClick={editChapters}>
                    <PenLine />
                    改章节
                  </TextButton>
                  <TextButton tone="muted" onClick={() => make.mutate(true)}>
                    <RotateCcw />
                    换一版
                  </TextButton>
                </div>
              </div>
              <OutlineFacts outline={outline} title={title} />
              <OutlineView outline={outline} open={openChapters} enriching={Boolean(outline.enriching)}
                onToggle={(index) => {
                  setOpenTouched(true);
                  setOpenChapters((current) => current.includes(index) ? current.filter((item) => item !== index) : [...current, index]);
                }} />
            </>
          ) : (
            <div className="space-y-3 py-4 text-center">
              <p className={cn("text-body-sm", problem ? "text-destructive" : "text-muted-foreground")} role={problem ? "alert" : undefined}>
                {problem || (stale ? "要求改了，按新的要求再出一份。" : "大纲没出来，再试一次。")}
              </p>
              <Button variant="outline" className="rounded-full" onClick={() => make.mutate(false)}>{stale ? "重新出大纲" : "再试一次"}</Button>
            </div>
          )}
          <QuickMethods major={form.major.trim()} title={title.trim()} quote={form.data ?? null} choice={form.methodChoice}
            onChoice={form.setMethodChoice} stale={false} onRedo={() => make.mutate(false)} />
        </div>
      </Collapse>
    </section>
  );
}
