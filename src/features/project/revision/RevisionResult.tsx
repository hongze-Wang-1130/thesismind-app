import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, BadgeCheck, CheckCircle2, Download, PenLine, RotateCcw } from "lucide-react";

import { api, userCancelled } from "@/lib/api";
import { downloadVersionFile } from "@/lib/download";
import { cn } from "@/lib/utils";
import { GeneratedLabel } from "@/components/GeneratedLabel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/infotip";
import { ActionBar } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { useDownload } from "@/components/ui/use-download";
import { CompareSlider } from "./CompareSlider";
import type { ResultView } from "./RevisionStudio";
import { STATUS_LABEL, STATUS_TONE, channelLabel, revisionApi, stagger } from "./shared";
import type { ReportItem, Round } from "./types";

/** 修改面板第四步：改完了。
 *
 *  一句结果（"第 2 版修改稿已完成 · 已改好 4 条 · 没改成 1 条"）+ 下载新版；没改成的条目醒目地摆出来，
 *  改好的条目、新旧对照（左旧右新、中间可拖的滑块）收成两行，点开看。旧的修改方式没有逐段报告，就只给"下载新旧两版"。
 *  初稿线、短文档共用：下载地址、定稿接口、版本叫法由外面按环节给（ResultView）。 */

/** 一个下载按钮：path 相对 /projects/{id}/（revisions/{id}/file、versions/{id}/file） */
export type ResultDownload = { key: string; label: string; path: string; filename: string };

/** 下载按钮的忙碌与进度、成功 / 失败提示：全站一份（components/ui/use-download.ts） */
function useVersionDownload(projectId: string, item: ResultDownload) {
  const download = useDownload();
  const run = () => void download.run(item.key, (progress) => downloadVersionFile(projectId, item.path, item.filename, progress));
  return { busy: download.busy(item.key), label: download.label(item.key, item.label), run };
}

function DownloadButton({ projectId, item }: { projectId: string; item: ResultDownload }) {
  const download = useVersionDownload(projectId, item);
  return (
    <Button loading={download.busy} onClick={download.run}>
      <Download className="size-3.5" />
      {download.label}
    </Button>
  );
}

function DownloadLink({ projectId, item }: { projectId: string; item: ResultDownload }) {
  const download = useVersionDownload(projectId, item);
  return (
    <TextButton loading={download.busy} onClick={download.run}>
      {download.label}
    </TextButton>
  );
}

const MISSED = new Set(["failed", "partial", "unchanged", "skipped"]);
/** 能带进下一轮再改的：没改成、部分改成、没有改动（“怎么改”是空的那几条本来就没进这一轮的清单） */
const RETRYABLE = new Set(["failed", "partial", "unchanged"]);

function ItemRow({
  item,
  index,
  onFocus,
  onRetry,
  retrying,
}: {
  item: ReportItem;
  index: number;
  onFocus: () => void;
  /** 单条“重试这一条”：短文档、这一条没改成时才有 */
  onRetry?: () => void;
  retrying?: boolean;
}) {
  const missed = MISSED.has(item.status);
  const changes = item.changes ?? [];
  return (
    <li
      className={cn(
        "rv-fly rounded-lg p-3 text-sm",
        item.status === "failed" ? "bg-destructive/5 ring-1 ring-destructive/40" : missed ? "bg-warning/5 ring-1 ring-warning/50" : "bg-muted/40",
      )}
      style={stagger(index, 50)}
      data-testid="report-item"
      data-status={item.status}
    >
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="flex size-5 items-center justify-center rounded-full bg-background text-2xs font-medium tabular-nums shadow-xs">{index + 1}</span>
        <span className={cn("rounded-full border px-2 py-px text-2xs font-medium", STATUS_TONE[item.status] ?? STATUS_TONE.pending)}>
          {STATUS_LABEL[item.status] ?? item.status}
        </span>
        <span className="min-w-0 truncate text-body-sm text-muted-foreground">{item.location || "全文"}</span>
        {item.channel && <InfoTip text={`改法：${channelLabel(item.channel)}`} />}
        {changes.length > 0 && (
          <button type="button" onClick={onFocus} className="ml-auto text-caption text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
            在对照里看
          </button>
        )}
      </div>
      <p className="mt-1.5">{item.issue ? `${item.issue}：${item.action}` : item.action}</p>
      {item.reason && (
        <p className={cn("mt-1 flex items-start gap-1.5 text-body-sm", item.status === "failed" ? "font-medium text-destructive" : missed ? "font-medium text-foreground" : "text-muted-foreground")}>
          {missed && <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />}
          {item.reason}
        </p>
      )}
      {onRetry && RETRYABLE.has(item.status) && (
        <TextButton className="mt-1" loading={retrying} onClick={onRetry} data-testid="retry-item">
          <RotateCcw />
          重试这一条
        </TextButton>
      )}
      {item.notes?.filter((note) => note && note !== item.reason).slice(0, 3).map((note) => (
        <p key={note} className="mt-0.5 text-caption text-muted-foreground">{note}</p>
      ))}
      {changes.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-caption text-muted-foreground">
          {changes.slice(0, 4).map((change, i) => (
            <li key={i} className="truncate">
              {change.label ? `${change.label}：` : ""}
              {change.kind === "text" && change.before !== undefined
                ? `“${change.before}” → “${change.after}”`
                : change.summary || change.after || change.note || ""}
            </li>
          ))}
          {changes.length > 4 && <li>{`…还有 ${changes.length - 4} 处`}</li>}
        </ul>
      )}
    </li>
  );
}

