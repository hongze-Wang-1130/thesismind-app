/** 对话气泡用的 Markdown 解析：文字 → 一棵很小的语法树（components/Markdown.tsx 把它画成 React 元素）。
 *
 *  为什么自己写而不引库：
 *  - 安全靠结构保证——树里**没有“原始 HTML”这种节点**，`<script>`、`<img onerror=…>` 只会是普通文字（React 按文字画，
 *    不会变成标签）；链接只认 http / https / mailto，`javascript:`、`data:` 之类一律不成链接；图片不加载（只留说明文字和
 *    能点的地址），外站拿不到学生的访问记录。
 *  - 流式过程中会拿到半截 Markdown：没闭合的代码块照样当代码块画（closed=false），没闭合的加粗先当普通字，表格要等到
 *    分隔行出来才成表——都不会把版面弄乱。
 *  - 不进首屏包的额外体积（海外站从国内访问慢）：这一份不到 4 KB。
 *
 *  支持：标题（#）、加粗 / 斜体 / 删除线、行内代码与代码块（``` / ~~~）、有序 / 无序列表（可嵌套）、表格（GFM）、链接与
 *  裸网址、引用块、分隔线、段内换行。上限：全文 6 万字、嵌套 4 层、表格 24 列 × 300 行、链接 2000 字——超了截断或按文字画。 */

export type Inline =
  | { type: "text"; text: string }
  | { type: "strong" | "em" | "del"; children: Inline[] }
  | { type: "code"; text: string }
  | { type: "link"; href: string; children: Inline[] }
  | { type: "br" };

export type Align = "left" | "center" | "right" | null;

export type Block =
  | { type: "paragraph"; children: Inline[] }
  | { type: "heading"; level: number; children: Inline[] }
  | { type: "code"; lang: string; text: string; closed: boolean }
  | { type: "list"; ordered: boolean; start: number; items: Block[][] }
  | { type: "quote"; children: Block[] }
  | { type: "table"; align: Align[]; head: Inline[][]; rows: Inline[][][]; truncated: number }
  | { type: "hr" };

export const MAX_CHARS = 60000;
export const MAX_DEPTH = 4;
export const MAX_COLUMNS = 24;
export const MAX_ROWS = 300;
const MAX_URL = 2000;

