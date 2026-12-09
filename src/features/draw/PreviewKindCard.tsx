import { CheckDot, choiceClass } from "@/components/ui/choice";
import { Skeleton } from "@/components/ui/skeleton";
import { useTokenImage } from "@/features/diagrams/diagramApi";

/** 选图型的一格：示例图 + 名字（设计类图版、工程与仿真图共用；2026-10-20 以前两页各抄一份，选中是正文色描边）。
 *  选中态是全站那一套（components/ui/choice.tsx）：浅灰着色 + 右上角小圆勾。 */
export function PreviewKindCard({
  previewPath,
  version = "",
  label,
  summary,
  active,
  onPick,
}: {
  /** 示例图的接口地址（带令牌取图） */
  previewPath: string;
  /** 示例图的内容指纹（目录给的 preview_v）：带上浏览器就长期缓存 */
  version?: string;
  label: string;
  summary?: string;
  active: boolean;
  onPick: () => void;
}) {
  const url = useTokenImage(previewPath, true, version);
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={active}
      title={summary}
      className={choiceClass({ active, className: "press group min-w-0 rounded-xl p-1.5" })}
    >
      <CheckDot on={active} corner />
      <span className="block aspect-[4/3] overflow-hidden rounded-lg bg-white ring-1 ring-black/[0.04]">
        {url ? <img src={url} alt="" className="h-full w-full object-contain" loading="lazy" /> : <Skeleton className="h-full w-full rounded-none" />}
      </span>
      <span className={active ? "mt-1.5 line-clamp-2 px-0.5 text-caption font-medium leading-[1.35] text-foreground sm:text-body-sm" : "mt-1.5 line-clamp-2 px-0.5 text-caption leading-[1.35] text-foreground/85 sm:text-body-sm"}>
        {label}
      </span>
    </button>
  );
}
