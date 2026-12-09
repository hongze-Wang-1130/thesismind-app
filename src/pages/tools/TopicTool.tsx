import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Copy, Lightbulb } from "lucide-react";

import { api } from "@/lib/api";
import { useFieldExample } from "@/lib/examples";
import { Button } from "@/components/ui/button";
import { PayTag } from "@/features/billing/PayTag";
import { Card, CardContent } from "@/components/ui/card";
import { ToolHeaderActions } from "@/features/tools/ToolChrome";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitRow } from "@/components/ui/submit-row";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { TextButton } from "@/components/ui/text-button";
import { LongWait } from "@/components/ui/long-wait";
import { GeneratedLabel } from "@/components/GeneratedLabel";
import { InfoTip } from "@/components/ui/infotip";
import { copyText } from "@/features/tools/clipboard";
import {
  countTitleChars,
  LENGTH_OPTIONS,
  LENGTH_RULE_TIP,
  lengthChoiceOf,
  lengthProblem,
  lengthRequest,
  type LengthPreset,
} from "@/features/tools/titleLength";
import { HistoryButton, type HistoryEntry, ToolHistorySheet, useRefreshHistory } from "@/features/tools/ToolHistory";
import { type TopicAdjust, TopicAdjustBar, type TopicCandidate, TopicMeta } from "@/features/tools/topicAdjust";
import { useCreateUnit } from "@/features/tools/useCreateUnit";
import { Segmented } from "@/features/tools/ToolSegmented";

/** char_count 是服务端按"汉字 1、英文单词 / 一串数字 1、标点不算"数好的字数（backend/title_length.py）；
 *  domain / why / difficulty：领域、为什么值得写、难度（2026-10-12 起） */
type Topic = TopicCandidate;
type TitleLengthInfo = { min: number; max: number; preset: string; label: string };
type TopicsReply = { topics: Topic[]; title_length?: TitleLengthInfo };
/** 历史记录里存的这次条件（"用这次的条件再生成"按它回填）与结果 */
type TopicInput = {
  major?: string;
  interests?: string;
  degree_level?: string;
  title_length?: string;
  title_min_chars?: number;
  title_max_chars?: number;
};
type TopicOutput = { topics?: Topic[]; title_length?: TitleLengthInfo };

const TOPIC_COUNT = 6;

// 题目生成服务端就是这几步（standalone_tools.suggest_topics）：先发散研究方向 → 挑差得开、这个层次做得下来的写成题目
// → 按字数、层次筛，去掉和你看过的太像的 → 不够才补题
// 题目、大纲是一个请求等到底，服务端不回中间进度：等待卡只说这一趟要做的事 + 已用几秒 + 一般要多久（2026-10-13）。
// 以前按经过的秒数换“正在发散方向…”“正在补题…”、进度条按时间涨到 90%，都是编的。
// 大纲工具先定研究设定 / 系统规格，再出三级大纲（standalone_tools.outline_for）
const TOPIC_WAIT = "按专业和方向出题，再核对字数。";

const LEVELS = ["本科", "硕士", "专科"];

/** 题目后面的字数。服务端回包里有 char_count 就用它；后端还没发版的那几分钟里没有，就按同一个数法自己数 */
function CharCount({ topic }: { topic: Topic }) {
  return (
    <span className="shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">
      {`${topic.char_count ?? countTitleChars(topic.title)} 字`}
    </span>
  );
}

