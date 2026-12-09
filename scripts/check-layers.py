#!/usr/bin/env python3
"""护栏：分层引用检查（先只报数，不拦）。

    python webapp/scripts/check-layers.py            # 报越层引用的条数与明细，退出码恒为 0
    python webapp/scripts/check-layers.py --dead     # 另外列出两个入口都走不到的文件
    python webapp/scripts/check-layers.py --strict   # 有越层引用就退出码 1（等存量清完再在流程里开）

规则：lib ← components/ui ← components ← features ← pages；admin 可以用 lib / components / features，不许用 pages；
门户侧（pages / features / components / lib）不许用 admin。
引用图：扫 src 下 .ts / .tsx 的 import、from、import()，认 @/ 与相对路径；@site/ 走构建别名、不计。
入口是 main.tsx 与 admin.tsx。只用标准库。
"""
from __future__ import annotations

import os
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"
IMPORT = re.compile(r"""(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']""")
EXTENSIONS = ("", ".ts", ".tsx", ".css", "/index.ts", "/index.tsx", ".json")
ORDER = {"lib": 0, "sites": 0, "ui": 1, "components": 2, "features": 3, "pages": 4, "admin": 4, "root": 5}
ENTRIES = ("main.tsx", "admin.tsx")


def layer(rel: str) -> str:
    if rel.startswith("components/ui/"):
        return "ui"
    for name in ("admin", "pages", "features", "components", "lib", "sites"):
        if rel.startswith(name + "/"):
            return name
    return "root"


def resolve(source: Path, spec: str) -> str | None:
    if spec.startswith("@site/"):
        return None
    if spec.startswith("@/"):
        base = str(SRC / spec[2:])
    elif spec.startswith("."):
        base = os.path.normpath(os.path.join(source.parent, spec))
    else:
        return None
    for extension in EXTENSIONS:
        if os.path.isfile(base + extension):
            return Path(base + extension).relative_to(SRC).as_posix()
    return None


def build_graph() -> dict[str, set[str]]:
    graph: dict[str, set[str]] = {}
    for path in SRC.rglob("*"):
        if not (path.is_file() and path.suffix in (".ts", ".tsx")):
            continue
        rel = path.relative_to(SRC).as_posix()
        graph[rel] = set()
        for match in IMPORT.finditer(path.read_text(encoding="utf-8")):
            target = resolve(path, match.group(1))
            if target and target != rel:
                graph[rel].add(target)
    return graph


def is_violation(source: str, target: str) -> bool:
    a, b = layer(source), layer(target)
    if a == "root" or b == "root" or target.endswith((".css", ".json")):
        return False  # 根目录的 types.ts / brand.tsx 是全局共用的，不算越层
    if a == "admin":
        return b == "pages"
    if b == "admin":
        return True
    return ORDER[b] > ORDER[a]


def reachable(graph: dict[str, set[str]], entry: str) -> set[str]:
    seen: set[str] = set()
    stack = [entry]
    while stack:
        current = stack.pop()
        if current in seen:
            continue
        seen.add(current)
        stack.extend(graph.get(current, ()))
    return seen


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    graph = build_graph()
    bad: dict[tuple[str, str], list[tuple[str, str]]] = defaultdict(list)
    for source, targets in graph.items():
        for target in targets:
            if is_violation(source, target):
                bad[(layer(source), layer(target))].append((source, target))
    total = sum(len(pairs) for pairs in bad.values())
    print(f"越层引用：{total} 条（{len(graph)} 个源码文件）")
    for (a, b), pairs in sorted(bad.items(), key=lambda item: -len(item[1])):
        print(f"\n-- {a} → {b}：{len(pairs)} 条")
        for target, count in Counter(target for _, target in pairs).most_common():
            sources = sorted(source for source, t in pairs if t == target)
            print(f"   {count:3d} × 被引 {target}")
            for source in sources:
                print(f"         ← {source}")
    if "--dead" in sys.argv[1:]:
        alive: set[str] = set()
        for entry in ENTRIES:
            alive |= reachable(graph, entry)
        dead = sorted(rel for rel in graph if rel not in alive and not rel.endswith(".d.ts"))
        print(f"\n两个入口都走不到的文件：{len(dead)} 个（sites/*/ 走 @site 别名，不是死文件；删之前全仓 grep 文件名）")
        for rel in dead:
            print(f"   {rel}")
    if "--strict" in sys.argv[1:] and total:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
