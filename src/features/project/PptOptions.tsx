import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Minus, Plus, Upload } from "lucide-react";

import { api, userCancelled } from "@/lib/api";
import { uploadBusyLabel, useUploadProgress } from "@/lib/useUpload";
import { Disclosure } from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/infotip";
import { Segmented } from "@/components/ui/segmented";
import { Dot, TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { PptThemeGallery, ThemeThumbs, themeLabel, useProjectPptThemes, type PptThemeEntry } from "@/features/project/PptThemeGallery";
import type { Project, Stage } from "@/types";
import { FileGlyph } from "@/components/ui/icon-chip";

/** 答辩 PPT 的"更多设置"：默认收起，客户不点就全自动（页数自动、16:9、模板自动、有老师模板就用）。
 *
 *  展开后四行：页数（自动 / 自定，自定出一个 8—40 的步进器）、比例（16:9 / 4:3）、模板（自动推荐的那套 · 换一个 → 模板库抽屉，
 *  PptThemeGallery）、老师发的模板（上传 / 换一份 / 不用了）。传了老师的模板，模板那一行显示"用老师的模板"、换不了（老师模板优先，后端也这样）。
 *  接口（后端 ppt_template_routes / ppt_theme_routes）：
 *  - 开始生成：POST /projects/{id}/stages/ppt，body {payload: {pages?, ratio?, theme_id?}}——只带客户改过的项，不改就是自动；
 *    上一次生成记下的选项（交付记录 payload.options）作起点：失败了重试、做完了"再做一次"，都还是上次那套；
 *  - 模板：POST /projects/{id}/ppt-template（multipart file）、DELETE 同一地址，都返回整个单元，直接换掉单元状态；
 *  - 状态：ppt 那一环交付记录 payload.ppt_template = {name, mode, slides, ratio, uploaded_at, notes[]}，没有这个键就是没传。 */

type PptTemplate = { name?: string; mode?: string; slides?: number; ratio?: string; uploaded_at?: string; notes?: string[] };
/** 上一次生成记下的选项（交付记录 payload.options）。use_template / defense_minutes / figures 是对话里能定、卡片上不摆的几项 */
type PptLastOptions = {
  pages?: number;
  ratio?: string;
  theme_id?: string;
  use_template?: boolean;
  defense_minutes?: number;
  figures?: boolean;
};
type PageMode = "auto" | "custom";
type Ratio = "16:9" | "4:3";

// 和后端 ppt_planner.MIN_PAGES / MAX_PAGES 一致
export const MIN_PAGES = 8;
export const MAX_PAGES = 40;
const DEFAULT_CUSTOM_PAGES = 16;

const ACCEPT = ".pptx,.potx,.ppsx,.ppt,.pot,.pps";

export function pptTemplateOf(stage: Stage): PptTemplate | null {
  for (const item of stage.deliverables) {
    const template = (item.payload as { ppt_template?: PptTemplate } | null)?.ppt_template;
    if (template && typeof template === "object") return template;
  }
  return null;
}

/** 上一次开始生成时记下的选项（没有就是空的，全自动）。 */
function lastOptionsOf(stage: Stage): PptLastOptions {
  for (const item of [...stage.deliverables].reverse()) {
    const options = (item.payload as { options?: PptLastOptions } | null)?.options;
    if (options && typeof options === "object") return options;
  }
  return {};
}

function clampPages(value: number): number {
  return Math.min(MAX_PAGES, Math.max(MIN_PAGES, Math.round(value)));
}

/** 给答辩 PPT 卡片用：panel 放在主按钮上面（一行摘要，点"更改"展开），body 是"开始生成"要带的请求体（没改过就是 undefined），
 *  input 是隐藏的文件框。active 为假（不是 PPT、正在生成、已经做完）时不给 panel，body 仍是上一次的选项（"再做一次"照旧）。 */
export function usePptOptions({ project, stage, active }: { project: Project; stage: Stage; active: boolean }) {
  const client = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const last = lastOptionsOf(stage);
  const [pageMode, setPageMode] = useState<PageMode>(() => (last.pages ? "custom" : "auto"));
  const [pageCount, setPageCount] = useState(() => clampPages(Number(last.pages) || DEFAULT_CUSTOM_PAGES));
  const [ratio, setRatio] = useState<Ratio>(() => (last.ratio === "4:3" ? "4:3" : "16:9"));
  // undefined = 没动过（沿用上一次选的，或自动）；null = 自动；否则是客户在模板库里点的那套
  const [picked, setPicked] = useState<PptThemeEntry | null | undefined>(undefined);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const template = pptTemplateOf(stage);
  // 对话里定过“这次不用老师的模板”（上一次生成记成 options.use_template=false）：重试、按新设置再做一版照旧不用，
  // 卡片上说清楚、能改回来。以前卡片只带页数 / 比例 / 主题，服务端每次用这次的选项整个覆盖上一次，这一条被丢掉，
  // 又按老师的模板排了（2026-10-04 对账审计 P2-33）。重新传了模板就是要用它
  const [useTemplate, setUseTemplate] = useState(() => last.use_template !== false);
  const templateOn = Boolean(template) && useTemplate;
  const themes = useProjectPptThemes(project.id, active);

  const settle = (data: Project) => {
    client.setQueryData(["project", project.id], data);
    client.invalidateQueries({ queryKey: ["project", project.id] });
    client.invalidateQueries({ queryKey: ["timeline", project.id] });
    client.invalidateQueries({ queryKey: ["ppt-themes", project.id] });
  };
  // 上传进度写在按钮上（已上传 x%）：PPT 模板常带大图，几十 MB（2026-12 等待反馈补齐）
  const progress = useUploadProgress();
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file, file.name);
      return progress.track(file.name, (options) => api.upload<Project>(`/projects/${project.id}/ppt-template`, form, options));
    },
    onSuccess: (data, file) => {
      settle(data);
      setUseTemplate(true);
      toast.success("老师的模板已上传", `${file.name}：生成答辩 PPT 时按它排版。`);
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("模板没有传上去", (error as Error).message); },
    meta: { quiet: true },
  });
  const remove = useMutation({
    mutationFn: () => api.del<Project>(`/projects/${project.id}/ppt-template`),
    onSuccess: (data) => {
      settle(data);
      toast.success("不用老师的模板了", "生成答辩 PPT 时回到系统主题。");
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没能改", (error as Error).message); },
    meta: { quiet: true },
  });

  // 客户选的那套：点过就是点的；没点过就是上一次生成时选的（服务端认得出才算，认不出就回到自动）
  const chosen = picked !== undefined ? picked : (themes.data ? themes.data.chosen : null);
  const chosenId = picked !== undefined ? (picked?.id ?? "") : themes.data ? (themes.data.chosen?.id ?? "") : (last.theme_id ?? "");

  const payload: Record<string, unknown> = {};
  if (pageMode === "custom") payload.pages = clampPages(pageCount);
  if (ratio !== "16:9") payload.ratio = ratio;
  if (chosenId) payload.theme_id = chosenId;
  if (template && !useTemplate) payload.use_template = false;
  // 卡片上不管的几项（答辩时长、放不放成稿里的图，对话里定的）照上一次的带上：服务端每次用这次的选项整个覆盖上一次
  if (typeof last.defense_minutes === "number") payload.defense_minutes = last.defense_minutes;
  if (typeof last.figures === "boolean") payload.figures = last.figures;
  const body = Object.keys(payload).length ? { payload } : undefined;

  if (!active) return { panel: null, input: null, body };

  const busy = upload.isPending || remove.isPending;
  const modeLabel = template?.mode === "clone"
    ? `照模板里的 ${template.slides ?? 0} 页样例排`
    : template?.mode === "layout" ? "按模板的版式排" : "";
  const summary = [
    pageMode === "auto" ? "页数自动" : `${clampPages(pageCount)} 页`,
    ratio,
    templateOn ? `老师的模板：${template?.name || "已上传"}` : chosen ? `模板：${themeLabel(chosen)}` : "模板自动",
    template && !useTemplate ? "这次不用老师的模板" : "",
  ].filter(Boolean).join(" · ");
  const auto = themes.data?.auto;
  const shown = chosen ?? auto ?? null;

  const input = (
    <input
      ref={inputRef}
      type="file"
      accept={ACCEPT}
      className="hidden"
      onChange={(event) => {
        const file = event.target.files?.[0];
        // 选同一个文件再传一次也要触发 change，所以每次都清掉
        event.target.value = "";
        if (!file) return;
        const name = file.name.toLowerCase();
        if (![".pptx", ".potx", ".ppsx", ".ppt", ".pot", ".pps"].some((ext) => name.endsWith(ext))) {
          toast.error("只接受 PowerPoint 文件（.pptx；老版 .ppt 也可以）");
          return;
        }
        upload.mutate(file);
      }}
    />
  );

  const panel = (
    <Disclosure variant="row" label="更改" summary={summary}>
      <div className="space-y-4">
        <Row label="页数" info="自动：按答辩 10—15 分钟排，一般 16—24 页。自定：8—40 页，页数少时先减单独的大图页、再合并内容页，不硬凑。">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Segmented<PageMode>
              ariaLabel="页数"
              value={pageMode}
              onChange={setPageMode}
              options={[{ value: "auto", label: "自动" }, { value: "custom", label: "自定" }]}
            />
            {pageMode === "custom" && <PageStepper value={pageCount} onChange={setPageCount} />}
          </span>
        </Row>
        <Row label="比例">
          <Segmented<Ratio> ariaLabel="比例" value={ratio} onChange={setRatio} options={[{ value: "16:9", label: "16:9" }, { value: "4:3", label: "4:3" }]} />
        </Row>
        <Row label="模板" info="不选就自动：有校徽用学校配色，没有就按专业和题目挑一套。想换就点「换一个」，在模板库里点一下就换。">
          {templateOn ? (
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-body-sm">
              <span className="text-muted-foreground">用老师的模板</span>
              <InfoTip text="传了老师的模板，就按老师的模板排，模板库不起作用；想用模板库里的，先在下面把老师的模板点「不用了」。" />
              <TextButton disabled>换一个</TextButton>
            </span>
          ) : (
            // 缩略图在左，名字和"换一个"在右；窄屏时动作折到名字下面，还挨着缩略图
            <span className="flex min-w-0 items-center gap-2.5 text-body-sm">
              {shown && <ThemeThumbs entry={shown} />}
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="min-w-0 break-words text-foreground">
                  {/* 整句一个文字节点：英文词典按整句的正则词条换（"自动（推荐 …）"） */}
                  {chosen ? themeLabel(chosen) : auto ? `自动（推荐 ${themeLabel(auto)}）` : "自动"}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <TextButton onClick={() => setGalleryOpen(true)}>换一个</TextButton>
                  {chosen && (
                    <>
                      <Dot />
                      <TextButton onClick={() => setPicked(null)}>回到自动</TextButton>
                    </>
                  )}
                </span>
              </span>
            </span>
          )}
        </Row>
        <Row label="老师的模板" info="必须用学校 / 老师发的模板时再传；收 .pptx，老版 .ppt 服务器能转就转。">
          {template ? (
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-body-sm">
              <FileGlyph name={template.name || ""} />
              <span className="min-w-0 max-w-full truncate text-foreground" title={template.name}>{template.name || "老师的模板"}</span>
              {(modeLabel || template.ratio || template.notes?.length) && (
                <InfoTip
                  text={
                    <span className="block space-y-1">
                      {modeLabel && <span className="block">{modeLabel}</span>}
                      {template.ratio && <span className="block">{`模板比例 ${template.ratio}`}</span>}
                      {(template.notes ?? []).map((note) => <span key={note} className="block text-muted-foreground">{note}</span>)}
                    </span>
                  }
                />
              )}
              {!useTemplate && (
                <>
                  <span className="text-muted-foreground">这次不用（对话里定的）</span>
                  <TextButton disabled={busy} onClick={() => setUseTemplate(true)}>用回老师的模板</TextButton>
                  <Dot />
                </>
              )}
              <TextButton loading={upload.isPending} disabled={busy} onClick={() => inputRef.current?.click()}>{upload.isPending ? uploadBusyLabel(progress) : "换一份"}</TextButton>
              <Dot />
              <TextButton tone="danger" loading={remove.isPending} disabled={busy} onClick={() => remove.mutate()}>不用了</TextButton>
            </span>
          ) : (
            <TextButton loading={upload.isPending} disabled={busy} onClick={() => inputRef.current?.click()}>
              <Upload />
              {upload.isPending ? uploadBusyLabel(progress) : "用老师发的模板"}
            </TextButton>
          )}
        </Row>
      </div>
      <PptThemeGallery
        open={galleryOpen}
        onOpenChange={setGalleryOpen}
        themes={themes.data}
        loading={themes.isPending}
        failed={themes.isError}
        onRetry={() => void themes.refetch()}
        selected={chosen}
        onSelect={setPicked}
      />
    </Disclosure>
  );

  return { panel, input, body };
}

