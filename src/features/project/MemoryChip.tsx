import { useState } from "react";

import type { Project } from "@/types";
import { Sheet } from "@/components/ui/sheet";

/** 论文单元页头部「这篇论文的设定」胶囊与抽屉。 */

function describeMemory(item: NonNullable<Project["memory"]>["items"][number]) {
  return typeof (item as { chars?: number }).chars === "number"
    ? item.value
      ? `已记录 · 约 ${((item as { chars?: number }).chars ?? 0).toLocaleString()} 字`
      : "已撤销"
    : typeof item.value === "string" || typeof item.value === "number"
      ? String(item.value)
      : "已记录";
}

/** 已定下来的信息：头部一枚胶囊"已定下来 6 项"，点开侧边抽屉看全部（一条不少）。 */
export function MemoryChip({ project }: { project: Project }) {
  const items = project.memory?.items ?? [];
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="relative inline-flex h-6 items-center gap-1 rounded-full bg-muted px-2.5 text-caption text-muted-foreground transition-colors after:absolute after:-inset-y-2.5 after:inset-x-0 after:content-[''] hover:bg-accent hover:text-foreground"
      >
        {`这篇论文的设定 · ${items.length} 项`}
        <span aria-hidden>›</span>
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="这篇论文的设定" description="这篇论文里的每一样（任务书、开题、文献综述、初稿、答辩稿……）用的都是这一套">
        <dl className="divide-y divide-border/60">
          {items.map((item) => (
            <div key={item.slot} className="py-3 first:pt-0">
              <dt className="flex items-center gap-2 text-body-sm text-muted-foreground">
                {item.label}
                {item.revision > 1 && <span className="text-caption">{`第 ${item.revision} 版`}</span>}
              </dt>
              <dd className="mt-0.5 break-words text-body-lg leading-6">{describeMemory(item)}</dd>
            </div>
          ))}
        </dl>
      </Sheet>
    </>
  );
}
