import { FileText } from "lucide-react";

import { SchoolCrest } from "@/components/SchoolCrest";
import { MoreMenu } from "@/components/ui/more-menu";
import { cn } from "@/lib/utils";
import {
  MODE_LABEL,
  reviewBadge,
  shortTemplateName,
  shortWhen,
  type TemplateRow,
} from "@/features/templates/templateApi";

/** 模板库的一张卡。
 *
 *  2026-10-14 改回以校徽为主（用户："格式模板库改完了看起来效果还没有之前的好，看不见校徽……很不方便"）：10-12 改版把卡片
 *  上半张换成第一页缩略图、校徽只在取不到缩略图时才摆——可各校模板的第一页都是差不多的白纸小字，每张卡看着一样，认不出是
 *  哪所学校，缩略图还占了大半张卡、一屏看得到的模板少了一半。10-07 用户就要过"模板加上学校校徽，不然一眼看去全是字"。
 *  现在：左边校徽，右边第一行学校、第二行模板名（最多两行，开头的校名省掉）、第三行专业 · 年份，简介只在是这套模板自己写的时候才有；
 *  最底一行：别人的模板写方案 · 谁建的 · 更新日期，我自己的写状态（小圆点 + 字）和下一步能做的事。逐页样稿在打开后的
 *  详情里看。卡片一样高（网格按最高的那行等高）。 */

const STATUS_DOT: Record<string, string> = {
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
  secondary: "bg-muted-foreground/50",
  muted: "bg-muted-foreground/40",
  outline: "bg-muted-foreground/40",
};

export function TemplateCard({
  row,
  showStatus,
  busy,
  onOpen,
  onShare,
  onWithdraw,
}: {
  row: TemplateRow;
  /** 摆不摆状态：「我的模板」里都摆；全部可用里只摆还没公开的（审核中、被驳回、仅自己可用、没完成） */
  showStatus: boolean;
  busy?: boolean;
  onOpen: () => void;
  onShare: () => void;
  onWithdraw: () => void;
}) {
  const badge = reviewBadge(row);
  const ready = row.template_status === "ready";
  const canRequest = row.is_owner && ready && (row.review_status === "" || row.review_status === "rejected");
  const canWithdraw = row.is_owner && (row.review_status === "pending" || row.review_status === "approved");
  const title = shortTemplateName(row.template_name, row.school) || "未命名模板";
  const school = row.school || "不限学校";
  const where = [row.major || "全校通用", row.academic_year ? `${row.academic_year} 适用` : ""].filter(Boolean).join(" · ");
  // 方案（参数预设 / 全文识别）只是论文全文的分法：任务书、开题报告是学校的表格，不写
  const mode = row.document_type === "thesis" ? MODE_LABEL[row.mode] || "" : "";
  const by = row.is_owner ? "我建的" : row.creator_label;
  const statusLabel = row.is_owner && !ready ? (row.visibility === "draft" ? "未完成" : "还没发布成功") : badge.label;
  // 底下那一行的小字：被驳回的写原因；没发布成功的提示打开继续；其余是模板自己写的简介
  const note = row.review_status === "rejected" && row.review_note
    ? { text: `驳回原因：${row.review_note}`, tone: "text-destructive" }
    : row.is_owner && !ready
      ? { text: "打开继续完成", tone: "text-muted-foreground" }
      : row.description
        ? { text: row.description, tone: "text-muted-foreground" }
        : null;
  return (
    <div className="group relative flex h-full flex-col overflow-hidden rounded-xl border bg-card text-card-foreground card-lift">
      <button
        type="button"
        onClick={onOpen}
        className="flex flex-1 items-start gap-3 px-4 pb-2 pt-4 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50"
      >
        {/* 校徽在前（10-07 用户要的"一眼认出是哪所学校"）：图库里没有的学校是校名首字圆章，没写学校的通用模板放文件图标 */}
        {row.school ? (
          <SchoolCrest school={row.school} className="size-11 text-base" />
        ) : (
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary text-muted-foreground" aria-hidden>
            <FileText className="size-5" />
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {/* 学校在第一行、和校徽配成一组（各校的模板名去掉校名后多是"本科毕业论文格式模板（2025版）"，认学校靠这一行）；
              模板名第二行，最多两行，悬停看全名；卡片一样高靠网格 auto-rows-fr，名字不再固定占两行（一行的名字下面空一截） */}
          <span className="truncate text-sm font-medium leading-5" title={school}>{school}</span>
          <span className="line-clamp-2 text-body-sm leading-5" title={row.template_name || undefined}>{title}</span>
          <span className="truncate text-xs text-muted-foreground" title={where}>{where}</span>
          {note && <span className={cn("line-clamp-1 text-xs", note.tone)} title={note.text}>{note.text}</span>}
        </span>
      </button>
      <div className="flex min-h-9 items-center gap-2 py-2.5 pl-18 pr-4 text-2xs text-muted-foreground">
        {showStatus ? (
          <span className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", STATUS_DOT[badge.variant] ?? STATUS_DOT.muted)} />
            <span className="truncate">{statusLabel}</span>
          </span>
        ) : (
          <span className="min-w-0 truncate">{[mode, by].filter(Boolean).join(" · ")}</span>
        )}
        {canRequest && showStatus ? (
          // 正文色的文字动作（2026-10-14 以前是蓝色链接，卡片上只有它一抹蓝）
          <button type="button" disabled={busy} onClick={onShare} className="ml-auto shrink-0 font-medium text-foreground underline-offset-4 hover:underline disabled:opacity-50">
            发布给所有人
          </button>
        ) : (
          <span className="ml-auto shrink-0 tabular-nums">{shortWhen(row.updated_at)}</span>
        )}
        {canWithdraw && (
          <MoreMenu
            label="更多操作"
            className="-my-1 -mr-2 size-7"
            items={[{ key: "withdraw", label: row.review_status === "pending" ? "撤回申请" : "撤回共享", disabled: busy, onSelect: onWithdraw }]}
          />
        )}
      </div>
    </div>
  );
}
