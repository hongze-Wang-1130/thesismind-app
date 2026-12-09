import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { api } from "@/lib/api";
import { useFieldExample } from "@/lib/examples";
import { Button } from "@/components/ui/button";
import { PayTag } from "@/features/billing/PayTag";
import { Card, CardContent } from "@/components/ui/card";
import { ToolHeaderActions } from "@/features/tools/ToolChrome";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitRow } from "@/components/ui/submit-row";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { TextButton } from "@/components/ui/text-button";
import { LongWait } from "@/components/ui/long-wait";
import { GeneratedLabel } from "@/components/GeneratedLabel";
import { copyText } from "@/features/tools/clipboard";
import { HistoryButton, type HistoryEntry, ToolHistorySheet, useRefreshHistory } from "@/features/tools/ToolHistory";
import { useCreateUnit } from "@/features/tools/useCreateUnit";

const OUTLINE_WAIT = "理解题目，再排章节。";

type OutlineReply = {
  outline: {
    title: string;
    keywords: string[];
    chapters: {
      title: string;
      sections: { title: string; subsections?: string[]; points: string[]; words: number }[];
    }[];
  };
};

/** 三级标题的编号接在节号后面（"1.2 …" → "1.2.1"）；节名没带编号时按位置排。 */
function subsectionNumber(sectionTitle: string, chapterIndex: number, sectionIndex: number, index: number) {
  const prefix = /^(\d+(?:\.\d+)*)\s/.exec(sectionTitle.trim())?.[1] ?? `${chapterIndex + 1}.${sectionIndex + 1}`;
  return `${prefix}.${index + 1}`;
}

type OutlineData = OutlineReply["outline"];
type OutlineInput = { title?: string; major?: string; degree_level?: string; requirements?: string };
type OutlineOutput = { outline?: OutlineData };

/** 复制出去的大纲文字：章 / 节缩进两格 / 三级标题再缩进、带编号（结果区和历史记录同一个样子） */
function outlineText(outline: OutlineData): string {
  return (outline.chapters ?? [])
    .map((chapter, ci) =>
      [
        chapter.title,
        ...(chapter.sections ?? []).flatMap((section, si) => [
          `  ${section.title}`,
          ...(section.subsections ?? []).map((sub, k) => `    ${subsectionNumber(section.title, ci, si, k)} ${sub}`),
        ]),
      ].join("\n"),
    )
    .join("\n");
}

