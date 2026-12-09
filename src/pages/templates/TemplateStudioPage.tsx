import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { api } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";
import { appHref } from "@/lib/embedMode";
import { DocxPreview } from "@/components/DocxPreview";
import { bjNowParts } from "@/lib/time";
import { BackLink } from "@/components/BackLink";
import { SchoolCrest } from "@/components/SchoolCrest";
import { SchoolPicker } from "@/components/SchoolPicker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/infotip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LongWait } from "@/components/ui/long-wait";
import { Spinner } from "@/components/ui/spinner";
import { UploadProgress } from "@/components/ui/upload-progress";
import { uploadBusyLabel, useUploadProgress } from "@/lib/useUpload";
import { IntroTitle } from "@/components/ui/page-intro";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import {
  MajorPicker,
  ParameterSectionEditor,
  PreviewStrip,
  RecognitionReview,
  emptyDecision,
  type ParameterValues,
  type RecognitionDecision,
} from "@/features/templates/TemplateParts";
import {
  RecognitionEvidenceCard,
  TemplateFilesPicker,
  appendTemplateFiles,
  parameterEvidenceHints,
  type PickedFile,
} from "@/features/templates/TemplateFiles";
import {
  MODE_LABEL,
  openAuthorizedPdf,
  reviewBadge,
  type PageCandidate,
  type TemplateDetail,
  type TemplateMeta,
  type TemplateMode,
  type TemplatePage,
} from "@/features/templates/templateApi";
import { SubmitRow } from "@/components/ui/submit-row";
import { FillFormatEditor, FillFormatSample } from "@/features/project/FillFormatEditor";

/** 模板工作台：新建（/templates/new?mode=parameters|recognized）与编辑（/templates/:presetId）。
 *
 * 两条路都做成三步：填基本信息 → 定格式（填参数 / 核对识别结果）→ 发布。每一步都有预览，
 * 每一步的默认值都能直接用——客户最多改几项，不用面对整张参数表。 */

type Basics = { template_name: string; school: string; major: string; academic_year: string; document_type: string; description: string };

function useMeta() {
  return useQuery({ queryKey: ["template-meta"], queryFn: () => api.get<TemplateMeta>("/templates/meta"), staleTime: 10 * 60 * 1000 });
}

/** 学年按北京日期：9 月起算下一届 */
function defaultYear() {
  const now = bjNowParts();
  return String(now.month >= 9 ? now.year + 1 : now.year);
}

export function TemplateStudioPage() {
  const { presetId } = useParams();
  const [search] = useSearchParams();
  const mode = (search.get("mode") === "recognized" ? "recognized" : "parameters") as TemplateMode;
  if (!presetId || presetId === "new") return <CreateFlow mode={mode} />;
  return <EditFlow presetId={presetId} />;
}

// ---------- 基本信息 ----------

function BasicsForm({ value, onChange, meta }: { value: Basics; onChange: (next: Basics) => void; meta?: TemplateMeta }) {
  const set = (patch: Partial<Basics>) => onChange({ ...value, ...patch });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor="tpl-name">模板名称</Label>
        <Input id="tpl-name" value={value.template_name} placeholder="例如：武汉大学 2026 届本科毕业设计" onChange={(e) => set({ template_name: e.target.value })} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="tpl-school">学校</Label>
        <SchoolPicker id="tpl-school" value={value.school} onChange={(school) => set({ school })} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="tpl-major">专业（可留空）</Label>
        <MajorPicker id="tpl-major" value={value.major} onChange={(major) => set({ major })} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="tpl-year">适用年份 / 学期</Label>
        <Input id="tpl-year" value={value.academic_year} placeholder="2026 或 2025-2026 春" onChange={(e) => set({ academic_year: e.target.value })} />
      </div>
      <div className="space-y-2">
        <Label>文档类型</Label>
        <Select value={value.document_type} onValueChange={(document_type) => set({ document_type })} options={(meta?.document_types ?? [{ id: "thesis", name: "全文" }]).map((item) => ({ value: item.id, label: item.name }))} />
      </div>
      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor="tpl-desc">说明（给别人看的一句话）</Label>
        <Textarea id="tpl-desc" rows={2} value={value.description} placeholder="例如：教务处 2026 年 3 月发布的版本，封面含校徽" onChange={(e) => set({ description: e.target.value })} />
      </div>
    </div>
  );
}

// ---------- 新建 ----------