/** 自定页数：− 16 页 +，也能直接输数字；范围 8—40（输出范围外的，离开输入框时拉回范围内）。 */
function PageStepper({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const set = (next: number) => onChange(clampPages(next));
  const commit = () => {
    const parsed = Number.parseInt(draft, 10);
    const next = Number.isFinite(parsed) ? clampPages(parsed) : value;
    onChange(next);
    setDraft(String(next));
  };
  const step = "press grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-background hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40 dark:hover:bg-accent";
  return (
    <span className="bubble-in inline-flex items-center gap-0.5 rounded-xl bg-muted p-0.5">
      <button type="button" aria-label="少一页" className={step} disabled={value <= MIN_PAGES} onClick={() => set(value - 1)}>
        <Minus className="size-3.5" />
      </button>
      <label className="flex items-baseline gap-1 px-1 text-body-sm">
        <input
          aria-label="页数"
          inputMode="numeric"
          value={draft}
          onChange={(event) => {
            const text = event.target.value.replace(/\D/g, "").slice(0, 2);
            setDraft(text);
            const parsed = Number.parseInt(text, 10);
            if (parsed >= MIN_PAGES && parsed <= MAX_PAGES) onChange(parsed);
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              set(value + (event.key === "ArrowUp" ? 1 : -1));
            }
          }}
          className="w-7 bg-transparent text-center font-medium tabular-nums text-foreground outline-none"
        />
        <span className="text-muted-foreground">页</span>
      </label>
      <button type="button" aria-label="多一页" className={step} disabled={value >= MAX_PAGES} onClick={() => set(value + 1)}>
        <Plus className="size-3.5" />
      </button>
    </span>
  );
}

function Row({ label, info, children }: { label: string; info?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="flex w-24 shrink-0 items-center gap-1 whitespace-nowrap text-body-sm text-muted-foreground">
        {label}
        {info && <InfoTip text={info} />}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
