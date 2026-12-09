import { ChevronRight, File, Folder, FolderOpen } from "lucide-react";
import { useMemo, useState } from "react";

import { cn } from "@/lib/utils";

type Row = { path: string; size: string; format: string; version: string };
type Node = { name: string; path: string; children: Node[]; file?: Row };

function build(rows: Row[]): Node {
  const root: Node = { name: "", path: "", children: [] };
  for (const row of rows) {
    const parts = row.path.split("/").filter(Boolean);
    let cursor = root;
    parts.forEach((part, index) => {
      const last = index === parts.length - 1;
      const path = parts.slice(0, index + 1).join("/");
      let child = cursor.children.find((item) => item.name === part && Boolean(item.file) === last);
      if (!child) {
        child = { name: part, path, children: [], ...(last ? { file: row } : {}) };
        cursor.children.push(child);
      }
      cursor = child;
    });
  }
  const sort = (node: Node) => {
    node.children.sort((a, b) => Number(Boolean(a.file)) - Number(Boolean(b.file)) || a.name.localeCompare(b.name, "zh-CN"));
    node.children.forEach(sort);
  };
  sort(root);
  return root;
}

function countFiles(node: Node): number {
  return node.file ? 1 : node.children.reduce((sum, child) => sum + countFiles(child), 0);
}

function Branch({ node, depth, openByDefault }: { node: Node; depth: number; openByDefault: boolean }) {
  const [open, setOpen] = useState(openByDefault);
  if (node.file) {
    const meta = [node.file.format, node.file.size, node.file.version].filter(Boolean);
    return (
      <li className="flex items-center gap-2 py-1.5 pr-1" style={{ paddingLeft: depth * 18 + 22 }}>
        <File className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.6} aria-hidden />
        <span className="min-w-0 flex-1 truncate text-body-sm">{node.name}</span>
        {meta.length > 0 && <span className="shrink-0 text-caption text-muted-foreground" data-no-convert>{meta.join(" · ")}</span>}
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 rounded-lg py-1.5 pr-1 text-left transition-colors hover:bg-foreground/[0.035]"
        style={{ paddingLeft: depth * 18 + 2 }}
      >
        <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-90")} aria-hidden />
        {open ? <FolderOpen className="size-3.5 shrink-0" strokeWidth={1.6} aria-hidden /> : <Folder className="size-3.5 shrink-0" strokeWidth={1.6} aria-hidden />}
        <span className="min-w-0 flex-1 truncate text-body-sm font-medium">{node.name}</span>
        <span className="shrink-0 text-caption text-muted-foreground" data-no-convert>{`${countFiles(node)} 个文件`}</span>
      </button>
      <div className={cn("grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <ul className="min-h-0 overflow-hidden">
          {node.children.map((child) => (
            <Branch key={child.path} node={child} depth={depth + 1} openByDefault={false} />
          ))}
        </ul>
      </div>
    </li>
  );
}

/** 文件目录树（购买前给看的清单：名字、格式、大小、软件版本）。路径里的“/”就是文件夹；第一层的文件夹默认展开。 */
export function FileTree({ rows }: { rows: Row[] }) {
  const root = useMemo(() => build(rows), [rows]);
  const total = rows.length;
  return (
    <div className="space-y-2">
      <p className="text-caption text-muted-foreground" data-no-convert>{`共 ${total} 个文件`}</p>
      <ul className="rounded-2xl border border-border/70 px-2 py-1.5">
        {root.children.map((child) => (
          <Branch key={child.path} node={child} depth={0} openByDefault />
        ))}
      </ul>
    </div>
  );
}
