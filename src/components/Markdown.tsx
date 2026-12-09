import { memo, useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";

import { copyTable, copyText } from "@/lib/clipboard";
import { inlineText, parseMarkdown, type Block, type Inline } from "@/lib/markdown";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";

/** 把一段 Markdown 画出来（对话气泡里写作助手的回复）。解析在 lib/markdown.ts：语法树里没有原始 HTML，链接只放行
 *  http / https / mailto，所以这里**不用 dangerouslySetInnerHTML**，全部是 React 元素——回复里出现 `<script>` 也只是几个字。
 *
 *  版式按气泡里的小字号来：标题降一级显示（不出现比正文大很多的字）；表格放在可横向滚动的框里，右上角“复制表格”
 *  （贴进 Word / WPS 是排好的表，贴进 Excel 是分列的）；代码块右上角“复制”；链接新窗口打开（rel=noopener）。
 *  streaming：还在往外出字——末尾跟一个闪烁的光标；半截的代码块、表格照常画，不抖版面。 */

function CopyButton({ label, done, onCopy }: { label: string; done: string; onCopy: () => Promise<boolean> }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="press inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-2xs text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
      onClick={() => {
        void onCopy().then((ok) => {
          if (!ok) {
            toast.error("没复制上", "请手动选中后复制");
            return;
          }
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        });
      }}
    >
      {copied ? <Check className="check-pop size-3 text-success" strokeWidth={2.5} /> : <Copy className="size-3" />}
      {copied ? done : label}
    </button>
  );
}

function renderInline(nodes: Inline[], keyPrefix: string): React.ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case "text":
        return node.text;
      case "br":
        return <br key={key} />;
      case "strong":
        return <strong key={key} className="font-semibold">{renderInline(node.children, key)}</strong>;
      case "em":
        return <em key={key}>{renderInline(node.children, key)}</em>;
      case "del":
        return <del key={key} className="opacity-70">{renderInline(node.children, key)}</del>;
      case "code":
        return (
          <code key={key} className="rounded-xs bg-foreground/[0.07] px-1 py-px font-mono text-[0.9em] break-words">
            {node.text}
          </code>
        );
      case "link":
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="break-all underline decoration-foreground/30 underline-offset-2 transition-colors hover:decoration-foreground"
          >
            {renderInline(node.children, key)}
          </a>
        );
      default:
        return null;
    }
  });
}

function TableBlock({ block }: { block: Extract<Block, { type: "table" }> }) {
  const alignClass = (column: number) =>
    block.align[column] === "right" ? "text-right" : block.align[column] === "center" ? "text-center" : "text-left";
  const copy = () =>
    copyTable({ columns: block.head.map((cell) => inlineText(cell)), rows: block.rows.map((row) => row.map((cell) => inlineText(cell))) });
  return (
    <div className="my-2 overflow-hidden rounded-lg border border-border bg-background">
      <div className="flex items-center justify-end border-b border-border/60 px-1.5 py-0.5">
        <CopyButton label="复制表格" done="已复制" onCopy={copy} />
      </div>
      <div className="max-w-full overflow-x-auto">
        <table className="w-full border-collapse text-body-sm leading-5">
          <thead>
            <tr>
              {block.head.map((cell, column) => (
                <th key={column} className={cn("whitespace-nowrap border-b border-border px-2.5 py-1.5 font-medium", alignClass(column))}>
                  {renderInline(cell, `h${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, r) => (
              <tr key={r} className="border-b border-border/50 last:border-b-0">
                {row.map((cell, column) => (
                  <td key={column} className={cn("min-w-[4.5rem] px-2.5 py-1.5 align-top", alignClass(column))}>
                    {renderInline(cell, `r${r}c${column}`)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {block.truncated > 0 && (
        <p className="border-t border-border/60 px-2.5 py-1 text-2xs text-muted-foreground">表格太长，后面 {block.truncated} 行没有显示</p>
      )}
    </div>
  );
}

function CodeBlock({ block }: { block: Extract<Block, { type: "code" }> }) {
  return (
    <div className="my-2 overflow-hidden rounded-lg border border-border bg-background">
      <div className="flex items-center justify-between border-b border-border/60 py-0.5 pl-2.5 pr-1.5">
        <span className="font-mono text-2xs text-muted-foreground">{block.lang || "代码"}</span>
        <CopyButton label="复制" done="已复制" onCopy={() => copyText(block.text)} />
      </div>
      <pre className="max-h-[28rem] overflow-auto px-3 py-2 font-mono text-caption leading-5">
        <code>{block.text}</code>
      </pre>
    </div>
  );
}

function renderBlocks(blocks: Block[], keyPrefix: string, tight = false): React.ReactNode[] {
  return blocks.map((block, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (block.type) {
      case "paragraph":
        return (
          <p key={key} className={cn("break-words", tight ? "my-0" : "my-1.5 first:mt-0 last:mb-0")}>
            {renderInline(block.children, key)}
          </p>
        );
      case "heading":
        // 降级显示：气泡里不出现比正文大很多的标题
        return (
          <p
            key={key}
            role="heading"
            aria-level={Math.min(6, block.level + 2)}
            className={cn("mt-3 mb-1 font-semibold first:mt-0", block.level <= 2 ? "text-body-lg leading-6" : "text-sm")}
          >
            {renderInline(block.children, key)}
          </p>
        );
      case "code":
        return <CodeBlock key={key} block={block} />;
      case "table":
        return <TableBlock key={key} block={block} />;
      case "hr":
        return <hr key={key} className="my-3 border-border" />;
      case "quote":
        return (
          <blockquote key={key} className="my-2 border-l-2 border-foreground/20 pl-3 text-muted-foreground">
            {renderBlocks(block.children, key)}
          </blockquote>
        );
      case "list": {
        const items = block.items.map((item, itemIndex) => (
          <li key={itemIndex} className="my-0.5 pl-0.5 marker:text-muted-foreground">
            {renderBlocks(item, `${key}-${itemIndex}`, true)}
          </li>
        ));
        return block.ordered ? (
          <ol key={key} start={block.start} className="my-1.5 list-decimal pl-5 first:mt-0 last:mb-0">{items}</ol>
        ) : (
          <ul key={key} className="my-1.5 list-disc pl-5 first:mt-0 last:mb-0">{items}</ul>
        );
      }
      default:
        return null;
    }
  });
}

export const Markdown = memo(function Markdown({ text, streaming = false, className }: { text: string; streaming?: boolean; className?: string }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <div data-slot="markdown" className={cn("min-w-0 text-sm leading-6", streaming && "stream-tail", className)}>
      {renderBlocks(blocks, "b")}
    </div>
  );
});