// 一整句写成一个字符串：JSX 里跨行的中文会在行间多出空格，英文词典也按整段对
const RECOGNIZE_INTRO =
  "把学校发的文件传上来，系统认出字体、字号、行距、页边距这些格式，你核对一遍就能用来生成论文。" +
  "一次最多 5 份：学校模板、格式规范（Word 或 PDF）、上一届的成品论文。几份一起认更准：规范里写明的要求优先，" +
  "其次学校模板，再次上一届成品；几份对不上的地方会标出来让你选。上一届成品只用来量格式，里面的姓名、题目和正文不会保存。";

function CreateFlow({ mode }: { mode: TemplateMode }) {
  const navigate = useNavigate();
  const meta = useMeta();
  const client = useQueryClient();
  const [basics, setBasics] = useState<Basics>({ template_name: "", school: "", major: "", academic_year: defaultYear(), document_type: "thesis", description: "" });
  const [quickStart, setQuickStart] = useState("");
  // 第九十八批 F：学校模板、格式规范、上一届成品一次最多 5 份，每份标用途（默认交给系统判）
  const [files, setFiles] = useState<PickedFile[]>([]);

  const ready = basics.template_name.trim() && basics.school.trim() && (mode === "parameters" ? true : files.length > 0);

  const createParameters = useMutation({
    mutationFn: () => {
      const starter = meta.data?.quick_starts.find((item) => item.id === quickStart) ?? meta.data?.quick_starts[0];
      return api.post<TemplateDetail>("/templates/parameters", { ...basics, parameters: starter?.parameters ?? meta.data?.defaults ?? {} });
    },
    onSuccess: (detail) => {
      client.invalidateQueries({ queryKey: ["template-library"] });
      toast.success("模板已建好", "先看看预览，需要就改几项参数，再上传封面等专页。");
      navigate(`/templates/${encodeURIComponent(detail.id)}`, { replace: true });
    },
  });
  // 上传进度（2026-12 等待反馈补齐）：几份模板、规范、上一届成品一起传，慢网要一会儿；传完才进“正在识别”
  const progress = useUploadProgress();
  const sending = progress.active && progress.ratio !== 1;
  const recognize = useMutation({
    mutationFn: () => {
      const form = new FormData();
      appendTemplateFiles(form, files);
      Object.entries(basics).forEach(([key, value]) => form.append(key, value));
      const label = files.length > 1 ? `${files.length} 份文件` : "模板文件";
      return progress.track(label, (options) => api.upload<TemplateDetail>("/templates/recognize", form, options));
    },
    onSuccess: (detail) => {
      client.invalidateQueries({ queryKey: ["template-library"] });
      // 只有一份学校模板：照它原样排，核对各部位；几份合起来：建成参数模板，核对对不上的几项
      if (detail.mode === "parameters") toast.success("识别完成", "几份文件对不上的地方已标出来，请在「识别依据」里确认。");
      else toast.success("识别完成", "请逐项核对识别结果：对的点「对」，不对的改一下。");
      // 识别时的提醒只在这一次的回包里：带到编辑页去显示（对账 P2-41：以前跳转后读详情接口，提醒就丢了）
      navigate(`/templates/${encodeURIComponent(detail.id)}`, { replace: true, state: { analysisWarnings: detail.analysis_warnings ?? [] } });
    },
  });
  const busy = createParameters.isPending || recognize.isPending;

  useEffect(() => {
    if (!quickStart && meta.data?.quick_starts[0]) setQuickStart(meta.data.quick_starts[0].id);
  }, [meta.data, quickStart]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        {/* 全站同一个「返回」；电脑上带面包屑「全部功能 › 格式模板库 › 新建参数模板」 */}
        <BackLink title={mode === "parameters" ? "新建参数模板" : "上传学校模板识别"} />
        {mode === "parameters" ? (
          <h1 className="text-2xl font-semibold tracking-tight">新建参数模板</h1>
        ) : (
          <IntroTitle pageKey="template-recognize" title="上传学校模板识别" intro={RECOGNIZE_INTRO} />
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{mode === "parameters" ? "模板信息" : "1. 模板信息"}</CardTitle>
        </CardHeader>
        <CardContent>
          <BasicsForm value={basics} onChange={setBasics} meta={meta.data} />
        </CardContent>
      </Card>

      {/* 参数模板一律从常见默认起步（建好后每一项都能改），不再让人先做一道选择题 */}
      {mode === "recognized" && (
        <Card>
          <CardHeader>
            <CardTitle>2. 上传学校的文件</CardTitle>
            <CardDescription>
              学校模板、格式规范、上一届的成品论文都可以传，几份一起认更准。只传一份学校模板就照它原样排版。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <TemplateFilesPicker files={files} onChange={setFiles} disabled={recognize.isPending} />
            <p className="text-xs leading-5 text-muted-foreground">
              用途可以不选，系统会按内容判断；PDF 只读里面写的格式要求。上一届成品只用来量格式，里面的姓名、题目和正文不会保存。
            </p>
          </CardContent>
        </Card>
      )}

      <SubmitRow hint={!ready ? `请先填模板名称、选学校${mode === "recognized" ? "并添加文件" : ""}` : undefined}>
        <Button loading={busy} disabled={!ready} onClick={() => (mode === "parameters" ? createParameters.mutate() : recognize.mutate())}>
          {mode === "parameters" ? "建好并进入调整" : "上传并识别"}
        </Button>
      </SubmitRow>
      {sending && <UploadProgress upload={progress} className="rounded-xl bg-muted/40 px-4 py-3" />}
      {/* 识别是一个请求等到底：文件传完以后才出这一块（不报时长） */}
      <LongWait
        active={recognize.isPending && !sending}
        art="scan"
        title={files.length > 1 ? `正在识别 ${files.length} 份文件` : "正在识别模板"}
        detail="读页边距、字体字号、各级标题、页眉页脚和目录样式；几份一起认时，规范里写明的优先，其次学校模板，再次上一届成品。"
      />
    </div>
  );
}

// ---------- 编辑 ----------

function EditFlow({ presetId }: { presetId: string }) {
  const client = useQueryClient();
  const location = useLocation();
  const meta = useMeta();
  // 学校表单：保存填写格式后右栏的示例填写重新排一遍
  const [sampleRevision, setSampleRevision] = useState("0");
  const detail = useQuery({ queryKey: ["template-detail", presetId], queryFn: () => api.get<TemplateDetail>(`/templates/${encodeURIComponent(presetId)}`) });
  const refresh = () => {
    client.invalidateQueries({ queryKey: ["template-detail", presetId] });
    client.invalidateQueries({ queryKey: ["template-library"] });
    client.invalidateQueries({ queryKey: ["template-preview"] });
  };

  const share = useMutation({
    mutationFn: () => api.post(`/templates/${encodeURIComponent(presetId)}/share`),
    onSuccess: () => { toast.success("已提交发布申请", "审核通过后所有人都能选用这套模板。"); refresh(); },
  });
  const remove = useMutation({
    mutationFn: () => api.del(`/templates/${encodeURIComponent(presetId)}`),
    // 整页回到模板库（清掉这一页的状态）；地址按 basename 拼，白标嵌入里留在 /embed/ 下
    onSuccess: () => { toast.success("模板已删除"); window.location.assign(appHref("/templates")); },
  });

  // 读的时候、读不到的时候左上角也要有「返回」：模板删了、链接不对，客户得有路回模板库
  if (detail.isLoading) {
    return (
      <div>
        <BackLink />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (detail.error || !detail.data) {
    return (
      <div>
        <BackLink />
        <p className="text-sm text-destructive">{(detail.error as Error)?.message || "模板不存在"}</p>
      </div>
    );
  }
  const row = detail.data;
  const badge = reviewBadge(row);
  const readOnly = !row.can_edit;
  const uploadNotes = ((location.state as { analysisWarnings?: string[] } | null)?.analysisWarnings ?? []).filter(Boolean);

  return (
    <div className="space-y-6">
      <div>
      {/* 全站同一个「返回」；电脑上带面包屑「全部功能 › 格式模板库 › 模板名」 */}
      <BackLink title={row.template_name} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          {row.school && <SchoolCrest school={row.school} className="mt-0.5 size-12 text-base" />}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{row.template_name}</h1>
              <Badge variant={badge.variant}>{badge.label}</Badge>
              <Badge variant="outline">{row.stage_form ? "学校表单" : MODE_LABEL[row.mode]}</Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {[row.school, row.major || "全校通用", row.academic_year ? `${row.academic_year} 适用` : ""].filter(Boolean).join(" · ")}
              {!row.is_owner && ` · ${row.creator_label}`}
            </p>
          </div>
        </div>
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            {/* 自己用不需要任何操作：母版造好即可用。「发布」只有一个意思：给所有人用（管理员审核）。
                像写好的范文（share_check.ok=false）就不摆按钮，原因在下面说（第九十批隐私止血） */}
            {row.template_status === "ready" && (row.review_status === "" || row.review_status === "rejected") && row.share_check?.ok !== false && (
              <Button loading={share.isPending} onClick={() => share.mutate()}>发布给所有人</Button>
            )}
            {/* 删除是次要动作：灰字、悬停才变红（2026-10-14 以前一直是红字，和旁边的主按钮抢眼） */}
            <Button variant="ghost" className="text-muted-foreground hover:text-destructive" loading={remove.isPending} onClick={async () => { if (await confirmAction({ title: "删除这套模板？", description: "删除后模板库里就没有它了。已被你的论文或订单用过的模板不能删除，可以撤回共享。", confirmLabel: "删除", tone: "danger" })) remove.mutate(); }}>删除</Button>
          </div>
        )}
      </div>
      </div>

      {row.template_status !== "ready" && row.readiness_labels?.length > 0 && (
        <div className="rounded-xl border border-warning/60 bg-warning/10 px-4 py-3 text-sm">
          <p className="font-medium">还不能用来生成：</p>
          <p className="text-muted-foreground">{row.readiness_labels.join("；")}</p>
        </div>
      )}
      {row.review_status === "rejected" && row.review_note && (
        <div className="rounded-xl border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">共享申请被驳回</p>
          <p className="text-muted-foreground">{row.review_note}</p>
        </div>
      )}
      {!readOnly && row.template_status === "ready" && row.share_check?.ok === false && (
        // 自己照常用；只是不能共享给别人：里面有上一届的姓名、学号或正文
        <div className="rounded-xl border border-warning/60 bg-warning/10 px-4 py-3 text-sm">
          <p className="font-medium">这套模板只能自己用，暂不能共享</p>
          <p className="text-muted-foreground">{row.share_check.message}</p>
          {(row.share_check.reasons ?? []).length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">{(row.share_check.reasons ?? []).join("；")}</p>
          )}
        </div>
      )}

      {/* 窄屏也给列一个 minmax(0,1fr)：以前只有 lg 起才写，手机上一列是 auto，里面 794px 宽的 Word 预览把整页撑到 860px、
          横着能拖（2026-10-14） */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-6">
          {!readOnly && <MetadataCard row={row} onSaved={refresh} meta={meta.data} />}
          {row.stage_form ? (
            // 学校表单（任务书 / 开题报告 / 文献综述）：没有参数表和论文部位，能看能改的是“填进表里的字是什么格式”
            <StageFormFormatCard row={row} onSaved={() => { setSampleRevision(String(Date.now())); refresh(); }} />
          ) : row.mode === "parameters" ? (
            <>
              {/* 第九十八批 F：几份文件识别出来的参数模板：先看用到了哪些文件、哪几项对不上 */}
              {!readOnly && row.recognition_evidence && (
                <RecognitionEvidenceCard row={row} evidence={row.recognition_evidence} meta={meta.data} onChanged={refresh} notes={uploadNotes} />
              )}
              <PagesCard row={row} meta={meta.data} onChanged={refresh} readOnly={readOnly} />
              <ParametersCard row={row} meta={meta.data} onSaved={refresh} readOnly={readOnly} />
            </>
          ) : (
            <>
              <RecognitionCard row={row} onChanged={refresh} readOnly={readOnly} />
              {!readOnly && row.recognition?.parameterEvidence && (
                <RecognitionEvidenceCard row={row} evidence={row.recognition.parameterEvidence} meta={meta.data} onChanged={refresh} showAll />
              )}
            </>
          )}
        </div>
        {/* 电脑上右栏的预览吸在顶上、自己滚（2026-10-14：以前预览和逐页样稿整列铺开，比左栏长一大截，改左边参数时预览早滚没了） */}
        <aside className="min-w-0 space-y-6 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain">
          <Card className="gap-3 py-4">
            <CardContent className="space-y-4">
              {row.stage_form ? (
                // 学校表单的预览：用示例文字（写明是虚构的）填一遍的效果，保存填写格式后跟着更新。别人共享的表单先另存再看
                readOnly ? (
                  <p className="text-xs leading-5 text-muted-foreground">这是别人共享的学校表单。把它另存为你自己的之后，可以在这里看用示例文字填出来的效果。</p>
                ) : (
                  <FillFormatSample templateId={presetId} revision={`${row.updated_at || ""}-${sampleRevision}`} />
                )
              ) : readOnly ? (
                // 别人的共享模板：只看系统样稿——服务端按这套模板的格式用示例文字排的逐页图，没有封面、声明页，也没有
                // 模板文件里的字（第九十批隐私止血：上传的常是上一届的成品，以前这里看到的就是人家的封面和正文）。
                // 母版原件和整份 PDF 只给创建者（代理防爬 2026-10-06）
                row.has_master ? (
                  <div className="space-y-2">
                    <PreviewStrip base={`/api/v1/templates/${encodeURIComponent(presetId)}/preview`} title="系统样稿" allowPdf={false} />
                    <p className="text-xs text-muted-foreground">
                      按这套模板的格式用示例文字排的，用来看字体、字号、行距和页边距；封面、声明等学校专页按学校原版保留，这里不显示。
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">还没有模板。</p>
                )
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium">模板预览</p>
                    {/* 没有母版就没有 PDF：按钮不摆出来（以前照样摆着，点了只报状态码，对账 P2-45） */}
                    {row.has_master && (
                      <Button size="sm" variant="outline" onClick={() => void openAuthorizedPdf(`/api/v1/templates/${encodeURIComponent(presetId)}/preview.pdf`)}>
                        打开 PDF
                      </Button>
                    )}
                  </div>
                  {row.has_master ? (
                    <DocxPreview url={`/api/v1/templates/${encodeURIComponent(presetId)}/master.docx`} revision={String(row.updated_at || "")} />
                  ) : (
                    <p className="text-xs text-muted-foreground">还没有模板。</p>
                  )}
                </div>
              )}
              {/* 按母版排的样稿只给看得到原样的人；别人那边和上面的系统样稿是同一份，不重复摆 */}
              {!row.stage_form && !readOnly && row.template_status === "ready" && (
                <PreviewStrip base={`/api/v1/templates/${encodeURIComponent(presetId)}/sample`} title="样稿（示例文章填进去的效果）" emptyHint="样稿要在发布后才能生成。" />
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}

const FILL_FORMAT_INTRO =
  "学校的任务书、开题报告、文献综述是一张固定的表，系统生成时把内容填进表里。这里管的是填进去的字长什么样：字体、字号、行距、段前段后、首行缩进、对齐。" +
  "系统先照学校原表认了一遍（每栏「识别到」的那一行）；觉得不对就改：上面改全表统一的正文格式，下面可以给个别栏目单独设。" +
  "改过的随时能恢复识别值；右边能看用示例文字填出来的效果。只改字的格式，表里的文字、表格线和行列都不动。";

/** 学校表单的「填写格式」：识别到的格式、全表默认、个别栏目单独设（同一个组件也在论文那一步的抽屉里、后台模板库里）。 */
function StageFormFormatCard({ row, onSaved }: { row: TemplateDetail; onSaved: () => void }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const copy = useMutation({
    mutationFn: () => api.post<{ template: { id: string }; already: boolean }>(`/stage-forms/templates/${encodeURIComponent(row.id)}/copy`),
    onSuccess: (result) => {
      client.invalidateQueries({ queryKey: ["template-library"] });
      toast.success(result.already ? "你已经存过一份，打开的是那一份" : "已另存到「我的模板」", "改的只是你这一份，别人的原件不受影响。");
      navigate(`/templates/${encodeURIComponent(result.template.id)}`);
    },
  });
  return (
    <Card>
      <CardHeader>
        {/* 功能块标题旁的 ⓘ：和页面标题的 IntroTitle 同一个约定（这里是卡片标题，不再出一个 h1） */}
        <CardTitle className="flex items-center gap-1.5">
          填写格式
          <InfoTip text={FILL_FORMAT_INTRO} />
        </CardTitle>
        <CardDescription>
          {`这张表认出 ${row.stage_form?.fields ?? 0} 栏。下面是生成时每一栏会填成的格式，不对的可以改。`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <FillFormatEditor templateId={row.id} onSaved={onSaved} onCopy={() => copy.mutate()} copying={copy.isPending} />
      </CardContent>
    </Card>
  );
}

function MetadataCard({ row, onSaved, meta }: { row: TemplateDetail; onSaved: () => void; meta?: TemplateMeta }) {
  const [open, setOpen] = useState(false);
  const [basics, setBasics] = useState<Basics>({ template_name: row.template_name, school: row.school, major: row.major, academic_year: row.academic_year, document_type: row.document_type, description: row.description });
  const save = useMutation({
    mutationFn: () => api.patch(`/templates/${encodeURIComponent(row.id)}`, basics),
    onSuccess: () => { toast.success("已保存"); setOpen(false); onSaved(); },
  });
  if (!open) {
    return (
      <div className="flex items-center justify-between rounded-xl border px-4 py-3 text-sm">
        <span className="text-muted-foreground">{row.description || "没有说明"}</span>
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>改名称 / 学校 / 年份</Button>
      </div>
    );
  }
  return (
    <Card>
      <CardHeader><CardTitle>基本信息</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <BasicsForm value={basics} onChange={setBasics} meta={meta} />
        <div className="flex gap-2">
          <Button size="sm" loading={save.isPending} onClick={() => save.mutate()}>保存</Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>取消</Button>
        </div>
      </CardContent>
    </Card>
  );
}

function PagesCard({ row, meta, onChanged, readOnly }: { row: TemplateDetail; meta?: TemplateMeta; onChanged: () => void; readOnly: boolean }) {
  const [busyKind, setBusyKind] = useState("");
  const [lastPlaceholders, setLastPlaceholders] = useState<{ label: string; auto: boolean }[] | null>(null);
  const kinds = meta?.page_kinds ?? [];
  const pageProgress = useUploadProgress();
  // 每种专页一行、一个上传位：选了文件就直接加入母版。以前是“先选种类、再拖文件、再点加入”
  // 三步，而且列表里只见得到已传的那一种，用户以为只能传一个。
  const upload = useMutation({
    mutationFn: ({ kind, file }: { kind: string; file: File }) => {
      setBusyKind(kind);
      const form = new FormData();
      form.append("file", file);
      form.append("kind", kind);
      return pageProgress.track(file.name, (options) =>
        api.upload<{ page: TemplatePage; placeholders: { label: string; auto: boolean }[] }>(`/templates/${encodeURIComponent(row.id)}/pages`, form, options));
    },
    onSuccess: (result) => {
      setLastPlaceholders(result.placeholders);
      toast.success("已加入模板");
      onChanged();
    },
    onSettled: () => setBusyKind(""),
  });
  const remove = useMutation({
    mutationFn: (pageId: string) => api.del(`/templates/${encodeURIComponent(row.id)}/pages/${encodeURIComponent(pageId)}`),
    onSuccess: () => { toast.success("已移除，模板已重新生成"); onChanged(); },
  });
  const pages = row.pages ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>学校专页：封面、声明页、任务书封面…</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* 卡片里的列表用浅底分组、不再描边（框套框，2026-10-14）；专页名一列放宽到 7rem，“授权书 / 使用授权说明”不再折成两行 */}
        <ul className="divide-y divide-border/60 rounded-xl bg-muted/40">
          {kinds.map((k) => {
            const page = pages.find((item) => item.kind === k.id);
            return (
              <li key={k.id} className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
                <span className="w-28 shrink-0 font-medium">{k.name}</span>
                {page ? (
                  <>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                      {/* 文件名只给创建者（里面常带着姓名、学号）；别人只看到“已上传” */}
                      {page.filename || "已上传"}
                      {page.placeholders.length > 0 && ` · 自动填：${page.placeholders.join("、")}`}
                    </span>
                    {!readOnly && <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive" loading={remove.isPending && remove.variables === page.id} disabled={remove.isPending} onClick={() => remove.mutate(page.id)}>移除</Button>}
                  </>
                ) : readOnly ? (
                  <span className="flex-1 text-muted-foreground">未上传</span>
                ) : (
                  <label className="flex flex-1 cursor-pointer items-center justify-center rounded-lg border border-dashed border-foreground/15 bg-background/60 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground">
                    {busyKind === k.id ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Spinner size="xs" />
                        {uploadBusyLabel(pageProgress, "正在加入模板…")}
                      </span>
                    ) : "选择 .docx 文件"}
                    <input
                      type="file"
                      accept=".docx"
                      className="hidden"
                      disabled={upload.isPending}
                      onChange={(event) => {
                        const chosen = event.target.files?.[0];
                        if (chosen) upload.mutate({ kind: k.id, file: chosen });
                        event.target.value = "";
                      }}
                    />
                  </label>
                )}
              </li>
            );
          })}
        </ul>
        {lastPlaceholders && lastPlaceholders.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            刚上传这页里认到：
            {lastPlaceholders.map((item) => (
              <Badge key={item.label} variant={item.auto ? "secondary" : "outline"}>{item.label}{item.auto ? "" : "（不会自动填）"}</Badge>
            ))}
          </div>
        )}
        {!readOnly && <PageCandidatesPanel row={row} meta={meta} onChanged={onChanged} />}
      </CardContent>
    </Card>
  );
}

/** 第九十七批 B：上传学校的整份模板，系统切出封面、声明页（已清空上面填写的内容），客户逐页确认后才加入模板。 */
function PageCandidatesPanel({ row, meta, onChanged }: { row: TemplateDetail; meta?: TemplateMeta; onChanged: () => void }) {
  const client = useQueryClient();
  const base = `/templates/${encodeURIComponent(row.id)}/page-candidates`;
  const queryKey = ["template-page-candidates", row.id];
  const candidates = useQuery({ queryKey, queryFn: () => api.get<{ candidates: PageCandidate[] }>(base) });
  const refresh = () => client.invalidateQueries({ queryKey });
  const kindName = (kind: string) => meta?.page_kinds.find((item) => item.id === kind)?.name ?? "固定页";
  const extractProgress = useUploadProgress();
  const extract = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return extractProgress.track(file.name, (options) => api.upload<{ candidates: PageCandidate[]; dropped: number; message: string }>(base, form, options));
    },
    onSuccess: (result) => {
      refresh();
      if (result.message) toast.info(result.message);
      else toast.success(`取出了 ${result.candidates.length} 页`, "上面填过的内容已清空，逐页确认后加入模板。");
    },
  });
  const accept = useMutation({
    mutationFn: (candidateId: string) => api.post(`${base}/${encodeURIComponent(candidateId)}/accept`),
    onSuccess: () => { toast.success("已加入模板"); refresh(); onChanged(); },
  });
  const discard = useMutation({
    mutationFn: (candidateId: string) => api.del(`${base}/${encodeURIComponent(candidateId)}`),
    onSuccess: refresh,
  });
  const items = candidates.data?.candidates ?? [];
  return (
    <div className="space-y-2 rounded-xl border border-dashed px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm">
          有学校发的整份模板？上传后自动取出封面、声明页，不用一页一页另存。
          <span className="block text-xs text-muted-foreground">上面填过的姓名、学号、题目会先清空，确认后才加入模板。</span>
        </p>
        <label className="cursor-pointer rounded-lg border px-3 py-1.5 text-xs transition-colors hover:border-foreground/40">
          {extract.isPending ? (
            <span className="inline-flex items-center gap-1.5">
              <Spinner size="xs" />
              {uploadBusyLabel(extractProgress, "正在取出封面、声明页…")}
            </span>
          ) : "上传整份模板"}
          <input
            type="file"
            accept=".docx"
            className="hidden"
            disabled={extract.isPending}
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              if (chosen) extract.mutate(chosen);
              event.target.value = "";
            }}
          />
        </label>
      </div>
      {items.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              <span className="w-24 shrink-0 font-medium">{kindName(item.kind)}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {item.title}
                {item.position === "back" ? " · 放在最后" : ""}
                {item.placeholders.length > 0 && ` · 自动填：${item.placeholders.join("、")}`}
              </span>
              <Button size="sm" loading={accept.isPending && accept.variables === item.id} disabled={accept.isPending} onClick={() => accept.mutate(item.id)}>用这一页</Button>
              <Button size="sm" variant="ghost" loading={discard.isPending && discard.variables === item.id} disabled={discard.isPending} onClick={() => discard.mutate(item.id)}>不用</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ParametersCard({ row, meta, onSaved, readOnly }: { row: TemplateDetail; meta?: TemplateMeta; onSaved: () => void; readOnly: boolean }) {
  const [values, setValues] = useState<ParameterValues>(row.parameters ?? {});
  const [dirty, setDirty] = useState(false);
  useEffect(() => { setValues(row.parameters ?? {}); setDirty(false); }, [row.parameters]);
  const save = useMutation({
    mutationFn: () => api.put<TemplateDetail>(`/templates/${encodeURIComponent(row.id)}/parameters`, { parameters: values }),
    // 服务端改完参数会自己重新发布给你（对账 P2-44：以前提示“需要重新发布”，其实不用）；没发布成就照实说
    onSuccess: (detail) => {
      if (detail.template_status === "ready") toast.success("参数已保存，模板已重新生成", "马上就能用来生成。");
      else toast.info("参数已保存，但模板还差一点才能用", detail.readiness_labels?.join("；") || "原因见页面上方。");
      setDirty(false);
      onSaved();
    },
  });
  const sections = meta?.schema.sections ?? [];
  // 第九十八批 F：由几份文件识别来的：每项下面一行小号灰字写依据哪份文件
  const hints = useMemo(() => (readOnly ? undefined : parameterEvidenceHints(row.recognition_evidence)), [readOnly, row.recognition_evidence]);
  const applyQuickStart = (id: string) => {
    const starter = meta?.quick_starts.find((item) => item.id === id);
    if (!starter) return;
    setValues(starter.parameters);
    setDirty(true);
  };
  const changed = useMemo(() => Object.keys(values).filter((key) => JSON.stringify(values[key]) !== JSON.stringify((meta?.defaults ?? {})[key])).length, [values, meta]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>格式参数</CardTitle>
        {changed > 0 && <CardDescription>{`已改 ${changed} 项`}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-3">
        {!readOnly && meta && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            一键换成：
            {meta.quick_starts.map((item) => (
              <Button key={item.id} size="sm" variant="outline" onClick={() => applyQuickStart(item.id)}>{item.name.split("：")[0]}</Button>
            ))}
          </div>
        )}
        {sections.length === 0 && <Skeleton className="h-24" />}
        {sections.map((section) => (
          <ParameterSectionEditor key={section.id} section={section} values={values} hints={hints} onChange={(key, value) => { setValues((prev) => ({ ...prev, [key]: value })); setDirty(true); }} />
        ))}
        {!readOnly && (
          <div className="glass-menu sticky bottom-4 flex items-center gap-3 rounded-2xl px-4 py-3">
            <Button loading={save.isPending} disabled={!dirty} onClick={() => save.mutate()}>保存参数并重新生成模板</Button>
            {dirty && <span className="text-xs text-muted-foreground">有未保存的改动</span>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function RecognitionCard({ row, onChanged, readOnly }: { row: TemplateDetail; onChanged: () => void; readOnly: boolean }) {
  const location = useLocation();
  const uploadWarnings = ((location.state as { analysisWarnings?: string[] } | null)?.analysisWarnings ?? []).filter(Boolean);
  const warnings = row.analysis_warnings?.length ? row.analysis_warnings : uploadWarnings;
  const [decision, setDecision] = useState<RecognitionDecision>(emptyDecision());
  const [result, setResult] = useState<{ published: boolean; error: string } | null>(null);
  const recognition = row.recognition;
  const confirm = useMutation({
    mutationFn: () => api.post<TemplateDetail>(`/templates/${encodeURIComponent(row.id)}/recognition/confirm`, {
      slots: decision.slots,
      headingModes: Object.keys(decision.headingModes).length ? decision.headingModes : undefined,
      headingsConfirmed: true,
      citationMode: decision.citationMode || undefined,
      fixedPagesConfirmed: decision.fixedPagesConfirmed,
      publish: true,
    }),
    onSuccess: (detail) => {
      setDecision(emptyDecision());
      setResult({ published: Boolean(detail.published), error: detail.publish_error || "" });
      if (detail.published) toast.success("已发布", "识别结果已确认，这套模板可以用来生成了。");
      else toast.info("已保存你的修正，但还不能发布", detail.publish_error || "");
      onChanged();
    },
  });
  const rerun = useMutation({
    mutationFn: (useAi: boolean) => api.post(`/templates/${encodeURIComponent(row.id)}/recognition/auto?use_ai=${useAi}`),
    onSuccess: () => { toast.success("已重新识别"); onChanged(); },
  });
  if (!recognition) {
    return readOnly ? null : <Skeleton className="h-40" />;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>核对识别结果</CardTitle>
        {warnings.length ? <CardDescription>{warnings.join("；")}</CardDescription> : null}
      </CardHeader>
      <CardContent className="space-y-6">
        <RecognitionReview recognition={recognition} decision={decision} onChange={setDecision} />
        {result && !result.published && result.error && (
          <div className="rounded-xl border border-warning/60 bg-warning/10 px-4 py-3 text-sm">
            <p className="font-medium">还差一点才能发布</p>
            <p className="text-muted-foreground">{result.error}</p>
          </div>
        )}
        {!readOnly && (
          <div className="glass-menu sticky bottom-4 flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3">
            <Button loading={confirm.isPending} onClick={() => confirm.mutate()}>
              {row.template_status === "ready" ? "保存修正并重新发布" : "确认无误，发布"}
            </Button>
            <Button size="sm" variant="ghost" loading={rerun.isPending && rerun.variables === false} disabled={rerun.isPending} onClick={() => rerun.mutate(false)}>重新自动识别</Button>
            <Button size="sm" variant="ghost" loading={rerun.isPending && rerun.variables === true} disabled={rerun.isPending} onClick={() => rerun.mutate(true)}>深度识别</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
