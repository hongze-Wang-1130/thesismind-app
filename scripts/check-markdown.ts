// 对话气泡的 Markdown 解析（src/lib/markdown.ts）安全与行为检查。没有前端单测框架，这份脚本就是它的测试：
//
//   cd webapp && node --experimental-strip-types scripts/check-markdown.ts
//
// 核对三件事：
//   1. 防注入：语法树里只有那几种节点（没有“原始 HTML”）；<script>、<img onerror>、<iframe> 只是普通文字；链接只放行
//      http / https / mailto，javascript: / data: / vbscript: / 带空白和控制字符绕过的写法都不成链接；图片不加载。
//   2. 上限：超长表格截到 300 行并记下截了多少、超宽截到 24 列；超长全文截断；深层嵌套不栈溢出、不卡死（各有时限）。
//   3. 该画对的画对：加粗 / 斜体 / 行内代码 / 代码块 / 有序无序列表 / 表格 / 链接 / 引用；流式半截（没闭合的代码块、
//      没闭合的加粗、只有表头的表格）不报错、不乱。
// 退出码：全过 0，否则 1。
import { inlineText, MAX_COLUMNS, MAX_ROWS, parseInline, parseMarkdown, safeHref, type Block, type Inline } from "../src/lib/markdown.ts";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) {
    failed += 1;
    console.error(`✗ ${name}${detail ? `：${detail}` : ""}`);
  }
}

const INLINE_TYPES = new Set(["text", "strong", "em", "del", "code", "link", "br"]);
const BLOCK_TYPES = new Set(["paragraph", "heading", "code", "list", "quote", "table", "hr"]);
const links: string[] = [];

function walkInline(nodes: Inline[]) {
  for (const node of nodes) {
    check("行内节点种类", INLINE_TYPES.has(node.type), node.type);
    if (node.type === "link") {
      links.push(node.href);
      check("链接协议", /^(https?:\/\/|mailto:)/i.test(node.href), node.href);
      walkInline(node.children);
    } else if (node.type === "strong" || node.type === "em" || node.type === "del") walkInline(node.children);
  }
}
function walk(blocks: Block[]) {
  for (const block of blocks) {
    check("块节点种类", BLOCK_TYPES.has(block.type), block.type);
    if (block.type === "paragraph" || block.type === "heading") walkInline(block.children);
    else if (block.type === "quote") walk(block.children);
    else if (block.type === "list") block.items.forEach(walk);
    else if (block.type === "table") {
      block.head.forEach(walkInline);
      block.rows.forEach((row) => row.forEach(walkInline));
    }
  }
}
function timed<T>(name: string, limitMs: number, fn: () => T): T {
  const started = performance.now();
  const value = fn();
  const spent = performance.now() - started;
  check(`${name} 用时`, spent < limitMs, `${spent.toFixed(0)} ms`);
  return value;
}
const flat = (blocks: Block[]) => JSON.stringify(blocks);

// ── 1. 防注入 ──
const hostile = [
  "<script>alert(1)</script>",
  "<img src=x onerror=alert(1)>",
  "<iframe src=\"https://evil.example\"></iframe>",
  "[点我](javascript:alert(1))",
  "[点我](JaVaScRiPt:alert(1))",
  "[点我]( javascript:alert(1))",
  "[点我](java\tscript:alert(1))",
  "[点我](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)",
  "[点我](vbscript:msgbox(1))",
  "[点我](//evil.example/path)",
  "[点我](file:///etc/passwd)",
  "![图](https://tracker.example/pixel.png)",
  "![x](javascript:alert(1))",
  "<a href=\"javascript:alert(1)\">x</a>",
  "[x](https://ok.example \"onmouseover=alert(1)\")",
  "| a |\n| --- |\n| <script>alert(1)</script> |",
  "```html\n<script>alert(1)</script>\n```",
  "> <img src=x onerror=alert(1)>",
  "- [x](javascript:alert(1))\n- <svg onload=alert(1)>",
  "**<b onclick=alert(1)>粗</b>**",
  "https://ok.example/a?b=1 和 javascript:alert(1)",
];
for (const sample of hostile) {
  links.length = 0;
  const tree = parseMarkdown(sample);
  walk(tree);
  // 样本里写明的 https 地址可以成为普通链接（点了新窗口打开，不是执行脚本、不是嵌入）；别的协议一个都不许有
  for (const href of links) check("恶意样本里的链接", /^https:\/\/[a-z.]+\.example/.test(href), `${sample} → ${href}`);
}
check("javascript: 不成链接", !flat(parseMarkdown("[点我](javascript:alert(1))")).includes('"link"'));
check("<script> 是文字", flat(parseMarkdown("<script>alert(1)</script>")).includes('"text":"<script>alert(1)</script>"'));
check("图片不加载、只留说明", inlineText(parseInline("![资产负债率](https://ok.example/a.png)")) === "[图片：资产负债率]");
for (const [raw, expected] of [
  ["https://ok.example/a", "https://ok.example/a"],
  ["HTTP://ok.example", "HTTP://ok.example"],
  ["mailto:a@b.cn", "mailto:a@b.cn"],
  ["javascript:alert(1)", ""],
  ["java\nscript:alert(1)", ""],
  ["\u0001javascript:alert(1)", ""],
  ["data:text/html,<script>", ""],
  ["//evil.example", ""],
  ["/relative/path", ""],
  ["https://", ""],
  [`https://ok.example/${"a".repeat(3000)}`, ""],
] as const) {
  check(`safeHref(${JSON.stringify(raw).slice(0, 40)})`, safeHref(raw) === expected, safeHref(raw));
}

