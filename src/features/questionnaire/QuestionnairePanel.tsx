import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ClipboardCopy, Download, FileSpreadsheet, Image as ImageIcon, Link2, PenLine, RefreshCw, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingRegion } from "@/components/ui/data-state";
import { LongWait } from "@/components/ui/long-wait";
import { Skeleton } from "@/components/ui/skeleton";
import { Segmented } from "@/components/ui/segmented";
import { ActionBar, FileCard, Surface, SurfaceHeader } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { UploadProgress } from "@/components/ui/upload-progress";
import { ChartsGrid, CleanRules, ProjectSurveyReport } from "@/features/questionnaire/AnalysisExtras";
import { CodebookTable, type CodebookItem } from "@/features/questionnaire/CodebookTable";
import { DesignEditor } from "@/features/questionnaire/DesignEditor";
import { DesignPlan, SpecForm } from "@/features/questionnaire/SpecForm";
import { QuestionnaireThesisNotice } from "@/features/questionnaire/QuestionnaireThesisNotice";
import {
  STATUS_TEXT,
  questionnaireApi,
  type DesignSpec,
  type QuestionnaireDesign,
  type QuestionnaireState,
  type ResultTable,
  type ScreenTable,
} from "@/features/questionnaire/questionnaireApi";
import { copyText } from "@/features/tools/clipboard";
import { userCancelled } from "@/lib/api";
import { downloadFigure } from "@/lib/download";
import { useUploadProgress } from "@/lib/useUpload";
import { useDownload } from "@/components/ui/use-download";
import { cn } from "@/lib/utils";

/** 论文单元里的“问卷与数据”这一步（第九十九批）。问卷论文的正常流程：
 *
 *  ① 出问卷（按题目和研究框架；量表来源只取这篇论文已核验的文献）→ 复制“问卷星导入文本”到问卷星建问卷，或下载 Word 版；
 *  ② 学生自己发放、回收（发放份数、调查时间学生自己填——导出文件里没有）；
 *  ③ 上传问卷星导出的 Excel（按选项序号 / 按选项文本都行），或统计页截图（读出来的数要逐题核对才算数）；
 *  ④ 核对编码表 → 分析（剔除规则与份数如实给出；信度不达标只给正当的诊断）；
 *  ⑤ 确认用于论文：初稿的问卷章按这份真实数据写，表和图都按它出。
 *
 *  系统不替你填问卷、不生成或改动任何答卷：论文里的每个数都来自你上传的数据。卡片沿用单元页的 Surface（实底），不另起材质。 */

const MODES = [
  { value: "online", label: "问卷星在线" },
  { value: "offline", label: "线下纸质" },
  { value: "mixed", label: "线上 + 线下" },
] as const;

function errorText(error: unknown): string {
  return (error as Error)?.message || "没有成功，请再试一次";
}

function useQuestionnaire(projectId: string) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["questionnaire", projectId],
    queryFn: () => questionnaireApi.get(projectId),
    refetchInterval: (q) => ((q.state.data as QuestionnaireState | undefined)?.design_status === "generating" ? 3000 : false),
  });
  const set = (data: QuestionnaireState) => {
    client.setQueryData(["questionnaire", projectId], data);
    client.invalidateQueries({ queryKey: ["project", projectId] });
  };
  return { query, set };
}