export function RevisionResult({
  projectId,
  stageKind,
  view,
  onRevise,
  onChanged,
  onCarried,
}: {
  projectId: string;
  stageKind: string;
  /** 刚完成（或学生点开看）的那一轮，和它的下载、定稿 */
  view: ResultView;
  /** "再改一轮"；版本列表里回看更早一版的报告时不给（那里不开新一轮） */
  onRevise?: () => void;
  onChanged: () => void;
  /** 把没改成的带进下一轮 / 重试这一条之后：新的一轮（待确认）交给外面切到确认清单。不给就不显示这两个动作 */
  onCarried?: (round: Round) => void;
}) {
  const [focus, setFocus] = useState<{ id: number | string; nonce: number } | null>(null);
  const carryPath = revisionApi(projectId, stageKind).carryOver;
  const [carrying, setCarrying] = useState<string | null>(null);
  // 没改成的条目带进新的一轮（不传 ids = 全部没改成的；传一条 = 重试这一条）：只列进清单，学生改了位置、写法再开始
  const carry = useMutation({
    mutationFn: (ids: (number | string)[] | null) => api.post<{ round: Round }>(carryPath ?? "", ids ? { item_ids: ids } : {}),
    onSuccess: (reply) => onCarried?.(reply.round),
    onError: (error) => { if (!userCancelled(error)) toast.error("没能放进新的清单", (error as Error).message); },
    onSettled: () => setCarrying(null),
    meta: { quiet: true },
  });
  const canCarry = Boolean(carryPath && onCarried);
  const carryItems = (ids: (number | string)[] | null) => {
    setCarrying(ids ? String(ids[0]) : "all");
    carry.mutate(ids);
  };
  const [compareOpen, setCompareOpen] = useState(false);
  const { round, newLabel, oldLabel } = view;
  const report = round.report ?? {};
  const items = report.items ?? [];
  const paragraphs = report.paragraphs ?? [];
  const summary = report.summary;
  const accepted = (report.accepted?.files ?? []).reduce((sum, file) => sum + Number(file.applied || 0), 0);
  const detailed = report.version === 2;
  const unit = stageKind === "ppt" ? "页" : "段";
  const missed = items.filter((item) => MISSED.has(item.status));
  const good = items.filter((item) => !MISSED.has(item.status));
  const retryable = missed.filter((item) => RETRYABLE.has(item.status));
  const canCompare = detailed && paragraphs.length > 0;
  const [primary, ...others] = view.downloads;

  const finalize = useMutation({
    mutationFn: (on: boolean) => api.post(view.finalizePath ?? "", { final: on }),
    onSuccess: (_data, on) => {
      toast.success(on ? "已定为终版" : "已取消终版", on ? "后面的步骤从此读这一版。" : undefined);
      onChanged();
    },
    onError: (error) => { if (!userCancelled(error)) toast.error("没能改终版", (error as Error).message); },
    meta: { quiet: true },
  });

  // 点"在对照里看"：对照收着就先展开，等展开动画走完再滚过去（收着时滚不动）
  const focusItem = (item: ReportItem) => {
    const wasOpen = compareOpen;
    setCompareOpen(true);
    window.setTimeout(() => setFocus({ id: item.id, nonce: Date.now() }), wasOpen ? 0 : 240);
  };

  return (
    <div className="space-y-5" data-testid="revision-result">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="rv-pop mt-0.5 size-6 shrink-0 text-success" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="flex flex-wrap items-center gap-1.5 text-body-lg font-medium">
            {round.message || `${newLabel}已完成`}
            {view.isFinal && <Badge variant="success" className="h-5">终版</Badge>}
            <InfoTip text={`在${oldLabel}上改出的${newLabel}，${oldLabel}一直保留，随时能下载`} />
          </p>
          {/* 改出来的新版是生成内容：结果卡上一行法定标识 */}
          <GeneratedLabel />
          {summary && (
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(["done", "partial", "unchanged", "failed", "skipped"] as const).map((key) =>
                summary[key] ? (
                  <span key={key} className={cn("rounded-full border px-2 py-0.5", STATUS_TONE[key])}>{`${STATUS_LABEL[key]} ${summary[key]} 条`}</span>
                ) : null,
              )}
              {accepted > 0 && <span className="rounded-full border px-2 py-0.5 text-muted-foreground">{`接受了老师 ${accepted} 处修订`}</span>}
            </div>
          )}
        </div>
      </div>

      {(report.warnings ?? []).length > 0 && (
        <ul className="space-y-1 rounded-xl bg-warning/10 px-4 py-3 text-body-sm ring-1 ring-warning/50">
          {(report.warnings ?? []).map((warning) => (
            <li key={warning} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />
              {warning}
            </li>
          ))}
        </ul>
      )}

      {/* 没改成的直接摆出来；改好的收成一行 */}
      {missed.length > 0 && (
        <ol className="space-y-1.5">
          {missed.map((item) => (
            <ItemRow
              key={String(item.id)}
              item={item}
              index={items.indexOf(item)}
              onFocus={() => focusItem(item)}
              onRetry={canCarry ? () => carryItems([item.id]) : undefined}
              retrying={carry.isPending && carrying === String(item.id)}
            />
          ))}
        </ol>
      )}
      {good.length > 0 && (
        <Disclosure label={missed.length > 0 ? `其余 ${good.length} 条已改好` : `逐条结果（${good.length} 条）`}>
          <ol className="space-y-1.5">
            {good.map((item) => (
              <ItemRow key={String(item.id)} item={item} index={items.indexOf(item)} onFocus={() => focusItem(item)} />
            ))}
          </ol>
        </Disclosure>
      )}

      {/* 新旧对照：报告里有逐段前后文字就画左旧右新的滑块视图；旧的修改方式没有，只能下载两版自己对 */}
      {canCompare ? (
        <Disclosure label={`新旧对照（改了 ${paragraphs.length} ${unit}）`} open={compareOpen} onOpenChange={setCompareOpen}>
          <CompareSlider paragraphs={paragraphs} oldLabel={oldLabel} newLabel={newLabel} focus={focus} />
        </Disclosure>
      ) : (
        <p className="text-body-sm text-muted-foreground">
          {detailed
            ? `这一版没有改动${unit === "页" ? "页上的文字" : "正文文字"}（可能只接受了修订、改了格式或页面设置），下载新旧两版对照看。`
            : `这一版是按旧的方式改的，没有逐段对照${typeof report.changedParagraphs === "number" ? `（改了 ${report.changedParagraphs} 段）` : ""}。下载新旧两版对照看。`}
        </p>
      )}

      <ActionBar primary={primary ? <DownloadButton projectId={projectId} item={primary} /> : undefined}>
        {others.map((item) => <DownloadLink key={item.key} projectId={projectId} item={item} />)}
        {view.finalizePath && (
          <TextButton loading={finalize.isPending} onClick={() => finalize.mutate(!view.isFinal)}>
            <BadgeCheck />
            {view.isFinal ? "取消终版" : "定为终版"}
          </TextButton>
        )}
        {canCarry && retryable.length > 0 && (
          <TextButton loading={carry.isPending && carrying === "all"} disabled={carry.isPending} onClick={() => carryItems(null)} data-testid="carry-over">
            <RotateCcw />
            {`把没改成的带进下一轮（${retryable.length} 条）`}
          </TextButton>
        )}
        {onRevise && (
          <TextButton onClick={onRevise}>
            <PenLine />
            再改一轮
          </TextButton>
        )}
      </ActionBar>
    </div>
  );
}