// ── 2. 上限 ──
const longTable = ["| 年份 | 数值 |", "| --- | --- |", ...Array.from({ length: 3000 }, (_, i) => `| ${2000 + i} | ${i} |`)].join("\n");
const table = timed("超长表格", 1500, () => parseMarkdown(longTable))[0];
check("超长表格截到上限", table.type === "table" && table.rows.length === MAX_ROWS && table.truncated === 3000 - MAX_ROWS);
const wide = parseMarkdown(`|${" c |".repeat(200)}\n|${" --- |".repeat(200)}\n|${" 1 |".repeat(200)}`)[0];
check("超宽表格截到上限", wide.type === "table" && wide.head.length === MAX_COLUMNS && wide.rows[0].length === MAX_COLUMNS);
timed("超长全文", 2000, () => parseMarkdown("很长的一段。".repeat(200000)));
timed("深层引用", 1500, () => walk(parseMarkdown(`${"> ".repeat(5000)}底`)));
timed("深层列表", 1500, () => walk(parseMarkdown(Array.from({ length: 400 }, (_, i) => `${"  ".repeat(i)}- 第 ${i} 层`).join("\n"))));
timed("一堆星号", 1500, () => walk(parseMarkdown("*".repeat(20000) + "a" + "*".repeat(20000))));
timed("一堆方括号", 1500, () => walk(parseMarkdown("[".repeat(20000) + "](" + ")".repeat(20000))));
timed("一堆反引号", 1500, () => walk(parseMarkdown("`a".repeat(20000))));
timed("一堆竖线", 1500, () => walk(parseMarkdown(`${"|".repeat(20000)}\n|---|\n${"|".repeat(20000)}`)));

// ── 3. 该画对的画对 ──
const doc = parseMarkdown(
  [
    "## 结论",
    "任务书**已经完成**，*下一步*写 `开题报告`，见 [学校要求](https://ok.example/rule)。",
    "",
    "1. 摘要：压到 300 字",
    "2. 第三章：补一张表",
    "   - 数据来自年报",
    "",
    "- 甲",
    "- 乙",
    "",
    "| 年份 | 负债率 |",
    "| :--- | ---: |",
    "| 2021 | 0.52 |",
    "| 2022 | 0.57 |",
    "",
    "> 引用的一句",
    "",
    "```python",
    "print('**不是加粗**')",
    "```",
    "---",
  ].join("\n"),
);
walk(doc);
check("块的顺序", doc.map((block) => block.type).join(",") === "heading,paragraph,list,list,table,quote,code,hr", doc.map((block) => block.type).join(","));
const paragraph = doc[1];
check("行内样式", paragraph.type === "paragraph" && paragraph.children.map((node) => node.type).join(",") === "text,strong,text,em,text,code,text,link,text");
const ordered = doc[2];
check("有序列表与嵌套", ordered.type === "list" && ordered.ordered && ordered.items.length === 2 && ordered.items[1].some((block) => block.type === "list"));
const data = doc[4];
check("表格", data.type === "table" && data.align.join(",") === "left,right" && data.rows.length === 2 && inlineText(data.rows[1][1]) === "0.57");
const code = doc[6];
check("代码块里不解析", code.type === "code" && code.lang === "python" && code.closed && code.text === "print('**不是加粗**')");
// 系统自己发的话照样读得顺：冒号后面直接跟编号清单、单个换行保留
const system = parseMarkdown("整理好了，答辩稿要改这几处：\n1. 一、答辩陈述稿：精简开场白\n确认就开始改，改完是新的一版。");
check("系统话术", system.map((block) => block.type).join(",") === "paragraph,list,paragraph");
const lines = parseMarkdown("第一行\n第二行")[0];
check("段内换行保留", lines.type === "paragraph" && lines.children.some((node) => node.type === "br"));
check("下划线不误伤文件名", inlineText(parseInline("read_stage_file 和 a_b_c")) === "read_stage_file 和 a_b_c" && !flat(parseMarkdown("a_b_c d_e")).includes('"em"'));
// 流式半截
const half = parseMarkdown("先看代码：\n```python\nprint(1)");
check("没闭合的代码块", half[1].type === "code" && !half[1].closed && half[1].text === "print(1)");
check("没闭合的加粗当普通字", inlineText(parseInline("这是**重点")) === "这是**重点" && !flat(parseMarkdown("这是**重点")).includes('"strong"'));
check("只有表头还不是表", parseMarkdown("| 年份 | 负债率 |")[0].type === "paragraph");
check("表头 + 分隔行就是表", parseMarkdown("| 年份 | 负债率 |\n| --- | --- |")[0].type === "table");
check("空串", parseMarkdown("").length === 0);

if (failed) {
  console.error(`\n${failed} 项没过`);
  process.exit(1);
}
console.log("Markdown 解析检查全部通过");