/** 历史记录里的一次大纲生成：题目与条件、各章标题，复制整份大纲、用这次的条件再生成 */
function OutlineHistoryEntry({ entry, onReuse }: {
  entry: HistoryEntry<OutlineInput, OutlineOutput>;
  onReuse: (input: OutlineInput) => void;
}) {
  const outline = entry.output?.outline;
  const input = entry.input ?? {};
  const extra = [input.major, input.requirements].filter(Boolean).join(" · ");
  return (
    <div className="mt-1.5 space-y-2">
      <p className="text-sm font-medium">{input.title || outline?.title || "大纲生成"}</p>
      {extra && <p className="line-clamp-2 text-xs text-muted-foreground">{extra}</p>}
      {outline && (
        <ol className="space-y-0.5 text-xs text-muted-foreground">
          {(outline.chapters ?? []).map((chapter, ci) => (
            <li key={`${ci}-${chapter.title}`}>{chapter.title}</li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
        {outline && <TextButton onClick={() => copyText(outlineText(outline), "已复制大纲")}>复制大纲</TextButton>}
        <TextButton tone="default" onClick={() => onReuse(input)}>
          用这次的条件再生成
        </TextButton>
      </div>
    </div>
  );
}

/** 大纲生成：和论文单元里初稿阶段规划大纲用的是同一段逻辑。 */
export function OutlineTool() {
  // 占位字里的例子按学科门类轮换（lib/examples.ts），不再只举计算机 / 会计
  const example = useFieldExample();
  const [title, setTitle] = useState("");
  const [major, setMajor] = useState("");
  const [requirements, setRequirements] = useState("");
  const [copied, setCopied] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const refreshHistory = useRefreshHistory("outline-generator");

  const run = useMutation({
    mutationFn: () => api.post<OutlineReply>("/tools/outline", { title, major, requirements }),
    onSuccess: () => {
      setCopied(false);
      refreshHistory();
    },
  });
  const outline = run.data?.outline;
  const createUnit = useCreateUnit();

  async function copy() {
    if (!outline) return;
    setCopied(await copyText(outlineText(outline), "已复制大纲"));
  }

  function reuse(input: OutlineInput) {
    setTitle(input.title ?? "");
    setMajor(input.major ?? "");
    setRequirements(input.requirements ?? "");
    setHistoryOpen(false);
    toast.success("已填好这次的条件", "点「生成大纲」再出一份。");
  }

  return (
    <Card className="gap-4">
      <ToolHeaderActions>
        <HistoryButton onClick={() => setHistoryOpen(true)} />
      </ToolHeaderActions>
      <ToolHistorySheet<OutlineInput, OutlineOutput>
        tool="outline-generator"
        title="大纲生成 · 历史记录"
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        renderEntry={(entry) => <OutlineHistoryEntry entry={entry} onReuse={reuse} />}
      />
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <div className="space-y-2">
            <Label htmlFor="outline-title">题目</Label>
            <Input
              id="outline-title"
              value={title}
              placeholder={`例如：${example.title}`}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="outline-major">专业</Label>
            <Input
              id="outline-major"
              value={major}
              placeholder={`例如：${example.major}`}
              onChange={(event) => setMajor(event.target.value)}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="outline-req">具体要求（可选）</Label>
          <Textarea
            id="outline-req"
            rows={3}
            value={requirements}
            placeholder={`例如：${example.requirement}`}
            onChange={(event) => setRequirements(event.target.value)}
          />
        </div>
        {run.isError && <p className="text-sm text-destructive">{(run.error as Error).message}</p>}
        <SubmitRow hint={!title.trim() ? "先填论文题目" : undefined}>
          <Button loading={run.isPending} disabled={!title.trim()} onClick={() => run.mutate()}>
            生成大纲
            <PayTag product="outline-generator" />
          </Button>
        </SubmitRow>
        <LongWait active={run.isPending} art="outline" title="正在列大纲" detail={OUTLINE_WAIT} />
        {outline && (
          <div className="space-y-3">
            {/* 生成的大纲：结果旁一行法定标识（GeneratedLabel） */}
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              {outline.keywords.length > 0 ? <p className="text-sm text-muted-foreground">关键词：{outline.keywords.join("、")}</p> : <span />}
              <GeneratedLabel />
            </div>
            <ol className="space-y-3">
              {outline.chapters.map((chapter, ci) => (
                <li key={`${ci}-${chapter.title}`} className="rounded-lg border px-4 py-3">
                  <p className="text-sm font-medium">{chapter.title}</p>
                  <ul className="mt-1.5 space-y-1">
                    {chapter.sections.map((section, si) => (
                      <li key={`${si}-${section.title}`} className="text-sm text-muted-foreground">
                        {section.title}
                        {section.words > 0 && (
                          <span className="ml-2 text-xs opacity-70">{`约 ${section.words} 字`}</span>
                        )}
                        {(section.subsections ?? []).length > 0 && (
                          <ul className="mt-1 space-y-0.5 pl-5">
                            {(section.subsections ?? []).map((sub, k) => (
                              <li key={`${k}-${sub}`} className="text-xs">
                                {`${subsectionNumber(section.title, ci, si, k)} ${sub}`}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={copy}>
                {copied ? "已复制" : "复制大纲"}
              </Button>
              <Button
                size="sm"
                loading={createUnit.isPending}
                onClick={() => createUnit.mutate({ title: outline.title || title, major })}
              >
                用这个题目新建论文
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