function useAction<T>(run: (arg: T) => Promise<QuestionnaireState>, set: (data: QuestionnaireState) => void, done?: string) {
  return useMutation({
    mutationFn: run,
    onSuccess: (data) => {
      set(data);
      if (done) toast.success(done);
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没有成功", errorText(error)); },
    meta: { quiet: true },
  });
}

export function QuestionnairePanel({ projectId, onRevisionRound }: {
  projectId: string;
  /** “按新数据修改”列好清单以后去修改那一步（论文页传） */
  onRevisionRound?: () => void;
}) {
  const { query, set } = useQuestionnaire(projectId);
  const enable = useAction((on: boolean) => questionnaireApi.settings(projectId, { enabled: on }), set);
  const state = query.data;
  if (query.isLoading) {
    return (
      <Surface>
        <LoadingRegion className="space-y-3">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-16 rounded-xl" />
        </LoadingRegion>
      </Surface>
    );
  }
  if (!state) return <Surface><p className="text-sm text-destructive">{errorText(query.error)}</p></Surface>;
  if (!state.enabled) {
    return (
      <Surface className="space-y-4">
        <SurfaceHeader title="问卷与数据" badge={<Badge variant="secondary">不做问卷</Badge>} />
        <p className="text-body-lg leading-7 text-muted-foreground">
          这篇论文现在不做问卷调查。要做的话打开这一步：系统按题目和研究框架出问卷，你发放、回收后上传数据，初稿的问卷章按真实数据写。
        </p>
        {state.suggestion?.suggested && state.suggestion.reason && (
          <p className="text-body-sm leading-6 text-muted-foreground">{`系统建议做问卷：${state.suggestion.reason}`}</p>
        )}
        <ActionBar primary={<Button loading={enable.isPending} onClick={() => enable.mutate(true)}>这篇要做问卷调查</Button>} />
      </Surface>
    );
  }
  return (
    <div className="space-y-6">
      <Surface className="space-y-3">
        <SurfaceHeader
          title="问卷与数据"
          badge={<Badge variant={state.status === "ready" ? "success" : "secondary"}>{STATUS_TEXT[state.status]}</Badge>}
          info="系统出问卷、按你回收的数据出表出图；不会替你填问卷，也不会生成或改动任何答卷。论文里的每个数都来自你上传的数据。"
          actions={!state.confirmed && state.status !== "review" ? (
            <TextButton onClick={() => enable.mutate(false)} disabled={enable.isPending}>不做问卷</TextButton>
          ) : undefined}
        />
        {state.suggestion?.reason && (
          <p className="text-body-sm leading-6 text-muted-foreground">
            {`${state.suggestion.suggested ? "为什么建议做问卷" : "系统的判断"}：${state.suggestion.reason}`}
          </p>
        )}
        {state.next_step && <p className="text-body-lg leading-7">{state.next_step}</p>}
        <QuestionnaireThesisNotice projectId={projectId} update={state.thesis_update} onRound={onRevisionRound} />
        {state.draft_status === "in_progress" && (
          <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning-foreground dark:text-warning">
            初稿正在写，写完之前不能换问卷数据（正在写的这一版用的是你确认时的数据）。
          </p>
        )}
      </Surface>
      <DesignCard projectId={projectId} state={state} set={set} />
      <CollectCard projectId={projectId} state={state} set={set} />
      <DataCard projectId={projectId} state={state} set={set} />
      {state.analysis && <AnalysisCard projectId={projectId} state={state} set={set} />}
    </div>
  );
}

type CardProps = { projectId: string; state: QuestionnaireState; set: (data: QuestionnaireState) => void };

/** ① 问卷：先定参数（调查对象、维度与题数、人口学题、开放题、计划样本量……，系统按题目给建议），再出问卷；出好后可在线修改，
 *  导出问卷星 / 腾讯问卷导入文本或 Word 版，样本量依据与预调查、分析计划一并给出（2026-11-06） */
function DesignCard({ projectId, state, set }: CardProps) {
  const [preview, setPreview] = useState(false);
  const [editor, setEditor] = useState(false);
  const [respec, setRespec] = useState(false);
  const [platform, setPlatform] = useState<"wjx" | "tencent" | "other">("wjx");
  const generate = useAction((spec: DesignSpec) => questionnaireApi.generate(projectId, { spec }), (data) => { set(data); setRespec(false); });
  const save = useAction((next: QuestionnaireDesign) => questionnaireApi.saveDesign(projectId, next),
    (data) => { set(data); setEditor(false); }, "问卷已保存");
  const design = state.design;
  // 按钮转圈、防重复点、下完提示文件名（components/ui/use-download.ts）；key 用文件地址，哪个按钮点的哪个转
  const downloads = useDownload();
  const download = (path: string, name: string) => void downloads.run(path, () => downloadFigure(path, name));
  const counts = state.design_counts;
  const steps = state.import_steps?.[platform] ?? [];
  const showForm = !design || respec;
  return (
    <Surface className="space-y-4">
      <SurfaceHeader title="① 问卷" info="先定参数再出问卷：维度和题项按题目、研究框架和你定的参数出；量表来源只取这篇论文已核验的文献（写“参考某某量表改编”），挑不到就如实写“根据本研究的研究内容设计”。不问姓名、手机号、学号等个人信息。" />
      {state.design_status === "generating" ? (
        // 出问卷在服务器上跑：只说在做什么（10-15 起等待都不报已用几秒、一般要多久）
        <LongWait variant="bare" art="survey" title="正在出问卷"
          detail="按你定的维度、题数和调查对象出题项，量表来源只取这篇论文已核验的文献。" />
      ) : showForm ? (
        <>
          {state.design_status === "error" && <p className="text-sm text-destructive">{state.design_error || "问卷没有生成成功，请重试"}</p>}
          <SpecForm initial={respec ? (state.design_spec ?? state.spec_suggestion) : (state.design_spec ?? state.spec_suggestion)}
            presets={state.demographic_presets ?? []} busy={generate.isPending}
            onSubmit={(spec) => generate.mutate(spec)} onCancel={respec ? () => setRespec(false) : undefined} />
          {!design && <p className="text-body-sm text-muted-foreground">已经有自己的问卷、数据也收回来了？可以跳过这一步，直接在第 ③ 步上传。</p>}
        </>
      ) : design ? (
        <>
          <FileCard
            icon={<FileSpreadsheet className="size-5" strokeWidth={1.75} />}
            name={design.title}
            meta={[
              `${counts?.basic ?? 0} 道基本信息题`,
              design.kind === "scale" ? `${counts?.dimensions ?? 0} 个维度 ${counts?.items ?? 0} 道量表题（${design.scale_points} 点计分）` : "",
              counts?.survey ? `${counts.survey} 道调查题${counts.open ? `（含 ${counts.open} 道开放题）` : ""}` : "",
              `约 ${design.minutes} 分钟填完`,
            ].filter(Boolean).join(" · ")}
            actions={<TextButton onClick={() => setPreview(true)}>看全文</TextButton>}
          />
          {(design.gaps ?? []).map((gap) => (
            <p key={gap} className="rounded-lg bg-warning/10 px-3 py-2 text-body-sm text-warning-foreground dark:text-warning">{gap}</p>
          ))}
          <DesignPlan sample={design.sample} plan={design.plan} />
          <div className="space-y-3">
            <Segmented ariaLabel="导入到哪个平台" value={platform} onChange={setPlatform}
              options={[{ value: "wjx", label: "问卷星" }, { value: "tencent", label: "腾讯问卷" }, { value: "other", label: "其他平台" }]} />
            {platform === "other" ? (
              <ActionBar primary={(
                <Button loading={downloads.busy(questionnaireApi.docxPath(projectId))} onClick={() => download(questionnaireApi.docxPath(projectId), `${design.title}.docx`)}>
                  <Download className="size-4" />
                  下载 Word 版
                </Button>
              )} />
            ) : (
              <ActionBar
                primary={(
                  <Button onClick={() => void copyText((platform === "wjx" ? state.wjx_text : state.tencent_text) || "",
                    platform === "wjx" ? "已复制问卷星导入文本" : "已复制腾讯问卷导入文本")}>
                    <ClipboardCopy className="size-4" />
                    {platform === "wjx" ? "复制问卷星导入文本" : "复制腾讯问卷导入文本"}
                  </Button>
                )}
              >
                <TextButton loading={downloads.busy(questionnaireApi.textPath(projectId)) || downloads.busy(questionnaireApi.tencentPath(projectId))} onClick={() => platform === "wjx"
                  ? download(questionnaireApi.textPath(projectId), `${design.title}-问卷星导入文本.txt`)
                  : download(questionnaireApi.tencentPath(projectId), `${design.title}-腾讯问卷导入文本.txt`)}>
                  <Download />
                  下载导入文本
                </TextButton>
                <TextButton loading={downloads.busy(questionnaireApi.docxPath(projectId))} onClick={() => download(questionnaireApi.docxPath(projectId), `${design.title}.docx`)}>
                  <Download />
                  下载 Word 版
                </TextButton>
              </ActionBar>
            )}
            <ol className="list-decimal space-y-1 pl-5 text-body-sm leading-6 text-muted-foreground">
              {steps.map((step) => <li key={step}>{step}</li>)}
            </ol>
          </div>
          {design.sources.length > 0 && (
            <details className="text-body-sm text-muted-foreground">
              <summary className="cursor-pointer">量表来源（{design.sources.length} 篇文献）</summary>
              <ul className="mt-2 space-y-1">
                {design.sources.map((source) => <li key={source.ref}>{`${source.citation}（${source.dimensions.join("、")}）`}</li>)}
              </ul>
            </details>
          )}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <TextButton onClick={() => setEditor(true)}>
              <PenLine />
              在线修改
            </TextButton>
            <TextButton onClick={() => setRespec(true)} disabled={generate.isPending}>
              <RefreshCw />
              改参数重新出
            </TextButton>
          </div>
          <DesignPreview open={preview} onOpenChange={setPreview} design={design} />
          <DesignEditor open={editor} onOpenChange={setEditor} design={design} saving={save.isPending} onSave={(next) => save.mutate(next)} />
        </>
      ) : null}
    </Surface>
  );
}

function DesignPreview({ open, onOpenChange, design }: { open: boolean; onOpenChange: (open: boolean) => void; design: QuestionnaireDesign }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={design.title} wide>
      <div className="max-h-[70vh] space-y-4 overflow-y-auto text-body leading-7">
        <p>{design.intro}</p>
        {design.instruction && <p className="text-muted-foreground">{`填写说明：${design.instruction}`}</p>}
        {design.parts.map((part) => (
          <section key={part.title} className="space-y-2">
            <h3 className="font-medium">{part.title}</h3>
            {part.type === "scale" ? part.dimensions.map((dim) => (
              <div key={dim.name} className="space-y-1">
                <p className="text-muted-foreground">{`【${dim.name}】${dim.source_text}`}</p>
                <ol className="space-y-1">
                  {dim.items.map((item) => (
                    <li key={item.id}>
                      {`${item.no}．${item.text}`}
                      {item.reverse && <span className="ml-2 text-caption text-muted-foreground">反向题</span>}
                      {item.attention && <span className="ml-2 text-caption text-muted-foreground">注意力检测</span>}
                    </li>
                  ))}
                </ol>
              </div>
            )) : (
              <ol className="space-y-1.5">
                {part.questions.map((question) => (
                  <li key={question.id}>
                    <p>{`${question.no}．${question.text}${question.type === "multiple" ? "（多选）" : ""}`}</p>
                    {question.options.length > 0 && (
                      <p className="text-muted-foreground">{question.options.map((option, i) => `${String.fromCharCode(65 + i)}. ${option}`).join("　")}</p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>
        ))}
      </div>
    </Dialog>
  );
}

/** ② 发放与回收：发放份数、调查时间、发放方式、预调查——都是学生自己知道的事，导出文件里没有 */
function CollectCard({ projectId, state, set }: CardProps) {
  const [distributed, setDistributed] = useState(state.distributed ? String(state.distributed) : "");
  const [period, setPeriod] = useState(state.period || "");
  const [mode, setMode] = useState<string>(state.collection_mode || "online");
  const [pretestDone, setPretestDone] = useState(Boolean(state.design?.pretest?.done));
  const [pretestN, setPretestN] = useState(state.design?.pretest?.n ? String(state.design.pretest.n) : "");
  const [pretestChanges, setPretestChanges] = useState(state.design?.pretest?.changes || "");
  const save = useAction(() => questionnaireApi.settings(projectId, {
    distributed: distributed.trim() ? Number(distributed) : null, period, collection_mode: mode,
    ...(state.design ? { pretest: pretestDone ? { done: true, n: Number(pretestN) || null, changes: pretestChanges } : { done: false } } : {}),
  }), set, "已保存");
  return (
    <Surface className="space-y-4">
      <SurfaceHeader title="② 发放与回收" info="发放份数导出文件里没有，填了论文才写“发放 N 份、回收率 x%”；不填就只写回收份数。预调查做了才填，没做论文里不写。" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="q-distributed">发放份数</Label>
          <Input id="q-distributed" inputMode="numeric" value={distributed} placeholder="例如 180（不知道就空着）"
            onChange={(e) => setDistributed(e.target.value.replace(/[^\d]/g, ""))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="q-period">调查时间</Label>
          <Input id="q-period" value={period} placeholder="例如 2026年3月 或 2026年3月至4月" onChange={(e) => setPeriod(e.target.value)} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>发放方式</Label>
        <Segmented ariaLabel="发放方式" value={mode} onChange={setMode} options={MODES.map((item) => ({ value: item.value, label: item.label }))} />
      </div>
      {state.design && (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-body">
            <input type="checkbox" checked={pretestDone} onChange={(e) => setPretestDone(e.target.checked)} />
            正式发放前做过预调查
          </label>
          {pretestDone && (
            <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
              <Input inputMode="numeric" value={pretestN} placeholder="预调查人数" onChange={(e) => setPretestN(e.target.value.replace(/[^\d]/g, ""))} />
              <Input value={pretestChanges} placeholder="根据预调查改了什么（可空）" onChange={(e) => setPretestChanges(e.target.value)} />
            </div>
          )}
        </div>
      )}
      <ActionBar primary={<Button variant="outline" loading={save.isPending} onClick={() => save.mutate(undefined)}>保存</Button>}>
        {state.analysis && <span className="text-body-sm text-muted-foreground">改了发放份数或调查时间，要重新点一次「分析」。</span>}
      </ActionBar>
    </Surface>
  );
}

/** ③ 上传数据：问卷星导出的 Excel（两种导出都认）、其他平台的 CSV / Excel，或统计页截图（要逐题核对） */
function DataCard({ projectId, state, set }: CardProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const screenInput = useRef<HTMLInputElement>(null);
  // 上传进度（2026-12 收拢）：数据表、截图传着的时候，按钮下面一行“文件名 · 已上传 x% · 取消”，传完换成“正在读…”
  const progress = useUploadProgress();
  const upload = useAction((file: File) => progress.track(file.name, (options) => questionnaireApi.uploadData(projectId, file, options)), set, "数据已上传，核对后点「分析」");
  const screens = useAction(
    (files: File[]) => progress.track(files.map((file) => file.name).join("、"), (options) => questionnaireApi.uploadScreens(projectId, files, options)),
    set,
    "截图读完了，请逐题核对",
  );
  const link = useAction((url: string) => questionnaireApi.link(projectId, url), set, "读到了每题的统计，请逐题核对");
  const [way, setWay] = useState<"export" | "link" | "screens">(state.screens?.source === "link" ? "link" : state.screens ? "screens" : "export");
  const [url, setUrl] = useState(state.screens?.url || "");
  const withdraw = useAction(() => questionnaireApi.withdraw(projectId), set, "已撤下这份数据");
  const skip = useAction((on: boolean) => questionnaireApi.settings(projectId, { skip_data: on }), set);
  const data = state.data;
  const busy = upload.isPending || screens.isPending || link.isPending;
  return (
    <Surface className="space-y-4">
      <SurfaceHeader title="③ 回收的数据" info="三种方式：上传平台导出的原始数据（能做全部分析）；贴平台的公开分享数据报告链接，或上传统计页截图（只有每题的汇总数，只能出频数表和图）。姓名、手机号、IP 等个人信息列会自动丢掉，不存进系统；逐份答卷保留 30 天。" />
      <Segmented ariaLabel="数据从哪来" value={way} onChange={setWay}
        options={[{ value: "export", label: "导出的原始数据" }, { value: "link", label: "分享报告链接" }, { value: "screens", label: "统计截图" }]} />
      <p className="text-body-sm leading-6 text-muted-foreground">
        {way === "export" ? "问卷星「分析&下载 → 下载答卷数据」、腾讯问卷等的数据页导出 Excel / CSV 都认（按选项序号或按选项文本都行）。原始数据能做剔除无效问卷、信度、效度、相关、回归和差异检验。"
          : way === "link" ? "在平台上把统计结果设为公开分享，把链接贴到这里：系统只读这一页里每题的“选项 | 小计 | 比例”，不登录、不填密码。读出来的数要逐题核对；只有汇总数，只能出频数表和图，信度、相关、回归要原始数据。"
            : "截“统计&分析”页里带“选项 | 小计 | 比例”表的部分，可以多张。读出来的数要逐题核对；只有汇总数，只能出频数表和图。"}
      </p>
      {data ? (
        <FileCard
          icon={<FileSpreadsheet className="size-5" strokeWidth={1.75} />}
          name={data.file_name || "问卷数据"}
          meta={`${data.platform_label} · ${data.n_raw} 份答卷 · ${data.export_variant === "index" ? "按选项序号导出" : "按选项文本导出"}${data.from_tool ? " · 来自问卷数据分析工具" : ""}`}
          actions={<TextButton tone="danger" loading={withdraw.isPending} onClick={() => withdraw.mutate(undefined)}><Trash2 />撤下</TextButton>}
        />
      ) : null}
      {data?.design_match && !data.design_match.complete && (
        <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning-foreground dark:text-warning">
          {`有 ${data.design_match.unmatched_columns.length} 列没能对上系统出的问卷${data.design_match.missing.length ? `、问卷里 ${data.design_match.missing.length} 道题没在数据里找到` : ""}：请在下面的编码表里核对题型和维度。`}
        </p>
      )}
      {state.screens && <ScreenReview projectId={projectId} state={state} set={set} />}
      <input ref={fileInput} type="file" accept=".xlsx,.xls,.csv,.tsv" className="hidden"
        onChange={(event) => { const file = event.target.files?.[0]; if (file) upload.mutate(file); event.target.value = ""; }} />
      <input ref={screenInput} type="file" accept="image/png,image/jpeg,image/webp" multiple className="hidden"
        onChange={(event) => { const files = Array.from(event.target.files ?? []); if (files.length) screens.mutate(files); event.target.value = ""; }} />
      {way === "export" && (
        <ActionBar primary={(
          <Button loading={upload.isPending} disabled={busy || state.draft_status === "in_progress"} onClick={() => fileInput.current?.click()}>
            <Upload className="size-4" />
            {data ? "换一份数据" : "上传导出的 Excel / CSV"}
          </Button>
        )} />
      )}
      {way === "link" && (
        <div className="flex flex-wrap items-center gap-2">
          <Input className="min-w-[16rem] flex-1" value={url} placeholder="粘贴问卷星、腾讯问卷等的结果分享链接" aria-label="分享报告链接"
            onChange={(e) => setUrl(e.target.value)} />
          <Button loading={link.isPending} disabled={busy || !url.trim() || state.draft_status === "in_progress"} onClick={() => link.mutate(url.trim())}>
            <Link2 className="size-4" />
            读取
          </Button>
        </div>
      )}
      {way === "screens" && (
        <ActionBar primary={(
          <Button loading={screens.isPending} disabled={busy || state.draft_status === "in_progress"} onClick={() => screenInput.current?.click()}>
            <ImageIcon className="size-4" />
            上传统计截图
          </Button>
        )} />
      )}
      <UploadProgress upload={progress} processingLabel={way === "screens" ? "已上传，正在识别…" : "已上传，正在读文件…"} />
      {!data && !state.screens && (
        <label className="flex items-start gap-2 text-body-sm leading-6 text-muted-foreground">
          <input type="checkbox" className="mt-1.5" checked={state.skip_data} disabled={skip.isPending} onChange={(e) => skip.mutate(e.target.checked)} />
          数据还没收回来，先写初稿：问卷那一章写成调查方案（调查对象、问卷结构、发放与分析方法），不写任何调查结果。数据收回来后上传、确认，再点「按新数据修改」把问卷那一章改成调查结果（不另收费）。
        </label>
      )}
      {data && <CodebookCard projectId={projectId} state={state} set={set} />}
    </Surface>
  );
}

/** 截图读出来的表：逐题对着截图核对（读错的数不能直接用），算术对不上的题标出来，对上了才能确认 */
function ScreenReview({ projectId, state, set }: CardProps) {
  const [tables, setTables] = useState<ScreenTable[]>(state.screens?.tables ?? []);
  useEffect(() => setTables(state.screens?.tables ?? []), [state.screens?.tables]);
  const confirm = useAction(() => questionnaireApi.confirmScreens(projectId, tables), set, "核对无误，已记下");
  const edit = (index: number, patch: Partial<ScreenTable>) => setTables((items) => items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const editOption = (index: number, optionIndex: number, count: string) => edit(index, {
    options: tables[index].options.map((option, i) => (i === optionIndex ? { ...option, count: count === "" ? null : Number(count) } : option)),
  });
  return (
    <div className="space-y-3 rounded-xl bg-muted/50 p-4">
      <p className="text-body leading-6">
        {state.screens?.confirmed ? (
          <span className="inline-flex items-center gap-1.5"><Check className="size-4" />{`${state.screens?.source === "link" ? `${state.screens.platform_label || "平台"}分享页` : "截图"}里的数已核对无误。只有汇总数，论文里只出频数表和图，做不了剔除、信度、效度、相关、回归和差异检验；要做这些请改传导出的原始数据。`}</span>
        ) : state.screens?.source === "link"
          ? `从${state.screens.platform_label || "平台"}分享页读到 ${state.screens.tables.length} 道题：请打开分享页逐题核对“小计”和“本题有效填写人次”，改对后点「核对无误」。`
          : "截图读出来的数可能有错：请对着截图逐题核对“小计”和“本题有效填写人次”，改对后点「核对无误」。"}
      </p>
      {tables.map((table, index) => (
        <div key={table.id} className="space-y-2 rounded-lg bg-background p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-body font-medium">{`${table.no ? `第${table.no}题 ` : ""}${table.title}${table.type === "multiple" ? "（多选）" : ""}`}</span>
            <Segmented ariaLabel="这道题算什么" value={table.role} onChange={(role) => edit(index, { role })}
              options={[{ value: "basic", label: "基本信息" }, { value: "question", label: "调查题" }]} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-body-sm">
            <span className="text-muted-foreground">本题有效填写人次</span>
            <Input className="h-8 w-20" inputMode="numeric" value={table.valid_n ?? ""}
              onChange={(e) => edit(index, { valid_n: e.target.value === "" ? null : Number(e.target.value.replace(/[^\d]/g, "")) })} />
          </div>
          <ul className="grid gap-1 sm:grid-cols-2">
            {table.options.map((option, optionIndex) => (
              <li key={`${option.label}-${optionIndex}`} className="flex items-center gap-2 text-body-sm">
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                <Input className="h-8 w-20" inputMode="numeric" value={option.count ?? ""}
                  onChange={(e) => editOption(index, optionIndex, e.target.value.replace(/[^\d]/g, ""))} />
                <span className="w-14 text-right tabular-nums text-muted-foreground" data-no-convert>
                  {table.valid_n && option.count !== null ? `${((option.count / table.valid_n) * 100).toFixed(2)}%` : "—"}
                </span>
              </li>
            ))}
          </ul>
          {table.issues.length > 0 && <p className="text-body-sm text-warning-foreground dark:text-warning">{table.issues[0]}</p>}
        </div>
      ))}
      {!state.screens?.confirmed && (
        <Button size="sm" loading={confirm.isPending} onClick={() => confirm.mutate(undefined)}>核对无误</Button>
      )}
    </div>
  );
}

/** ④ 核对编码表 → 分析 */
function CodebookCard({ projectId, state, set }: CardProps) {
  const detail = useQuery({ queryKey: ["questionnaire-data", projectId, state.data?.set_id], queryFn: () => questionnaireApi.dataDetail(projectId) });
  const [codebook, setCodebook] = useState<CodebookItem[] | null>(null);
  const [clean, setClean] = useState<Record<string, unknown> | null>(null);
  useEffect(() => { if (detail.data) setCodebook(detail.data.codebook); }, [detail.data]);
  const analyze = useMutation({
    mutationFn: async () => {
      if (codebook) await questionnaireApi.saveCodebook(projectId, codebook);
      if (clean) await questionnaireApi.saveCleanParams(projectId, clean);
      return questionnaireApi.analyze(projectId);
    },
    onSuccess: (data) => { set(data); toast.success("分析好了", "看过结果，没问题就点「确认用于论文」。"); },
    onError: (error) => { if (!userCancelled(error)) toast.error("没有分析成功", errorText(error)); },
    meta: { quiet: true },
  });
  if (detail.isError) return <p className="text-sm text-destructive">{errorText(detail.error)}</p>;
  if (!codebook) return <p className="text-sm text-muted-foreground">正在读编码表…</p>;
  const excludedWithoutReason = codebook.some((item) => item.excluded && !String(item.exclude_reason || "").trim());
  return (
    <div className="space-y-3 border-t border-border/60 pt-4">
      <h3 className="text-body-lg font-medium">④ 核对编码表</h3>
      <p className="text-body-sm leading-6 text-muted-foreground">
        用系统出的问卷回收的数据，题型、维度、反向题已经按问卷对好了，扫一眼就行；自己的问卷要核对：量表题填“维度”，做回归的把自变量、因变量标好，
        反向题勾上（数值越大越不认同的题）。删题只是不进量表统计，答卷不动，要写理由。
      </p>
      <CodebookTable codebook={codebook} onChange={setCodebook} allowExclude />
      {detail.data && <CleanRules projectId={projectId} initial={detail.data.clean_params} onChange={setClean} />}
      <ActionBar primary={(
        <Button loading={analyze.isPending} disabled={excludedWithoutReason || state.draft_status === "in_progress"} onClick={() => analyze.mutate()}>
          {state.analysis ? "重新分析" : "分析"}
        </Button>
      )}>
        {excludedWithoutReason && <span className="text-body-sm text-destructive">删掉的题要写理由</span>}
      </ActionBar>
    </div>
  );
}

const FLAG_TEXT: Record<string, string> = {
  too_fast: "作答时间过短", too_slow: "作答时间过长", attention_failed: "注意力检测未通过", same_answer: "量表题全选同一项",
  periodic_pattern: "答案呈周期性规律", high_missing: "缺答过多",
};

/** ⑤ 结果与确认 */
function AnalysisCard({ projectId, state, set }: CardProps) {
  const analysis = state.analysis!;
  const confirm = useAction(() => questionnaireApi.confirm(projectId), set, "已确认用于论文");
  const [showTables, setShowTables] = useState(false);
  const confirmedCurrent = state.confirmed && !state.confirmed.stale;
  return (
    <Surface className="space-y-4">
      <SurfaceHeader title="⑤ 结果与确认" info="确认后，初稿的问卷章按这份数据写：调查设计与实施、样本特征、各题或各维度结果、信效度与相关回归，表和图都按它出，正文里的数字也只能引用这些。" />
      <div className="grid gap-3 text-sm sm:grid-cols-3">
        {analysis.distributed ? <Stat label="发放问卷" value={analysis.distributed} /> : null}
        <Stat label="回收问卷" value={analysis.n_raw} />
        <Stat label={analysis.source === "export" ? "有效问卷" : "统计人次"} value={analysis.n_valid} />
      </div>
      {analysis.dropped_by && Object.keys(analysis.dropped_by).length > 0 && (
        <p className="text-body-sm text-muted-foreground">
          {`剔除 ${analysis.dropped} 份：` + Object.entries(analysis.dropped_by).map(([key, value]) => `${FLAG_TEXT[key] ?? key} ${value} 份`).join("、")}
        </p>
      )}
      {analysis.method_sentence && (
        <p className="rounded-lg bg-muted/50 p-3 text-body-sm leading-6"><span className="font-medium">论文里会这样写：</span>{analysis.method_sentence}</p>
      )}
      {analysis.notes.length > 0 && <ul className="space-y-1 text-body-sm text-muted-foreground">{analysis.notes.map((note) => <li key={note}>{`· ${note}`}</li>)}</ul>}
      {analysis.reliability_diagnostics.length > 0 && (
        <div className="space-y-2 rounded-lg bg-warning/10 p-3 text-body-sm leading-6">
          <p className="font-medium">有维度信度没到 0.7：按下面的建议处理（不能改答卷）</p>
          {analysis.reliability_diagnostics.map((item) => (
            <div key={item.construct}>
              <p>{`「${item.construct}」α = ${item.alpha ?? "—"}（${item.n_items} 题）`}</p>
              <ul className="list-disc pl-5">
                {item.issues.map((issue) => <li key={issue.var_id}>{issue.advice}</li>)}
                {item.advice.map((advice) => <li key={advice}>{advice}</li>)}
              </ul>
            </div>
          ))}
        </div>
      )}
      {analysis.warnings.filter((warning) => !warning.startsWith("以下维度信度")).map((warning) => (
        <p key={warning} className="text-body-sm text-warning-foreground dark:text-warning">{warning}</p>
      ))}
      {analysis.has_report
        ? <ProjectSurveyReport projectId={projectId} version={analysis.analyzed_at} />
        : (analysis.charts ?? []).some((chart) => chart.rendered) && <ChartsGrid projectId={projectId} version={analysis.analyzed_at} />}
      {analysis.tables.length > 0 && (
        <TextButton onClick={() => setShowTables((value) => !value)}>{showTables ? "收起统计表" : `看统计表（${analysis.tables.length} 张）`}</TextButton>
      )}
      {showTables && <div className="space-y-5">{analysis.tables.map((table) => <MiniTable key={table.id} table={table} />)}</div>}
      <ActionBar primary={(
        <Button loading={confirm.isPending} disabled={Boolean(confirmedCurrent) || state.draft_status === "in_progress"
          || (analysis.source !== "export" && !state.screens?.confirmed)} onClick={() => confirm.mutate(undefined)}>
          {confirmedCurrent ? <><Check className="size-4" />已确认用于论文</> : "确认用于论文"}
        </Button>
      )}>
        {state.confirmed?.stale && <span className="text-body-sm text-muted-foreground">分析结果比上次确认的新，确认后初稿按新的写。</span>}
      </ActionBar>
    </Surface>
  );
}

function Stat({ label, value }: { label: string; value: number | null | undefined }) {
  return (
    <div className="rounded-xl bg-muted/50 px-4 py-3">
      <div className="text-caption text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold tabular-nums" data-no-convert>{value ?? "—"}</div>
    </div>
  );
}

function MiniTable({ table }: { table: ResultTable }) {
  return (
    <div className="space-y-1.5">
      <h4 className="text-body font-medium">{table.title}</h4>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-body-sm">
          <thead>
            <tr className="border-y-2 border-foreground">{table.columns.map((column, i) => <th key={i} className="px-2 py-1 text-left font-medium">{column}</th>)}</tr>
          </thead>
          <tbody>
            {table.rows.map((row, ri) => (
              <tr key={ri} className={cn(ri === table.rows.length - 1 && "border-b-2 border-foreground")}>
                {row.map((cell, ci) => <td key={ci} className="whitespace-nowrap px-2 py-1">{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.note && <p className="text-caption text-muted-foreground">{table.note}</p>}
    </div>
  );
}
