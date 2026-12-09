import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Link, useHref } from "react-router-dom";

import { api } from "@/lib/api";
import { EMBED_MODE, isFramed } from "@/lib/embedMode";
import { Badge } from "@/components/ui/badge";
import { CheckDot, choiceClass } from "@/components/ui/choice";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadError } from "@/components/ui/load-error";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ActionBar } from "@/components/ui/surface";
import { ChartEngineSelect, chartEngineLabel, isChartEngine, type ChartEngine } from "@/components/ChartEngineSelect";
import { useDebouncedValue } from "@/features/draft/addons";
import { SchoolCrest } from "@/components/SchoolCrest";
import { SchoolPicker } from "@/components/SchoolPicker";
import { shortTemplateName, useTemplateCard, useTemplateLibrary } from "@/features/templates/templateApi";
import { field } from "@/features/draft/wizardFields";
import { type StepProps, BackStep } from "@/features/draft/steps/StepParts";

/** 初稿向导第 3 步：格式。 */

export type Preset = {
  id: string;
  template_name?: string;
  school?: string;
  major?: string;
  academic_year?: string;
  mode?: string;
  document_type?: string;
  review_status?: string;
  visibility?: string;
  template_status?: string;
  is_owner?: boolean;
  creator_label?: string;
};

const PRESET_MODE_LABEL: Record<string, string> = { parameters: "参数预设", recognized: "全文识别" };
const DEFAULT_FORMAT_NOTE = "通用排版格式：宋体小四、1.5 倍行距、黑体三号章标题";

/** 卡片右上角一枚徽标：共享的 / 我自己的私有 / 还没发布好 */
function presetBadge(preset: Preset): { label: string; variant: "success" | "secondary" | "muted" | "warning" } {
  if (preset.visibility === "shared") return { label: "已共享", variant: "success" };
  if (preset.template_status === "ready") return { label: "我的 · 私有", variant: "secondary" };
  return { label: "未发布", variant: "warning" };
}

