import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, Download, Minus, Plus, Presentation, TriangleAlert, Upload } from "lucide-react";

import { api, readSession, notifyUnauthorized, userCancelled } from "@/lib/api";
import { downloadFigure } from "@/lib/download";
import { fmtBJ } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useFieldExample } from "@/lib/examples";
import { DocxPreview } from "@/components/DocxPreview";
import { GeneratedLabel } from "@/components/GeneratedLabel";
import { Button } from "@/components/ui/button";
import { PayTag } from "@/features/billing/PayTag";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingRegion } from "@/components/ui/data-state";
import { Disclosure } from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/infotip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ProgressStatus } from "@/components/ui/progress-status";
import { LeaveHint } from "@/components/ui/action-feedback";
import { FileDrop } from "@/components/ui/file-drop";
import { uploadBusyLabel, useUploadProgress } from "@/lib/useUpload";
import { LoadingTips } from "@/components/LoadingTips";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StepNumber } from "@/components/ui/step-number";
import { FileCard } from "@/components/ui/surface";
import { Switch } from "@/components/ui/switch";
import { Dot, TextButton } from "@/components/ui/text-button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useProjectList } from "@/features/project/documents";
import { MAX_PAGES, MIN_PAGES } from "@/features/project/PptOptions";
import { PptThemeGallery, ThemeThumbs, themeLabel, type PptThemeEntry, type ProjectPptThemes } from "@/features/project/PptThemeGallery";
import { HistoryButton, type HistoryEntry, ToolHistorySheet, useRefreshHistory } from "@/features/tools/ToolHistory";
import { ToolHeaderActions } from "@/features/tools/ToolChrome";
import { SubmitRow } from "@/components/ui/submit-row";
import { FileGlyph } from "@/components/ui/icon-chip";

/** 答辩稿、答辩 PPT 的工具页（/tools/defense-speech、/tools/ppt）：不用先建论文，单独就能用（用户 2026-10-06）。
 *
 *  写给“登录就奔这个来”的人，所以输入问全：内容从哪来（传全文，或者自己填题目、摘要、各章要点）、答辩要求（学历、时长、
 *  老师或学校的要求）、答辩稿的格式（系统默认，或传学校模板 / 上一届的答辩稿——系统先说它认成了哪一类，客户确认或改）、
 *  PPT 的设置（页数、比例、模板库里的主题、老师的模板、放不放全文里的图）。
 *  已经有论文的客户，上面一行引去论文里那一步（那里有题目、大纲和定稿，生成更准）。
 *
 *  接口（backend/defense_tool_routes.py）：上传全文 / 格式模板 / 老师模板都不收费；点「生成」回 202 和任务，任务号放进地址
 *  （?job=…，刷新、后退都还在），每 2 秒问一次进度；结果里 Word 用 DocxPreview 直接排出来看，PPT 每页一张预览图；
 *  做错了「按意见再改一版」（不另收费，每份最多改几次）。 */

type Tool = "defense-speech" | "ppt";
type SourceMode = "upload" | "manual";
type FormatKind = "sample" | "blank" | "instructions";
type Chapter = { title: string; sections: string[]; summary: string };
type SourceInfo = {
  id: string;
  file_name: string;
  title: string;
  school: string;
  major: string;
  abstract: string;
  keywords: string[];
  chapters: Chapter[];
  chars: number;
  figures: number;
  figure_captions: number;
  table_captions: number;
  expires_in_days: number;
};
type FormatInfo = {
  id: string;
  file_name: string;
  kind: FormatKind;
  kind_label: string;
  kinds: { id: FormatKind; label: string; hint: string }[];
  reason: string;
  stats: { chars: number; paragraphs: number; headings: number; tables: number; pages: number | null };
  requirements: string[];
  headings: string[];
};
type TemplateInfo = { id: string; name: string; mode: string; slides: number; ratio: string; notes: string[] };
type CheckItem = { key: string; ok: boolean; text: string };
type SlideText = { title: string; bullets: string[]; notes: string };
type JobResult = {
  file_name: string;
  file_url: string;
  chars?: number;
  pages?: number;
  checks?: CheckItem[];
  message?: string;
  slides?: SlideText[];
  previews: string[];
  template_kind?: string;
  mode?: string;
  changes?: { done: number; failed: number; partial: number };
  items?: { location: string; action: string }[];
};
type JobView = {
  id: string;
  tool: Tool;
  name: string;
  status: "queued" | "running" | "done" | "error";
  progress: number;
  message: string;
  created_at: string;
  finished_at: string;
  version: number;
  parent_id: string;
  root_id: string;
  title: string;
  inputs: Record<string, unknown>;
  feedback: string;
  revisions_left: number;
  result?: JobResult;
};
type HistoryInput = { title?: string; degree_level?: string; minutes?: number };
type HistoryOutput = { job_id?: string; title?: string; file_name?: string; version?: number; message?: string };

