import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { downloadFigure } from "@/lib/download";
import { useUploadProgress } from "@/lib/useUpload";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PayTag } from "@/features/billing/PayTag";
import { Card, CardContent } from "@/components/ui/card";
import { ActionError } from "@/components/ui/action-feedback";
import { FileDrop } from "@/components/ui/file-drop";
import { useDownload } from "@/components/ui/use-download";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { WaitLine } from "@/components/ui/long-wait";
import { copyText } from "@/features/tools/clipboard";
import { patchParams } from "@/lib/searchParams";
import { Segmented } from "@/features/tools/ToolSegmented";

// ── 文献格式统一 ──────────────────────────────────────────────────────────────────
type TypesetEntry = { index: number; before: string; after: string; changed: boolean; doi?: string };
type TypesetDetected = {
  punctuation: Record<string, { half: number; full: number }>;
  rangeDash: Record<string, number>;
  fontsCn: Record<string, number>;
  sizesPt: Record<string, number>;
  extraSpaces?: number;
  entryCount: number;
  doiCount?: number;
  withoutDoi?: number;
};
type TypesetReply = {
  ok: boolean; job_id: string; entries: TypesetEntry[]; detected: TypesetDetected; titleParagraph: string;
  dois?: { index: number; doi: string }[];
  doiLookup?: { found: number; missing: number; partial: boolean } | null;
  /** 服务端按现状预选的规则（和对外接口不带 rules 时的默认一致） */
  suggested_rules?: Partial<TypesetRules>;
};
/** 按任务号取回（GET /tools/reference-format/{job_id}）：另带上次选的规则（没选过是 null）、上次生成的 Word（没生成过是 null） */
type TypesetJobReply = TypesetReply & {
  rules?: Partial<TypesetRules> | null;
  result?: { download: string; changed: number; entries: number } | null;
};
type DoiLookupReply = { found: number; foundNow: number; missing: number; pending: number; partial: boolean; alreadyHad: number; entries: number; message: string };
type TypesetRules = {
  bracket: string; paren: string; comma: string; period: string; colon: string; semicolon: string;
  range_dash: string; font_cn: string; font_west: string; size_pt: number; bold: string; space_after_punct: string;
  strip_spaces: string; doi: string;
};
const PUNCT_ROWS: { key: keyof TypesetRules; label: string; half: string; full: string }[] = [
  { key: "bracket", label: "方括号", half: "[ ]", full: "［ ］" },
  { key: "paren", label: "圆括号", half: "( )", full: "（ ）" },
  { key: "comma", label: "逗号", half: ",", full: "，" },
  { key: "period", label: "句点", half: ".", full: "．" },
  { key: "colon", label: "冒号", half: ":", full: "：" },
  { key: "semicolon", label: "分号", half: ";", full: "；" },
];
const DASH_OPTIONS = [
  { value: "keep", label: "不动" }, { value: "hyphen", label: "25-36" }, { value: "tilde", label: "25~36" },
  { value: "endash", label: "25–36" }, { value: "emdash", label: "25—36" }, { value: "fullwidth_tilde", label: "25～36" },
];
// 下拉的“不动”用 keep 占位：空字串会让下拉显示成“请选择”
const KEEP = "keep";
const CN_FONT_OPTIONS = ["", "宋体", "仿宋", "楷体", "黑体", "微软雅黑"].map((v) => ({ value: v || KEEP, label: v || "不动" }));
const WEST_FONT_OPTIONS = ["", "Times New Roman", "Arial", "Calibri", "Cambria"].map((v) => ({ value: v || KEEP, label: v || "不动" }));

/** 设置行：左边一个固定宽度的名字，右边控件左对齐——整张卡的控件排成一条竖线，不再参差 */
function SettingRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] items-center gap-3 py-2">
      <span className="text-sm text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** 一组设置：卡片里不再套带描边的小卡（2026-10-14），用很浅的底色分组 */
function SettingCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-muted/50 px-4 py-2">
      <p className="pt-1 text-xs font-medium text-muted-foreground">{title}</p>
      <div className="divide-y divide-border/60">{children}</div>
    </div>
  );
}
const SIZE_OPTIONS = [{ value: 0, label: "不动" }, { value: 10.5, label: "五号 10.5" }, { value: 12, label: "小四 12" }, { value: 9, label: "小五 9" }, { value: 14, label: "四号 14" }];

const DEFAULT_RULES: TypesetRules = {
  bracket: "keep", paren: "keep", comma: "keep", period: "keep", colon: "keep", semicolon: "keep",
  range_dash: "keep", font_cn: "", font_west: "", size_pt: 0, bold: "keep", space_after_punct: "keep", strip_spaces: "keep",
  doi: "keep",
};

