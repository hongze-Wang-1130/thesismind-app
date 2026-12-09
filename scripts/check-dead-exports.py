#!/usr/bin/env python3
"""护栏：无引用导出检查（先只报，不拦）。

    python webapp/scripts/check-dead-exports.py              # 列出全仓没有任何引用的导出，退出码恒为 0
    python webapp/scripts/check-dead-exports.py --internal   # 另外列出“导出了但只在本文件里用”的（去掉 export 即可）
    python webapp/scripts/check-dead-exports.py --strict     # 有无引用导出就退出码 1（等存量清完再在流程里开）

怎么判：src 下每个 `export function / const / let / class / type / interface / enum 名字`，
数这个名字作为标识符在 webapp 其它源码（src、e2e、scripts、根目录的 *.ts）里出现几次；别处 0 次、本文件只出现声明那 1 次
→ 无引用；别处 0 次、本文件多次 → 只在本文件用。
按“标识符字样”数，注释和字符串里出现也算一次引用——宁可漏报，不误报。
它看不到的：后端测试按字符串读前端源码（先跑 check-frontend-coupling.py）、按字符串拼出来的名字。删之前全仓 grep。
只用标准库。
"""
from __future__ import annotations

import re
import sys
from collections import Counter
from pathlib import Path

WEBAPP = Path(__file__).resolve().parent.parent
WORD = re.compile(r"[A-Za-z_$][\w$]*")
EXPORT = re.compile(
    r"^export (?:default )?(?:async )?(function\*?|const|let|class|type|interface|enum) ([A-Za-z_$][\w$]*)",
    re.M,
)


def load_sources() -> dict[str, str]:
    sources: dict[str, str] = {}
    for base in ("src", "e2e", "scripts"):
        folder = WEBAPP / base
        if not folder.is_dir():
            continue
        for path in folder.rglob("*"):
            if path.is_file() and path.suffix in (".ts", ".tsx"):
                sources[path.relative_to(WEBAPP).as_posix()] = path.read_text(encoding="utf-8")
    for path in WEBAPP.glob("*.ts"):
        sources[path.name] = path.read_text(encoding="utf-8")
    return sources


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    sources = load_sources()
    own = {name: Counter(WORD.findall(text)) for name, text in sources.items()}
    everywhere: Counter[str] = Counter()
    for counter in own.values():
        everywhere.update(counter)
    dead: list[tuple[str, int, str, str]] = []
    internal: list[tuple[str, int, str, str]] = []
    exports = 0
    for name, text in sources.items():
        if not name.startswith("src/"):
            continue
        for match in EXPORT.finditer(text):
            exports += 1
            kind, symbol = match.group(1), match.group(2)
            line = text.count("\n", 0, match.start()) + 1
            if everywhere[symbol] - own[name][symbol] > 0:
                continue
            (dead if own[name][symbol] <= 1 else internal).append((name, line, kind, symbol))
    print(f"src 下的导出：{exports} 个；无任何引用：{len(dead)} 个；只在本文件用：{len(internal)} 个")
    if dead:
        print("\n无任何引用的导出：")
        for name, line, kind, symbol in sorted(dead):
            print(f"  {name}:{line}  {kind} {symbol}")
    if "--internal" in sys.argv[1:] and internal:
        print("\n导出了但只在本文件里用（去掉 export 即可）：")
        for name, line, kind, symbol in sorted(internal):
            print(f"  {name}:{line}  {kind} {symbol}")
    if "--strict" in sys.argv[1:] and dead:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
