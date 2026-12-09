import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, FileText, TableProperties, Type, Upload } from "lucide-react";

import { api, userCancelled } from "@/lib/api";
import { chipClass } from "@/lib/segmented";
import { useUploadProgress } from "@/lib/useUpload";
import { Badge } from "@/components/ui/badge";
import { FillFormatEditor } from "@/features/project/FillFormatEditor";
import { STAGE_NAMES } from "@/features/project/stageMeta";
import { choiceClass } from "@/components/ui/choice";
import { Button } from "@/components/ui/button";
import { UploadProgress } from "@/components/ui/upload-progress";
import { InfoTip } from "@/components/ui/infotip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LongWait } from "@/components/ui/long-wait";
import type { MoreMenuItem } from "@/components/ui/more-menu";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { SummaryRow } from "@/components/ui/summary-row";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";

/** 任务书 / 开题报告用哪一份学校表单。
 *
 * 学校的任务书、开题报告大多是一张固定表格，老师要的是"往原表里填"。这里让学生：选学校已有的表单、
 * 上传学校的空白表单（或学长填过的样例、整本手册），系统认出"栏目图"——每一栏在哪一格、是学生写的正文
 * 还是老师签字的栏、字数要求多少——学生看一眼栏目清单，认错的类别可以改。生成时按栏目写、填回原表，
 * 行列、合并、字体原样，老师栏留空。什么都不选就是通用排版，和以前一样。
 *
 * 卡片上只有一行摘要（"格式：通用排版 · 用学校表格"）；换表单、看栏目都在侧边抽屉里。 */

type Budget = { target: number; min: number | null; max: number | null; source: string };
type FormField = {
  id: string;
  label: string;
  name: string;
  category: "basic" | "student" | "teacher" | "checkbox";
  category_label: string;
  segment: string;
  topics: string[];
  basic_label: string;
  constraint: string;
  format: string;
  options: string[];
  selected: string[];
  multi: boolean;
  has_text: boolean;
  budget: Budget | null;
  parts: string[];
  /** 格内的小标题（带层级）：leaf = 要填的位置，budget = 分到这一项的字数；老栏目图没有 */
  subfields?: { id: string; label: string; level: number; leaf: boolean; budget: number | null; slots: string[] }[];
  /** 学校留的占位行（“①”“第一部分：”）：按这个样式分条写 */
  slots?: string[];
  /** 和上一栏在同一个格子里 */
  same_cell?: boolean;
  location: string;
};
type Rerecognized = { before: number; after: number; added: string[]; removed: string[]; subfields: number; changed: boolean };
type FormMap = {
  document_kind: string;
  document_label: string;
  fields: FormField[];
  page_limit: string;
  page_rules: string[];
  font: string;
  references: Record<string, { present: boolean; placement: string; field_id: string; count: number; min_count: number | null; min_foreign: number | null }>;
  warnings: string[];
  /** 改没改过填写格式（字体、字号、行距……） */
  fill_format_changed?: boolean;
  /** 早先识别的栏目图（不认一个格子里的多级小标题），可以重新识别 */
  outdated?: boolean;
  counts: Record<string, number>;
  /** 从表单本身（标题 / 页眉 / 表头）认出的学校；老栏目图没有 */
  school?: { name: string; source: string };
};
type TemplateSummary = { id: string; name: string; school: string; mode: string; visibility: string; is_owner: boolean; can_edit: boolean; kinds: string[]; map: FormMap };
type Candidate = { id: string; name: string; school: string; is_owner: boolean; shared: boolean; document_kind: string; fields: number; mode: string };
type Skeleton = { id: string; kind: string; name: string; sections: { id: string; label: string; default: boolean }[]; teacher: string[] };
type KindView = { template_id: string; current: TemplateSummary | null; note: string; candidates: Candidate[] };
/** 模板记在哪所学校名下：user 学生填的 / form 表单上认出的 / unit 单元的学校 */
type SchoolChoice = { name: string; source: "user" | "form" | "unit" | ""; detected: string; label: string };
type StageFormsView = { kinds: Record<string, KindView>; skeletons: Skeleton[]; uploaded?: TemplateSummary; also_set?: string[]; school?: SchoolChoice };
/** POST /stage-forms/{kind}/detect：上传前先认一遍（不存） */
type DetectResult = { kind: string; document_kind: string; kinds: string[]; school: string; school_source: string; school_text: string; unit_school: string; fields: number };

