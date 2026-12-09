import { useMutation } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { SearchX } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CheckDot, choiceClass } from "@/components/ui/choice";
import { EmptyState } from "@/components/ui/empty-state";
import { FileDrop } from "@/components/ui/file-drop";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchBox } from "@/components/ui/search-box";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { StepNumber } from "@/components/ui/step-number";
import { Surface } from "@/components/ui/surface";
import { AudienceTag, DetectMark, KindTag } from "@/components/DetectMark";
import { userCancelled } from "@/lib/api";
import { detectMarkKey } from "@/lib/detectBrands";
import { useDetectMarks } from "@/lib/detectMarks";
import { useUploadProgress } from "@/lib/useUpload";
import { cn } from "@/lib/utils";
import { createOrder, type Options, type PlagProduct } from "@/features/detection/api";
import { HistoryList, OrderStatus } from "@/features/detection/parts";
import { ReportSketch } from "@/features/detection/ReportSketch";

/** 「查重复率」（/tools/similarity-check 默认那一页）：照“选对版本再提交”的顺序——
 *  1 选检测版本（按检测系统筛、能搜，每个版本写计费单位和参考价）→ 2 论文信息（题目、作者；职称版要比对截止日期、维普智评要专业分类）
 *  → 3 论文文件（只收 Word，确认授权）→ 右边“提交确认”：版本、计费方式、字数与价格读完文件才确定 → 上传 → 读完报价 → 确认扣费。
 *  「我的检测」是这一页的历史记录（进度、报告下载）。
 *
 *  2026-12-06 用户看了 23 张只有三行灰字的版本卡：“一眼看过去全是字”。现在：
 *  - 每张卡左边是这家检测系统的字标（components/DetectMark.tsx，自己画的，不是对方的 logo），卡片按系统分组；
 *  - 类别（查重 / AIGC / 论文智评）和适用人群是小标签，价格固定在卡片右下；
 *  - 选完版本，这一块收成一行（标识 + 版本 + 价 + 「换一个版本」），下面的表单和右边的主按钮第一屏就看得到。
 *  系统、版本、类别、价格全是接口给的；不认识的系统画灰色首字徽标，照样能选。
 *
 *  同日老板看了别的平台：要放各系统的标识图。标识图由后台上传（资料库 → 检测系统标识），DetectMark 有图显示图、没图是字标。
 *  版式是我们自己的：清单顶上一条分段胶囊「全部 | 各系统」（每格是标识牌；横向的图里已经带名字，就不再写一遍），
 *  每组标题 = 标识牌 + 系统名 + “N 个版本”。 */

const unitOf = (item: PlagProduct) => item.unit.replace(/^每\s*/, "") || "篇";

