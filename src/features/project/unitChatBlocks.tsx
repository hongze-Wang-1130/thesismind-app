import { useEffect, useState } from "react";
import { Code2, Database, Download, FileArchive, FileImage, FileSpreadsheet, FileText, PencilLine, Presentation, Quote, Workflow, type LucideIcon } from "lucide-react";

import { API_BASE, readSession } from "@/lib/api";
import { downloadFigure } from "@/lib/download";
import { FileCard, openChatFile } from "@/features/project/chatOpen";
import { TextButton } from "@/components/ui/text-button";
import { Thinking } from "@/components/ui/thinking";
import { toast } from "@/components/ui/toast";

/** 对话里的几种块：图、文件卡片；确认卡片的类型与价格口径（卡片本身在 ChatCard.tsx）（从 UnitChat.tsx 拆出来，2026-12-05 双入口第 3 期——UnitChat 要守 1000 行）。 */

export type CardOption = { key: string; label: string };
export type ChatCard = {
  id: string;
  type: string;
  title: string;
  detail?: string;
  confirm?: string;
  options?: CardOption[];
  /** pending 等确认 / running 点过了正在办 / done 办完 / replaced 被新的一张替换 / applied 已直接生效（可撤销）/ undone 已撤销 / link 跳转 */
  status: "pending" | "running" | "done" | "replaced" | "applied" | "undone" | "link";
  payload?: Record<string, unknown>;
  /** running：进度那句话（“正在备文献 · 中文 15/15 · 英文 4/5”）；charged 不是 true 就是还没扣钱 */
  progress?: string;
  charged?: boolean;
  /** done：一行结果（“已下单 · 扣了 ¥17.00（只扣这一次）”“已取消”）；老数据没有 */
  result?: string;
  /** applied：这件事是什么、撤销按钮上的字（空串 = 不能撤） */
  kind?: string;
  undo?: string;
  /** 改稿的卡片：将要改的要点，逐条（有它就不显示 detail 那一整段）；note 是补充说明（比如哪几条这次不动）。 */
  points?: string[];
  note?: string;
};
export type ChatFile = { id: string; name: string; size?: number; kind_label?: string };
/** formats：除了 PNG 还能下载的格式（助手发的 SVG 留着矢量原件：["svg", "png"]）。 */
export type ChatFigure = { id: string; caption?: string; kind?: string; formats?: string[] };
/** 写作助手发到对话里的文件：kind=file 是下载卡片；kind=image 是从论文当前版里取出来的原图（直接显示）；
 *  kind=version 是改好的新一版（href 是它现成的下载接口）；kind=edited 是学生在线改过存下的新版本（source / version 指向它）。 */
export type ChatAttachment = {
  id: string; name: string; size?: number; kind?: "file" | "image" | "version" | "edited"; caption?: string; href?: string;
  source?: string; version?: number; image?: boolean;
};
/** 助手发来的文件：按扩展名给图标和中文类型名（和后端 agent_file_types.TYPES 的名字一致）。 */
const FILE_KINDS: Record<string, { label: string; icon: LucideIcon }> = {
  docx: { label: "Word 文档", icon: FileText },
  odt: { label: "ODF 文本文档", icon: FileText },
  rtf: { label: "RTF 文档", icon: FileText },
  pdf: { label: "PDF", icon: FileText },
  md: { label: "Markdown", icon: FileText },
  txt: { label: "文本", icon: FileText },
  html: { label: "网页文件", icon: Code2 },
  xlsx: { label: "Excel 表格", icon: FileSpreadsheet },
  xls: { label: "Excel 97-2003 表格", icon: FileSpreadsheet },
  ods: { label: "ODF 表格", icon: FileSpreadsheet },
  csv: { label: "CSV 表格", icon: FileSpreadsheet },
  pptx: { label: "PPT 演示文稿", icon: Presentation },
  svg: { label: "SVG 矢量图", icon: FileImage },
  emf: { label: "EMF 矢量图", icon: FileImage },
  wmf: { label: "WMF 矢量图", icon: FileImage },
  eps: { label: "EPS 矢量图", icon: FileImage },
  tif: { label: "TIFF 图片", icon: FileImage },
  tiff: { label: "TIFF 图片", icon: FileImage },
  gif: { label: "GIF 图片", icon: FileImage },
  webp: { label: "WebP 图片", icon: FileImage },
  png: { label: "PNG 图片", icon: FileImage },
  drawio: { label: "draw.io 图源（可编辑）", icon: Workflow },
  json: { label: "JSON 数据", icon: Database },
  xml: { label: "XML", icon: Database },
  sav: { label: "SPSS 数据", icon: Database },
  dta: { label: "Stata 数据", icon: Database },
  ipynb: { label: "Jupyter 笔记本", icon: Code2 },
  tex: { label: "LaTeX 源文件", icon: Code2 },
  bib: { label: "BibTeX 题录", icon: Quote },
  ris: { label: "RIS 题录", icon: Quote },
  enw: { label: "EndNote 题录", icon: Quote },
  py: { label: "Python 代码", icon: Code2 },
  r: { label: "R 代码", icon: Code2 },
  m: { label: "MATLAB 代码", icon: Code2 },
  zip: { label: "压缩包", icon: FileArchive },
};

export function fileKind(name: string) {
  const ext = (name.split(".").pop() || "").toLowerCase();
  return FILE_KINDS[ext] ?? { label: ext ? ext.toUpperCase() : "文件", icon: FileText };
}

