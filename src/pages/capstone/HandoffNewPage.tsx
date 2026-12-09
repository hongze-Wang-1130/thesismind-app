import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, FileText, Loader2, UserRound, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { MajorPicker } from "@/components/MajorPicker";
import { SchoolPicker } from "@/components/SchoolPicker";
import { TechChip, TechLogo, TechLogos } from "@/components/TechLogo";
import { Button, buttonVariants } from "@/components/ui/button";
import { CheckDot } from "@/components/ui/choice";
import { Collapse } from "@/components/ui/collapse";
import { FileDrop } from "@/components/ui/file-drop";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadError } from "@/components/ui/load-error";
import { IntroTitle } from "@/components/ui/page-intro";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { TextButton } from "@/components/ui/text-button";
import { Textarea } from "@/components/ui/textarea";
import { useProfile } from "@/features/account/accountApi";
import { type HandoffCarry, type HomeCopy, useCapstoneHome } from "@/features/capstone/capstoneApi";
import {
  type Deliverable,
  type Handoff,
  type HandoffOptions,
  type SpecValue,
  handoffPage,
  newHandoffRequestId,
  sizeText,
  useHandoffOptions,
} from "@/features/capstone/handoffApi";
import { ChipChoice, HandoffContactCard, SpecFieldInput, StepDots } from "@/features/capstone/HandoffParts";
import { TILE, TILE_OFF, TILE_ON } from "@/features/capstone/ui";
import { api, userCancelled } from "@/lib/api";
import { useSession } from "@/lib/session";
import { bjTodayKey } from "@/lib/time";
import { uploadBusyLabel } from "@/lib/useUpload";
import { cn } from "@/lib/utils";

/** 找专人做的需求单：填写（/capstone/handoff/new?major=…&deliverables=a,b&title=…）。
 *
 *  专人对接的（施工图、效果图、机械装配图、实物制作……），和能自动开发但想交给人做的（用户 10-21：“不管是自动用户都有可能
 *  联系需要人来开发的，都要加上专人对接”），都带到这里。页头是后台「文案」里的标题和一句对着客户顾虑写的副标题，选了交付物
 *  就跟着说这一类由谁来做（门类那一句）；第一步下面摆交给专人的几条放心点（只写平台真做得到的）。从选技术栈页、开发单页带来的
 *  要求（路由 state 的 note）填进“还有什么想说的”，不用重填。然后分五步填一份结构化需求——
 *  ① 你的毕设 ② 要交的东西（卡片多选，选中展开这一项的规格）③ 时间与预算 ④ 资料 ⑤ 联系方式。每步能回上一步；
 *  手机上一屏一步、上一步 / 下一步吸底。提交成功：对勾轻弹 + 一圈光晕，需求单号（一键复制）+ 客服微信二维码 +
 *  “添加时报需求单号”。客服报价、付款、交付都在需求单页（/capstone/handoff/<编号>）。
 *
 *  不说 AI / 模型；不报时长。代理分站、白标嵌入上没有这一页（App.tsx 路由直接回“找不到”）。 */

const STEPS = ["你的毕设", "要交的东西", "时间与预算", "资料", "联系方式"];
const DEFAULT_SOFTWARE = ["SketchUp", "AutoCAD", "3ds Max"];

type Picked = { id: string; spec: Record<string, SpecValue>; note: string };
/** ratio：上传进度（0~1，按字节算；1 = 传完了在等服务端存好）；file 留着给“重试” */
type Upload = { key: string; name: string; size: number; kind: string; id?: string; error?: string; busy: boolean; ratio?: number | null; file?: File };