export function PlagiarismWorkspace({ options }: { options: Options }) {
  const [params, setParams] = useSearchParams();
  const orderId = params.get("order") ?? "";
  const tab = params.get("tab") === "records" ? "records" : "submit";
  const setParam = (next: Record<string, string | null>) => setParams((current) => {
    const out = new URLSearchParams(current);
    for (const [key, value] of Object.entries(next)) {
      if (value) out.set(key, value);
      else out.delete(key);
    }
    return out;
  });
  const service = options.services.plagiarism;
  const products = useMemo(() => service.products ?? [], [service.products]);
  const classes = service.classes ?? [];
  const families = useMemo(() => Array.from(new Set(products.map((item) => item.platform || "其他"))), [products]);
  const [family, setFamily] = useState("all");
  const marks = useDetectMarks();
  const familyOptions = [
    { value: "all", label: <>全部<span className="ml-1 tabular-nums text-muted-foreground">{products.length}</span></> },
    ...families.map((name) => {
      // 横向的标识图里已经带了名字：只摆图，名字给读屏和悬停提示
      const wide = Boolean(marks[detectMarkKey(name)]?.wide);
      return {
        value: name,
        title: wide ? name : undefined,
        label: (
          <span className="inline-flex items-center gap-1.5">
            <DetectMark name={name} size="sm" decorative />
            {!wide && name}
          </span>
        ),
      };
    }),
  ];
  const [keyword, setKeyword] = useState("");
  const [pid, setPid] = useState("");
  // 选完版本这一块收成一行；点「换一个版本」再展开
  const [picking, setPicking] = useState(true);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [endDate, setEndDate] = useState("");
  const [classId, setClassId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [agreed, setAgreed] = useState(false);
  const chosen = products.find((item) => String(item.pid) === pid);
  const words = keyword.trim().toLowerCase();
  const shown = products.filter((item) =>
    (family === "all" || (item.platform || "其他") === family)
    && (!words || `${item.name}${item.platform}${item.category}`.toLowerCase().includes(words)));
  const groups = families
    .map((name) => ({ name, items: shown.filter((item) => (item.platform || "其他") === name) }))
    .filter((group) => group.items.length > 0);

  const top = useRef<HTMLDivElement>(null);
  const pick = (item: PlagProduct) => {
    setPid(String(item.pid));
    setPicking(false);
    // 清单收起来以后页面变短：这一块的顶要是已经滚出去了，带回来
    requestAnimationFrame(() => {
      const node = top.current;
      if (node && node.getBoundingClientRect().top < 0) node.scrollIntoView({ block: "start" });
    });
  };

  // 传 Word 报价：先报上传百分比，传完服务端读文件算字数
  const upload = useUploadProgress();
  const submit = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.set("service", "plagiarism");
      form.set("pid", pid);
      form.set("title", title);
      form.set("author", author);
      if (chosen?.requires_date) form.set("end_date", endDate);
      if (chosen?.requires_class) form.set("class_id", classId);
      if (file) form.set("file", file);
      return file ? upload.track(file.name, (options) => createOrder(form, options)) : createOrder(form);
    },
    onSuccess: (order) => setParam({ order: order.id, tab: null }),
  });
  const missing = !chosen ? "先选检测版本"
    : chosen.requires_date && !endDate ? "这个版本要填比对截止日期"
      : chosen.requires_class && !classId ? "这个版本要选专业分类"
        : !file ? "还没选论文文件"
          : !agreed ? "请先勾选确认" : "";
  const collapsed = Boolean(chosen) && !picking;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-heading-lg font-semibold tracking-tight">选对版本再提交</h2>
        <Segmented variant="tint" className="glass-menu glass-flat rounded-full" ariaLabel="提交或查看" value={tab}
          onChange={(next) => setParam({ tab: next === "records" ? "records" : null, order: null })}
          options={[{ value: "submit", label: "提交检测" }, { value: "records", label: "我的检测" }]} />
      </div>

      {tab === "records" ? (
        <HistoryList product="similarity-check" services={["plagiarism"]} current={orderId}
          onOpen={(id) => setParam({ order: id, tab: null })} />
      ) : orderId ? (
        <Surface className="flex min-h-72 flex-col">
          <OrderStatus key={orderId} orderId={orderId} onReset={() => setParam({ order: null })} />
        </Surface>
      ) : (
        <>
          <div ref={top} className="scroll-mt-24">
            {collapsed && chosen ? (
              <Surface data-slot="chosen-version" className="view-enter flex flex-wrap items-center gap-3 py-4 sm:py-4">
                <StepNumber n={1} />
                <DetectMark name={chosen.platform || chosen.name} size="lg" decorative />
                <div className="min-w-0 flex-1 basis-48">
                  <h3 className="truncate text-body-lg font-semibold">{chosen.name}</h3>
                  <VersionMeta item={chosen} className="mt-1" />
                </div>
                <RefPrice item={chosen} />
                <Button variant="outline" size="sm" onClick={() => setPicking(true)}>换一个版本</Button>
              </Surface>
            ) : (
              <Surface className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <StepNumber n={1} />
                    <div>
                      <h3 className="text-body-lg font-semibold">选择检测版本</h3>
                      <p className="text-xs text-muted-foreground">按学校要求选。</p>
                    </div>
                  </div>
                  <SearchBox value={keyword} onChange={setKeyword} placeholder="搜版本或用途，如“本科”“职称”" ariaLabel="搜检测版本" className="w-full sm:w-64" />
                </div>
                <Segmented ariaLabel="检测系统" className="rounded-full" optionClassName="min-h-9 px-2.5 pointer-coarse:min-h-10"
                  value={family} onChange={setFamily} options={familyOptions} />
                {groups.length ? (
                  <div role="radiogroup" aria-label="检测版本" className="space-y-5">
                    {groups.map((group) => (
                      <div key={group.name} role="group" data-slot="version-group" aria-label={group.name} className="space-y-2">
                        <div aria-hidden data-slot="version-group-title" className="flex items-center gap-2">
                          <DetectMark name={group.name} size="sm" decorative />
                          <span className="text-sm font-medium">{group.name}</span>
                          <span className="text-xs tabular-nums text-muted-foreground">{group.items.length} 个版本</span>
                          <span className="h-px flex-1 bg-border/70" />
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                          {group.items.map((item) => (
                            <VersionCard key={item.pid} item={item} active={String(item.pid) === pid} onPick={() => pick(item)} />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState icon={SearchX} size="sm" title="没有符合条件的版本" />
                )}
                <ReportSketch className="border-t border-border/70 pt-4" />
              </Surface>
            )}
          </div>

          {chosen && (
            <div className="view-enter grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
              <div className="space-y-5">
                <Surface className="space-y-4">
                  <div className="flex items-start gap-3">
                    <StepNumber n={2} />
                    <h3 className="text-body-lg font-semibold">论文信息</h3>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="plag-title">论文题目</Label>
                      <Input id="plag-title" value={title} maxLength={120} placeholder="和论文里一致，会印在报告上" onChange={(event) => setTitle(event.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="plag-author">作者姓名</Label>
                      <Input id="plag-author" value={author} maxLength={40} placeholder="会印在报告上" onChange={(event) => setAuthor(event.target.value)} />
                    </div>
                    {chosen.requires_date && (
                      <div className="space-y-1.5">
                        <Label htmlFor="plag-date">比对截止日期</Label>
                        <Input id="plag-date" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
                        <p className="text-xs text-muted-foreground">只比对这天以前发表的文献。</p>
                      </div>
                    )}
                    {chosen.requires_class && (
                      <div className="space-y-1.5">
                        <Label htmlFor="plag-class">专业分类</Label>
                        <Select id="plag-class" value={classId} onValueChange={setClassId} placeholder="选论文所属的专业"
                          options={classes.map((item) => ({ value: String(item.id), label: item.label }))} />
                      </div>
                    )}
                  </div>
                </Surface>
                <Surface className="space-y-4">
                  <div className="flex items-start gap-3">
                    <StepNumber n={3} />
                    <h3 className="text-body-lg font-semibold">论文文件</h3>
                  </div>
                  <FileDrop label={file ? `已选：${file.name}` : "点这里选择论文，或拖到这里"} hint="只收 Word（.docx / .doc），最大 30 MB"
                    accept={(service.accept ?? [".docx", ".doc"]).join(",")} onFiles={(files) => setFile(files[0] ?? null)}
                    upload={upload} busyLabel="已上传，正在读文件算字数…" />
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-1 accent-[var(--foreground)]" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
                    <span>我确认上传的内容合法，同意只用于这一次检测。</span>
                  </label>
                </Surface>
              </div>
              <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
                <Surface className="space-y-4">
                  <h3 className="text-body-lg font-semibold">提交确认</h3>
                  <dl className="space-y-2 text-sm">
                    <Row label="检测版本" value={chosen.name} />
                    <Row label="计费方式" value={chosen.unit ? `按${unitOf(chosen)}计` : "按检测系统规则"} />
                    <Row label="检测字数" value="读完文件后确定" muted />
                    <Row label="价格" value={chosen.ref_price_yuan ? `参考 ¥${chosen.ref_price_yuan} / ${unitOf(chosen)}` : "读完文件后报价"} />
                  </dl>
                  <div className="space-y-2 border-t border-border/70 pt-4">
                    <Button className="w-full" size="lg" loading={submit.isPending} disabled={Boolean(missing)} onClick={() => submit.mutate()}>
                      上传并报价
                    </Button>
                    {missing && <p className="text-center text-xs text-muted-foreground">{missing}</p>}
                    {submit.isError && !userCancelled(submit.error) && (
                      <p role="alert" className="text-center text-sm text-destructive">{(submit.error as Error).message}</p>
                    )}
                  </div>
                </Surface>
                <ReportSketch category={chosen.category} className="px-1" />
              </aside>
            </div>
          )}
        </>
      )}
      <p className="text-xs text-muted-foreground">报告仅供修改参考。</p>
    </div>
  );
}

/** 参考价：位置每张卡一样（右下），数字是接口给的；没有参考价的写“读完文件后报价” */
function RefPrice({ item, className }: { item: PlagProduct; className?: string }) {
  if (!item.ref_price_yuan) return <span className={cn("whitespace-nowrap text-xs text-muted-foreground", className)}>读完文件后报价</span>;
  return (
    <span className={cn("whitespace-nowrap text-xs tabular-nums text-muted-foreground", className)}>
      参考 <span className="text-sm font-semibold text-foreground">¥{item.ref_price_yuan}</span> / {unitOf(item)}
    </span>
  );
}

/** 类别 + 适用人群两枚小标签 */
function VersionMeta({ item, className }: { item: PlagProduct; className?: string }) {
  return (
    <span className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <KindTag category={item.category} />
      <AudienceTag versionName={item.name} />
    </span>
  );
}

function VersionCard({ item, active, onPick }: { item: PlagProduct; active: boolean; onPick: () => void }) {
  const notes = [item.requires_date ? "要填比对截止日期" : "", item.requires_class ? "要选专业分类" : ""].filter(Boolean);
  return (
    <button type="button" role="radio" aria-checked={active} onClick={onPick} data-slot="version-card"
      className={choiceClass({ active, className: "flex items-center gap-3 rounded-xl px-3.5 py-3" })}>
      <DetectMark name={item.platform || item.name} size="md" decorative />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium" title={item.name}>{item.name}</span>
        <span className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <VersionMeta item={item} />
          <RefPrice item={item} />
        </span>
        {notes.length > 0 && <span className="mt-1 block text-caption text-muted-foreground">{notes.join(" · ")}</span>}
      </span>
      <CheckDot on={active} />
    </button>
  );
}

function Row({ label, value, muted = false }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className={cn("text-right", muted && "text-muted-foreground")}>{value}</dd>
    </div>
  );
}