export function sizeLabel(bytes?: number) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** 对话里画的图：带令牌取回来显示（预览：服务端垫了浅色网格、不盖水印）；下载另向 download=1 要原图
 *  （盖水印，或扣一次无水印导出）。source="thesis-figures" 是从论文当前版里取出来的原图：成稿的一部分，原样显示、原样下载。 */
export function FigureBlock({
  projectId,
  figure,
  source = "figures",
  downloadName,
}: {
  projectId: string;
  figure: ChatFigure;
  source?: "figures" | "thesis-figures";
  downloadName?: string;
}) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    let objectUrl = "";
    const { token } = readSession();
    fetch(`${API_BASE}/projects/${projectId}/chat/${source}/${figure.id}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(String(response.status)))))
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (alive) setUrl(objectUrl);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [projectId, figure.id, source]);
  // 助手发的是 SVG：下载给矢量原件（导出时矢量里盖水印图层，不转成 PNG）；PNG 另有一个口子
  const vector = (figure.formats ?? []).includes("svg");
  const save = (format?: "png") => {
    if (!url || saving) return;
    setSaving(true);
    const svg = vector && format !== "png";
    const name = downloadName || `${figure.caption || "图"}.png`;
    downloadFigure(`/projects/${projectId}/chat/${source}/${figure.id}?download=1${svg ? "&format=svg" : ""}`, svg ? name.replace(/\.png$/i, "") + ".svg" : name)
      .catch((error: Error) => toast.error("下载失败", error.message))
      .finally(() => setSaving(false));
  };
  const open = () => openChatFile({ projectId, source: source === "thesis-figures" ? "thesis" : "figure", id: figure.id, title: figure.caption });
  return (
    <figure className="w-full min-w-[16rem] overflow-hidden rounded-xl border border-border bg-background">
      {url ? (
        // 预览图自带白底网格：容器也用白底，深色模式下两边不露出一圈深色
        <button type="button" onClick={open} className="block w-full cursor-zoom-in bg-white" aria-label={`打开 ${figure.caption || "图"}`}>
          <img src={url} alt={figure.caption || "图"} className="block max-h-[420px] w-full bg-white object-contain [animation:fade-in_240ms_ease-out_both]" />
        </button>
      ) : (
        <div className="flex h-40 items-center justify-center text-caption text-muted-foreground">
          {failed ? "图没取回来，刷新一下试试" : <Thinking size="sm" label="正在取图" />}
        </div>
      )}
      <figcaption className="flex items-center justify-between gap-2 border-t border-border/60 px-3 py-2 text-caption text-muted-foreground">
        <span className="min-w-0 truncate">{figure.caption || "图"}</span>
        <span className="flex shrink-0 items-center gap-3">
          <TextButton disabled={!url} onClick={open}>
            <PencilLine />
            {source === "thesis-figures" ? "查看" : "打开"}
          </TextButton>
          {vector && (
            <TextButton disabled={!url || saving} onClick={() => save("png")}>
              PNG
            </TextButton>
          )}
          <TextButton disabled={!url || saving} onClick={() => save()}>
            <Download />
            {vector ? "下载 SVG" : "下载"}
          </TextButton>
        </span>
      </figcaption>
    </figure>
  );
}

/** 写作助手发到对话里的文件（对比表、整理好的数据、导出的文档……）：一张下载卡片。带令牌取回来再交给浏览器保存；
 *  里面嵌了图的文件和出图导出同一个规矩（服务端处理），这里只管下载。 */
export function AttachmentBlock({ projectId, file }: { projectId: string; file: ChatAttachment }) {
  const [saving, setSaving] = useState(false);
  const save = () => {
    if (saving) return;
    setSaving(true);
    // 改好的新一版（kind=version）走它自己现成的下载接口；别的是助手发到对话里的文件
    const path = file.kind === "version" && file.href?.startsWith("/projects/") ? file.href : `/projects/${projectId}/chat/attachments/${file.id}`;
    downloadFigure(path, file.name)
      .catch((error: Error) => toast.error("下载失败", error.message))
      .finally(() => setSaving(false));
  };
  const kind = fileKind(file.name);
  const Icon = kind.icon;
  // 助手发的文件点开在线看 / 改（chatOpen）；环节的新一版（kind=version）在对应步骤里看，这里只给下载
  const open = file.kind === "version" ? undefined : () => openChatFile({ projectId, source: "file", id: file.id, title: file.name });
  return (
    <FileCard name={file.name} meta={[kind.label, sizeLabel(file.size)].filter(Boolean).join(" · ")} onOpen={open}
              onDownload={save} downloading={saving} icon={<Icon className="size-4" />} />
  );
}

/** 这几种卡片点了不扣钱（整理清单、记一条设定、调文献池、换模板……）。其余的卡片服务端报了价才写价，没报价不乱写“不收费”。 */
const FREE_CARDS = new Set([
  "remember", "file_route", "reference_pool_update", "thesis_feedback", "revise", "start_revision", "start_thesis_revision",
  "use_thesis_template", "replace_figure", "questionnaire_step",
]);

/** 确认卡片上“花多少”那一行（方案 3.5：不收费也写出来）：有价写价、从余额扣、没成功自动退；知道不收费的写“不收费”。 */
export function cardCost(card: ChatCard): { paid: boolean; text: string } | null {
  const raw = String(card.payload?.charge_yuan ?? card.payload?.price_yuan ?? "").trim();
  const amount = Number(raw);
  if (raw && Number.isFinite(amount) && amount > 0) return { paid: true, text: `¥${raw}` };
  if ((raw && amount === 0) || FREE_CARDS.has(card.type)) return { paid: false, text: "不收费" };
  return null;
}
