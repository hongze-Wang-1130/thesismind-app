#!/usr/bin/env python3
"""护栏：列出后端测试按路径 / 文件名点名的前端文件。挪文件、拆文件、删文件之前先跑。

    python webapp/scripts/check-frontend-coupling.py                       # 全部：哪个前端文件被哪些测试点名
    python webapp/scripts/check-frontend-coupling.py src/pages/ToolsPage.tsx diagramApi.ts
                                                                           # 只看这几个文件（给路径或文件名都行）
    python webapp/scripts/check-frontend-coupling.py --strict <文件...>     # 给的文件里有被点名的就退出码 1

怎么认：backend/test_*.py 里提到 webapp 的测试文件，从中抠出形如 xxx.ts / .tsx / .css / .html / .json 的字样，
带目录的按路径尾巴对、只有文件名的按文件名对到 webapp 下真实存在的文件上（对不上的丢掉——多半是测试自己造的临时文件）。
测试常用 Path 一段段拼（WEBAPP / "src" / "pages" / "x.ts"），所以只有文件名的也算；同名文件有多份时都列出来并标“同名”。
另外单列“整目录扫描”的测试（rglob / glob / os.walk）：它们不点名文件，但任何文件的内容都可能被它们断言到。
只是静态查字样，报出来的要人再看一眼测试断言的是什么字符串；没报出来不等于一定没人读。只用标准库。
"""
from __future__ import annotations

import re
import sys
from collections import defaultdict
from pathlib import Path

WEBAPP = Path(__file__).resolve().parent.parent
REPO = WEBAPP.parent
BACKEND = REPO / "backend"
SKIP_DIRS = {"node_modules", "dist", "dist-portal", "dist-admin", "dist-shell", "test-results", "playwright-report", "public"}
TOKEN = re.compile(r"[A-Za-z0-9_@.\-/]*[A-Za-z0-9_\-]\.(?:tsx|ts|css|html|json)\b")
WALKS = re.compile(r"\brglob\(|\.glob\(|os\.walk\(")


def frontend_files() -> list[str]:
    files: list[str] = []
    stack = [WEBAPP]
    while stack:
        folder = stack.pop()
        for entry in folder.iterdir():
            if entry.is_dir():
                if entry.name not in SKIP_DIRS and not entry.name.startswith("."):
                    stack.append(entry)
            elif entry.is_file():
                files.append(entry.relative_to(WEBAPP).as_posix())
    return sorted(files)


def scan() -> tuple[dict[str, dict[str, list[int]]], dict[str, bool], list[str]]:
    """返回（前端文件 → {测试文件: [行号]}，前端文件 → 是否只按文件名对上且同名多份，整目录扫描的测试）"""
    files = frontend_files()
    by_name: dict[str, list[str]] = defaultdict(list)
    for rel in files:
        by_name[rel.rsplit("/", 1)[-1]].append(rel)
    hits: dict[str, dict[str, list[int]]] = defaultdict(lambda: defaultdict(list))
    ambiguous: dict[str, bool] = {}
    walkers: list[str] = []
    for test in sorted(BACKEND.glob("test_*.py")):
        text = test.read_text(encoding="utf-8", errors="replace")
        if "webapp" not in text:
            continue
        if WALKS.search(text):
            walkers.append(test.name)
        for number, line in enumerate(text.split("\n"), 1):
            for match in TOKEN.finditer(line):
                token = match.group(0).lstrip("./")
                name = token.rsplit("/", 1)[-1]
                candidates = by_name.get(name, [])
                if "/" in token:
                    tail = token.split("webapp/", 1)[-1]
                    exact = [rel for rel in candidates if rel == tail or rel.endswith("/" + tail)]
                    matched = exact
                else:
                    matched = candidates
                    for rel in matched:
                        if len(matched) > 1:
                            ambiguous.setdefault(rel, True)
                for rel in matched:
                    if "/" in token or len(matched) == 1:
                        ambiguous[rel] = False
                    hits[rel][test.name].append(number)
    return hits, ambiguous, walkers


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    args = [arg for arg in sys.argv[1:] if not arg.startswith("--")]
    strict = "--strict" in sys.argv[1:]
    if not BACKEND.is_dir():
        print(f"找不到 {BACKEND}")
        return 1
    hits, ambiguous, walkers = scan()
    wanted = [arg.replace("\\", "/").split("webapp/", 1)[-1].lstrip("./") for arg in args]

    def selected(rel: str) -> bool:
        if not wanted:
            return True
        return any(rel == item or rel.endswith("/" + item) or rel.rsplit("/", 1)[-1] == item for item in wanted)

    shown = [rel for rel in sorted(hits) if selected(rel)]
    tests = {test for rel in shown for test in hits[rel]}
    print(f"被后端测试点名的前端文件：{len(shown)} 个，涉及 {len(tests)} 个测试文件")
    for rel in shown:
        note = "  （同名多份，只按文件名对上，看测试实际读哪份）" if ambiguous.get(rel) else ""
        print(f"\n  {rel}{note}")
        for test, numbers in sorted(hits[rel].items()):
            lines = ", ".join(str(number) for number in numbers[:8]) + (" …" if len(numbers) > 8 else "")
            print(f"      backend/{test}: 第 {lines} 行")
    print(f"\n整目录扫描的测试（{len(walkers)} 个，不点名文件但会读一批文件的内容）：")
    for test in walkers:
        print(f"  backend/{test}")
    if wanted and not shown:
        print("\n✓ 给的文件没有被测试点名（整目录扫描的测试仍可能读到，改完照跑那批测试）")
    if strict and wanted and shown:
        print("\n✗ 给的文件里有被后端测试点名的：同一个提交里改测试读的路径 / 断言的字符串")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