const SCHOOL_SOURCE_NAME: Record<string, string> = { title: "标题", header: "页眉", table: "表头" };

const KIND_NAME = STAGE_NAMES;
const SEGMENT_NAME: Record<string, string> = { front: "封面", ...STAGE_NAMES };
const CATEGORY_OPTIONS = [
  { value: "student", label: "学生正文（系统写）" },
  { value: "basic", label: "基本信息（系统填）" },
  { value: "checkbox", label: "勾选框" },
  { value: "teacher", label: "老师 / 学院栏（留空）" },
];
const PLACEMENT_LABEL: Record<string, string> = {
  field: "单独一栏", combined: "写在合并的那一栏末尾", review_tail: "写在文献综述末尾", none: "不写参考文献",
};

const INTRO = (
  <span className="block space-y-1.5">
    <span className="block">很多学校的任务书、开题报告、文献综述是一张固定的表格，老师要你照原表填，不能改样式。</span>
    <span className="block">在这里上传学校发的空白表（学长填过的也行，整本毕业设计手册也行），系统会认出每一栏：哪些是你要写的正文、哪些是老师签字的地方、每栏要写多少字、能不能加页。</span>
    <span className="block">生成时系统按栏目写好、原样填回学校的表格里，老师的栏留空。没有表就不用管，系统按通用格式排版。</span>
  </span>
);

/** 学校表单这一套拆开给环节卡片摆：row 是卡片上的一行摘要（没开工 / 失败时摆出来），
 *  menuItems 是放进「⋯」的"更换学校表单""查看栏目"（做完了就不占卡片的地方），warnings 永远摆出来，sheets 是两个抽屉。
 *  active 为假时不拉数据、什么都不给（上传顶掉的、正在生成的环节不摆学校表单，和以前一样）。 */
