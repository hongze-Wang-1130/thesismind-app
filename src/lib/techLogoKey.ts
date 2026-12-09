/** 技术 / 软件名字的比对键（lib/techLogos.ts 认名字、scripts/build-tech-logos.ts 生成映射表共用这一份）。 */

/** 抹掉大小写、空格、横线、点、斜杠、全角符号再比；问号、替换符（乱码留下的 ? ？ �）也抹掉——线上出现过“MySQL??”这种 */
export function techKey(name: string): string {
  return String(name ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\-_.·/、,，'’"`?？�]+/g, "");
}

/** 名字的哈希（53 位，base36）：门户禁用词表里的那几个名字，映射表里只存它 */
export function techHash(key: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < key.length; index += 1) {
    const code = key.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