const NAMES: Record<Tool, string> = { "defense-speech": "答辩稿", ppt: "答辩 PPT" };
const STAGE_OF: Record<Tool, string> = { "defense-speech": "defense_speech", ppt: "ppt" };
const LEVELS = ["本科", "硕士", "专科"] as const;
const MINUTE_CHOICES = ["5", "8", "10", "12", "15", "20", "30"];

/** 页数选“自动”时按答辩时长定的上限：封面、目录、过渡页、致谢约 7 页 + 每分钟一页半内容页，12–40 页。
 *  和后端 defense_tools.pages_for_minutes 同一个算法（服务端照它排，这里只是写给客户看）。 */
function pagesForMinutes(minutes: number): number {
  return Math.max(12, Math.min(MAX_PAGES, 7 + Math.round(minutes * 1.5)));
}
const SOURCE_ACCEPT = ".docx,.pdf";
const PPT_ACCEPT = ".pptx,.potx,.ppsx,.ppt,.pot,.pps";

/** 地址里的任务号：生成开始就写进去，刷新、后退、从历史记录打开都认它 */
function useJobParam(): [string, (id: string) => void] {
  const [params, setParams] = useSearchParams();
  const jobId = params.get("job") || "";
  const setJob = (id: string) => {
    const next = new URLSearchParams(params);
    if (id) next.set("job", id);
    else next.delete("job");
    setParams(next);
  };
  return [jobId, setJob];
}

