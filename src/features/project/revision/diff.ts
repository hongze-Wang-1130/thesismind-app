/** 新旧两段文字的差异（给对照视图标删改）。
 *
 *  先去掉相同的开头和结尾；中间短就逐字比，长就先按分句比、再在改过的那几句里逐字比——
 *  整段改写两千字时逐字 LCS 要算几百万格，分句后只剩几十乘几十。 */

export type DiffPart = { type: "same" | "del" | "ins"; text: string };

const CHAR_LIMIT = 260_000; // 逐字比较的格子上限（两边长度之积）

function push(parts: DiffPart[], type: DiffPart["type"], text: string) {
  if (!text) return;
  const last = parts[parts.length - 1];
  if (last && last.type === type) last.text += text;
  else parts.push({ type, text });
}

/** 通用 LCS：返回 [类型, a 下标, b 下标] 序列 */
function lcs<T>(a: T[], b: T[]): ["same" | "del" | "ins", number, number][] {
  const n = a.length;
  const m = b.length;
  const width = m + 1;
  const table = new Uint16Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i * width + j] = a[i] === b[j]
        ? table[(i + 1) * width + j + 1] + 1
        : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }
  const out: ["same" | "del" | "ins", number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push(["same", i, j]);
      i += 1;
      j += 1;
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      out.push(["del", i, j]);
      i += 1;
    } else {
      out.push(["ins", i, j]);
      j += 1;
    }
  }
  while (i < n) out.push(["del", i++, j]);
  while (j < m) out.push(["ins", i, j++]);
  return out;
}

function diffCharsRaw(a: string, b: string, parts: DiffPart[]) {
  const ac = Array.from(a);
  const bc = Array.from(b);
  if (!ac.length || !bc.length || ac.length * bc.length > CHAR_LIMIT) {
    push(parts, "del", a);
    push(parts, "ins", b);
    return;
  }
  for (const [type, i, j] of lcs(ac, bc)) push(parts, type, type === "ins" ? bc[j] : ac[i]);
}

function clauses(text: string): string[] {
  return text.match(/[^，。；：！？、,.;:!?\n]+[，。；：！？、,.;:!?\n]*|[，。；：！？、,.;:!?\n]+/g) ?? [text];
}

export function diffText(before: string, after: string): DiffPart[] {
  const a = before || "";
  const b = after || "";
  if (a === b) return a ? [{ type: "same", text: a }] : [];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  const parts: DiffPart[] = [];
  push(parts, "same", a.slice(0, start));
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  if (Array.from(midA).length * Array.from(midB).length <= CHAR_LIMIT) {
    diffCharsRaw(midA, midB, parts);
  } else {
    const ta = clauses(midA);
    const tb = clauses(midB);
    let delBuf = "";
    let insBuf = "";
    const flush = () => {
      if (delBuf || insBuf) diffCharsRaw(delBuf, insBuf, parts);
      delBuf = "";
      insBuf = "";
    };
    if (ta.length * tb.length > CHAR_LIMIT) {
      push(parts, "del", midA);
      push(parts, "ins", midB);
    } else {
      for (const [type, i, j] of lcs(ta, tb)) {
        if (type === "same") {
          flush();
          push(parts, "same", ta[i]);
        } else if (type === "del") delBuf += ta[i];
        else insBuf += tb[j];
      }
      flush();
    }
  }
  push(parts, "same", a.slice(endA));
  return parts;
}
