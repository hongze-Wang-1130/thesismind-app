/** 复制一段字到剪贴板。navigator.clipboard 只在安全上下文（https、localhost）里有：国内站走 http，那里它是 undefined，
 *  直接调必然失败、客户只看到“复制失败”（2026-10-04 对账存疑 F1）。这时退回老办法：放进一个看不见的文本框、选中、
 *  execCommand("copy")。两条路都不行返回 false，调用方提示客户手动复制——不能说复制过了。不弹提示，由调用方决定怎么说。 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (window.isSecureContext && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 被拒（没有焦点、权限）就落到下面的老办法
  }
  const holder = document.createElement("textarea");
  holder.value = text;
  holder.setAttribute("readonly", "");
  holder.style.position = "fixed";
  holder.style.top = "0";
  holder.style.left = "0";
  holder.style.opacity = "0";
  document.body.appendChild(holder);
  const selection = document.getSelection();
  const previous = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  holder.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  holder.remove();
  // 还回客户原来选中的那段（复制按钮不该把页面上的选区弄丢）
  if (previous && selection) {
    selection.removeAllRanges();
    selection.addRange(previous);
  }
  return copied;
}

/** 表头里的一格：colspan / rowspan 就是 HTML 的合并单元格（多层表头，如“未标准化系数”下分 B、标准错误）。 */
export type HeaderCell = { text: string; colspan?: number; rowspan?: number };

/** 要复制的表。header 有就按它出多层表头（columns 仍是最底下一层的列名，给制表符文本用）；
 *  rows 里的 null 表示“和上一行同一格”（行标签纵向合并，SPSS 表常见）；stub 是左边几列行标签（左对齐），缺省 1。 */
export type CopyTable = {
  title?: string;
  columns: (string | number | null)[];
  rows: (string | number | null)[][];
  note?: string;
  header?: HeaderCell[][] | null;
  footnotes?: string[];
  stub?: number;
};

const cellText = (value: string | number | null | undefined) => (value === null || value === undefined ? "" : String(value));
const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** 每个非空格子向下合并几行：下面紧跟着的 null 都并进来。null 本身返回 0（不出格子）。 */
export function rowSpans(rows: (string | number | null)[][]): number[][] {
  return rows.map((row, r) =>
    row.map((cell, c) => {
      if (cell === null) return 0;
      let span = 1;
      while (r + span < rows.length && rows[r + span][c] === null) span += 1;
      return span;
    }),
  );
}

/** 表头的每一层：没给 header 时就是一层 columns。 */
export function headerRows(table: Pick<CopyTable, "columns" | "header">): HeaderCell[][] {
  if (table.header && table.header.length) return table.header;
  return [table.columns.map((c) => ({ text: cellText(c) }))];
}

/** 表格 → 带格式的 HTML（三线表：顶线、栏目线、底线；宋体 + Times New Roman 五号、居中、黑字）。
 *  多层表头用 colspan / rowspan 合并，跨列的分组格下面加一条细线；行标签纵向合并用 rowspan。
 *  样式全部写在行内——Word / WPS 粘贴时只认行内样式；颜色写死黑字白底，页面是深色主题时贴出去也不会是白字。 */
