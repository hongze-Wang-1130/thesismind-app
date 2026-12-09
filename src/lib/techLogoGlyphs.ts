/** 技术 logo 的图形（src/assets/tech-logos/，scripts/build-tech-logos.ts 生成）：每个 logo 一个文件，要画哪个才下载哪个。
 *
 *  - SVG：按文本懒加载（每个文件单独一小块），components/TechLogo.tsx 直接内联画，id 换成每处独一份；
 *  - PNG（官网只有位图的、细节特别多的）：只拿地址（no-inline：不转成 base64 塞进脚本里，门户产物要过禁用词扫描），
 *    有深色版的另有 <file>.dark.png。
 *  只给 components/TechLogo.tsx 用（import.meta.glob 是构建工具的写法，scripts/ 下用 node 跑的脚本别 import 这里）。 */

export type TechGlyph = { svg: string } | { png: string; darkPng?: string };

const SVGS = import.meta.glob<string>("../assets/tech-logos/*.svg", { query: "?raw", import: "default" });
const PNGS = import.meta.glob<string>("../assets/tech-logos/*.png", { query: "?url&no-inline", import: "default", eager: true });

const glyphs = new Map<string, TechGlyph>();
const pending = new Map<string, Promise<TechGlyph | null>>();

/** 已经下载过的直接给（画的时候不闪占位块） */
export function cachedGlyph(file: string): TechGlyph | undefined {
  return glyphs.get(file);
}

export function loadGlyph(file: string): Promise<TechGlyph | null> {
  const hit = glyphs.get(file);
  if (hit) return Promise.resolve(hit);
  let task = pending.get(file);
  if (!task) {
    const png = PNGS[`../assets/tech-logos/${file}.png`];
    const svg = SVGS[`../assets/tech-logos/${file}.svg`];
    task = (png
      ? Promise.resolve<TechGlyph>({ png, darkPng: PNGS[`../assets/tech-logos/${file}.dark.png`] })
      : svg
        ? svg().then((text): TechGlyph => ({ svg: text }))
        : Promise.resolve(null))
      .then((glyph) => {
        if (glyph) glyphs.set(file, glyph);
        return glyph;
      })
      .catch(() => null)
      .finally(() => pending.delete(file));
    pending.set(file, task);
  }
  return task;
}
