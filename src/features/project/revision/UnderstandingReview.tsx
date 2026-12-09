import { useMemo, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, CircleHelp, MapPin, PenLine, Plus, Sparkles, Trash2 } from "lucide-react";

import { api, userCancelled } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/infotip";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ActionBar } from "@/components/ui/surface";
import { Switch } from "@/components/ui/switch";
import { TextButton } from "@/components/ui/text-button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { RevisionQuotaNote } from "@/features/billing/RevisionQuotaNote";
import { AttachmentThumb } from "./AttachmentThumb";
import {
  CATEGORY_LABEL, STATUS_LABEL, anchorOf, cellLabelOf, linkedEntries, locationPlaceholder, noteLikeRevisions, placeOf,
  revisionApi, sourceTags, stagger, teacherWords, versionName,
} from "./shared";
import type { Round, UnderstandingItem } from "./types";

/** 修改面板第二步：确认"我理解的修改点"。
 *
 *  每条逐个飞入：位置、老师原话、"怎么改"。来源标签、批注锚定的原文、批注里的图跟在原话旁；
 *  没写原因的标记、读起来像意见的修订给出确认问题，模型猜的几个可能点一下就填进"怎么改"，也可以"我来写"。
 *  "问题"一栏是选填的，默认显示成一行字，点了才变成输入框。只有填了"怎么改"的才会执行——
 *  没填的高亮，点"开始修改"时再点名一次。 */

/** origin：这一条进清单时的“改哪里”，学生在下拉里选回“按原来的位置”时还原它 */
type Row = UnderstandingItem & { key: string; origin: string };

let rowCounter = 0;
const withKey = (item: UnderstandingItem): Row => ({ ...item, key: `row-${++rowCounter}`, origin: item.location ?? "" });