/** 高亮改动：逐字符对比，改过的字加底色 */
function DiffText({ before, after }: { before: string; after: string }) {
  const out: React.ReactNode[] = [];
  const max = Math.max(before.length, after.length);
  let run = "";
  let changed = false;
  const flush = (key: number) => {
    if (!run) return;
    out.push(changed ? <mark key={key} className="rounded-sm bg-warning/30 px-0.5 text-foreground">{run}</mark> : <span key={key}>{run}</span>);
    run = "";
  };
  for (let i = 0; i < max; i += 1) {
    const ch = after[i] ?? "";
    const isChanged = before[i] !== after[i];
    if (isChanged !== changed) { flush(i); changed = isChanged; }
    run += ch;
  }
  flush(max + 1);
  return <>{out}</>;
}

export function ReferenceTypesetTool() {
  const [job, setJob] = useState<TypesetReply | null>(null);
  const [rules, setRules] = useState<TypesetRules>(DEFAULT_RULES);
  const [download, setDownload] = useState("");

  // 任务号在地址里（?job=）：刷新后取回这一份——条目、上次选的规则、上次生成的 Word（2026-10-29 体检 B9）。
  // 上传的文件服务端留两小时，过了就请重新上传
  const [params, setParams] = useSearchParams();
  const jobParam = params.get("job") || "";
  const shownJob = useRef("");
  const [jobGone, setJobGone] = useState("");
  const restore = useQuery({
    queryKey: ["typeset-job", jobParam],
    queryFn: () => api.get<TypesetJobReply>(`/tools/reference-format/${encodeURIComponent(jobParam)}`),
    enabled: Boolean(jobParam) && jobParam !== shownJob.current,
    staleTime: Infinity,
  });
  useEffect(() => {
    const reply = restore.data;
    if (!reply || reply.job_id !== jobParam || shownJob.current === jobParam) return;
    shownJob.current = reply.job_id;
    setJob(reply);
    setRules({ ...DEFAULT_RULES, ...(reply.rules ?? reply.suggested_rules ?? {}) });
    setDownload(reply.result?.download ?? "");
    setJobGone("");
  }, [restore.data, jobParam]);
  useEffect(() => {
    if (!restore.isError || !jobParam) return;
    setJobGone("上次上传的文件已经过了保留期（两小时），请重新上传");
    patchParams(setParams, { job: "" }, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在取回失败时
  }, [restore.isError]);
  // 后退到没有任务号的地址：回到选文件
  useEffect(() => {
    if (jobParam || !shownJob.current) return;
    shownJob.current = "";
    setJob(null);
    setDownload("");
    setRules(DEFAULT_RULES);
  }, [jobParam]);

  // 上传进度（文件名 · 已上传 x% · 取消）：FileDrop 里画；下载 Word：按钮转圈、防重复点（2026-12 等待反馈补齐）
  const progress = useUploadProgress();
  const downloads = useDownload();
  const inspect = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return progress.track(file.name, (options) => api.upload<TypesetReply>("/tools/reference-format/inspect", form, options));
    },
    onSuccess: (reply) => {
      setJob(reply);
      setDownload("");
      shownJob.current = reply.job_id;
      setJobGone("");
      patchParams(setParams, { job: reply.job_id });
      // 按现状预选：哪种多就先按哪种，老师要的往往是“统一”而不是特定一种。以服务端给的 suggested_rules 为准
      // （和对外接口不带 rules 时的默认一致）；老服务端没给就按检测结果自己算
      const detected = reply.detected;
      let next = { ...DEFAULT_RULES };
      if (reply.suggested_rules) {
        next = { ...next, ...reply.suggested_rules };
      } else {
        for (const row of PUNCT_ROWS) {
          const counts = detected.punctuation[row.key as string];
          if (counts && counts.half + counts.full > 0) (next as Record<string, unknown>)[row.key] = counts.full >= counts.half ? "full" : "half";
        }
        const dash = Object.entries(detected.rangeDash).sort((a, b) => b[1] - a[1])[0];
        if (dash && dash[1] > 0) next.range_dash = dash[0];
        // 知网导出的条目常带多余空格：检测到就默认去掉
        if ((detected.extraSpaces ?? 0) > 0) next.strip_spaces = "on";
      }
      setRules(next);
      // 上传后看到的“改后”就按预选的规则来：以前只在有多余空格时才预览，标点、连接符预选了也看不到效果（对账 P2-39）。
      // 预览不写文件、不计次；任务号直接用这次回包里的（state 里的 job 这一刻还是上一份）
      if (JSON.stringify(next) !== JSON.stringify(DEFAULT_RULES)) preview.mutate({ next, jobId: reply.job_id });
    },
  });
  const preview = useMutation({
    mutationFn: ({ next, jobId }: { next: TypesetRules; jobId?: string }) =>
      api.post<TypesetReply>("/tools/reference-format/preview", { job_id: jobId ?? job?.job_id, rules: next }),
    onSuccess: (reply) => { setJob(reply); setDownload(""); },
  });
  const apply = useMutation({
    mutationFn: () => api.post<{ download: string; changed: number; entries: number }>("/tools/reference-format/apply", { job_id: job?.job_id, rules }),
    onSuccess: (reply) => { setDownload(reply.download); toast.success("已生成", `${reply.entries} 条文献，改动 ${reply.changed} 条`); },
  });
  // 一键取 DOI：联网给没有 DOI 的条目找，找到的存在任务里；规则切到“补全”就写进条目末尾
  const fetchDoi = useMutation({
    mutationFn: () => api.post<DoiLookupReply>("/tools/reference-format/fetch-doi", { job_id: job?.job_id }),
    onSuccess: (reply) => {
      // 提示按这一次新查到的说（再点一次时以前还说“查到 N 条”，其实是之前累计的，对账 P2-38）；
      // 规则按累计的定：之前查到过的，补全照样写进去
      toast.success(reply.foundNow > 0 ? `这次查到 ${reply.foundNow} 条 DOI` : "这次没有查到新的 DOI", reply.message);
      const next = { ...rules, doi: reply.found > 0 ? "append" : rules.doi };
      setRules(next);
      preview.mutate({ next });
    },
  });
  const doiList = (job?.dois ?? []).map((item) => item.doi);
  // http 站没有 navigator.clipboard：走 lib/clipboard 的兜底（对账存疑 F1）
  const copyDois = () => copyText(doiList.join("\n"), `已复制 ${doiList.length} 条 DOI`);

  const update = (patch: Partial<TypesetRules>) => {
    const next = { ...rules, ...patch };
    setRules(next);
    if (job) preview.mutate({ next });
  };
  const changedCount = job?.entries.filter((e) => e.changed).length ?? 0;
  const [punctDetail, setPunctDetail] = useState(false);
  const punctValues = PUNCT_ROWS.map((row) => rules[row.key] as string);
  const punctMode = punctValues.every((v) => v === punctValues[0]) ? punctValues[0] : "mixed";

  return (
    // 卡片标题不再重复页面标题；“统一哪些东西”放进选文件那一块的小字里
    <Card className="gap-4">
      <CardContent className="space-y-5">
        {!job && (
          <div className="space-y-3">
            <FileDrop
              accept=".docx"
              label="上传全文或参考文献部分（.docx）"
              busy={inspect.isPending}
              busyLabel="已上传，正在识别参考文献…"
              hint="统一标点、符号、字体与 DOI"
              onFiles={([file]) => inspect.mutate(file)}
              upload={progress}
              error={inspect.error}
            />
            {jobGone && !inspect.isPending && <p className="text-sm text-muted-foreground" role="status">{jobGone}</p>}
            {restore.isFetching && <WaitLine active label="正在取回上次上传的文件" />}
          </div>
        )}

        {job && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {`共 ${job.entries.length} 条文献${job.titleParagraph ? `（「${job.titleParagraph}」之后）` : ""}，当前规则会改 ${changedCount} 条`}
                {/* 改了规则、服务端在重算“改后”：以前这一下没有任何指示，下面的清单看着没变（审计 B4） */}
                <WaitLine active={preview.isPending} label="正在按新规则重算…" className="text-muted-foreground" />
              </span>
              <Button size="sm" variant="ghost" onClick={() => { setJob(null); setDownload(""); setRules(DEFAULT_RULES); shownJob.current = ""; patchParams(setParams, { job: "" }); }}>换一个文件</Button>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <SettingCard title="标点">
                <SettingRow label="全部标点">
                  <Segmented
                    value={punctMode}
                    options={[{ value: "keep", label: "不动" }, { value: "half", label: "全部半角" }, { value: "full", label: "全部全角" }, { value: "mixed", label: "分别设置" }]}
                    onChange={(mode) => {
                      if (mode === "mixed") { setPunctDetail(true); return; }
                      setPunctDetail(false);
                      update(Object.fromEntries(PUNCT_ROWS.map((row) => [row.key, mode])) as Partial<TypesetRules>);
                    }}
                  />
                </SettingRow>
                {(punctDetail || punctMode === "mixed") && (
                  <div className="space-y-1 py-2 pl-[calc(6.5rem+0.75rem)]">
                    {PUNCT_ROWS.map((row) => (
                      <div key={row.key} className="grid grid-cols-[3.5rem_1fr] items-center gap-2">
                        <span className="text-xs text-muted-foreground">{row.label}</span>
                        <Segmented
                          value={rules[row.key] as string}
                          options={[{ value: "keep", label: "不动" }, { value: "half", label: row.half }, { value: "full", label: row.full }]}
                          onChange={(value) => update({ [row.key]: value } as Partial<TypesetRules>)}
                        />
                      </div>
                    ))}
                  </div>
                )}
                <SettingRow label="页码连接符">
                  <Segmented value={rules.range_dash} options={DASH_OPTIONS} onChange={(value) => update({ range_dash: value })} />
                </SettingRow>
                <SettingRow label="标点后空格">
                  <Segmented value={rules.space_after_punct} options={[{ value: "keep", label: "不动" }, { value: "on", label: "留一个" }, { value: "off", label: "不留" }]} onChange={(value) => update({ space_after_punct: value })} />
                </SettingRow>
                <SettingRow label="多余空格">
                  <Segmented value={rules.strip_spaces} options={[{ value: "keep", label: "不动" }, { value: "on", label: "去掉" }]} onChange={(value) => update({ strip_spaces: value })} />
                </SettingRow>
              </SettingCard>
              <SettingCard title="字体">
                <SettingRow label="中文字体">
                  <Select value={rules.font_cn || KEEP} onValueChange={(value) => update({ font_cn: value === KEEP ? "" : value })} options={CN_FONT_OPTIONS} />
                </SettingRow>
                <SettingRow label="西文字体">
                  <Select value={rules.font_west || KEEP} onValueChange={(value) => update({ font_west: value === KEEP ? "" : value })} options={WEST_FONT_OPTIONS} />
                </SettingRow>
                <SettingRow label="字号">
                  <Select value={String(rules.size_pt)} onValueChange={(value) => update({ size_pt: Number(value) })} options={SIZE_OPTIONS.map((o) => ({ value: String(o.value), label: o.label }))} />
                </SettingRow>
                <SettingRow label="加粗">
                  <Segmented value={rules.bold} options={[{ value: "keep", label: "不动" }, { value: "off", label: "去掉" }, { value: "on", label: "加粗" }]} onChange={(value) => update({ bold: value })} />
                </SettingRow>
              </SettingCard>
              <SettingCard title="DOI">
                <SettingRow label="DOI 处理">
                  <Segmented
                    value={rules.doi}
                    options={[{ value: "keep", label: "不动" }, { value: "strip", label: "去掉" }, { value: "append", label: "补全" }]}
                    onChange={(value) => update({ doi: value })}
                  />
                </SettingRow>
                <SettingRow label="一键取出">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" loading={fetchDoi.isPending} onClick={() => fetchDoi.mutate()}>
                      联网补全缺失的 DOI
                    </Button>
                    <Button size="sm" variant="ghost" disabled={doiList.length === 0} onClick={copyDois}>
                      复制 DOI 列表（{doiList.length}）
                    </Button>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {`当前 ${job.detected.doiCount ?? doiList.length} 条带 DOI，${job.detected.withoutDoi ?? 0} 条没有`}
                    {job.doiLookup ? `；联网查到 ${job.doiLookup.found} 条，${job.doiLookup.missing} 条查不到${job.doiLookup.partial ? "（还有未查完的，可再点一次）" : ""}` : ""}
                    。只写题名精确比对上的 DOI，比对不上的不编。
                  </p>
                  <WaitLine active={fetchDoi.isPending} label="正在联网查找 DOI…" className="mt-1" />
                  {fetchDoi.isError && <p className="mt-1 text-xs text-destructive">{(fetchDoi.error as Error).message}</p>}
                </SettingRow>
              </SettingCard>
            </div>

            {/* 和文献检索的结果同一种清单（features/tools/ReferenceList.tsx）：条目之间一条发丝线，不套框（原文自带编号，这里不另排序号） */}
            <ol className="max-h-96 divide-y divide-border/60 overflow-y-auto border-y border-border/60 text-sm leading-relaxed">
              {job.entries.map((entry) => (
                <li key={entry.index} className={cn("break-words py-3 pr-2 [text-wrap-style:pretty]", entry.changed ? "" : "text-muted-foreground")}>
                  <DiffText before={entry.before} after={entry.after} />
                </li>
              ))}
            </ol>

            <div className="flex flex-wrap items-center gap-2">
              {/* 只出 Word：编号域、缩进、字体都在原文件里，复制文本回去反而会把这些冲掉 */}
              <Button loading={apply.isPending} disabled={preview.isPending} onClick={() => apply.mutate()}>
                应用并生成 Word
                <PayTag product="reference-format" />
              </Button>
              {download && (
                <Button
                  variant="outline"
                  loading={downloads.busy("docx")}
                  onClick={() => void downloads.run("docx", () => downloadFigure(download, "参考文献-已排版.docx"))}
                >
                  下载 Word
                </Button>
              )}
              <WaitLine active={apply.isPending} label="正在生成排好版的 Word…" />
              <ActionError error={apply.error || preview.error} onRetry={apply.error ? () => apply.mutate() : undefined} />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
