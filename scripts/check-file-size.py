#!/usr/bin/env python3
"""护栏：不让 src 下再多出超过 1000 行的文件。

    python webapp/scripts/check-file-size.py            # 检查；有新增的超线文件就退出码 1
    python webapp/scripts/check-file-size.py --update   # 把当前超线文件写回基线（拆完文件、或确实要放行时用）

只拦“新增”：基线（scripts/file-size-baseline.json）里已有的存量文件不管它涨不涨，只在输出里列出来。
基线里的文件降到线内或被删掉时，提示跑一次 --update 把它从基线里拿掉（以后再涨回来就会被拦）。
只看 .ts / .tsx / .css；行数按“文件有多少行”数。只用标准库。
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

LIMIT = 1000
SUFFIXES = (".ts", ".tsx", ".css")
WEBAPP = Path(__file__).resolve().parent.parent
SRC = WEBAPP / "src"
BASELINE = Path(__file__).resolve().parent / "file-size-baseline.json"


def count_lines(path: Path) -> int:
    with path.open(encoding="utf-8", newline="") as handle:
        return sum(1 for _ in handle)


def oversized() -> dict[str, int]:
    found: dict[str, int] = {}
    for path in SRC.rglob("*"):
        if path.is_file() and path.suffix in SUFFIXES:
            lines = count_lines(path)
            if lines > LIMIT:
                found[path.relative_to(SRC).as_posix()] = lines
    return dict(sorted(found.items()))


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    current = oversized()
    if "--update" in sys.argv[1:]:
        BASELINE.write_text(
            json.dumps({"limit": LIMIT, "files": current}, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
            newline="\n",
        )
        print(f"基线已更新：{len(current)} 个超过 {LIMIT} 行的文件，合计 {sum(current.values())} 行")
        return 0
    if not BASELINE.exists():
        print(f"没有基线文件 {BASELINE.name}，先跑一次 --update")
        return 1
    baseline: dict[str, int] = json.loads(BASELINE.read_text(encoding="utf-8"))["files"]
    added = {name: lines for name, lines in current.items() if name not in baseline}
    gone = [name for name in baseline if name not in current]
    print(f"src 下超过 {LIMIT} 行的文件：现在 {len(current)} 个（基线 {len(baseline)} 个）")
    for name, lines in sorted(current.items(), key=lambda item: -item[1]):
        if name in added:
            mark = "  ← 新增"
        else:
            delta = lines - baseline[name]
            mark = f"  （比基线 {delta:+d}）" if delta else ""
        print(f"  {lines:6d}  {name}{mark}")
    if gone:
        print("已经降到线内或不存在了（跑 --update 从基线里拿掉）：")
        for name in gone:
            print(f"  {name}")
    if added:
        print(f"\n✗ 新增了 {len(added)} 个超过 {LIMIT} 行的文件。请拆开；确实要放行就跑 --update 并在提交说明里写原因。")
        return 1
    print("\n✓ 没有新增的超线文件")
    return 0


if __name__ == "__main__":
    sys.exit(main())