export function tableToHtml(table: CopyTable): string {
  const font = "font-family:'宋体',SimSun,'Times New Roman',serif;font-size:10.5pt;color:#000000;";
  const cell = `${font}padding:3pt 8pt;text-align:center;vertical-align:middle;border:none;background:#ffffff;white-space:nowrap;`;
  const heads = headerRows(table);
  const depth = heads.length;
  const head = heads
    .map((cells, level) => {
      const html = cells
        .map((c) => {
          const colspan = c.colspan ?? 1;
          const rowspan = c.rowspan ?? 1;
          const top = level === 0 ? "border-top:1.5pt solid #000000;" : "";
          const bottom = level + rowspan >= depth ? "border-bottom:0.75pt solid #000000;" : colspan > 1 ? "border-bottom:0.5pt solid #000000;" : "";
          const span = `${colspan > 1 ? ` colspan="${colspan}"` : ""}${rowspan > 1 ? ` rowspan="${rowspan}"` : ""}`;
          return `<th${span} style="${cell}font-weight:bold;${top}${bottom}">${escapeHtml(cellText(c.text))}</th>`;
        })
        .join("");
      return `<tr>${html}</tr>`;
    })
    .join("");
  const spans = rowSpans(table.rows);
  const stub = Math.max(1, table.stub ?? 1);
  const body = table.rows
    .map((row, index) => {
      const html = row
        .map((c, i) => {
          const span = spans[index][i];
          if (span === 0) return "";
          const last = index + span >= table.rows.length ? "border-bottom:1.5pt solid #000000;" : "";
          const rs = span > 1 ? ` rowspan="${span}"` : "";
          return `<td${rs} style="${cell}${last}${i < stub ? "text-align:left;" : ""}${span > 1 ? "vertical-align:top;" : ""}">${escapeHtml(cellText(c))}</td>`;
        })
        .join("");
      return `<tr>${html}</tr>`;
    })
    .join("");
  const caption = table.title ? `<p style="${font}text-align:center;font-weight:bold;margin:6pt 0 3pt 0;">${escapeHtml(table.title)}</p>` : "";
  const notes = table.footnotes && table.footnotes.length ? table.footnotes : table.note ? [table.note] : [];
  const note = notes.map((n) => `<p style="${font}font-size:9pt;text-align:left;margin:2pt 0;">${escapeHtml(n)}</p>`).join("");
  return `${caption}<table style="border-collapse:collapse;border:none;margin:0 auto;${font}" cellspacing="0" cellpadding="0"><thead>${head}</thead><tbody>${body}</tbody></table>${note}`;
}

/** 制表符文本：多层表头逐层展开成几行（合并格的字只写在第一格），行标签的 null 写空。 */
export function tableToTsv(table: CopyTable): string {
  const heads = headerRows(table);
  const width = table.columns.length;
  const grid: string[][] = heads.map(() => Array.from({ length: width }, () => ""));
  const taken: boolean[][] = heads.map(() => Array.from({ length: width }, () => false));
  heads.forEach((cells, r) => {
    let col = 0;
    for (const c of cells) {
      while (col < width && taken[r][col]) col += 1;
      const colspan = c.colspan ?? 1;
      const rowspan = c.rowspan ?? 1;
      if (col < width) grid[r][col] = cellText(c.text);
      for (let rr = r; rr < Math.min(heads.length, r + rowspan); rr += 1)
        for (let cc = col; cc < Math.min(width, col + colspan); cc += 1) taken[rr][cc] = true;
      col += colspan;
    }
  });
  const notes = table.footnotes && table.footnotes.length ? table.footnotes : [];
  return [...grid, ...table.rows.map((row) => row.map(cellText)), ...notes.map((n) => [n])].map((row) => row.join("\t")).join("\n");
}

/** 复制一张表：剪贴板里同时放带格式的 HTML（贴进 Word / WPS 是排好的三线表）和制表符文本（贴进 Excel、记事本）。
 *  2026-11-11 用户：“复制表格到 wps 一点格式也没有”——以前只放了制表符文本。
 *  https 站用 ClipboardItem；http 站没有 navigator.clipboard，把这张表放进一个看不见的可编辑块、选中、execCommand("copy")
 *  （浏览器复制选区时自带 HTML）。都不行返回 false。 */
export async function copyTable(table: CopyTable): Promise<boolean> {
  const html = tableToHtml(table);
  const text = tableToTsv(table);
  try {
    if (window.isSecureContext && navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
      await navigator.clipboard.write([
        new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) }),
      ]);
      return true;
    }
  } catch {
    // 被拒或浏览器不支持就落到下面的老办法
  }
  const holder = document.createElement("div");
  holder.contentEditable = "true";
  holder.innerHTML = html;
  holder.style.position = "fixed";
  holder.style.top = "0";
  holder.style.left = "-9999px";
  holder.style.background = "#ffffff";
  holder.style.color = "#000000";
  document.body.appendChild(holder);
  const selection = document.getSelection();
  const previous = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  let copied = false;
  try {
    const range = document.createRange();
    range.selectNodeContents(holder);
    selection?.removeAllRanges();
    selection?.addRange(range);
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  holder.remove();
  if (selection) {
    selection.removeAllRanges();
    if (previous) selection.addRange(previous);
  }
  return copied || copyText(text);
}
