import { ChevronDown, CircleAlert, Copy, Download } from "lucide-react";

import { cn } from "@/lib/utils";
import { chipClass } from "@/lib/segmented";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/infotip";
import { MoreMenu, type MoreMenuItem } from "@/components/ui/more-menu";
import { TextButton } from "@/components/ui/text-button";
import { copyText } from "@/features/tools/clipboard";

import type { ComputeReply, ResultTable } from "./types";

/** 工程图的结果，拆成三块放进六类图共用的预览区（features/draw/workbench 的 PreviewStage，2026-12-06）：
 *  FigureTabs（一次出几张图时在图框上面切）、FigureDownloads（下载）、ResultDetails（关键结果 → 表 → 计算说明，可复制）。
 *  以前这里自己画图框、自己做一份看大图；现在图框和看大图都是骨架的。 */

type Figure = ComputeReply["figures"][number];

const FORMAT_LABEL: Record<string, { label: string; hint?: string }> = {
  svg: { label: "SVG 矢量图", hint: "放大不糊" },
  pdf: { label: "PDF" },
  dxf: { label: "CAD 源文件", hint: "DXF" },
  step: { label: "三维模型", hint: "STEP" },
};

/** 一次算出几张图（剪力图、弯矩图……）：一排胶囊切着看 */
export function FigureTabs({ figures, value, onChange }: { figures: Figure[]; value: string; onChange: (id: string) => void }) {
  if (figures.length < 2) return null;
  return (
    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="选图">
      {figures.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={item.id === value}
          onClick={() => onChange(item.id)}
          className={chipClass({ active: item.id === value, className: "min-h-7 text-caption" })}
        >
          {item.title.replace(/^.*?的(?=[^的]+$)/, "")}
        </button>
      ))}
    </div>
  );
}

/** 这张图的下载：PNG（300 dpi）在前；别的分辨率（png@600 / png@150）和别的格式收在「更多格式」里 */
export function FigureDownloads({ figure, busy, onDownload }: { figure: Figure; busy: string; onDownload: (figure: string, format: string) => void }) {
  const more: MoreMenuItem[] = [
    { key: "png@600", label: "PNG 600 dpi", hint: "高清印刷", onSelect: () => onDownload(figure.id, "png@600") },
    { key: "png@150", label: "PNG 150 dpi", hint: "屏幕、PPT", onSelect: () => onDownload(figure.id, "png@150") },
    ...figure.formats.filter((format) => format !== "png").map((format) => ({
      key: format,
      label: FORMAT_LABEL[format]?.label ?? format.toUpperCase(),
      hint: FORMAT_LABEL[format]?.hint,
      onSelect: () => onDownload(figure.id, format),
    })),
    { key: "pdf", label: "PDF", onSelect: () => onDownload(figure.id, "pdf") },
  ];
  return (
    <>
      <Button size="sm" variant="outline" className="press" loading={busy === `${figure.id}:png`} disabled={busy !== ""} onClick={() => onDownload(figure.id, "png")}>
        <Download />
        下载 PNG
      </Button>
      <MoreMenu items={more} label="更多格式" align="start" className="h-8 w-auto gap-1 rounded-xl px-3 text-body-sm data-[popup-open]:bg-accent">
        更多格式
        <ChevronDown className="size-3.5" />
      </MoreMenu>
      <InfoTip text="PNG 默认 300 dpi，直接插进文档；要更清楚选 600 dpi，SVG 放大不糊。下载按你的账号规则加水印（开通无水印导出的账号给原图）。" />
    </>
  );
}

/** 参数改过了、图还是上次算的 */
export function StaleNote() {
  return (
    <p className="flex items-start gap-2 rounded-xl bg-warning/10 px-3.5 py-2.5 text-body-sm leading-5 text-warning-foreground ring-1 ring-warning/25 dark:text-warning">
      <CircleAlert className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0">参数改过了：这还是上次算的结果，下载的也是它。点「生成」更新。</span>
    </p>
  );
}

function tableText(table: ResultTable): string {
  return [table.columns, ...table.rows].map((row) => row.join("\t")).join("\n");
}

