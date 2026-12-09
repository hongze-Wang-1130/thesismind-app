import { useMutation } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";

import { LongWait } from "@/components/ui/long-wait";
import type { Topic } from "@/features/draft/quick/quickShared";
import { type TopicAdjust, TopicAdjustBar, TopicMeta } from "@/features/tools/topicAdjust";
import { api, userCancelled } from "@/lib/api";
import { cn } from "@/lib/utils";

/** 「帮我出题」：按专业（和框里写的方向）出 3 个候选题目，点一个填进题目框。一键全出第 1 步与开始框（新建论文第 0 步）共用。 */
export function useTopicSuggest({ major, title, degree, onProblem }: {
  major: string;
  title: string;
  degree?: string;
  onProblem: (message: string) => void;
}) {
  const [topics, setTopics] = useState<Topic[]>([]);
  // 题目框里写的是方向还是已经挑中的候选题：挑中候选以后再点「换一批」，方向仍按挑之前写的那句（不拿候选题当方向）
  const picked = topics.some((topic) => topic.title === title.trim());
  const [topicDirection, setTopicDirection] = useState("");
  const currentDirection = picked ? topicDirection : title.trim();
  const suggest = useMutation({
    mutationFn: (adjust?: TopicAdjust) =>
      api.post<{ topics: Topic[] }>("/tools/topics", {
        major: major.trim(),
        interests: currentDirection,
        degree_level: degree || "本科",
        title_length: "default",
        ...(adjust && topics.length ? { adjust, previous_titles: topics.map((topic) => topic.title) } : {}),
      }),
    onMutate: () => setTopicDirection(currentDirection),
    onSuccess: (reply) => {
      setTopics((reply.topics || []).slice(0, 3));
      onProblem("");
    },
    onError: (error) => { if (!userCancelled(error)) onProblem((error as Error).message); },
    meta: { quiet: true },
  });
  return { topics, suggest, currentDirection };
}

/** 候选题目清单 + 调整（换方向、简单点……）；出题时是一张等待卡 */
export function TopicCandidates({ state, title, onPick }: {
  state: ReturnType<typeof useTopicSuggest>;
  title: string;
  onPick: (title: string) => void;
}) {
  const { topics, suggest, currentDirection } = state;
  return (
    <>
      {/* 出题是一个请求等到底：等待卡说清在做什么，不编进度 */}
      <LongWait active={suggest.isPending} art="topic" title="正在出题" detail="按专业和框里写的方向想 3 个候选题目，再核对字数和难度。" />
      {topics.length > 0 && !suggest.isPending && (
        <ul className="grid gap-1.5" aria-label="候选题目">
          {topics.map((topic, index) => {
            const on = topic.title === title.trim();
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
    </>
  );
}