export function useStageFormPicker({ projectId, kind, active }: { projectId: string; kind: string; active: boolean }) {
  const client = useQueryClient();
  const [choosing, setChoosing] = useState(false);
  const [reviewing, setReviewing] = useState<TemplateSummary | null>(null);
  // 调整填写格式（填进表里的字的字体、字号、行距……）：开着的是哪一套表单
  const [formatting, setFormatting] = useState<string | null>(null);
  // 别人共享的表单不能直接改：另存一份成自己的、这一步改用那一份，再接着改
  const copyForm = useMutation({
    mutationFn: async (templateId: string) => {
      const copied = await api.post<{ template: TemplateSummary; already: boolean }>(`/stage-forms/templates/${encodeURIComponent(templateId)}/copy`);
      const data = await api.put<StageFormsView>(`/projects/${projectId}/stage-forms/${kind}`, { template_id: copied.template.id });
      return { copied, data };
    },
    onSuccess: ({ copied, data }) => {
      client.setQueryData(["stage-forms", projectId], data);
      client.invalidateQueries({ queryKey: ["project", projectId] });
      setFormatting(copied.template.id);
      toast.success("已另存为你的表单", "这一步改用你这一份了；改的只是你的，别人的原件不受影响。");
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没有另存成", (error as Error).message); },
    meta: { quiet: true },
  });
  const query = useQuery({
    queryKey: ["stage-forms", projectId],
    queryFn: () => api.get<StageFormsView>(`/projects/${projectId}/stage-forms`),
    enabled: active,
  });
  const view = query.data?.kinds?.[kind];
  const current = view?.current ?? null;
  const name = KIND_NAME[kind] ?? kind;

  const refresh = (data: StageFormsView) => {
    client.setQueryData(["stage-forms", projectId], data);
    client.invalidateQueries({ queryKey: ["project", projectId] });
  };

  const empty = { row: null, warnings: null, menuItems: [] as MoreMenuItem[], sheets: null };
  if (!active || query.isLoading) return empty;
  if (query.error) {
    return {
      ...empty,
      row: <p className="text-body-sm text-muted-foreground">学校表单的信息暂时读不出来：{(query.error as Error).message}</p>,
    };
  }

  const counts = current?.map.counts ?? {};
  const detail = current ? (
    <span className="block space-y-1">
      <span className="block">{`认出 ${current.map.fields.length} 栏：正文 ${counts.student ?? 0} · 基本信息 ${counts.basic ?? 0} · 勾选 ${counts.checkbox ?? 0} · 老师栏 ${counts.teacher ?? 0}`}</span>
      {current.map.page_limit && <span className="block">{`篇幅：${current.map.page_limit}`}</span>}
      <span className="block text-muted-foreground">生成时按栏目写好、原样填回这张表，老师的栏留空。</span>
    </span>
  ) : (
    view?.note ? <span className="block space-y-1.5"><span className="block">{view.note}</span>{INTRO}</span> : INTRO
  );

  const label = current ? `${current.name || "学校表单"}${current.map.document_kind === "handbook" ? "（整本手册）" : ""}` : "通用排版";
  const row = current ? (
    <SummaryRow
      label="格式"
      info={detail}
      action="查看栏目"
      onAction={() => setReviewing(current)}
      extra={
        <>
          <TextButton onClick={() => setFormatting(current.id)}>调整填写格式</TextButton>
          <TextButton onClick={() => setChoosing(true)}>更换</TextButton>
        </>
      }
    >
      {`${label} · ${current.map.fields.length} 栏`}
    </SummaryRow>
  ) : (
    <SummaryRow label="格式" info={detail} action="用学校表格" onAction={() => setChoosing(true)}>
      {label}
    </SummaryRow>
  );
  const warnings = current?.map.warnings?.length ? (
    <div className="space-y-1">
      {current.map.warnings.map((w) => (
        <p key={w} className="flex items-start gap-1.5 text-body-sm text-foreground">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />
          {w}
        </p>
      ))}
    </div>
  ) : null;
  const menuItems: MoreMenuItem[] = [
    { key: "form-choose", label: current ? "更换学校表单" : "用学校表格", icon: FileText, hint: label, onSelect: () => setChoosing(true) },
    ...(current ? [
      { key: "form-fields", label: "查看表单栏目", icon: TableProperties, onSelect: () => setReviewing(current) },
      { key: "form-format", label: "调整填写格式", icon: Type, hint: current.map.fill_format_changed ? "已改" : undefined, onSelect: () => setFormatting(current.id) },
    ] : []),
  ];

  const sheets = (
    <>
      <ChooseSheet
        open={choosing}
        onOpenChange={setChoosing}
        projectId={projectId}
        kind={kind}
        name={name}
        view={view}
        skeletons={(query.data?.skeletons ?? []).filter((s) => s.kind === kind)}
        onDone={(data) => {
          refresh(data);
          setChoosing(false);
          if (data.uploaded) {
            setReviewing(data.uploaded);
            if (data.also_set?.length) {
              toast.success("整本手册", `${data.also_set.map((k) => KIND_NAME[k]).join("、")}也用这本手册，两段会填在同一本里。`);
            }
          }
        }}
      />
      {reviewing && (
        <FieldListSheet
          summary={reviewing}
          kind={kind}
          onClose={() => setReviewing(null)}
          onSaved={() => {
            query.refetch();
          }}
          onFormat={() => {
            const id = reviewing.id;
            setReviewing(null);
            setFormatting(id);
          }}
        />
      )}
      <Sheet
        open={Boolean(formatting)}
        onOpenChange={(value) => { if (!value) setFormatting(null); }}
        title="填写格式"
        description={
          <span className="flex items-center gap-1.5">
            {`${name}填进表里的字用什么字体、字号、行距`}
            <InfoTip text="系统先照学校原表认了一遍；不对的在这里改：上面是全表统一的正文格式，下面可以给个别栏目单独设。只改字的格式，表里的文字、表格线和行列都不动。" />
          </span>
        }
        className="sm:w-[min(680px,calc(100vw-2rem))]"
      >
        {formatting && (
          <FillFormatEditor
            key={formatting}
            templateId={formatting}
            preview="below"
            onSaved={() => { query.refetch(); }}
            onCopy={() => copyForm.mutate(formatting)}
            copying={copyForm.isPending}
          />
        )}
      </Sheet>
    </>
  );

  return {
    row: (
      <div className="space-y-1.5">
        {row}
        {warnings}
      </div>
    ),
    warnings,
    menuItems,
    sheets,
  };
}

function ChooseSheet({
  open,
  onOpenChange,
  projectId,
  kind,
  name,
  view,
  skeletons,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  kind: string;
  name: string;
  view: KindView | undefined;
  skeletons: Skeleton[];
  onDone: (data: StageFormsView) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const skeleton = skeletons[0];
  const [sections, setSections] = useState<string[] | null>(null);
  const [pageLimit, setPageLimit] = useState("none");
  // 选了文件先认一遍：学校框默认填表单上认出的校名，学生确认（或改、或补填）后再上传
  const [staged, setStaged] = useState<{ file: File; detected: DetectResult } | null>(null);
  const [school, setSchool] = useState("");
  useEffect(() => {
    // 抽屉关上（上传完、选了别的、点了关闭）：选好的文件不留到下一次
    if (!open) {
      setStaged(null);
      setSchool("");
    }
  }, [open]);
  const picked = sections ?? (skeleton?.sections.filter((s) => s.default).map((s) => s.id) ?? []);

  const select = useMutation({
    mutationFn: (templateId: string) => api.put<StageFormsView>(`/projects/${projectId}/stage-forms/${kind}`, { template_id: templateId }),
    onSuccess: (data, templateId) => {
      onDone(data);
      toast.success(templateId ? `${name}会照这份表单填` : `${name}改回通用排版`);
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没有换成", (error as Error).message); },
    meta: { quiet: true },
  });
  // 上传进度（2026-12 等待反馈补齐）：整本毕业设计手册动辄几十 MB，先看到传了多少，传完再进“正在识别”
  const progress = useUploadProgress();
  const sending = progress.active && progress.ratio !== 1;
  const detect = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file, file.name);
      return progress.track(file.name, (options) => api.upload<DetectResult>(`/projects/${projectId}/stage-forms/${kind}/detect`, form, options));
    },
    onSuccess: (data, file) => {
      setStaged({ file, detected: data });
      setSchool(data.school || "");
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("这份文件没认出表单", (error as Error).message); },
    meta: { quiet: true },
  });
  const upload = useMutation({
    mutationFn: ({ file, school: given }: { file: File; school: string }) => {
      const form = new FormData();
      form.append("file", file, file.name);
      if (given.trim()) form.append("school", given.trim());
      return progress.track(file.name, (options) => api.upload<StageFormsView>(`/projects/${projectId}/stage-forms/${kind}/upload`, form, options));
    },
    onSuccess: (data) => {
      onDone(data);
      toast.success("表单认出来了", `${data.school?.name ? `记在「${data.school.name}」名下。` : ""}看一眼栏目清单，认错的类别可以改。`);
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("这份文件没认出表单", (error as Error).message); },
    meta: { quiet: true },
  });
  const build = useMutation({
    mutationFn: () =>
      api.post<StageFormsView>(`/projects/${projectId}/stage-forms/${kind}/skeleton`, {
        skeleton: skeleton?.id,
        sections: picked,
        references: picked.includes("references"),
        page_limit: pageLimit === "none" ? "" : pageLimit,
      }),
    onSuccess: (data) => {
      onDone(data);
      toast.success("通用表单建好了");
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没有建成", (error as Error).message); },
    meta: { quiet: true },
  });
  const busy = select.isPending || upload.isPending || build.isPending || detect.isPending;
  const detected = staged?.detected;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={`${name}用哪一份表单`}
      footer={
        <TextButton loading={select.isPending && select.variables === ""} disabled={busy || !view?.template_id} onClick={() => select.mutate("")}>
          不用学校表单（通用排版）
        </TextButton>
      }
    >
      <div className="space-y-7">
        <section className="space-y-3">
          <h3 className="flex items-center gap-1.5 text-body-lg font-medium">
            上传学校的表单
            <InfoTip text="空白表、学长填过的样例、学校发的整本毕业设计手册都可以，只收 Word（.docx 或老版 .doc）。别人的姓名、学号、正文不会带进你的表里。" />
          </h3>
          <input
            ref={inputRef}
            type="file"
            accept=".docx,.doc"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              if (!/\.docx?$/i.test(file.name)) {
                toast.error("只接受 Word 文件（.docx 或 .doc）");
                return;
              }
              detect.mutate(file);
            }}
          />
          {staged && detected ? (
            <div className="space-y-3 rounded-xl bg-muted/60 p-4 animate-in fade-in slide-in-from-top-1 duration-200" data-testid="stage-form-school">
              <p className="truncate text-body-sm text-muted-foreground">
                {`${staged.file.name} · 认出 ${detected.fields} 栏${detected.document_kind === "handbook" ? " · 整本手册" : ""}`}
              </p>
              <div className="space-y-1.5">
                <Label htmlFor={`stage-form-school-${kind}`} className="text-body-sm font-normal text-muted-foreground">
                  学校
                  <InfoTip
                    text={detected.school
                      ? `从表单${SCHOOL_SOURCE_NAME[detected.school_source] ?? ""}上认出「${detected.school}」，模板按它起名；不对就改。`
                      : `表单上没认出是哪所学校的，请填一下${detected.unit_school ? `（不填就用这篇论文的学校「${detected.unit_school}」）` : ""}。`}
                  />
                </Label>
                <Input
                  id={`stage-form-school-${kind}`}
                  value={school}
                  maxLength={64}
                  placeholder={(detected.school || detected.unit_school) ? `不填就记在「${detected.school || detected.unit_school}」名下` : "这张表是哪所学校的"}
                  onChange={(event) => setSchool(event.target.value)}
                />
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <Button size="sm" loading={upload.isPending} disabled={busy} onClick={() => upload.mutate({ file: staged.file, school })}>
                  <Upload className="size-4" />
                  确认上传
                </Button>
                <TextButton disabled={busy} onClick={() => { setStaged(null); setSchool(""); inputRef.current?.click(); }}>
                  换一份
                </TextButton>
              </div>
            </div>
          ) : (
            <Button size="sm" loading={detect.isPending} disabled={busy} onClick={() => inputRef.current?.click()}>
              <Upload className="size-4" />
              上传学校表单
            </Button>
          )}
          {sending && <UploadProgress upload={progress} className="rounded-xl bg-muted/40 px-4 py-3" />}
          {/* 认表单里的栏目要等一会儿：说在做什么（不报已用几秒、一般要多久）；文件还在传的时候先看上面的进度条 */}
          <LongWait active={(detect.isPending || upload.isPending) && !sending} art="scan" title="正在识别学校表单"
            detail="读表格里有哪些栏目、哪些要填、各栏多大，生成时照原表一格格填。" />
        </section>

        {(view?.candidates.length ?? 0) > 0 && (
          <section className="space-y-3">
            <h3 className="text-body-lg font-medium">用已有的表单</h3>
            <ul className="grid gap-1.5">
              {view!.candidates.map((item) => {
                const active = view!.template_id === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => select.mutate(item.id)}
                      aria-pressed={active}
                      className={choiceClass({ active, className: "flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5" })}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm">{item.name || "学校表单"}</span>
                        <span className="block text-body-sm text-muted-foreground">
                          {[item.school, item.document_kind === "handbook" ? "整本手册" : "", `${item.fields} 栏`].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="flex shrink-0 gap-1">
                        {/* 黑白小签（2026-10-14）：“正在用”“共享”都不是成功状态，不用绿色 */}
                        {active && <Badge variant="default">正在用</Badge>}
                        {(item.is_owner || item.shared) && <Badge variant="secondary">{item.is_owner ? "我的" : "共享"}</Badge>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {skeleton && (
          <section className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-body-lg font-medium">
              学校没有表格：用通用骨架
              <InfoTip text={`勾上要的栏目，系统按常见样式（${skeleton.name}）做一张表再填。${skeleton.teacher.length > 0 ? `表尾带「${skeleton.teacher.join("」「")}」，留空给老师。` : ""}`} />
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {skeleton.sections.map((sec) => {
                const on = picked.includes(sec.id);
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setSections(on ? picked.filter((x) => x !== sec.id) : [...picked, sec.id])}
                    aria-pressed={on}
                    className={chipClass({ active: on, outlined: true, className: "min-h-7 px-2.5 text-xs" })}
                  >
                    {on && <Check className="size-3" strokeWidth={2.5} />}
                    {sec.label}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-body-sm text-muted-foreground">篇幅</span>
              <div className="w-40">
                <Select
                  size="sm"
                  value={pageLimit}
                  onValueChange={setPageLimit}
                  options={[
                    { value: "none", label: "不限页" },
                    { value: "1", label: "保持一页" },
                    { value: "1.5", label: "一页半" },
                    { value: "2", label: "不超过两页" },
                  ]}
                />
              </div>
              <Button size="sm" variant="outline" loading={build.isPending} disabled={busy || picked.length === 0} onClick={() => build.mutate()}>
                用这个骨架
              </Button>
            </div>
          </section>
        )}
      </div>
    </Sheet>
  );
}

function FieldListSheet({ summary, kind, onClose, onSaved, onFormat }: { summary: TemplateSummary; kind: string; onClose: () => void; onSaved: () => void; onFormat: () => void }) {
  const [categories, setCategories] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const map = summary.map;
  const dirty = Object.keys(categories).length > 0 || Object.keys(selected).length > 0;
  const save = useMutation({
    mutationFn: () =>
      api.patch<TemplateSummary>(`/stage-forms/templates/${summary.id}`, {
        fields: map.fields
          .filter((f) => categories[f.id] || selected[f.id])
          .map((f) => ({ id: f.id, ...(categories[f.id] ? { category: categories[f.id] } : {}), ...(selected[f.id] ? { selected: selected[f.id] } : {}) })),
      }),
    onSuccess: () => {
      toast.success("栏目清单已保存", "下次生成按改过的来。");
      onSaved();
      onClose();
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没有保存", (error as Error).message); },
    meta: { quiet: true },
  });
  // 早先识别的表单按现在的规则重新认一遍（改过的类别、勾选、填写格式带过去）
  const rerecognize = useMutation({
    mutationFn: () => api.post<TemplateSummary & { rerecognized: Rerecognized }>(`/stage-forms/templates/${summary.id}/rerecognize`),
    onSuccess: (data) => {
      const r = data.rerecognized;
      setCategories({});
      setSelected({});
      if (r.changed) toast.success("已重新识别", r.added.length ? `多认出 ${r.added.length} 栏，下次生成按新的栏目来。` : "栏目里的小标题认得更细了，下次生成按新的来。");
      else toast.success("已重新识别", "栏目没有变化。");
      onSaved();
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没有重新识别", (error as Error).message); },
    meta: { quiet: true },
  });
  const refs = map.references?.[kind];
  const segments = Array.from(new Set(map.fields.map((f) => f.segment)));
  const facts = [
    map.page_limit ? `篇幅：${map.page_limit}` : "",
    map.font ? `字体：${map.font}` : "",
    refs ? `参考文献：${refs.present ? `${PLACEMENT_LABEL[refs.placement] ?? refs.placement}，${refs.count} 条` : "这份表没有文献栏，不写"}${refs.min_count ? `（学校要求不少于 ${refs.min_count} 篇）` : ""}` : "",
  ].filter(Boolean);

  return (
    <Sheet
      open
      onOpenChange={(value) => { if (!value) onClose(); }}
      title={summary.name || "学校表单"}
      description={
        <span className="flex items-center gap-1.5">
          {`系统认出的 ${map.fields.length} 栏`}
          <InfoTip text="类别认错了可以改：改成“老师 / 学院栏”的系统就不写。" />
        </span>
      }
      footer={
        <>
          <span className="mr-auto flex items-center gap-3 text-body-sm text-muted-foreground">
            {!summary.can_edit && <span>别人共享的表单，只能看</span>}
            {/* 字体、字号、行距不在这张清单里改：另一个抽屉（有没改的先放着，这里没保存的类别改动不带过去） */}
            {!dirty && <TextButton onClick={onFormat}>调整填写格式</TextButton>}
          </span>
          <Button variant="outline" onClick={onClose}>{dirty ? "不改了" : "关闭"}</Button>
          {summary.can_edit && (
            <Button loading={save.isPending} disabled={!dirty} onClick={() => save.mutate()}>
              保存栏目
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-5 text-sm">
        {facts.length > 0 && <p className="text-body-sm leading-5 text-muted-foreground">{facts.join(" · ")}</p>}
        {map.outdated && summary.can_edit && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm leading-5 text-muted-foreground">
            <span>这套表单是早先识别的。重新识别后，一个格子里有几个小标题的会逐个小标题填写。</span>
            <TextButton loading={rerecognize.isPending} disabled={dirty} onClick={() => rerecognize.mutate()}>
              重新识别栏目
            </TextButton>
          </p>
        )}
        {segments.map((segment) => (
          <div key={segment} className="space-y-1.5">
            {segments.length > 1 && <h3 className="text-body-sm font-medium text-muted-foreground">{SEGMENT_NAME[segment] ?? segment}</h3>}
            <ul className="divide-y divide-border/60">
              {map.fields.filter((f) => f.segment === segment).map((f) => {
                const category = categories[f.id] ?? f.category;
                const choice = selected[f.id] ?? f.selected;
                const facts = [
                  f.location + (f.same_cell ? "（和上一栏在同一格里）" : ""),
                  category === "basic" && f.basic_label ? `填：${f.basic_label}` : "",
                  f.topics.join("、"),
                  f.constraint,
                  f.slots?.length ? "按学校给的条目格式分条写" : "",
                ].filter(Boolean).join(" · ");
                const subfields = f.subfields ?? [];
                const layered = subfields.some((s) => s.id);
                return (
                  <li key={f.id} className="space-y-2 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <p className="flex min-w-0 items-center gap-1.5 font-medium">
                        <span className="truncate">{f.label || f.name}</span>
                        {facts && <InfoTip text={facts} />}
                      </p>
                      <div className="w-44 shrink-0">
                        <Select
                          size="sm"
                          value={category}
                          disabled={!summary.can_edit}
                          onValueChange={(value) => setCategories({ ...categories, [f.id]: value })}
                          options={CATEGORY_OPTIONS}
                        />
                      </div>
                    </div>
                    {category === "student" && f.budget && (
                      <p className="text-body-sm text-muted-foreground">
                        {`计划写约 ${f.budget.target} 字`}
                        {f.budget.min ? `（不少于 ${f.budget.min}）` : ""}
                        {f.budget.max ? `（不超过 ${f.budget.max}）` : ""}
                      </p>
                    )}
                    {layered ? (
                      // 格内的小标题按层级列出来：每个要填的位置各有各的字数，逐个填
                      <ul className="space-y-0.5 text-body-sm text-muted-foreground" aria-label="格内小标题">
                        {subfields.map((s, index) => (
                          <li key={s.id || index} className={`flex items-baseline gap-2 ${s.level >= 3 ? "pl-11" : s.level === 2 ? "pl-7" : "pl-3"}`}>
                            <span className="min-w-0 truncate">{s.label}</span>
                            {category === "student" && s.leaf && s.budget ? <span className="shrink-0">{`约 ${s.budget} 字`}</span> : null}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      f.parts.length > 0 && <p className="text-body-sm text-muted-foreground">{`格内小标题：${f.parts.join(" / ")}`}</p>
                    )}
                    {category === "teacher" && f.has_text && <p className="text-body-sm text-muted-foreground">已有老师写的评语，原样保留</p>}
                    {category === "checkbox" && f.options.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        {f.options.map((option) => {
                          const on = choice.includes(option);
                          return (
                            <button
                              key={option}
                              type="button"
                              disabled={!summary.can_edit}
                              onClick={() => {
                                const next = on ? choice.filter((x) => x !== option) : f.multi ? [...choice, option] : [option];
                                setSelected({ ...selected, [f.id]: next });
                              }}
                              aria-pressed={on}
                              className={chipClass({ active: on, outlined: true, className: "min-h-6 px-2 text-xs" })}
                            >
                              {on && <Check className="size-3" strokeWidth={2.5} />}
                              {option}
                            </button>
                          );
                        })}
                        {choice.length === 0 && <InfoTip text="不点就按常见情况勾（按这篇论文的类型勾上对应的那一项）" />}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