/** 结果表：宽屏是表格，手机上一行一张小卡片（不横向滚动） */
function ResultTableView({ table }: { table: ResultTable }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-body-sm font-medium">{table.title}</p>
        <TextButton onClick={() => void copyText(tableText(table), "表格已复制，可以粘进 Word / Excel")}>
          <Copy />
          复制
        </TextButton>
      </div>
      <div className="hidden overflow-hidden rounded-xl border border-border/70 md:block">
        <table className="w-full table-fixed border-collapse text-caption">
          <thead className="bg-muted/60 text-left text-muted-foreground">
            <tr>
              {table.columns.map((column) => (
                <th key={column} className="px-2.5 py-2 font-normal leading-4">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, index) => (
              <tr key={index} className="border-t border-border/60">
                {row.map((cell, k) => (
                  <td key={k} className={cn("break-words px-2.5 py-1.5 align-top leading-5 tabular-nums", k === 0 && "font-medium")}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-2 md:hidden">
        {table.rows.map((row, index) => (
          <li key={index} className="rounded-xl border border-border/70 px-3 py-2">
            <p className="text-body-sm font-medium">{row[0]}</p>
            <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-caption">
              {row.slice(1).map((cell, k) => (
                <div key={k} className="min-w-0">
                  <dt className="truncate text-muted-foreground">{table.columns[k + 1]}</dt>
                  <dd className="break-words tabular-nums">{cell}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 图下面的结果明细：提醒 → 关键结果 → 表 → 计算说明 */
export function ResultDetails({ reply }: { reply: ComputeReply }) {
  const noteName = reply.kind === "plc" ? "程序说明" : reply.kind === "mcu" ? "设计说明" : "计算说明";
  return (
    <div className="space-y-5 pt-1">
      {reply.warnings.length > 0 && (
        <ul className="space-y-1.5">
          {reply.warnings.map((warning) => (
            <li key={warning} className="flex items-start gap-2 rounded-xl bg-warning/10 px-3 py-2 text-body-sm leading-5 text-warning-foreground dark:text-warning">
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0">{warning}</span>
            </li>
          ))}
        </ul>
      )}

      {reply.summary.length > 0 && (
        <div className="space-y-2">
          <p className="text-body-sm font-medium">关键结果</p>
          <dl className="grid gap-2 sm:grid-cols-2">
            {reply.summary.map((row) => (
              <div key={row.label} className="min-w-0 rounded-xl bg-muted/50 px-3 py-2">
                <dt className="text-caption text-muted-foreground">{row.label}</dt>
                <dd className="text-body-lg font-medium tabular-nums">{row.value}</dd>
                {row.detail && <dd className="break-words text-caption leading-5 text-muted-foreground">{row.detail}</dd>}
              </div>
            ))}
          </dl>
        </div>
      )}

      {reply.tables.map((table) => (
        <ResultTableView key={table.title} table={table} />
      ))}

      {reply.note && (
        // PLC 是照客户的逻辑画、单片机是参考接法加引脚分配，都不是算出来的：叫「程序说明」「设计说明」
        <Disclosure label={noteName} defaultOpen>
          <div className="space-y-2">
            <div className="flex justify-end">
              <TextButton onClick={() => void copyText(reply.note, `${noteName}已复制`)}>
                <Copy />
                {`复制${noteName}`}
              </TextButton>
            </div>
            <p className="whitespace-pre-wrap break-words rounded-xl bg-muted/40 px-3.5 py-3 text-body-sm leading-6">{reply.note}</p>
            <p className="text-caption leading-5 text-muted-foreground">
              {reply.kind === "plc"
                ? "梯形图和指令表照你填的逻辑生成；写进正文前请再核一遍 I/O 分配和控制要求。"
                : reply.kind === "mcu"
                  ? "元件参数是通行接法、引脚按接口自动分配；写进正文前请按实际电路核对。"
                  : "结果按你填的参数算出；写进正文前请再核一遍参数和关键数据。"}
            </p>
          </div>
        </Disclosure>
      )}
    </div>
  );
}