function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={htmlFor} className="text-body-sm font-medium">{label}</Label>
      {children}
      {hint && <p className="text-caption leading-5 text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** 一张交付物卡片（可选的）：名字、一句说明、常用软件 logo 排；选中是浅灰着色 + 右上角小圆勾（和入口页同一套，不用粗黑框） */
function DeliverableTile({ item, on, onToggle }: { item: Deliverable; on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className={cn("press group relative flex h-full w-full flex-col items-start gap-1 px-3.5 py-3", TILE, on ? TILE_ON : TILE_OFF)}
    >
      <span className="pr-6 text-body font-medium leading-5">{item.name}</span>
      <span className="text-caption leading-5 text-muted-foreground">{item.blurb}</span>
      {item.software.length > 0 && <TechLogos names={item.software} max={4} size={15} className="mt-auto pt-1" />}
      <CheckDot on={on} className="absolute right-2.5 top-2.5" />
    </button>
  );
}

/** 选中的一项：展开它的规格（图纸几张、效果图几张、要不要三维模型、视频多长……）和这一项的补充要求 */
function PickedCard({ item, value, onChange, onRemove }: { item: Deliverable; value: Picked; onChange: (next: Picked) => void; onRemove: () => void }) {
  return (
    <li className="bubble-in rounded-2xl border border-border/70 bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-body-lg font-semibold leading-6">{item.name}</p>
          {item.software.length > 0 && <TechLogos names={item.software} max={6} size={16} className="mt-1" />}
        </div>
        <button type="button" onClick={onRemove} aria-label={`不要 ${item.name}`} className="press -mr-1 -mt-1 flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
          <X className="size-4" />
        </button>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {item.fields.map((field) => (
          <div key={field.key} className={cn("space-y-1.5", (field.type === "choice" || field.type === "multi" || field.type === "text") && "sm:col-span-2")}>
            <p className="text-caption text-muted-foreground">{field.label}</p>
            <SpecFieldInput
              field={field}
              value={value.spec[field.key]}
              onChange={(next) => {
                const spec = { ...value.spec };
                if (next === undefined) delete spec[field.key];
                else spec[field.key] = next;
                onChange({ ...value, spec });
              }}
            />
          </div>
        ))}
        <div className="space-y-1.5 sm:col-span-2">
          <p className="text-caption text-muted-foreground">这一项还有什么要求</p>
          <Input value={value.note} maxLength={300} placeholder="选填，例如：效果图要夜景、图纸按学校图框" onChange={(event) => onChange({ ...value, note: event.target.value })} className="h-9 rounded-xl" />
        </div>
      </div>
    </li>
  );
}

function SoftwarePicker({ suggestions, value, onChange }: { suggestions: string[]; value: string[]; onChange: (next: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = (name: string) => {
    const text = name.trim().slice(0, 40);
    if (!text || value.some((item) => item.toLowerCase() === text.toLowerCase()) || value.length >= 12) return;
    onChange([...value, text]);
  };
  const unused = suggestions.filter((name) => !value.some((item) => item.toLowerCase().startsWith(name.toLowerCase())));
  return (
    <div className="space-y-3">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.map((name) => (
            <li key={name} className="bubble-in inline-flex h-9 items-center gap-1 rounded-full bg-[oklch(0_0_0/0.07)] pl-2.5 pr-1.5 text-body-sm dark:bg-[oklch(1_0_0/0.12)]">
              <TechChip name={name} />
              <button type="button" aria-label={`去掉 ${name}`} onClick={() => onChange(value.filter((item) => item !== name))} className="flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground">
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {unused.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {unused.map((name) => (
            <button key={name} type="button" onClick={() => add(name)} aria-label={`加上 ${name}`} className="press inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-border pl-2 pr-3 text-body-sm text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground">
              <TechLogo name={name} size={15} decorative />
              {name}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <Input
          value={draft}
          maxLength={40}
          placeholder="写上版本，例如 SketchUp 2021、AutoCAD 2020"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add(draft);
              setDraft("");
            }
          }}
          className="h-9 rounded-xl"
        />
        <Button type="button" variant="outline" disabled={!draft.trim()} onClick={() => { add(draft); setDraft(""); }}>
          添加
        </Button>
      </div>
    </div>
  );
}

function Done({ handoff }: { handoff: Handoff }) {
  return (
    <div className="view-enter space-y-8 py-4">
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="relative flex size-20 items-center justify-center">
          <span aria-hidden className="handoff-ring absolute inset-0 rounded-full border-2 border-foreground/40" />
          <span className="rv-pop flex size-20 items-center justify-center rounded-full bg-foreground text-background">
            <Check className="check-pop size-9" strokeWidth={2.5} style={{ animationDelay: "180ms" }} />
          </span>
        </span>
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-display-sm">需求单已提交</h1>
          <p className="text-body-lg text-muted-foreground">专人看过需求后会在需求单页报价，确认付款后开工</p>
        </div>
      </div>
      <Surface className="bubble-in" style={{ animationDelay: "220ms" }}>
        <HandoffContactCard code={handoff.id} />
      </Surface>
      <div className="bubble-in flex flex-col gap-2 sm:flex-row sm:justify-center" style={{ animationDelay: "320ms" }}>
        <Link to={handoffPage(handoff.id)} className={cn(buttonVariants(), "press h-11 rounded-full px-8 text-body-lg")}>
          查看需求单
        </Link>
        <Link to="/capstone/handoff" className={cn(buttonVariants({ variant: "outline" }), "press h-11 rounded-full px-8 text-body-lg")}>
          我的需求单
        </Link>
      </div>
    </div>
  );
}

/** 交给专人的放心点（后台「文案」可改）：小圆勾 + 标题 + 一句，两列 */
function TrustList({ copy }: { copy: HomeCopy }) {
  if (!copy.trust.length) return null;
  return (
    <section className="space-y-3 px-1" aria-label={copy.texts.trust_heading}>
      <h2 className="text-body-sm font-medium text-muted-foreground">{copy.texts.trust_heading}</h2>
      <ul className="grid gap-x-5 gap-y-3.5 sm:grid-cols-2">
        {copy.trust.map((point, index) => (
          <li key={point.title} className="bubble-in flex gap-2.5" style={{ animationDelay: `${120 + index * 40}ms` }}>
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground/[0.07]">
              <Check className="size-3" strokeWidth={2.6} />
            </span>
            <span className="min-w-0">
              <span className="block text-body font-medium leading-5">{point.title}</span>
              {point.text && <span className="mt-0.5 block text-caption leading-5 text-muted-foreground">{point.text}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 填到一半的需求单存在这个标签页里（sessionStorage，2026-10-29 体检 B8：以前五步表单一刷新全没了）：刷新、点了别处再回来，
 *  填过的、传好的资料（只存文件编号，刷新后按服务端还留着的核对）、走到第几步都还在；请求号也跟着存——刷新前其实已经提交成了的，
 *  再点提交回同一张，不会多出一张。按账号分开存（同一个标签页换了账号看不到上一位的联系方式），提交成功就清掉。
 *  入口带的东西（?major= / ?deliverables= / ?title= / 带过来的要求）变了，是从别处新开的一张，不接着上一份。 */
const DRAFT_VERSION = 1;
type StoredUpload = { key: string; name: string; size: number; kind: string; id: string };
type Draft = {
  v: number; origin: string; step: number; school: string; major: string; majorTouched: boolean; level: string; title: string;
  picked: Picked[]; software: string[]; deadlines: Record<string, string>; budget: string; kind: string; uploads: StoredUpload[];
  channel: string; contact: string; contactTime: string; note: string; requestId: string;
};

function draftKey(userId: number | undefined) {
  return `handoff-new-draft-v${DRAFT_VERSION}:${userId ?? "anon"}`;
}

function readDraft(key: string, origin: string): Draft | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    const value = raw ? (JSON.parse(raw) as Draft) : null;
    if (!value || typeof value !== "object" || value.v !== DRAFT_VERSION || value.origin !== origin) return null;
    // 存坏了的（手改过、老版本残留）不接着用，免得整页出错
    const shaped = Array.isArray(value.picked) && Array.isArray(value.software) && Array.isArray(value.uploads)
      && Boolean(value.deadlines) && typeof value.deadlines === "object";
    return shaped ? value : null;
  } catch {
    return null;
  }
}

function writeDraft(key: string, value: Draft | null) {
  try {
    if (value) window.sessionStorage.setItem(key, JSON.stringify(value));
    else window.sessionStorage.removeItem(key);
  } catch {
    /* 存不了（隐私模式、存满了）就不存：只是刷新后不能接着填 */
  }
}

function Form({ options, copy, pitches, onRestart }: {
  options: HandoffOptions;
  copy?: HomeCopy;
  pitches: Map<string, string>;
  /** 清空重填：整张表从头来 */
  onRestart: () => void;
}) {
  const client = useQueryClient();
  const [params] = useSearchParams();
  const carried = (useLocation().state as HandoffCarry | null)?.note;
  const { user } = useSession();
  const storage = draftKey(user?.id);
  const origin = JSON.stringify([params.get("major") || "", params.get("deliverables") || "", params.get("title") || "",
    typeof carried === "string" ? carried.slice(0, 2000) : ""]);
  // 只在打开这一页时读一次：之后每改一处写回去
  const [restored] = useState(() => readDraft(storage, origin));
  // 真填过东西才说“接着刚才填的继续”（刚打开就刷新的不说）
  const resumed = Boolean(restored && (restored.step > 0 || restored.uploads.length || restored.contact || restored.school
    || restored.note !== (typeof carried === "string" ? carried.slice(0, 2000) : "") || restored.budget || restored.software.length
    || Object.values(restored.deadlines).some(Boolean) || restored.picked.some((row) => row.note || Object.keys(row.spec ?? {}).length)));
  const profile = useProfile();
  const top = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(() => Math.min(Math.max(0, restored?.step ?? 0), STEPS.length - 1));
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const [problem, setProblem] = useState("");
  const [requestId] = useState(() => restored?.requestId || newHandoffRequestId());
  const byId = useMemo(() => new Map(options.deliverables.map((item) => [item.id, item])), [options]);

  // ① 你的毕设：专业、交付物从入口带进来（major / deliverables），专业没带就取个人资料
  const [school, setSchool] = useState(() => restored?.school ?? "");
  const [major, setMajor] = useState(() => restored?.major ?? (params.get("major") || "").slice(0, 128));
  const [majorTouched, setMajorTouched] = useState(() => restored?.majorTouched ?? Boolean(params.get("major")));
  const [level, setLevel] = useState(() => (restored?.level && options.levels.includes(restored.level) ? restored.level : "本科"));
  // 「毕业设计」首页写过的题目一起带过来（?title=）
  const [title, setTitle] = useState(() => restored?.title ?? (params.get("title") || "").slice(0, 200));
  useEffect(() => {
    if (!majorTouched && profile.data?.major) setMajor(profile.data.major);
  }, [profile.data?.major, majorTouched]);
  useEffect(() => {
    const preset = profile.data?.degree_level;
    // 接着填的草稿里已经选过层次：不拿个人资料盖掉
    if (!restored && preset && options.levels.includes(preset)) setLevel(preset);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只带一次
  }, [profile.data?.degree_level]);

  // ② 要交的东西
  const [picked, setPicked] = useState<Picked[]>(() =>
    restored
      ? restored.picked.filter((row) => byId.has(row.id)).slice(0, options.limits.deliverables)
      : (params.get("deliverables") || "")
        .split(",")
        .map((id) => id.trim())
        .filter((id, index, all) => id && byId.has(id) && all.indexOf(id) === index)
        .slice(0, options.limits.deliverables)
        .map((id) => ({ id, spec: {}, note: "" })),
  );
  const [software, setSoftware] = useState<string[]>(() => restored?.software ?? []);
  const [showAll, setShowAll] = useState(false);
  const toggle = (id: string) =>
    setPicked((current) =>
      current.some((item) => item.id === id)
        ? current.filter((item) => item.id !== id)
        : current.length >= options.limits.deliverables
          ? current
          : [...current, { id, spec: {}, note: "" }],
    );

  // ③ 时间与预算
  const [deadlines, setDeadlines] = useState<Record<string, string>>(() => restored?.deadlines ?? {});
  const [budget, setBudget] = useState(() => restored?.budget ?? "");

  // ④ 资料（接着填的草稿里只有传好的那几个，刷新时还在传的没传完，要重传）
  const [kind, setKind] = useState(() => restored?.kind || "task_book");
  const [uploads, setUploads] = useState<Upload[]>(() => (restored?.uploads ?? []).map((item) => ({ ...item, busy: false })));
  const uploading = uploads.some((item) => item.busy);

  // ⑤ 联系方式
  const [channel, setChannel] = useState(() => restored?.channel || "wechat");
  const [contact, setContact] = useState(() => restored?.contact ?? "");
  const [contactTime, setContactTime] = useState(() => restored?.contactTime ?? "");
  // 从选技术栈页 / 开发单页带来的要求（路由 state，不放地址里）
  const [note, setNote] = useState(() => restored?.note ?? (typeof carried === "string" ? carried.slice(0, 2000) : ""));

  // 接着填的草稿里传好的资料：按服务端还留着的核对（先传了一直没提交的放两天就清掉），清掉的从列表里拿掉、说一句
  const [lostFiles, setLostFiles] = useState(0);
  useEffect(() => {
    const ids = (restored?.uploads ?? []).map((item) => item.id);
    if (!ids.length) return;
    let alive = true;
    api.get<{ items: { id: string }[] }>("/capstone/handoff-uploads")
      .then((reply) => {
        if (!alive) return;
        const still = new Set(reply.items.map((item) => item.id));
        const gone = ids.filter((id) => !still.has(id));
        if (gone.length) {
          setUploads((current) => current.filter((item) => !item.id || still.has(item.id)));
          setLostFiles(gone.length);
        }
      })
      .catch(() => undefined);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在打开时核对一次
  }, []);

  const software_suggestions = useMemo(() => {
    const names: string[] = [];
    for (const item of picked) for (const name of byId.get(item.id)?.software ?? []) if (!names.includes(name)) names.push(name);
    return names;
  }, [picked, byId]);
  const leadSoftware = (software_suggestions.length ? software_suggestions : DEFAULT_SOFTWARE).slice(0, 3);
  // 选了交付物：这一类由谁来做（第一样所在门类的那一句）
  const pitch = picked.map((item) => pitches.get(item.id)).find(Boolean) ?? "";

  const submit = useMutation({
    mutationFn: () =>
      api.post<{ handoff: Handoff; replayed: boolean }>("/capstone/handoffs", {
        school: school.trim(), major: major.trim(), degree_level: level, title: title.trim(),
        deliverables: picked.map((item) => ({ id: item.id, spec: item.spec, note: item.note.trim() })),
        software, deadlines, budget,
        contact: { channel, value: channel === "site" ? "" : contact.trim(), time: contactTime },
        note: note.trim(),
        file_ids: uploads.filter((item) => item.id).map((item) => item.id),
        request_id: requestId,
      }),
    onSuccess: () => {
      writeDraft(storage, null);
      client.invalidateQueries({ queryKey: ["handoffs"] });
      top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    onError: (error) => { if (!userCancelled(error)) setProblem((error as Error).message); },
    meta: { quiet: true },
  });

  // 每改一处写回本标签页（提交成功以后不再写）
  useEffect(() => {
    if (submit.data) return;
    writeDraft(storage, {
      v: DRAFT_VERSION, origin, step, school, major, majorTouched, level, title, picked, software, deadlines, budget, kind,
      uploads: uploads.filter((item) => item.id && !item.error && !item.busy)
        .map((item) => ({ key: item.key, name: item.name, size: item.size, kind: item.kind, id: item.id as string })),
      channel, contact, contactTime, note, requestId,
    });
  }, [storage, origin, step, school, major, majorTouched, level, title, picked, software, deadlines, budget, kind, uploads,
    channel, contact, contactTime, note, requestId, submit.data]);

  const check = (index: number): string => {
    if (index === 0) {
      if (!major.trim()) return "填一下专业。";
      if (!level) return "选一下层次。";
    }
    if (index === 1 && !picked.length) return "至少选一样要交的东西。";
    if (index === 2) {
      if (!Object.values(deadlines).some(Boolean)) return "至少填一个时间：中期检查、终稿或答辩。";
      if (!budget) return "选一个预算区间，拿不准就选“不确定，先看报价”。";
    }
    if (index === 3 && uploading) return "资料还在上传，等传完再往下。";
    if (index === 4) {
      if (channel !== "site" && !contact.trim()) return `填一下你的${options.contact_channels.find((item) => item.id === channel)?.label ?? "联系方式"}。`;
    }
    return "";
  };

  const go = (next: number) => {
    setDirection(next > step ? "forward" : "back");
    setStep(next);
    setProblem("");
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const forward = () => {
    const issue = check(step);
    if (issue) {
      setProblem(issue);
      return;
    }
    if (step < STEPS.length - 1) go(step + 1);
    else submit.mutate();
  };

  const upload = async (files: File[]) => {
    const room = options.limits.materials - uploads.filter((item) => !item.error).length;
    const batch = files.slice(0, Math.max(0, room));
    if (batch.length < files.length) setProblem(`资料最多 ${options.limits.materials} 个，多的可以打成压缩包。`);
    const label = kind;
    const rows: Upload[] = batch.map((file) => ({ key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`, name: file.name, size: file.size, kind: label, busy: true, ratio: null, file }));
    setUploads((current) => [...current, ...rows]);
    for (const row of rows) await sendUpload(row);
  };
  // 一个一个传，每一行有自己的真实进度（2026-12 等待反馈补齐：以前只写“正在上传”，大的 CAD / 压缩包看着像卡住）；没传成的能重试
  const sendUpload = async (row: Upload) => {
    if (!row.file) return;
    const change = (patch: Partial<Upload>) => setUploads((current) => current.map((item) => (item.key === row.key ? { ...item, ...patch } : item)));
    change({ busy: true, error: undefined, ratio: null });
    const form = new FormData();
    form.append("file", row.file);
    form.append("kind", row.kind);
    try {
      const reply = await api.upload<{ file: { id: string } }>("/capstone/handoff-uploads", form, { onProgress: (ratio) => change({ ratio }) });
      change({ id: reply.file.id, busy: false, file: undefined });
    } catch (error) {
      change({ busy: false, error: (error as Error).message || "没有传上去" });
    }
  };
  const removeUpload = (row: Upload) => {
    setUploads((current) => current.filter((item) => item.key !== row.key));
    if (row.id) void api.del(`/capstone/handoff-uploads/${encodeURIComponent(row.id)}`).catch(() => undefined);
  };

  if (submit.data) {
    return (
      <div ref={top} className="scroll-mt-24">
        <Done handoff={submit.data.handoff} />
      </div>
    );
  }

  const groups = options.groups
    .map((group) => ({ ...group, items: options.deliverables.filter((item) => item.group === group.id) }))
    .filter((group) => group.items.length);
  // 默认只摆前两组（设计、工程类最常见）；带着勾选进来的、自己勾过的那几项所在的组也摆出来，不藏起来
  const visibleGroups = showAll ? groups : groups.filter((group, index) => index < 2 || group.items.some((item) => picked.some((row) => row.id === item.id)));
  const hiddenNames = groups.filter((group) => !visibleGroups.includes(group)).map((group) => group.name);
  const kindLabel = (id: string) => options.material_kinds.find((item) => item.id === id)?.label ?? "资料";
  const today = bjTodayKey();

  return (
    <div ref={top} className="scroll-mt-24 space-y-6">
      <BackLink title={copy?.texts.handoff_title || "找专人做毕设"} parentLabel="毕设开发" />
      <div className="space-y-2.5">
        <IntroTitle
          pageKey="capstone-handoff-new"
          title={copy?.texts.handoff_title || "找专人做毕设"}
          intro="施工图、效果图、三维模型、电路实物、影视作品，还有能自动开发但想交给人做的程序，都可以在这里找专人。分五步把需求写清楚，提交不收费，拿到需求单号；专人看过需求在需求单页报价，可以分定金和尾款，付款后开工。沟通、进度和做好的文件都在需求单页，付清后下载。"
          className="text-heading-lg sm:text-display-sm"
        />
        {copy?.texts.handoff_subtitle && <p className="text-body-lg leading-7 text-muted-foreground">{copy.texts.handoff_subtitle}</p>}
        {pitch && (
          <p key={pitch} className="view-enter flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-2xl bg-foreground/[0.03] px-3.5 py-2.5 text-body-sm leading-6">
            <UserRound className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
            <span className="min-w-0 flex-1">{pitch}</span>
            <TechLogos names={leadSoftware} max={3} size={15} label="常用软件" />
          </p>
        )}
      </div>

      {resumed && (
        <p className="view-enter flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-foreground/[0.03] px-3.5 py-2.5 text-body-sm leading-6" role="status">
          <span className="min-w-0 flex-1">
            {`接着刚才填的继续${lostFiles ? `；有 ${lostFiles} 个资料已经过了保留期，到第 4 步重新传一下` : ""}`}
          </span>
          <TextButton
            onClick={() => {
              // 清空重填：先传的资料一并撤掉（没随需求单提交的，服务端也会过两天自己清）
              for (const item of uploads) if (item.id) void api.del(`/capstone/handoff-uploads/${encodeURIComponent(item.id)}`).catch(() => undefined);
              writeDraft(storage, null);
              onRestart();
            }}
          >
            清空重填
          </TextButton>
        </p>
      )}

      <StepDots steps={STEPS} current={step} onPick={(index) => go(index)} />

      <div key={step} className={cn("space-y-6", direction === "forward" ? "step-forward" : "step-back")}>
        {step === 0 && (
          <Surface className="space-y-5">
            <Field label="专业" htmlFor="handoff-major">
              <MajorPicker id="handoff-major" value={major} onChange={(value) => { setMajor(value); setMajorTouched(true); }} placeholder="输入专业名的几个字" />
            </Field>
            <Field label="层次">
              <Segmented variant="tint" ariaLabel="层次" value={level} onChange={setLevel} options={options.levels.map((item) => ({ value: item, label: item }))} className="glass-menu glass-flat w-full" optionClassName="flex-1" />
            </Field>
            <Field label="学校" hint="选填；填了专人按你们学校的要求做" htmlFor="handoff-school">
              <SchoolPicker id="handoff-school" value={school} onChange={setSchool} />
            </Field>
            <Field label="题目" hint="题目还没定可以先空着" htmlFor="handoff-title">
              <Input id="handoff-title" value={title} maxLength={200} placeholder="例如：城市社区公共空间更新设计" onChange={(event) => setTitle(event.target.value)} className="h-10 rounded-xl" />
            </Field>
          </Surface>
        )}
        {step === 0 && copy && <TrustList copy={copy} />}

        {step === 1 && (
          <>
            {picked.length > 0 && (
              <section className="space-y-3" aria-label="已选">
                <h2 className="text-body-sm font-medium text-muted-foreground">{`已选 ${picked.length} 样 · 把规格写清楚，报价更准`}</h2>
                <ul className="space-y-3">
                  {picked.map((entry) => {
                    const item = byId.get(entry.id);
                    if (!item) return null;
                    return (
                      <PickedCard
                        key={entry.id}
                        item={item}
                        value={entry}
                        onChange={(next) => setPicked((current) => current.map((row) => (row.id === entry.id ? next : row)))}
                        onRemove={() => toggle(entry.id)}
                      />
                    );
                  })}
                </ul>
              </section>
            )}
            <section className="space-y-4" aria-label="可以选的">
              {visibleGroups.map((group) => (
                <div key={group.id} className="space-y-2.5">
                  <h2 className="text-body-sm font-medium text-muted-foreground">{group.name}</h2>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {group.items.map((item) => (
                      <DeliverableTile key={item.id} item={item} on={picked.some((row) => row.id === item.id)} onToggle={() => toggle(item.id)} />
                    ))}
                  </div>
                </div>
              ))}
              {(showAll || hiddenNames.length > 0) && groups.length > 2 && (
                <button type="button" onClick={() => setShowAll((open) => !open)} className="text-body-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                  {showAll ? "收起" : `还有${hiddenNames.join("、")}`}
                </button>
              )}
            </section>
            <Surface className="space-y-3">
              <div>
                <p className="text-body-lg font-semibold">指定软件与版本</p>
                <p className="text-caption leading-5 text-muted-foreground">老师有要求才填，例如“必须交 SketchUp 2021 能打开的文件”</p>
              </div>
              <SoftwarePicker suggestions={software_suggestions.slice(0, 8)} value={software} onChange={setSoftware} />
            </Surface>
          </>
        )}

        {step === 2 && (
          <Surface className="space-y-6">
            <div className="space-y-3">
              <div>
                <p className="text-body-lg font-semibold">什么时候要</p>
                <p className="text-caption leading-5 text-muted-foreground">至少填一个；不知道中期的，填终稿或答辩就行</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {options.deadlines.map((item) => (
                  <label key={item.key} className="space-y-1.5">
                    <span className="block text-caption text-muted-foreground">{item.label}</span>
                    <Input
                      type="date"
                      min={today}
                      value={deadlines[item.key] || ""}
                      onChange={(event) => setDeadlines((current) => ({ ...current, [item.key]: event.target.value }))}
                      className="h-10 rounded-xl"
                    />
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-3">
              <div>
                <p className="text-body-lg font-semibold">预算</p>
                <p className="text-caption leading-5 text-muted-foreground">只是参考，最终以专人看过需求后的报价为准</p>
              </div>
              <ChipChoice ariaLabel="预算区间" allowEmpty={false} value={budget} onChange={setBudget} options={options.budgets.map((item) => ({ value: item.id, label: item.label }))} />
            </div>
          </Surface>
        )}

        {step === 3 && (
          <Surface className="space-y-5">
            <div>
              <p className="text-body-lg font-semibold">学校的要求和基础资料</p>
              <p className="text-caption leading-5 text-muted-foreground">没有可以先跳过，之后再补</p>
            </div>
            <div className="space-y-2">
              <p className="text-caption text-muted-foreground">这一批是</p>
              <ChipChoice ariaLabel="资料类别" allowEmpty={false} value={kind} onChange={setKind} options={options.material_kinds.map((item) => ({ value: item.id, label: item.label }))} />
            </div>
            <FileDrop
              multiple
              label="选择文件，或拖到这里"
              hint={`文档、图片、CAD / 三维文件、压缩包都行，一个最多 ${options.limits.file_mb} MB`}
              onFiles={(files) => void upload(files)}
            />
            {uploads.length > 0 && (
              <ul className="space-y-2">
                {uploads.map((row) => (
                  <li key={row.key} className="bubble-in flex items-center gap-3 rounded-xl bg-muted/60 px-3.5 py-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground">
                      {row.busy ? <Loader2 className="size-4 animate-spin" /> : row.error ? <X className="size-4 text-destructive" /> : <FileText className="size-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-body">{row.name}</p>
                      <p className={cn("truncate text-caption", row.error ? "text-destructive" : "text-muted-foreground")}>
                        {row.error || `${kindLabel(row.kind)} · ${sizeText(row.size)}${row.busy ? ` · ${uploadBusyLabel({ ratio: row.ratio ?? null }, "正在存好…")}` : ""}`}
                      </p>
                      {row.busy && <ProgressBar className="mt-1.5" size="sm" label={`上传 ${row.name}`} value={row.ratio != null && row.ratio < 1 ? row.ratio * 100 : null} />}
                    </div>
                    {row.error && row.file && (
                      <TextButton tone="default" onClick={() => void sendUpload(row)}>
                        重试
                      </TextButton>
                    )}
                    {!row.busy && (
                      <button type="button" aria-label={`移除 ${row.name}`} onClick={() => removeUpload(row)} className="press flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground">
                        <X className="size-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Surface>
        )}

        {step === 4 && (
          <Surface className="space-y-5">
            <Field label="怎么联系你">
              <ChipChoice ariaLabel="联系方式" allowEmpty={false} value={channel} onChange={setChannel} options={options.contact_channels.map((item) => ({ value: item.id, label: item.label }))} />
            </Field>
            <Collapse open={channel !== "site"}>
              <div className="pb-1">
                <Input
                  aria-label="联系方式"
                  value={contact}
                  maxLength={64}
                  inputMode={channel === "phone" || channel === "qq" ? "numeric" : "text"}
                  placeholder={channel === "phone" ? "手机号" : channel === "qq" ? "QQ 号" : "微信号"}
                  onChange={(event) => setContact(event.target.value)}
                  className="h-10 rounded-xl"
                />
                <p className="mt-1.5 text-caption leading-5 text-muted-foreground">只给对接你的客服看</p>
              </div>
            </Collapse>
            <Field label="什么时候方便">
              <ChipChoice ariaLabel="方便的时间" value={contactTime} onChange={setContactTime} options={options.contact_times.map((item) => ({ value: item.id, label: item.label }))} />
            </Field>
            <Field label="还有什么想说的" htmlFor="handoff-note">
              <Textarea id="handoff-note" rows={4} value={note} maxLength={2000} placeholder="选填：老师的特别要求、已经做了哪些、哪里最担心" onChange={(event) => setNote(event.target.value)} />
            </Field>
          </Surface>
        )}
      </div>

      {problem && <p className="view-enter text-center text-sm text-destructive" role="alert">{problem}</p>}

      {/* 吸底操作条：手机上一屏一步，上一步 / 下一步常在手边 */}
      <div className="sticky bottom-3 z-10 pt-1">
        <div className="glass-menu flex items-center gap-3 rounded-2xl px-3 py-2.5 sm:px-4">
          {step > 0 ? (
            <Button variant="outline" className="h-11 rounded-full px-5" onClick={() => go(step - 1)}>
              <ArrowLeft className="size-4" />
              上一步
            </Button>
          ) : (
            <span className="hidden text-caption text-muted-foreground sm:block">提交不收费，报价出来再决定</span>
          )}
          <Button className="press ml-auto h-11 min-w-36 flex-1 rounded-full px-6 text-body-lg sm:flex-none" loading={submit.isPending} disabled={uploading} onClick={forward}>
            {step < STEPS.length - 1 ? "下一步" : "提交需求单"}
            {step < STEPS.length - 1 && <ArrowRight className="size-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function HandoffNewPage() {
  const options = useHandoffOptions();
  // 页头、放心点、门类那一句都是后台「文案」配的，跟毕业设计首页同一个接口（读不出来也照样能填需求单）
  const home = useCapstoneHome();
  const pitches = useMemo(
    () => new Map((home.data?.categories ?? []).flatMap((category) => category.items.map((item) => [item.id, category.pitch] as const))),
    [home.data],
  );
  const ready = options.data && (home.data || home.isError);
  // 清空重填：换一个 key 让整张表从头来（草稿已经清掉）
  const [round, setRound] = useState(0);
  return (
    <div className="mx-auto w-full max-w-2xl pb-6 [&_[data-slot=input]]:rounded-xl">
      {ready && options.data ? (
        <Form key={round} options={options.data} copy={home.data?.copy} pitches={pitches} onRestart={() => setRound((value) => value + 1)} />
      ) : options.isError ? (
        <LoadError error={options.error} onRetry={() => void options.refetch()} retrying={options.isFetching} />
      ) : (
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-64" />
        </div>
      )}
    </div>
  );
}