/** 只放行能安全打开的地址；其余返回空串（调用方按普通文字画）。 */
export function safeHref(raw: string): string {
  const url = raw.trim().replace(/[\u0000- \u007f]+/g, "");
  if (!url || url.length > MAX_URL) return "";
  if (/^https?:\/\/[^\s/?#]+/i.test(url)) return url;
  if (/^mailto:[^\s@]+@[^\s@]+$/i.test(url)) return url;
  return "";
}

const PUNCT = "\\`*_{}[]()#+-.!|~>";
const isWord = (ch: string | undefined) => !!ch && /[0-9A-Za-z]/.test(ch);
const isSpace = (ch: string | undefined) => !ch || /\s/.test(ch);

function pushText(out: Inline[], text: string) {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last.type === "text") last.text += text;
  else out.push({ type: "text", text });
}

/** 从 from 起找 marker 的收尾位置（不跨空行）；找不到返回 -1。 */
function findClose(source: string, marker: string, from: number): number {
  let index = from;
  while (index < source.length) {
    const at = source.indexOf(marker, index);
    if (at < 0) return -1;
    if (source[at - 1] === "\\") {
      index = at + 1;
      continue;
    }
    // 单个 * / _：收尾前面不能是空白，后面不能紧跟同一个符号（那是 ** 的一部分）
    if (marker.length === 1) {
      if (isSpace(source[at - 1]) || source[at + 1] === marker || source[at - 1] === marker) {
        index = at + 1;
        continue;
      }
      if (marker === "_" && isWord(source[at + 1])) {
        index = at + 1;
        continue;
      }
    } else if (isSpace(source[at - 1]) && marker !== "~~") {
      index = at + 1;
      continue;
    }
    return at;
  }
  return -1;
}

const URL_RE = /^https?:\/\/[^\s<>"'`，。；、！？（）【】《》]+/i;

export function parseInline(source: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  let buffer = "";
  const flush = () => {
    pushText(out, buffer);
    buffer = "";
  };
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const rest = source.slice(i);
    if (ch === "\\" && i + 1 < source.length && PUNCT.includes(source[i + 1])) {
      buffer += source[i + 1];
      i += 2;
      continue;
    }
    if (ch === "\n") {
      flush();
      out.push({ type: "br" });
      i += 1;
      continue;
    }
    if (ch === "<") {
      const br = /^<br\s*\/?>/i.exec(rest);
      if (br) {
        flush();
        out.push({ type: "br" });
        i += br[0].length;
        continue;
      }
    }
    if (ch === "`") {
      const ticks = /^`+/.exec(rest)![0];
      const close = source.indexOf(ticks, i + ticks.length);
      if (close > 0) {
        flush();
        out.push({ type: "code", text: source.slice(i + ticks.length, close).replace(/\n/g, " ").trim() });
        i = close + ticks.length;
        continue;
      }
    }
    if (depth < MAX_DEPTH) {
      const double = rest.startsWith("**") ? "**" : rest.startsWith("__") ? "__" : rest.startsWith("~~") ? "~~" : "";
      if (double && !isSpace(source[i + 2]) && !(double === "__" && isWord(source[i - 1]))) {
        const close = findClose(source, double, i + 2);
        if (close > i + 2) {
          flush();
          out.push({ type: double === "~~" ? "del" : "strong", children: parseInline(source.slice(i + 2, close), depth + 1) });
          i = close + 2;
          continue;
        }
      }
      if (!double && (ch === "*" || ch === "_") && !isSpace(source[i + 1]) && !(ch === "_" && isWord(source[i - 1]))) {
        const close = findClose(source, ch, i + 1);
        if (close > i + 1) {
          flush();
          out.push({ type: "em", children: parseInline(source.slice(i + 1, close), depth + 1) });
          i = close + 1;
          continue;
        }
      }
      if (ch === "[" || (ch === "!" && source[i + 1] === "[")) {
        const image = ch === "!";
        const open = image ? i + 1 : i;
        const end = source.indexOf("](", open);
        const stop = source.indexOf("\n\n", open);
        if (end > open && (stop < 0 || end < stop) && !source.slice(open + 1, end).includes("[")) {
          // 地址里可以有成对的括号（…/wiki/A_(B)）：找和开头那个配对的右括号
          let closeParen = -1;
          for (let at = end + 2, open2 = 1; at < source.length && at < end + 2 + MAX_URL + 200; at += 1) {
            if (source[at] === "\n") break;
            if (source[at] === "(") open2 += 1;
            else if (source[at] === ")" && (open2 -= 1) === 0) {
              closeParen = at;
              break;
            }
          }
          if (closeParen > end) {
            const label = source.slice(open + 1, end);
            const target = source.slice(end + 2, closeParen).trim().split(/\s+/)[0] ?? "";
            const href = safeHref(target.replace(/^<|>$/g, ""));
            flush();
            const children = image ? [{ type: "text", text: `[图片：${label || "未命名"}]` } as Inline] : parseInline(label, depth + 1);
            // 地址不安全（javascript:、data: …）：只留文字，不成链接
            if (href) out.push({ type: "link", href, children });
            else out.push(...children);
            i = closeParen + 1;
            continue;
          }
        }
      }
    }
    if ((ch === "h" || ch === "H") && !isWord(source[i - 1])) {
      const match = URL_RE.exec(rest);
      if (match) {
        const text = match[0].replace(/[.,;:!?)\]]+$/, "");
        const href = safeHref(text);
        if (href) {
          flush();
          out.push({ type: "link", href, children: [{ type: "text", text }] });
          i += text.length;
          continue;
        }
      }
    }
    buffer += ch;
    i += 1;
  }
  flush();
  return out;
}

/** 语法树里的字（复制表格、朗读用）。 */
export function inlineText(nodes: Inline[]): string {
  return nodes
    .map((node) => {
      if (node.type === "text" || node.type === "code") return node.text;
      if (node.type === "br") return " ";
      return inlineText(node.children);
    })
    .join("");
}

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})\s*([\w+#.-]{0,24})[^`]*$/;
const HEADING_RE = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR_RE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const ITEM_RE = /^(\s*)([-*+•]|\d{1,4}[.)])\s+(.*)$/;
const QUOTE_RE = /^ {0,3}>\s?(.*)$/;
const SEPARATOR_RE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

function splitRow(line: string): string[] {
  let text = line.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  const cells: string[] = [];
  let cell = "";
  let inCode = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "\\" && text[i + 1] === "|") {
      cell += "|";
      i += 1;
    } else if (ch === "`") {
      inCode = !inCode;
      cell += ch;
    } else if (ch === "|" && !inCode) {
      cells.push(cell.trim());
      cell = "";
    } else cell += ch;
  }
  cells.push(cell.trim());
  return cells;
}

const indentOf = (line: string) => /^\s*/.exec(line)![0].replace(/\t/g, "    ").length;

function startsBlock(line: string): boolean {
  return FENCE_RE.test(line) || HEADING_RE.test(line) || HR_RE.test(line) || QUOTE_RE.test(line) || ITEM_RE.test(line);
}