export function FormatStep({ workflow, save, project, back }: StepProps) {
  const draft = workflow.draft || {};
  const client = useQueryClient();
  // 学校默认跟论文单元（单元建的时候取自个人资料）；这里改了保存时也写回单元，
  // 单元头上的校名和校徽跟着变，不会出现"选的武汉城市学院、头上挂着北京大学"。
  // 论文上的学校为准、草稿里的只在论文没填时用（2026-10-29 体检 A2：以前草稿里的旧学校在先，论文页改了学校、回到这一步点
  // 「下一步」又被写回旧的）
  const [school, setSchool] = useState(project?.school || field(draft, "school") || "");
  const [presetId, setPresetId] = useState(workflow.format_preset_id || "");
  const [author, setAuthor] = useState(field(draft, "author"));
  const [studentId, setStudentId] = useState(field(draft, "student_id"));
  const [advisor, setAdvisor] = useState(field(draft, "advisor"));
  // 论文配图软件：默认自动（按专业）；只管统计图，流程图、框架图不受影响
  const [chartEngine, setChartEngine] = useState<ChartEngine>(() => {
    const saved = draft.chart_engine;
    return isChartEngine(saved) ? saved : "auto";
  });
  const [keyword, setKeyword] = useState("");
  const [choosing, setChoosing] = useState(false);

  // 模板库服务端分页、服务端筛选（代理防爬 2026-10-06：以前一次拿全部模板在浏览器里筛）。
  // 这里选的是论文母版：任务书 / 开题报告的学校表单另在单元的那两环里选，混进来选上了也排不出论文。
  const needle = useDebouncedValue(keyword.trim(), 400);
  const schoolNeedle = useDebouncedValue(school.trim(), 400);
  const library = useTemplateLibrary(
    { scope: "all", document_type: "thesis", school_q: schoolNeedle || undefined, q: needle || undefined },
    { enabled: choosing },
  );
  // 本校能直接用的母版有几份：没选的时候提一句，免得学校有模板却按通用格式出（只要个数，取一张卡片就够）
  const readyAtSchool = useTemplateLibrary(
    { scope: "all", document_type: "thesis", school_q: schoolNeedle || undefined, ready: true },
    { enabled: Boolean(schoolNeedle) && !presetId, pageSize: 1 },
  );
  // 选中的那套可能不在已加载的那几页里：按编号单独取卡片
  const selectedCard = useTemplateCard(presetId);
  const rows: Preset[] = library.items;
  const selected: Preset | undefined = presetId
    ? rows.find((preset) => preset.id === presetId) ?? selectedCard.data
    : undefined;
  const schoolReady = schoolNeedle ? readyAtSchool.total : 0;
  const cover = [author.trim(), studentId.trim(), advisor.trim() ? `指导教师 ${advisor.trim()}` : ""].filter(Boolean).join(" · ");

  return (
    <div className="space-y-5">
      {/* 论文格式：一张摘要卡（用哪份母版），点"更换"在抽屉里挑 */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-muted/50 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-body-sm text-muted-foreground">{school.trim() ? `${school.trim()} · 排版格式` : "排版格式"}</p>
          <p className="truncate text-body-lg font-medium leading-6">
            {selected ? selected.template_name || "未命名模板" : presetId && selectedCard.isLoading ? "正在读取模板…" : "系统默认模板"}
          </p>
          <p className="truncate text-body-sm text-muted-foreground">
            {selected
              ? [selected.school, selected.major || "全校通用", selected.academic_year ? `${selected.academic_year} 适用` : ""].filter(Boolean).join(" · ")
              : readyAtSchool.isError && !readyAtSchool.data
                ? "模板库没读到，点「更换」重试"
                : schoolReady > 0
                ? `${school.trim()}有 ${schoolReady} 个模板可选`
                : DEFAULT_FORMAT_NOTE}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setChoosing(true)}>更换</Button>
      </div>

      {/* 封面信息都是选填：一行摘要，点"修改"才出三个框 */}
      <Disclosure
        variant="row"
        label="更改"
        summary={cover ? `封面：${cover}` : "封面信息：姓名、学号、指导教师（选填）"}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="author" className="text-body-sm font-normal text-muted-foreground">姓名</Label>
            <Input id="author" value={author} className="bg-background" onChange={(e) => setAuthor(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="student-id" className="text-body-sm font-normal text-muted-foreground">学号</Label>
            <Input id="student-id" value={studentId} className="bg-background" onChange={(e) => setStudentId(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="advisor" className="text-body-sm font-normal text-muted-foreground">指导教师</Label>
            <Input id="advisor" value={advisor} className="bg-background" onChange={(e) => setAdvisor(e.target.value)} />
          </div>
        </div>
      </Disclosure>

      {/* 论文配图软件：有默认值（自动），一行摘要，点"更改"才出下拉 */}
      <Disclosure variant="row" label="更改" summary={`配图软件：${chartEngineLabel(chartEngine)}`}>
        <ChartEngineSelect
          className="max-w-sm"
          label="配图软件"
          info="这篇论文里的统计图用哪个软件画：只换画图的软件，一个数都不动；流程图、框架图这些不受影响。R、MATLAB 由服务器上的绘图程序真实绘制，某种图它们画不了时改由系统按同样的样子画。"
          value={chartEngine}
          onChange={setChartEngine}
        />
      </Disclosure>

      <ActionBar
        back={<BackStep onBack={back} disabled={save.isPending} />}
        primary={
          <Button
            loading={save.isPending}
            onClick={async () => {
              // 选了模板就把模板的学校带上，封面和后续环节都按它
              const chosen = (selected?.school || school).trim();
              await save.mutateAsync({
                draft: {
                  school: chosen,
                  format_preset_id: presetId,
                  author: author.trim(),
                  student_id: studentId.trim(),
                  advisor: advisor.trim(),
                  chart_engine: chartEngine,
                },
                step: 4,
              });
              if (project && chosen && chosen !== project.school) {
                try {
                  await api.patch(`/projects/${project.id}`, { school: chosen });
                  client.invalidateQueries({ queryKey: ["project", project.id] });
                } catch {
                  // 单元头上的学校没同步不影响草稿，下次进页面还能改
                }
              }
            }}
          >
            下一步
          </Button>
        }
      />

      <Sheet
        open={choosing}
        onOpenChange={setChoosing}
        title="选排版格式"
        footer={<Button onClick={() => setChoosing(false)}>用这个</Button>}
      >
        <div className="space-y-5">
          <div className="grid gap-3">
            <div className="space-y-2">
              <Label htmlFor="school" className="text-body-sm font-normal text-muted-foreground">学校</Label>
              <SchoolPicker id="school" value={school} onChange={setSchool} placeholder="输入学校名的几个字，模板按它筛" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="preset-keyword" className="text-body-sm font-normal text-muted-foreground">按专业 / 年份 / 模板名再筛</Label>
              <Input id="preset-keyword" value={keyword} placeholder="例如 会计学、2026" onChange={(e) => setKeyword(e.target.value)} />
            </div>
          </div>

          {library.isLoading ? (
            <Skeleton className="h-16" />
          ) : (
            <div className="grid gap-2">
              <PresetOption
                active={presetId === ""}
                onPick={() => setPresetId("")}
                title="不选，用系统默认模板"
                sub={DEFAULT_FORMAT_NOTE}
              />
              {library.isError && !library.data ? (
                // 模板库没读到不说“还没有可用的模板”（2026-10-03 后台审计 P1-2）：学校有母版却以为没有，就按默认格式出了
                <LoadError compact title="模板库加载失败" error={library.error} retrying={library.isFetching} onRetry={() => void library.refetch()} />
              ) : (
                rows.length === 0 && (
                  <p className="px-1 text-body-sm text-muted-foreground">
                    {!schoolNeedle && !needle ? "模板库里还没有可用的模板，不选就用默认模板。" : "没有匹配的模板，不选就用默认模板。"}
                  </p>
                )
              )}
              {rows.map((preset) => {
                const badge = presetBadge(preset);
                const usable = preset.template_status === "ready";
                return (
                  <PresetOption
                    key={preset.id}
                    active={presetId === preset.id}
                    disabled={!usable}
                    onPick={() => setPresetId(preset.id)}
                    lead={preset.school ? <SchoolCrest school={preset.school} className="size-8 text-xs" /> : undefined}
                    title={shortTemplateName(preset.template_name, preset.school) || "未命名模板"}
                    badge={<Badge variant={badge.variant}>{badge.label}</Badge>}
                    sub={
                      <>
                        {[preset.school, preset.major || "全校通用", preset.academic_year ? `${preset.academic_year} 适用` : ""].filter(Boolean).join(" · ")}
                        {library.first?.my_school && preset.school === library.first.my_school && <span className="ml-1 font-medium text-foreground">我的学校</span>}
                        <span className="block">{[PRESET_MODE_LABEL[preset.mode || ""] || preset.mode, preset.is_owner ? "我建的" : preset.creator_label].filter(Boolean).join(" · ")}</span>
                      </>
                    }
                  />
                );
              })}
              {library.hasNextPage && (
                // 服务端一页 30 套：同校模板多的往下加载
                <Button size="sm" variant="ghost" loading={library.isFetchingNextPage} onClick={() => void library.fetchNextPage()}>
                  {`加载更多（共 ${library.total} 套）`}
                </Button>
              )}
            </div>
          )}
          <TemplateLibraryLink />
        </div>
      </Sheet>
    </div>
  );
}

/** 「去模板库新建」：新开一页，向导这边没保存的选择不丢。地址按路由的 basename 拼（白标嵌入是 /embed/templates）；
 *  嵌入被框在代理网站里时，新开的顶层窗口拿不到 iframe 里的嵌入会话，就在本页打开。 */
function TemplateLibraryLink() {
  const href = useHref("/templates");
  const className = "inline-flex items-center gap-1 text-body-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline";
  if (EMBED_MODE && isFramed()) {
    return (
      <Link className={className} to="/templates">
        没有合适的？去模板库新建
      </Link>
    );
  }
  return (
    <a className={className} href={href} target="_blank" rel="noopener">
      没有合适的？去模板库新建
      <ExternalLink className="size-3.5" />
    </a>
  );
}

function PresetOption({ active, disabled, onPick, title, sub, badge, lead }: {
  active: boolean; disabled?: boolean; onPick: () => void; title: React.ReactNode; sub?: React.ReactNode; badge?: React.ReactNode;
  /** 左边的校徽（学校模板才有） */
  lead?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPick}
      aria-pressed={active}
      className={choiceClass({ active, disabled, className: "w-full rounded-xl px-4 py-3" })}
    >
      <span className="flex items-start gap-3">
        {lead}
        <span className="block min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className="text-sm font-medium">{title}</span>
            {badge}
          </span>
          {sub && <span className="mt-0.5 block text-caption leading-5 text-muted-foreground">{sub}</span>}
        </span>
        <CheckDot on={active} className="mt-0.5" />
      </span>
    </button>
  );
}