/** 历史记录里的一次题目生成：当时的条件、出的题目（各带字数、能单独复制）、复制全部、用这次的条件再生成 */
function TopicHistoryEntry({ entry, onReuse }: {
  entry: HistoryEntry<TopicInput, TopicOutput>;
  onReuse: (input: TopicInput) => void;
}) {
  const topics = entry.output?.topics ?? [];
  return (
    <div className="mt-1.5 space-y-2">
      <p className="text-sm font-medium">{entry.summary || "题目生成"}</p>
      {entry.input?.interests && (
        <p className="line-clamp-2 text-xs text-muted-foreground">{`方向：${entry.input.interests}`}</p>
      )}
      <ol className="space-y-1.5">
        {topics.map((topic) => (
          <li key={topic.title} className="flex items-start gap-2 text-sm">
            <span className="min-w-0 flex-1">{topic.title}</span>
            <CharCount topic={topic} />
            <button
              type="button"
              aria-label="复制这个题目"
              title="复制这个题目"
              onClick={() => copyText(topic.title, "已复制这个题目")}
              className="-my-1 shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <Copy className="size-3.5" />
            </button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
        {topics.length > 0 && (
          <TextButton onClick={() => copyText(topics.map((topic) => topic.title).join("\n"), "已复制全部题目")}>
            复制全部
          </TextButton>
        )}
        <TextButton tone="default" onClick={() => onReuse(entry.input ?? {})}>
          用这次的条件再生成
        </TextButton>
      </div>
    </div>
  );
}

/** 题目生成：流水线里任务书那一步"题目没定就先给候选"的节点，单独开出来。 */
export function TopicTool() {
  // 占位字里的例子按学科门类轮换（lib/examples.ts），不再只举计算机 / 会计
  const example = useFieldExample();
  const [major, setMajor] = useState("");
  const [interests, setInterests] = useState("");
  const [level, setLevel] = useState(LEVELS[0]);
  // 题目字数（用户 2026-10-03："有的太长了，有的太短了，能不能自己限定字数"）：默认 12–25 字，可选短 / 中 / 长或自定义
  const [lengthPreset, setLengthPreset] = useState<LengthPreset>("default");
  const [customMin, setCustomMin] = useState("15");
  const [customMax, setCustomMax] = useState("20");
  const [historyOpen, setHistoryOpen] = useState(false);
  const refreshHistory = useRefreshHistory("topic-generator");
  const lengthError = lengthPreset === "custom" ? lengthProblem(customMin, customMax) : "";

  // adjust：出了一批以后的一句话调整（换一批 / 换个方向 / 简单一点 / 新一点 / 围绕我写的方向），带上这一批让服务端避开
  const run = useMutation({
    mutationFn: (change?: { adjust: TopicAdjust; previous: string[] }) =>
      api.post<TopicsReply>("/tools/topics", {
        major,
        interests,
        degree_level: level,
        ...lengthRequest(lengthPreset, customMin, customMax),
        ...(change ? { adjust: change.adjust, previous_titles: change.previous } : {}),
      }),
    // 这次生成已经记进历史记录：抽屉开着就立刻看到
    onSuccess: () => refreshHistory(),
  });
  const topics = run.data?.topics ?? [];
  const range = run.data?.title_length;
  const createUnit = useCreateUnit();

  function reuse(input: TopicInput) {
    setMajor(input.major ?? "");
    setInterests(input.interests ?? "");
    setLevel(LEVELS.includes(input.degree_level ?? "") ? (input.degree_level as string) : LEVELS[0]);
    const choice = lengthChoiceOf(input);
    setLengthPreset(choice.preset);
    setCustomMin(String(choice.min));
    setCustomMax(String(choice.max));
    setHistoryOpen(false);
    toast.success("已填好这次的条件", "点「生成候选题目」再出一批。");
  }

  return (
    <Card className="gap-4">
      {/* 卡片里不再写“题目生成”（页面标题就是它）；历史记录挪到页面标题那一行右边 */}
      <ToolHeaderActions>
        <HistoryButton onClick={() => setHistoryOpen(true)} />
      </ToolHeaderActions>
      <ToolHistorySheet<TopicInput, TopicOutput>
        tool="topic-generator"
        title="题目生成 · 历史记录"
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        renderEntry={(entry) => <TopicHistoryEntry entry={entry} onReuse={reuse} />}
      />
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="topic-major">专业</Label>
            <Input
              id="topic-major"
              value={major}
              placeholder={`例如：${example.major}`}
              onChange={(event) => setMajor(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label>学历层次</Label>
            {/* 和答辩稿、论文生成页的“学历”一样用分段选择（以前是一排描边按钮） */}
            <Segmented value={level} options={LEVELS.map((item) => ({ value: item, label: item }))} onChange={setLevel} ariaLabel="学历层次" />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="topic-interests">研究方向或兴趣</Label>
          <Textarea
            id="topic-interests"
            rows={3}
            value={interests}
            placeholder={`例如：${example.direction}`}
            onChange={(event) => setInterests(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <Label>题目字数</Label>
            <InfoTip text={LENGTH_RULE_TIP} />
          </div>
          <Segmented value={lengthPreset} options={LENGTH_OPTIONS} onChange={setLengthPreset} ariaLabel="题目字数" />
          {lengthPreset === "custom" && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Input
                aria-label="最少字数"
                className="w-20"
                inputMode="numeric"
                value={customMin}
                onChange={(event) => setCustomMin(event.target.value.replace(/[^\d]/g, ""))}
              />
              <span aria-hidden>–</span>
              <Input
                aria-label="最多字数"
                className="w-20"
                inputMode="numeric"
                value={customMax}
                onChange={(event) => setCustomMax(event.target.value.replace(/[^\d]/g, ""))}
              />
              <span className="text-muted-foreground">字（可填 6–40 字）</span>
            </div>
          )}
          {lengthError && <p className="text-xs text-destructive">{lengthError}</p>}
        </div>
        {run.isError && <p className="text-sm text-destructive">{(run.error as Error).message}</p>}
        {/* 专业、研究方向任填一项就能出题：以前按钮只是变灰，不说差什么（11-08 走查） */}
        <SubmitRow hint={!major.trim() && !interests.trim() ? "专业、研究方向填一项就能出题" : undefined}>
          <Button
            loading={run.isPending}
            disabled={(!major.trim() && !interests.trim()) || Boolean(lengthError)}
            onClick={() => run.mutate(undefined)}
          >
            生成候选题目
            <PayTag product="topic-generator" />
          </Button>
        </SubmitRow>
        <LongWait active={run.isPending} art="topic" title="正在出题" detail={TOPIC_WAIT} />
        {run.isSuccess && topics.length === 0 && (
          <EmptyState icon={Lightbulb} size="sm" title="这次没有出到合适的题目">换个方向再试。</EmptyState>
        )}
        {topics.length > 0 && (
          <div className="space-y-3">
            {topics.length < TOPIC_COUNT && range && (
              <p className="text-sm text-muted-foreground">
                {`符合 ${range.min}–${range.max} 字的题目这次只有 ${topics.length} 个，可以放宽字数范围再生成一次。`}
              </p>
            )}
            {/* 候选题目是一组列表（浅底圆角、行间细线），不再一个题目一个描边框；“用这个题目新建论文”是行尾的文字动作，
                三行三个描边按钮抢眼（2026-10-14）。底下那句“点题目右边的按钮……”去掉：按钮上的字已经说了 */}
            <ol className="divide-y divide-border/60 overflow-hidden rounded-xl bg-muted/40">
              {topics.map((topic) => (
                <li key={topic.title} className="px-4 py-3.5">
                  {/* 题目占满整行（10-16 用户：右边的“用这个题目新建论文”把题目挤到第二行很难看）；字数放进标签行，
                      动作单独一行放在右下 */}
                  <p className="text-body-lg font-medium leading-6">{topic.title}</p>
                  <TopicMeta topic={topic} extraTags={[`${topic.char_count ?? countTitleChars(topic.title)} 字`]} />
                  <div className="mt-1.5 flex justify-end">
                    <TextButton
                      tone="default"
                      loading={createUnit.isPending && createUnit.variables?.title === topic.title}
                      disabled={createUnit.isPending}
                      onClick={() => createUnit.mutate({ title: topic.title, major })}
                    >
                      用这个题目新建论文
                      <span aria-hidden>›</span>
                    </TextButton>
                  </div>
                </li>
              ))}
            </ol>
            <TopicAdjustBar
              hasDirection={Boolean(interests.trim())}
              pending={run.isPending}
              onAdjust={(adjust) => run.mutate({ adjust, previous: topics.map((topic) => topic.title) })}
            />
            <div className="flex justify-end">
              <GeneratedLabel />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