export function DefenseTool({ tool }: { tool: Tool }) {
  // 占位字里的例子按学科门类轮换（lib/examples.ts），不再只举计算机 / 会计
  const example = useFieldExample();
  const name = NAMES[tool];
  const [jobId, setJob] = useJobParam();
  const [historyOpen, setHistoryOpen] = useState(false);
  const refreshHistory = useRefreshHistory(tool);
  const client = useQueryClient();
  // 一次生成结束：历史记录和标题下的价格说明马上重读（按次收费，价目可能刚被后台改过）
  const afterJob = () => {
    refreshHistory();
    void client.invalidateQueries({ queryKey: ["item-quote"] });
  };

  // 内容从哪来
  const [mode, setMode] = useState<SourceMode>("upload");
  const [source, setSource] = useState<SourceInfo | null>(null);
  const [title, setTitle] = useState("");
  const [major, setMajor] = useState("");
  const [school, setSchool] = useState("");
  const [abstract, setAbstract] = useState("");
  const [points, setPoints] = useState("");
  // 答辩要求
  const [level, setLevel] = useState<(typeof LEVELS)[number]>("本科");
  const [minutes, setMinutes] = useState("10");
  const [requirements, setRequirements] = useState("");
  // 答辩稿的格式
  const [formatMode, setFormatMode] = useState<"default" | "upload">("default");
  const [format, setFormat] = useState<FormatInfo | null>(null);
  const [formatKind, setFormatKind] = useState<FormatKind>("sample");
  // PPT
  const [pageMode, setPageMode] = useState<"auto" | "custom">("auto");
  const [pages, setPages] = useState(16);
  const [ratio, setRatio] = useState<"16:9" | "4:3">("16:9");
  const [theme, setTheme] = useState<PptThemeEntry | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [template, setTemplate] = useState<TemplateInfo | null>(null);
  const [figures, setFigures] = useState(true);

  const sourceInput = useRef<HTMLInputElement>(null);
  const formatInput = useRef<HTMLInputElement>(null);
  const templateInput = useRef<HTMLInputElement>(null);

  // 上传进度（2026-12 等待反馈补齐）：全文 Word 最大 50MB，慢网要传一两分钟；模板这两份在按钮上写“已上传 x%”
  const sourceProgress = useUploadProgress();
  const formatProgress = useUploadProgress();
  const templateProgress = useUploadProgress();
  const uploadSource = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file, file.name);
      return sourceProgress.track(file.name, (options) => api.upload<SourceInfo>("/tools/defense/source", form, options));
    },
    onSuccess: (info) => {
      setSource(info);
      // 认出来的填进去，客户可以改；已经填了的不覆盖
      setTitle((current) => current || info.title);
      setMajor((current) => current || info.major);
      setSchool((current) => current || info.school);
      toast.success("全文已读好", info.title ? `认出题目：${info.title}` : "没认出题目，请在下面填上");
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("全文没有传上去", (error as Error).message); },
    meta: { quiet: true },
  });
  const uploadFormat = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file, file.name);
      return formatProgress.track(file.name, (options) => api.upload<FormatInfo>("/tools/defense-speech/format", form, options));
    },
    onSuccess: (info) => {
      setFormat(info);
      setFormatKind(info.kind);
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("模板没有传上去", (error as Error).message); },
    meta: { quiet: true },
  });
  const uploadTemplate = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file, file.name);
      return templateProgress.track(file.name, (options) => api.upload<TemplateInfo>("/tools/ppt/template", form, options));
    },
    onSuccess: (info) => {
      setTemplate(info);
      toast.success("老师的模板已上传", `${info.name}：生成时按它排版。`);
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("模板没有传上去", (error as Error).message); },
    meta: { quiet: true },
  });

  const themeQuery = useQuery({
    queryKey: ["ppt-theme-suggest", title.trim(), major.trim(), school.trim()],
    queryFn: () =>
      api.get<ProjectPptThemes>(
        `/ppt/themes/suggest?${new URLSearchParams({ title: title.trim(), major: major.trim(), school: school.trim() })}`,
      ),
    enabled: tool === "ppt" && (galleryOpen || Boolean(title.trim())),
    staleTime: 5 * 60 * 1000,
  });

  const body = (): Record<string, unknown> => {
    const payload: Record<string, unknown> = {
      source: mode === "upload" && source ? { id: source.id } : { abstract: abstract.trim(), points: points.trim() },
      title: title.trim(),
      major: major.trim(),
      school: school.trim(),
      degree_level: level,
      requirements: requirements.trim(),
    };
    if (minutes !== "auto") payload.minutes = Number(minutes);
    if (tool === "defense-speech") {
      payload.format = formatMode === "upload" && format ? { source: "upload", id: format.id, kind: formatKind } : { source: "default" };
    } else {
      if (pageMode === "custom") payload.pages = pages;
      payload.ratio = ratio;
      if (theme) payload.theme_id = theme.id;
      if (template) payload.template_id = template.id;
      payload.figures = figures && figureCount > 0;
    }
    return payload;
  };

  const generate = useMutation({
    mutationFn: () => api.post<JobView>(tool === "ppt" ? "/tools/ppt" : "/tools/defense-speech", body()),
    onSuccess: (job) => setJob(job.id),
    meta: { quiet: true },
  });

  const missing = (() => {
    if (mode === "upload" && !source) return "先传全文，或者切到「自己填」";
    if (!title.trim()) return "请填上题目";
    if (mode === "manual" && (abstract + points).replace(/\s+/g, "").length < 30) return "请填上摘要或各章要点（几句话也行）";
    if (tool === "defense-speech" && formatMode === "upload" && !format) return "先传学校的模板或上一届的答辩稿，或者选「系统默认」";
    return "";
  })();

  const busyUpload = uploadSource.isPending || uploadFormat.isPending || uploadTemplate.isPending;
  // 能放进 PPT 的图只来自传上来的全文；切到“自己填”就没有图可放
  const figureCount = mode === "upload" ? source?.figures ?? 0 : 0;
  const chooseFile = (input: React.RefObject<HTMLInputElement | null>) => input.current?.click();

  return (
    <div className="space-y-6">
      <FromProjectsHint tool={tool} />
      <Card className="gap-5">
        {/* 卡片里不再写“生成答辩稿”（页面标题就是“答辩稿”，2026-10-14）；历史记录挪到页面标题那一行右边 */}
        <ToolHeaderActions>
          <HistoryButton onClick={() => setHistoryOpen(true)} />
        </ToolHeaderActions>
        <ToolHistorySheet<HistoryInput, HistoryOutput>
          tool={tool}
          title={`${name} · 历史记录`}
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          renderEntry={(entry, close) => (
            <DefenseHistoryEntry
              entry={entry}
              onOpen={(id) => {
                setJob(id);
                close();
              }}
            />
          )}
        />
        <CardContent className="space-y-7">
          {/* 1. 内容从哪来 */}
          <Section step="1" title="内容从哪来" info="传全文最准：系统从里面读出题目、摘要、各章和图。没有全文也行，填题目、摘要和各章要点，系统只按你填的写，不编数据。">
            <Segmented<SourceMode>
              ariaLabel="内容从哪来"
              value={mode}
              onChange={setMode}
              options={[{ value: "upload", label: "传全文" }, { value: "manual", label: "自己填" }]}
            />
            <input
              ref={sourceInput}
              type="file"
              accept={SOURCE_ACCEPT}
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) uploadSource.mutate(file);
              }}
            />
            {mode === "upload" ? (
              source ? (
                <SourceSummary source={source} tool={tool} onReplace={() => chooseFile(sourceInput)} replacing={uploadSource.isPending} />
              ) : (
                // 选文件那一块和别的工具同一个（components/ui/file-drop.tsx）：传的时候框里是进度条，没成功留一行能重试
                <FileDrop
                  accept={SOURCE_ACCEPT}
                  label="选择全文（Word 或 PDF）"
                  hint="Word 最大 50 MB，PDF 最大 20 MB；扫描件读不出字，请传 Word"
                  busy={uploadSource.isPending}
                  busyLabel="已上传，正在读全文…"
                  onFiles={([file]) => uploadSource.mutate(file)}
                  upload={sourceProgress}
                  error={uploadSource.error}
                />
              )
            ) : (
              <div className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="defense-abstract">摘要</Label>
                  <Textarea id="defense-abstract" rows={4} value={abstract} onChange={(event) => setAbstract(event.target.value)}
                    placeholder="粘贴摘要，或几句话说说研究了什么" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="defense-points">各章要点</Label>
                  <Textarea id="defense-points" rows={6} value={points} onChange={(event) => setPoints(event.target.value)}
                    placeholder="一行一条；章名单独一行，用“第一章”“1”“一、”开头，比如“1 绪论”，下面几行写这一章的要点" />
                </div>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
              <div className="space-y-2">
                <Label htmlFor="defense-title">题目</Label>
                <Input id="defense-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder={`例如：${example.title}`} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="defense-major">专业</Label>
                <Input id="defense-major" value={major} onChange={(event) => setMajor(event.target.value)} placeholder={`例如：${example.major}`} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="defense-school">学校（可不填）</Label>
                <Input id="defense-school" value={school} onChange={(event) => setSchool(event.target.value)} placeholder="例如：武汉大学" />
              </div>
            </div>
          </Section>

          {/* 2. 答辩要求 */}
          <Section step="2" title="答辩要求" info="答辩几分钟决定陈述稿写多少字（每分钟约 180–210 字）；老师或学校的要求照写进去，比如“陈述 8 分钟以内”“PPT 不超过 15 页”“要讲创新点”。">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>学历</Label>
                <Segmented<(typeof LEVELS)[number]>
                  ariaLabel="学历"
                  value={level}
                  onChange={setLevel}
                  options={LEVELS.map((item) => ({ value: item, label: item }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="defense-minutes">答辩时长</Label>
                <Select
                  id="defense-minutes"
                  value={minutes}
                  onValueChange={setMinutes}
                  options={[...MINUTE_CHOICES.map((value) => ({ value, label: `${value} 分钟` })), { value: "auto", label: "不确定（按 8–10 分钟）" }]}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="defense-req">老师或学校的要求（可不填）</Label>
              <Textarea id="defense-req" rows={3} value={requirements} onChange={(event) => setRequirements(event.target.value)}
                placeholder="例如：陈述 8 分钟以内，重点讲研究方法和结论；要准备系统演示的讲解" />
            </div>
          </Section>

          {/* 3. 格式 / PPT 设置 */}
          {tool === "defense-speech" ? (
            <Section step="3" title="格式" info="系统默认：标题、陈述稿、问答准备、注意事项，宋体小四、1.5 倍行距。学校发了答辩稿模板、或者手上有上一届写好的答辩稿，就传上来：照它的格式写，上一届的姓名、学号、导师不会留下。">
              <Segmented<"default" | "upload">
                ariaLabel="格式"
                value={formatMode}
                onChange={setFormatMode}
                options={[{ value: "default", label: "系统默认" }, { value: "upload", label: "照学校模板或上一届的写" }]}
              />
              <input
                ref={formatInput}
                type="file"
                accept=".docx"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) uploadFormat.mutate(file);
                }}
              />
              {formatMode === "upload" && (
                format ? (
                  <FormatSummary format={format} kind={formatKind} onKind={setFormatKind} onReplace={() => chooseFile(formatInput)} replacing={uploadFormat.isPending} />
                ) : (
                  <Button variant="outline" loading={uploadFormat.isPending} onClick={() => chooseFile(formatInput)}>
                    <Upload className="size-4" />
                    {uploadFormat.isPending ? uploadBusyLabel(formatProgress, "正在认模板…") : "选择模板或上一届的答辩稿（Word）"}
                  </Button>
                )
              )}
            </Section>
          ) : (
            <Section step="3" title="PPT 设置" info="不改就全自动：页数按答辩时长排，16:9，模板按学校和专业推荐。老师发了 PPT 模板就传上来，照老师的模板排。">
              <input
                ref={templateInput}
                type="file"
                accept={PPT_ACCEPT}
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) uploadTemplate.mutate(file);
                }}
              />
              <div className="space-y-4">
                <SettingRow label="页数">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <Segmented<"auto" | "custom">
                      ariaLabel="页数"
                      value={pageMode}
                      onChange={setPageMode}
                      options={[{ value: "auto", label: "自动" }, { value: "custom", label: "自定" }]}
                    />
                    {pageMode === "custom" && <Stepper value={pages} onChange={setPages} />}
                    {pageMode === "auto" && minutes !== "auto" && (
                      <span className="text-body-sm text-muted-foreground">{`按 ${minutes} 分钟，最多约 ${pagesForMinutes(Number(minutes))} 页`}</span>
                    )}
                  </span>
                </SettingRow>
                <SettingRow label="比例">
                  <Segmented<"16:9" | "4:3"> ariaLabel="比例" value={ratio} onChange={setRatio} options={[{ value: "16:9", label: "16:9" }, { value: "4:3", label: "4:3" }]} />
                </SettingRow>
                <SettingRow label="模板">
                  {template ? (
                    <span className="text-body-sm text-muted-foreground">用老师的模板（模板库不起作用）</span>
                  ) : (
                    <span className="flex min-w-0 items-center gap-2.5 text-body-sm">
                      {(theme ?? themeQuery.data?.auto) && <ThemeThumbs entry={(theme ?? themeQuery.data?.auto)!} />}
                      <span className="min-w-0 break-words">
                        {theme ? themeLabel(theme) : themeQuery.data?.auto ? `自动（推荐 ${themeLabel(themeQuery.data.auto)}）` : "自动"}
                      </span>
                      <TextButton onClick={() => setGalleryOpen(true)}>换一个</TextButton>
                      {theme && (
                        <>
                          <Dot />
                          <TextButton onClick={() => setTheme(null)}>回到自动</TextButton>
                        </>
                      )}
                    </span>
                  )}
                </SettingRow>
                <SettingRow label="老师的模板">
                  {template ? (
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-body-sm">
                      <FileGlyph name={template.name} />
                      <span className="min-w-0 max-w-full truncate" title={template.name}>{template.name}</span>
                      {template.notes.length > 0 && <InfoTip text={template.notes.join("；")} />}
                      <TextButton loading={uploadTemplate.isPending} disabled={busyUpload} onClick={() => chooseFile(templateInput)}>{uploadTemplate.isPending ? uploadBusyLabel(templateProgress) : "换一份"}</TextButton>
                      <Dot />
                      <TextButton tone="danger" onClick={() => setTemplate(null)}>不用了</TextButton>
                    </span>
                  ) : (
                    <TextButton loading={uploadTemplate.isPending} disabled={busyUpload} onClick={() => chooseFile(templateInput)}>
                      <Upload />
                      {uploadTemplate.isPending ? uploadBusyLabel(templateProgress) : "用老师发的模板"}
                    </TextButton>
                  )}
                </SettingRow>
                <SettingRow label="放图">
                  <span className="flex items-center gap-2.5 text-body-sm text-muted-foreground">
                    <Switch checked={figures && figureCount > 0} disabled={figureCount === 0} onCheckedChange={setFigures} />
                    {figureCount > 0 ? `放全文里带图题的图（${figureCount} 张）` : "传了 Word 全文、里面有带图题的图才能放"}
                  </span>
                </SettingRow>
              </div>
              <PptThemeGallery
                open={galleryOpen}
                onOpenChange={setGalleryOpen}
                themes={themeQuery.data}
                loading={themeQuery.isPending}
                failed={themeQuery.isError}
                onRetry={() => void themeQuery.refetch()}
                selected={theme}
                onSelect={setTheme}
              />
            </Section>
          )}

          {/* 生成：整张卡比一屏高（实测主按钮在 1366×768 的 y≈880–1076），按钮这一行吸在屏幕底部的磨砂条里，一打开就能点
              （2026-12-04 系统整理第②期）。吸底只在这张卡的范围里生效，所以这一行直接放在 CardContent 下面，不再套一层 div */}
          {generate.isError && !userCancelled(generate.error) && (
            <p className="text-sm text-destructive">{(generate.error as Error).message}</p>
          )}
          <SubmitRow sticky hint={missing || "没生成成功不收费"}>
            <Button loading={generate.isPending} disabled={Boolean(missing) || busyUpload} onClick={() => generate.mutate()}>
              {`生成${name}`}
              <PayTag product={tool} />
            </Button>
          </SubmitRow>
        </CardContent>
      </Card>

      {jobId && (
        <JobPanel
          jobId={jobId}
          onJob={setJob}
          onDone={afterJob}
        />
      )}
    </div>
  );
}