export function UnderstandingReview({
  projectId,
  stageKind,
  round,
  onStarted,
  onDiscarded,
  onBack,
}: {
  projectId: string;
  stageKind: string;
  round: Round;
  onStarted: () => void;
  onDiscarded: () => void;
  /** 「上一步」：回到交意见改一改（这一轮先留着，不放弃） */
  onBack?: () => void;
}) {
  const endpoints = revisionApi(projectId, stageKind);
  const [rows, setRows] = useState<Row[]>(() => (round.understanding ?? []).map(withKey));
  const [leaving, setLeaving] = useState<Set<string>>(new Set());
  const [nudge, setNudge] = useState(0);
  const [askSkip, setAskSkip] = useState(false);
  const [acceptRevisions, setAcceptRevisions] = useState(Boolean(round.accept_revisions));
  const [keepNotes, setKeepNotes] = useState<Set<string>>(new Set(round.accept_note_ids ?? []));
  const actionRefs = useRef(new Map<string, HTMLTextAreaElement>());
  const notes = useMemo(() => noteLikeRevisions(round), [round]);

  const filled = rows.filter((row) => row.action.trim());
  const empty = rows.filter((row) => !row.action.trim());

  const update = (key: string, change: Partial<UnderstandingItem>) =>
    setRows((list) => list.map((row) => (row.key === key ? { ...row, ...change } : row)));

  const remove = (key: string) => {
    setLeaving((set) => new Set(set).add(key));
    // 等淡出播完再真的拿掉（系统关了动效时 rv-out 立刻透明，也照样等这一小会儿）
    window.setTimeout(() => {
      setRows((list) => list.filter((row) => row.key !== key));
      setLeaving((set) => {
        const next = new Set(set);
        next.delete(key);
        return next;
      });
    }, 220);
  };

  const add = () => {
    // 位置留空：后端按"全文"收；学生写了章节名就只改那一节
    const row = withKey({ id: rows.length + 1, location: "", issue: "", action: "", quote: "" });
    setRows((list) => [...list, row]);
    window.setTimeout(() => actionRefs.current.get(row.key)?.focus(), 60);
  };

  const choice = () => ({ accept_revisions: acceptRevisions, accept_note_ids: acceptRevisions ? [...keepNotes] : [] });

  const start = useMutation({
    mutationFn: async () => {
      const items = rows.map((row, index) => {
        const copy: Partial<Row> = { ...row, id: index + 1 };
        delete copy.key;
        delete copy.origin;
        return copy;
      });
      await api.put(endpoints.understanding(round.id), { items, ...choice() });
      return api.post(endpoints.start(round.id), choice());
    },
    onSuccess: () => onStarted(),
    onError: (error) => { if (!userCancelled(error)) toast.error("没能开始修改", (error as Error).message); },
    meta: { quiet: true },
  });
  const discard = useMutation({
    mutationFn: () => api.del(endpoints.discard(round.id)),
    onSuccess: () => onDiscarded(),
    onError: (error) => { if (!userCancelled(error)) toast.error("没能放弃这一轮", (error as Error).message); },
    meta: { quiet: true },
  });

  const tryStart = () => {
    if (!filled.length) return;
    if (empty.length && !askSkip) {
      setAskSkip(true);
      setNudge((n) => n + 1);
      const first = empty[0];
      actionRefs.current.get(first.key)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    start.mutate();
  };

  const files = round.feedback?.attachments ?? [];
  const notices = round.feedback?.notices ?? [];
  const baseLabel = versionName(stageKind, round.base?.version);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="flex items-center gap-1.5 text-body-lg font-medium">
          {`修改清单 · ${rows.length} 条`}
          <InfoTip text={`系统把老师的意见理解成下面这几条，逐条看一遍、写清“怎么改”，确认后在${baseLabel}上改出新的一版。`} />
        </p>
        {empty.length > 0 && (
          <span className="text-body-sm text-warning" aria-live="polite">{`${empty.length} 条还没填“怎么改”`}</span>
        )}
      </div>

      {/* 这一轮读了哪几份文件、对上了哪一版原稿：收成一行，点开看 */}
      {(files.length > 0 || notices.length > 0) && (
        <Disclosure label={files.length > 0 ? `读了 ${files.length} 份文件` : "识别说明"}>
          <div className="space-y-2">
            {files.length > 0 && (
              <ul className="flex flex-wrap gap-1.5 text-xs">
                {files.map((file) => (
                  <li key={file.filename} className="rounded-full border px-2.5 py-0.5 text-muted-foreground" title={file.notice || ""}>
                    {file.filename}
                    {` · ${file.items} 条`}
                    {file.original ? ` · 对上了${versionName(stageKind, file.original.version)}` : file.kind === "docx" ? " · 没找到对应的原稿" : ""}
                    {file.unreadable && <span className="text-destructive"> · 没读出来</span>}
                  </li>
                ))}
              </ul>
            )}
            {notices.length > 0 && (
              <ul className="space-y-0.5 text-body-sm text-muted-foreground">
                {notices.slice(0, 4).map((notice) => <li key={notice}>{notice}</li>)}
              </ul>
            )}
          </div>
        </Disclosure>
      )}

      <ol className="space-y-3">
        {rows.map((row, index) => (
          <UnderstandingCard
            key={row.key}
            stageKind={stageKind}
            row={row}
            index={index}
            round={round}
            leaving={leaving.has(row.key)}
            nudge={!row.action.trim() && askSkip ? nudge : 0}
            disabled={start.isPending}
            keptNotes={acceptRevisions ? keepNotes : null}
            onKeepNote={(id, keep) => {
              // "照这句写进正文"：打开"直接接受老师的修订"并点名保留这一句；"当意见处理"：不写进正文
              if (keep) setAcceptRevisions(true);
              setKeepNotes((set) => {
                const next = new Set(set);
                if (keep) next.add(id);
                else next.delete(id);
                return next;
              });
            }}
            actionRef={(el) => {
              if (el) actionRefs.current.set(row.key, el);
              else actionRefs.current.delete(row.key);
            }}
            onChange={(change) => update(row.key, change)}
            onRemove={() => remove(row.key)}
          />
        ))}
      </ol>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">清单是空的：加一条，或者放弃这一轮重新提交意见。</p>}

      <TextButton disabled={start.isPending} onClick={add}>
        <Plus />
        加一条
      </TextButton>

      {round.can_accept_revisions && (
        <div className="space-y-2 rounded-xl bg-muted/50 px-4 py-3 text-sm">
          <label className="flex items-center gap-3">
            <Switch checked={acceptRevisions} onCheckedChange={setAcceptRevisions} disabled={start.isPending} />
            <span className="flex-1">直接接受老师开着修订改的内容</span>
            <InfoTip text="老师在 Word 里开着“修订”直接改的字和格式，照老师改的原样接受进新版（和在 Word 里点“接受修订”一样），不再自动改写。老师没开修订、直接改在正文里的地方仍按清单逐条改；读起来像写给你的意见的修订默认不写进正文。" />
          </label>
          {acceptRevisions && notes.length > 0 && (
            <div className="space-y-1.5 border-t border-border/60 pt-2 animate-in fade-in slide-in-from-top-1 duration-200 motion-reduce:animate-none">
              <p className="flex items-center gap-1.5 text-body-sm text-muted-foreground">
                要照原样写进正文的，勾上
                <InfoTip text="这几处老师用修订写的话读起来像意见，默认当意见处理、不写进正文。" />
              </p>
              {notes.map((note) => (
                <label key={note.id} className="flex items-start gap-2 rounded-md px-1 py-1 hover:bg-secondary/60">
                  <input
                    type="checkbox"
                    className="mt-1 size-4 accent-[var(--primary)]"
                    checked={keepNotes.has(note.id)}
                    onChange={(event) =>
                      setKeepNotes((set) => {
                        const next = new Set(set);
                        if (event.target.checked) next.add(note.id);
                        else next.delete(note.id);
                        return next;
                      })
                    }
                  />
                  <span className="min-w-0 text-xs">
                    <span className="block">{`“${String(note.detail?.after ?? note.quote ?? "")}”`}</span>
                    <span className="block text-muted-foreground">{note.location?.label || "位置待确认"}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {askSkip && empty.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-warning/10 px-4 py-3 text-sm ring-1 ring-warning/50 animate-in fade-in slide-in-from-bottom-1 duration-200 motion-reduce:animate-none">
          <AlertTriangle className="size-4 shrink-0 text-warning" />
          <span className="flex-1">{`还有 ${empty.length} 条没填“怎么改”，这几条不会改。`}</span>
          <TextButton tone="default" onClick={() => { setAskSkip(false); actionRefs.current.get(empty[0].key)?.focus(); }}>
            去填
          </TextButton>
          <Button size="sm" variant="secondary" disabled={start.isPending} onClick={() => start.mutate()}>
            跳过它们，开始修改
          </Button>
        </div>
      )}

      <ActionBar
        back={
          onBack && (
            <Button variant="outline" disabled={start.isPending || discard.isPending} onClick={onBack} data-testid="revision-back">
              上一步
            </Button>
          )
        }
        primary={
          <Button loading={start.isPending} disabled={filled.length === 0} onClick={tryStart} data-testid="start-revision">
            <Sparkles className="size-3.5" />
            {`开始修改（${filled.length} 条）`}
          </Button>
        }
      >
        <TextButton tone="danger" loading={discard.isPending} disabled={start.isPending} onClick={() => discard.mutate()}>
          放弃这一轮
        </TextButton>
        {/* 普通版每篇含几轮免费修改，超出的按价目收：点开始时统一报价确认卡再确认（统一收费第一期） */}
        {endpoints.thesis && <RevisionQuotaNote projectId={projectId} />}
        {filled.length === 0 && rows.length > 0 && (
          <span className="text-body-sm text-warning">先给至少一条写上“怎么改”</span>
        )}
      </ActionBar>
    </div>
  );
}

function UnderstandingCard({
  stageKind,
  row,
  index,
  round,
  leaving,
  nudge,
  disabled,
  keptNotes,
  onKeepNote,
  actionRef,
  onChange,
  onRemove,
}: {
  stageKind: string;
  row: Row;
  index: number;
  round: Round;
  leaving: boolean;
  /** 非 0 时外圈闪两下（每点一次"开始修改"换一个数，动画重播） */
  nudge: number;
  disabled: boolean;
  /** 开了"直接接受老师的修订"时，学生点名写进正文的那几句（像意见的修订）；没开时为 null */
  keptNotes: Set<string> | null;
  onKeepNote: (id: string, keep: boolean) => void;
  actionRef: (el: HTMLTextAreaElement | null) => void;
  onChange: (change: Partial<UnderstandingItem>) => void;
  onRemove: () => void;
}) {
  const linked = linkedEntries(row, round);
  const tags = sourceTags(row, linked);
  // 原来的位置（老师意见落在哪 / 整理时写的）；学生在“改哪里”改过就显示他改的
  const originalPlace = placeOf({ ...row, location: row.origin }, linked);
  const place = row.location_edited ? (row.location || "全文") : originalPlace;
  const cell = cellLabelOf(linked);
  const words = teacherWords(row, linked);
  const anchor = anchorOf(row, linked);
  const attachments = (row.attachments ?? []).filter((a, i, all) => a.url && all.findIndex((b) => b.url === a.url) === i);
  const unfilled = !row.action.trim();
  const category = CATEGORY_LABEL[row.category ?? ""] ?? "";
  const textareaId = `rv-action-${row.key}`;
  // "问题"是选填：有字就显示成一行，点了才是输入框；没连着意见的（自己加的）直接给输入框
  const [editingIssue, setEditingIssue] = useState(false);
  const own = linked.length === 0;
  const showIssueInput = own || editingIssue;
  // 读起来像意见的修订（老师开着修订写了句"老师：……"）：当意见处理，还是照这句写进正文
  const noteLike = linked.filter((entry) => entry.source === "revision" && entry.detail?.looks_like_note && entry.detail?.tracked !== false);
  const tagText = [...tags.map((tag) => tag.label), category, cell ? `栏目：${cell}` : ""].filter(Boolean).join(" · ");

  return (
    <li
      className={cn(
        "relative rounded-xl bg-muted/40 p-4 transition-colors",
        leaving ? "rv-out" : "rv-fly",
        unfilled ? "bg-warning/5 ring-1 ring-warning/60" : "",
      )}
      style={stagger(index, 70)}
      data-testid="understanding-item"
      data-unfilled={unfilled || undefined}
    >
      {/* 点"开始修改"时没填的被点名：外圈闪两下（换 key 让动画重播） */}
      {nudge > 0 && <span key={nudge} aria-hidden className="rv-nudge pointer-events-none absolute inset-0 rounded-xl" />}
      <div className="space-y-3">
        {/* 编号 + 位置；来源、类型收成一行小字 */}
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-background text-2xs font-medium tabular-nums shadow-xs">{index + 1}</span>
          <div className="min-w-0 flex-1">
            <p className="flex min-w-0 items-center gap-1.5 text-body-lg font-medium leading-6">
              <MapPin className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate" title={place}>{place}</span>
              {row.location_hint && <InfoTip text={`老师说的是“${row.location_hint}”，按当前版目录落到了“${row.location}”`} />}
            </p>
            {tagText && <p className="text-body-sm leading-5 text-muted-foreground">{tagText}</p>}
            {/* 上一轮没改成、带进这一轮的：当时为什么没改成（改一改位置或写法再开始） */}
            {row.carried_reason && (
              <p className="mt-0.5 flex items-start gap-1.5 text-body-sm leading-5 text-warning" data-testid="carried-reason">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                <span className="min-w-0">{`上一轮${STATUS_LABEL[row.carried_status ?? ""] ?? "没改成"}：${row.carried_reason}`}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label={`删掉第 ${index + 1} 条`}
            disabled={disabled}
            onClick={onRemove}
            className="-mr-1 -mt-1 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-destructive disabled:opacity-40"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>

        {/* 老师原话、批注锚定的原文、批注里的图 */}
        {(words.length > 0 || anchor || attachments.length > 0) && (
          <div className="flex gap-3 pl-7">
            <div className="min-w-0 flex-1 space-y-1 text-sm">
              {words.map((word) => (
                <div key={word.key}>
                  <p className="leading-6">
                    <span className="mr-1.5 text-body-sm text-muted-foreground">{word.author ? `${word.author}的${word.label}` : word.label}</span>
                    <span className="break-words">{`“${word.text}”`}</span>
                    {anchor && word === words[0] && <InfoTip className="ml-1" text={`批注在：“${anchor}”`} />}
                  </p>
                  {word.replies?.map((reply, i) => (
                    <p key={i} className="ml-4 text-body-sm text-muted-foreground">{`↳ ${reply.author}：${reply.text}`}</p>
                  ))}
                </div>
              ))}
              {anchor && words.length === 0 && <p className="text-body-sm text-muted-foreground">{`批注在：“${anchor.length > 60 ? `${anchor.slice(0, 60)}…` : anchor}”`}</p>}
            </div>
            {attachments.length > 0 && (
              <div className="flex shrink-0 flex-wrap gap-1.5">
                {attachments.slice(0, 3).map((attachment) => <AttachmentThumb key={attachment.url} attachment={attachment} />)}
              </div>
            )}
          </div>
        )}

        {/* 需要学生确认：没写原因的标记、读起来像意见的修订、没核对的截图原话 */}
        {row.needs_confirmation && row.question && (
          <div className="ml-7 space-y-2 rounded-lg bg-warning/10 p-3 text-sm">
            <p className="flex items-start gap-1.5">
              <CircleHelp className="mt-0.5 size-4 shrink-0 text-warning" />
              <span>{row.question}</span>
            </p>
            <div className="flex flex-wrap gap-1.5 pl-5">
              {noteLike.map((note) => {
                const kept = Boolean(keptNotes?.has(note.id));
                return (
                  <span key={note.id} className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onKeepNote(note.id, false)}
                      className={cn("rounded-full border bg-background px-2.5 py-0.5 text-xs transition-colors hover:border-foreground/40", !kept && "border-foreground/50 bg-secondary")}
                    >
                      当意见处理
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onKeepNote(note.id, true)}
                      className={cn("rounded-full border bg-background px-2.5 py-0.5 text-xs transition-colors hover:border-foreground/40", kept && "border-foreground/50 bg-secondary")}
                    >
                      照这句写进正文
                    </button>
                  </span>
                );
              })}
              {(row.suggestions ?? []).map((guess) => (
                <button
                  key={guess}
                  type="button"
                  disabled={disabled}
                  // 只把猜的问题填进“问题”，“怎么改”请学生自己写——以前自动填“针对……改这一处”，是句空话，改不出东西
                  onClick={() => {
                    onChange({ issue: guess });
                    document.getElementById(textareaId)?.focus();
                  }}
                  className={cn(
                    "rounded-full border bg-background px-2.5 py-0.5 text-xs transition-colors hover:border-foreground/40 hover:bg-secondary",
                    row.issue === guess && "border-foreground/50 bg-secondary",
                  )}
                >
                  {`是不是：${guess}`}
                </button>
              ))}
              <button
                type="button"
                disabled={disabled}
                onClick={() => document.getElementById(textareaId)?.focus()}
                className="inline-flex items-center gap-1 rounded-full border border-dashed bg-background px-2.5 py-0.5 text-xs transition-colors hover:border-foreground/40"
              >
                <PenLine className="size-3" />
                我来写
              </button>
            </div>
          </div>
        )}

        {/* 怎么改（主角）+ 问题 / 改哪里（选填） */}
        <div className="space-y-2 pl-7">
          <label className="block space-y-1" htmlFor={textareaId}>
            <span className={cn("text-body-sm", unfilled ? "font-medium text-warning" : "text-muted-foreground")}>
              {unfilled ? "怎么改（还没填，填了才会改这一条）" : "怎么改"}
            </span>
            <Textarea
              id={textareaId}
              ref={actionRef}
              rows={2}
              value={row.action}
              disabled={disabled}
              placeholder={row.needs_confirmation
                ? (row.issue ? `“${row.issue}”：要补什么、删什么、改成什么？` : "老师想让你改什么？写清楚要怎么改")
                : "打算怎么改（具体到做什么）"}
              className={cn("bg-background", unfilled && "border-warning/70 focus-visible:ring-warning/30")}
              onChange={(event) => onChange({ action: event.target.value })}
            />
          </label>
          {/* 改哪里：每一条都能改（以前只有自己加的那一条能填）。任务书 / 开题的表格在下拉里选栏目，别的照旧写章节；
              改了就按这里的位置改，老师意见原来落在哪不再算 */}
          <WhereField row={row} own={own} place={originalPlace} fields={round.fields ?? []} stageKind={stageKind} disabled={disabled}
            onChange={onChange} />
          {showIssueInput ? (
            <label className="flex items-center gap-2">
              <span className="w-12 shrink-0 text-body-sm text-muted-foreground">问题</span>
              <Input value={row.issue} disabled={disabled} autoFocus={editingIssue && !own} placeholder="问题是什么（可不填）"
                className="h-8 bg-background" onChange={(event) => onChange({ issue: event.target.value })} />
            </label>
          ) : row.issue ? (
            <p className="flex min-w-0 items-center gap-1.5 text-body-sm text-muted-foreground">
              <span className="shrink-0">问题</span>
              <span className="min-w-0 truncate text-foreground/80">{row.issue}</span>
              <TextButton disabled={disabled} onClick={() => setEditingIssue(true)} aria-label={`改第 ${index + 1} 条的问题`}>
                <PenLine />
              </TextButton>
            </p>
          ) : (
            <TextButton disabled={disabled} onClick={() => setEditingIssue(true)}>
              <Plus />
              补一句问题（选填）
            </TextButton>
          )}
        </div>
      </div>
    </li>
  );
}

const KEEP_PLACE = "__keep__";
const WHOLE = "全文";

function WhereField({
  row,
  own,
  place,
  fields,
  stageKind,
  disabled,
  onChange,
}: {
  row: Row;
  /** 自己加的、没连着老师意见的一条：没有“原来的位置”可回 */
  own: boolean;
  place: string;
  fields: string[];
  stageKind: string;
  disabled: boolean;
  onChange: (change: Partial<UnderstandingItem>) => void;
}) {
  const id = `rv-where-${row.key}`;
  if (fields.length > 0) {
    const options = [
      ...(own ? [] : [{ value: KEEP_PLACE, label: `按原来的位置（${place.length > 18 ? `${place.slice(0, 18)}…` : place}）` }]),
      { value: WHOLE, label: "所有要填的栏" },
      ...fields.map((name) => ({ value: name, label: name })),
    ];
    const known = new Set(options.map((option) => option.value));
    const value = row.location_edited || own
      ? (known.has(row.location) ? row.location : WHOLE)
      : KEEP_PLACE;
    return (
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="w-12 shrink-0 text-body-sm text-muted-foreground">改哪里</label>
        <Select
          id={id}
          size="sm"
          className="min-w-0 flex-1 bg-background"
          value={value}
          options={options}
          disabled={disabled}
          onValueChange={(next) =>
            onChange(next === KEEP_PLACE ? { location: row.origin, location_edited: false } : { location: next, location_edited: true })}
        />
      </div>
    );
  }
  return (
    <label className="flex items-center gap-2">
      <span className="w-12 shrink-0 text-body-sm text-muted-foreground">改哪里</span>
      <Input id={id} value={row.location} disabled={disabled} placeholder={locationPlaceholder(stageKind)}
        className="h-8 bg-background" onChange={(event) => onChange({ location: event.target.value, location_edited: true })} />
    </label>
  );
}