function parseLines(lines: string[], depth: number): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    const fence = FENCE_RE.exec(line);
    if (fence) {
      const marker = fence[1];
      const body: string[] = [];
      let closed = false;
      i += 1;
      while (i < lines.length) {
        const candidate = lines[i].trim();
        if (candidate.startsWith(marker[0].repeat(marker.length)) && candidate.replace(new RegExp(`^\\${marker[0]}+`), "").trim() === "") {
          closed = true;
          i += 1;
          break;
        }
        body.push(lines[i]);
        i += 1;
      }
      blocks.push({ type: "code", lang: fence[2] || "", text: body.join("\n"), closed });
      continue;
    }
    const heading = HEADING_RE.exec(line);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, children: parseInline(heading[2]) });
      i += 1;
      continue;
    }
    if (HR_RE.test(line)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }
    if (QUOTE_RE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && QUOTE_RE.test(lines[i])) {
        inner.push(QUOTE_RE.exec(lines[i])![1]);
        i += 1;
      }
      blocks.push(depth < MAX_DEPTH ? { type: "quote", children: parseLines(inner, depth + 1) } : { type: "paragraph", children: parseInline(inner.join("\n")) });
      continue;
    }
    if (line.includes("|") && i + 1 < lines.length && SEPARATOR_RE.test(lines[i + 1]) && lines[i + 1].includes("-")) {
      const head = splitRow(line).slice(0, MAX_COLUMNS);
      const marks = splitRow(lines[i + 1]);
      if (head.length >= 1 && marks.length >= head.length - 1 && (lines[i + 1].includes("|") || head.length === 1)) {
        const align: Align[] = head.map((_, column) => {
          const mark = marks[column] ?? "";
          if (mark.startsWith(":") && mark.endsWith(":")) return "center";
          if (mark.endsWith(":")) return "right";
          return mark.startsWith(":") ? "left" : null;
        });
        const rows: Inline[][][] = [];
        let truncated = 0;
        i += 2;
        while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
          if (rows.length < MAX_ROWS) {
            const cells = splitRow(lines[i]);
            rows.push(head.map((_, column) => parseInline(cells[column] ?? "")));
          } else truncated += 1;
          i += 1;
        }
        blocks.push({ type: "table", align, head: head.map((cell) => parseInline(cell)), rows, truncated });
        continue;
      }
    }
    const item = ITEM_RE.exec(line);
    if (item) {
      const base = indentOf(line);
      const ordered = /\d/.test(item[2]);
      const start = ordered ? parseInt(item[2], 10) || 1 : 1;
      const items: Block[][] = [];
      while (i < lines.length) {
        const current = ITEM_RE.exec(lines[i]);
        if (!current || indentOf(lines[i]) !== base || /\d/.test(current[2]) !== ordered) break;
        const body = [current[3]];
        const contentIndent = base + current[2].length + 1;
        i += 1;
        while (i < lines.length) {
          const next = lines[i];
          if (!next.trim()) {
            // 空行之后还缩进着，才是这一条里接着的内容；否则这一条到此为止（同一层的下一条在下面接着收）
            const after = lines.slice(i + 1).find((candidate) => candidate.trim());
            if (after === undefined || indentOf(after) <= base) break;
            body.push("");
            i += 1;
            continue;
          }
          if (indentOf(next) <= base) break;
          body.push(next.slice(Math.min(indentOf(next), contentIndent)));
          i += 1;
        }
        items.push(depth < MAX_DEPTH ? parseLines(body, depth + 1) : [{ type: "paragraph", children: parseInline(body.join("\n")) }]);
        // 条目之间隔了空行：跳过去接着收同一层的条目
        let peek = i;
        while (peek < lines.length && !lines[peek].trim()) peek += 1;
        const following = peek < lines.length ? ITEM_RE.exec(lines[peek]) : null;
        if (peek > i && following && indentOf(lines[peek]) === base && /\d/.test(following[2]) === ordered) i = peek;
      }
      blocks.push({ type: "list", ordered, start, items });
      continue;
    }
    const paragraph: string[] = [line.trim()];
    i += 1;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])
      && !(lines[i].includes("|") && i + 1 < lines.length && SEPARATOR_RE.test(lines[i + 1]) && lines[i + 1].includes("-"))) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: "paragraph", children: parseInline(paragraph.join("\n")) });
  }
  return blocks;
}

export function parseMarkdown(source: string): Block[] {
  const text = String(source ?? "").replace(/\r\n?/g, "\n");
  return parseLines((text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}\n\n…（内容太长，后面的没有显示）` : text).split("\n"), 0);
}
