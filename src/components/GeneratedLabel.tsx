import { Link } from "react-router-dom";

import { PARTNER_MODE } from "@/lib/embedMode";
import { cn } from "@/lib/utils";

/** 生成内容旁的法定标识「AI 生成 · 仅供参考」（2026-10-03 合规批）。
 *
 *  系统文案不说“论文”、也不说用了人工智能（用户 10-03 的两条要求），唯一的例外就是这一行：GB 45438-2025（强制国标，
 *  2025-09-01 起）和《人工智能生成合成内容标识办法》要求生成的文字在展示的地方带显式标识，里面得有“AI / 人工智能”和
 *  “生成 / 合成”。所以只压到最小的这一句，别的地方一律用中性词（守门测试 backend/test_copy_guard.py 只放行这一句）。
 *  下载的 Word / PPT 里不加（用户 10-03 另行决定），所以页面上这一行不能省。
 *
 *  用法：每个结果块放一个，不逐段放——文件卡的说明行、题目和大纲的结果、画图结果、每条写作助手的回复、修改后的新版卡片。
 *  12px 灰字，点开是免责声明页；白标嵌入 / 托管分站不出平台的法律页（App.tsx 把 /legal 转走），那里只显示文字。 */
export const GENERATED_LABEL_TEXT = "AI 生成 · 仅供参考";
export const DISCLAIMER_PATH = "/legal/disclaimer";

/** ``plain``：只显示文字、不能点（对话框里用：整个对话只放一行，放成链接容易误触——用户 2026-11-23）。 */
export function GeneratedLabel({ className, plain = false }: { className?: string; plain?: boolean }) {
  const style = cn("inline-block shrink-0 whitespace-nowrap text-caption leading-4 text-muted-foreground", className);
  if (PARTNER_MODE || plain) {
    return (
      <span className={style} data-generated-label="">
        {GENERATED_LABEL_TEXT}
      </span>
    );
  }
  return (
    <Link to={DISCLAIMER_PATH} className={cn(style, "underline-offset-2 hover:text-foreground hover:underline")} data-generated-label="">
      {GENERATED_LABEL_TEXT}
    </Link>
  );
}