/* ── 小零件 ─────────────────────────────────────────────────────────────────── */

function Section({ step, title, info, children }: { step: string; title: string; info?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 text-body-lg font-medium">
        <StepNumber n={step} />
        {title}
        {info && <InfoTip text={info} />}
      </h3>
      {children}
    </section>
  );
}

function SettingRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="w-20 shrink-0 text-body-sm text-muted-foreground">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function Stepper({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const set = (next: number) => onChange(Math.min(MAX_PAGES, Math.max(MIN_PAGES, next)));
  const step = "press grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-40";
  return (
    <span className="inline-flex items-center gap-0.5 rounded-xl bg-muted p-0.5">
      <button type="button" aria-label="少一页" className={step} disabled={value <= MIN_PAGES} onClick={() => set(value - 1)}>
        <Minus className="size-3.5" />
      </button>
      <span className="px-1.5 text-body-sm font-medium tabular-nums">{`${value} 页`}</span>
      <button type="button" aria-label="多一页" className={step} disabled={value >= MAX_PAGES} onClick={() => set(value + 1)}>
        <Plus className="size-3.5" />
      </button>
    </span>
  );
}

/** 已经有论文的客户：引去论文里那一步（那里有题目、大纲和定稿，生成更准）。没有论文就不出现。 */
function FromProjectsHint({ tool }: { tool: Tool }) {
  const projects = useProjectList();
  const kind = STAGE_OF[tool];
  const items = (projects.data?.projects ?? []).slice(0, 4);
  if (!items.length) return null;
  return (
    // 浅底一块、不描边（2026-10-14：以前描边框套描边胶囊，压在表单卡上面像又一张卡）
    <div className="rounded-2xl bg-muted/50 px-4 py-3">
      <p className="text-body-sm leading-5">
        你有正在写的论文？从论文里生成更准
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {items.map((project) => {
          const stage = project.stages.find((entry) => entry.kind === kind);
          // 这一环在那篇论文里设成了“不需要”（已有 / 需要 / 不需要，10-16）：说清楚，别说“可以生成”
          const state = !stage ? "" : stage.status === "skipped" ? "这篇设成了不需要" : stage.status === "done" ? "已生成"
            : stage.status === "in_progress" ? "正在生成" : stage.blocked_by.length ? `先完成${stage.blocked_by.join("、")}` : "可以生成";
          return (
            <Link
              key={project.id}
              to={`/projects/${project.id}?stage=${kind}`}
              // 一行两颗、题目太长就截断（页面收窄成一栏后，一颗一行摞成四行）
              className="press inline-flex max-w-full items-center gap-2 rounded-full bg-background px-3 py-1.5 text-body-sm shadow-xs transition-shadow hover:shadow-sm sm:max-w-[calc(50%-0.25rem)]"
            >
              <span className="min-w-0 truncate">{project.title || "未命名论文"}</span>
              {state && <span className="shrink-0 text-muted-foreground">{state}</span>}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function SourceSummary({ source, tool, onReplace, replacing }: { source: SourceInfo; tool: Tool; onReplace: () => void; replacing: boolean }) {
  const counts = [
    `约 ${source.chars} 字`,
    source.chapters.length ? `${source.chapters.length} 章` : "",
    source.figure_captions ? `图 ${source.figure_captions} 张` : "",
    source.table_captions ? `表 ${source.table_captions} 张` : "",
  ].filter(Boolean).join(" · ");
  return (
    <div className="space-y-3 rounded-xl bg-muted/50 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <FileGlyph name={source.file_name} className="size-4" />
        <span className="min-w-0 flex-1 truncate text-body-lg font-medium" title={source.file_name}>{source.file_name}</span>
        <TextButton loading={replacing} onClick={onReplace}>换一份</TextButton>
      </div>
      <p className="text-body-sm text-muted-foreground">{counts}</p>
      {source.abstract && (
        <Disclosure label="读出来的摘要">
          <p className="pt-2 text-body-sm leading-6 text-muted-foreground">{source.abstract}</p>
        </Disclosure>
      )}
      {source.chapters.length > 0 ? (
        <ol className="space-y-0.5 text-body-sm">
          {source.chapters.map((chapter, index) => (
            <li key={`${index}-${chapter.title}`} className="truncate">
              {chapter.title}
              {chapter.sections.length > 0 && <span className="text-muted-foreground">{`（${chapter.sections.slice(0, 4).join("；")}${chapter.sections.length > 4 ? "…" : ""}）`}</span>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-body-sm text-warning">没认出章节标题：生成时按全文的字来写，结果可能粗一些；也可以切到「自己填」写各章要点。</p>
      )}
      {tool === "ppt" && source.figures === 0 && source.figure_captions > 0 && (
        <p className="text-body-sm text-muted-foreground">图没能从文件里取出来（PDF 或特殊格式的图），PPT 里就不放图了。</p>
      )}
      <p className="text-caption text-muted-foreground">{`全文 ${source.expires_in_days} 天后自动删除。`}</p>
    </div>
  );
}

function FormatSummary({ format, kind, onKind, onReplace, replacing }: {
  format: FormatInfo; kind: FormatKind; onKind: (kind: FormatKind) => void; onReplace: () => void; replacing: boolean;
}) {
  const hint = format.kinds.find((item) => item.id === kind)?.hint ?? "";
  return (
    <div className="space-y-3 rounded-xl bg-muted/50 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <FileGlyph name={format.file_name} className="size-4" />
        <span className="min-w-0 flex-1 truncate text-body-lg font-medium" title={format.file_name}>{format.file_name}</span>
        <TextButton loading={replacing} onClick={onReplace}>换一份</TextButton>
      </div>
      <div className="space-y-0.5 text-body-sm">
        <p>{`系统认为这是：${format.kind_label}`}</p>
        <p className="text-muted-foreground">{format.reason}</p>
      </div>
      <div className="space-y-1.5">
        <p className="text-body-sm text-muted-foreground">认得不对就改一下：</p>
        <Segmented<FormatKind>
          ariaLabel="模板是哪一类"
          value={kind}
          onChange={onKind}
          options={format.kinds.map((item) => ({ value: item.id, label: item.label }))}
        />
        <p className="text-body-sm text-muted-foreground">{hint}</p>
      </div>
      {format.requirements.length > 0 && (
        <div className="text-body-sm">
          <p className="text-muted-foreground">里面写着的要求（照做）：</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {format.requirements.slice(0, 6).map((item) => <li key={item}>{item}</li>)}
          </ul>
        </div>
      )}
      {format.headings.length > 0 && (
        <p className="text-body-sm text-muted-foreground">{`栏目：${format.headings.slice(0, 8).join(" · ")}`}</p>
      )}
    </div>
  );
}

/* ── 结果：进度、预览、下载、按意见再改 ─────────────────────────────────────────── */

function JobPanel({ jobId, onJob, onDone }: { jobId: string; onJob: (id: string) => void; onDone: () => void }) {
  const client = useQueryClient();
  const announced = useRef("");
  const job = useQuery({
    queryKey: ["defense-job", jobId],
    queryFn: () => api.get<JobView>(`/tools/defense/jobs/${encodeURIComponent(jobId)}`),
    refetchInterval: (query) => {
      const data = query.state.data as JobView | undefined;
      return !data || data.status === "queued" || data.status === "running" ? 2000 : false;
    },
  });
  const data = job.data;
  useEffect(() => {
    if ((data?.status === "done" || data?.status === "error") && announced.current !== data.id) {
      announced.current = data.id;
      onDone();
    }
  }, [data?.status, data?.id, onDone]);
  const [feedback, setFeedback] = useState("");
  const revise = useMutation({
    mutationFn: () => api.post<JobView>(`/tools/defense/jobs/${encodeURIComponent(jobId)}/revise`, { feedback: feedback.trim() }),
    onSuccess: (next) => {
      setFeedback("");
      client.setQueryData(["defense-job", next.id], next);
      onJob(next.id);
    },
    meta: { quiet: true },
  });
  const [downloading, setDownloading] = useState(false);

  if (job.isPending) return <LoadingRegion><Skeleton className="h-24 rounded-2xl" /></LoadingRegion>;
  if (job.isError || !data) {
    return (
      <Card className="gap-3">
        <CardContent className="space-y-2">
          <p className="text-sm text-destructive">{(job.error as Error | null)?.message || "这次的结果打不开了"}</p>
          <TextButton onClick={() => onJob("")}>收起</TextButton>
        </CardContent>
      </Card>
    );
  }
  const running = data.status === "queued" || data.status === "running";
  const result = data.result;
  const isPpt = data.tool === "ppt";
  const download = async () => {
    if (!result) return;
    setDownloading(true);
    try {
      await downloadFigure(result.file_url, result.file_name);
    } catch (error) {
      toast.error("没有下载下来", (error as Error).message);
    } finally {
      setDownloading(false);
    }
  };

  return (
    // 不在整张卡上挂 aria-live（下面 ProgressStatus 的状态行就是 live region；整卡挂着，每 10 秒换一条贴士都会被念）
    <Card className="gap-5">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {data.version > 1 ? `${data.name} · 第 ${data.version} 版` : data.name}
          {data.title && <span className="font-normal text-muted-foreground">{`《${data.title}》`}</span>}
        </CardTitle>
        <CardAction>
          <span className="text-caption text-muted-foreground">{data.created_at ? fmtBJ(data.created_at) : ""}</span>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-5">
        {running && (
          // 不报百分比：服务端的进度是写死的几个节点（backend/defense_tools.py：1 → 5 → 15 → 85 → 92），排队时显示“1%”、
          // 写陈述稿时从 15% 一下跳到 85%——只说在做什么（不编数字），和论文里答辩稿那一步一样
          <ProgressStatus
            label={data.message || "生成中"}
            details={
              <>
                <LoadingTips topics={["defense"]} />
                {/* 在服务器上排队生成：关掉页面也照样在做（审计 P1-8） */}
                <LeaveHint where="这一页右上角的「历史记录」" className="mt-2" />
              </>
            }
          />
        )}
        {data.status === "error" && (
          <div className="flex items-start gap-2 rounded-xl bg-destructive/5 px-4 py-3 text-sm ring-1 ring-destructive/20">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
            <span>{data.message || "这次没有成功，请再试一次"}</span>
          </div>
        )}
        {data.status === "done" && result && (
          <>
            <FileCard
              name={result.file_name}
              icon={isPpt ? <Presentation className="size-5" strokeWidth={1.75} /> : undefined}
              meta={
                <>
                  <span className="block truncate" title={result.message}>{result.message}</span>
                  <span className="block"><GeneratedLabel /></span>
                </>
              }
              actions={
                <Button onClick={() => void download()} loading={downloading}>
                  <Download className="size-4" />
                  下载
                </Button>
              }
            />
            {(result.checks ?? []).length > 0 && (
              <ul className="space-y-1.5 text-body-sm">
                {(result.checks ?? []).map((item) => (
                  <li key={item.key} className="flex items-start gap-2">
                    {item.ok ? <Check className="mt-0.5 size-3.5 shrink-0 text-success" /> : <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />}
                    <span className={item.ok ? "text-muted-foreground" : ""}>{item.text}</span>
                  </li>
                ))}
              </ul>
            )}
            {(result.items ?? []).length > 0 && (
              <Disclosure label={`这一版按意见改了什么（${(result.items ?? []).length} 条）`}>
                <ul className="space-y-1 pt-2 text-body-sm text-muted-foreground">
                  {(result.items ?? []).map((item, index) => <li key={index}>{`${item.location}：${item.action}`}</li>)}
                </ul>
              </Disclosure>
            )}
            {isPpt ? (
              <SlidePreviews result={result} />
            ) : (
              // 几页答辩稿竖着排很长：限高、在框里滚，下面的“按意见再改一版”不被挤到很远
              <div className="max-h-[680px] overflow-y-auto rounded-xl border bg-muted/30 p-2">
                <DocxPreview url={result.file_url} revision={data.id} label="答辩稿预览" />
              </div>
            )}
            <div className="space-y-2 border-t pt-4">
              <Label htmlFor="defense-feedback" className="flex items-center gap-1.5">
                按意见再改一版
                <InfoTip text="写清楚改哪里、怎么改（比如“陈述稿控制在 8 分钟”“第 5 页的要点太多，拆成两页”）。在这一版上改，没提到的地方不动；不另收费。" />
              </Label>
              <Textarea id="defense-feedback" rows={3} value={feedback} onChange={(event) => setFeedback(event.target.value)}
                disabled={data.revisions_left <= 0} placeholder={data.revisions_left > 0 ? "例如：陈述稿再精简一些，创新点讲得具体一点" : "这一份已经改到上限了，还要改请重新生成一份"} />
              {revise.isError && !userCancelled(revise.error) && <p className="text-sm text-destructive">{(revise.error as Error).message}</p>}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Button variant="outline" loading={revise.isPending} disabled={feedback.trim().length < 4 || data.revisions_left <= 0} onClick={() => revise.mutate()}>
                  按意见改一版
                </Button>
                <span className="text-body-sm text-muted-foreground">{`这一份还能改 ${data.revisions_left} 次`}</span>
              </div>
            </div>
          </>
        )}
        {data.parent_id && (
          <TextButton onClick={() => onJob(data.parent_id)}>{`看上一版（第 ${Math.max(1, data.version - 1)} 版）`}</TextButton>
        )}
      </CardContent>
    </Card>
  );
}

/** PPT 每页一张预览图（带令牌取图：<img src> 带不上 Authorization）；按老师模板排的没有预览图，就列每页的要点。 */
function SlidePreviews({ result }: { result: JobResult }) {
  const slides = result.slides ?? [];
  if (result.previews.length) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {result.previews.map((url, index) => (
          <figure key={url} className="space-y-1">
            <AuthImage src={url} alt={slides[index]?.title || `第 ${index + 1} 页`} className="w-full rounded-lg ring-1 ring-border" />
            <figcaption className="truncate text-caption text-muted-foreground">{`${index + 1}. ${slides[index]?.title || ""}`}</figcaption>
          </figure>
        ))}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-body-sm text-muted-foreground">版式下载后看。</p>
      <ol className="space-y-2">
        {slides.map((slide, index) => (
          <li key={index} className="rounded-lg border px-3 py-2 text-body-sm">
            <p className="font-medium">{`${index + 1}. ${slide.title}`}</p>
            {slide.bullets.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
                {slide.bullets.map((bullet, k) => <li key={k}>{bullet}</li>)}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function AuthImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    let objectUrl = "";
    const { token } = readSession();
    fetch(src, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(async (response) => {
        if (response.status === 401 && token) notifyUnauthorized(token);
        if (!response.ok) throw new Error(String(response.status));
        objectUrl = URL.createObjectURL(await response.blob());
        if (live) setUrl(objectUrl);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);
  if (failed) return <div className={cn("grid aspect-video place-items-center bg-muted text-caption text-muted-foreground", className)}>预览没取到</div>;
  if (!url) return <Skeleton className={cn("aspect-video rounded-none", className)} />;
  return <img src={url} alt={alt} className={className} draggable={false} />;
}

function DefenseHistoryEntry({ entry, onOpen }: { entry: HistoryEntry<HistoryInput, HistoryOutput>; onOpen: (jobId: string) => void }) {
  const output = entry.output ?? {};
  return (
    <div className="mt-1.5 space-y-1.5">
      <p className="text-sm font-medium">{output.title || entry.input?.title || "答辩"}</p>
      {entry.summary && <p className="text-xs text-muted-foreground">{entry.summary}</p>}
      {output.message && <p className="line-clamp-2 text-xs text-muted-foreground">{output.message}</p>}
      {output.job_id && (
        <TextButton tone="default" onClick={() => onOpen(output.job_id!)}>
          打开结果
        </TextButton>
      )}
    </div>
  );
}
