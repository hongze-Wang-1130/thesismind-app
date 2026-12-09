#!/usr/bin/env python3
"""护栏：字号、圆角、阴影只用档位，不再散写任意值（2026-12 系统整理第②期“收拢”）。

    python webapp/scripts/check-design-tokens.py           # 检查；有新增的散写就退出码 1
    python webapp/scripts/check-design-tokens.py --list    # 另外列出所有还在的散写（含放行的）

档位定义在 src/index.css 的 @theme（字号 --text-*、圆角 --radius-*、阴影 --shadow-*），对照表写在那一段的注释里；
cn() 认得这些名字是在 src/lib/utils.ts 里登记的（不登记的话 tailwind-merge 会把 text-body-sm 当成文字颜色，和 text-muted-foreground 互相吃掉）。

拦的是 .ts / .tsx 里的：
  - 字号任意值      text-[13px]、text-[1.75rem]      → 换成 text-caption / text-body-sm / text-body-lg …（em 是相对字号，比如行内代码 0.9em，不拦）
  - 圆角任意值      rounded-[22px]、rounded-t-[4px]  → 换成 rounded-xs / lg / xl / panel …
  - 阴影任意值      shadow-[0_8px_24px_…]            → 换成 shadow-xs / sm / card / float / hero，或 index.css 的 .surface-shadow / .card-lift
放行：
  - FUNCTIONAL 里的功能性阴影（不是投影，是描边、吸附边、聚光遮罩、品牌按钮规范）；
  - BASELINE 里的文件：正在别的分支上改的文件，合并后再换；只许减少、不许增加。
只用标准库。
"""
from __future__ import annotations

import re
import sys
from collections import Counter
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"

PATTERNS = {
    "字号": re.compile(r"(?<![\w-])(?:[\w-]+:)*text-\[[0-9.]+(?:px|rem)\]"),
    "圆角": re.compile(r"(?<![\w-])(?:[\w-]+:)*rounded(?:-[trblse]{1,2})?-\[[^\]]+\]"),
    "阴影": re.compile(r"shadow-\[[^\]\s\"'`]+\]"),
}

# 功能性阴影：不是“投影高度”，换成档位反而不对
FUNCTIONAL = {
    "shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.12)]",  # 表格吸右列的分隔影
    "shadow-[8px_0_8px_-8px_rgba(0,0,0,0.12)]",  # 表格吸左列的分隔影（手机）
    "shadow-[inset_3px_0_0_0_var(--destructive)]",  # 卡住的任务行左边一道红
    "shadow-[inset_0_0_0_1px_var(--border)]",  # 不占位的描边
    "shadow-[inset_0_0_0_1px_var(--ring)]",
    "shadow-[0_0_0_9999px_rgba(0,0,0,0.10)]",  # Word 预览里框选区域外的聚光遮罩
    "shadow-[0_0_0_4px_oklch(0_0_0/0.04)]",  # 刚买的成品高亮一圈光晕
    "shadow-[0_0_0_4px_oklch(1_0_0/0.06)]",
    "shadow-[0_1px_2px_0_rgba(60,64,67,0.3),0_1px_3px_1px_rgba(60,64,67,0.15)]",  # Google 登录按钮的官方悬停影
    "shadow-[0_1px_3px_rgba(0,0,0,0.28),0_0_0_0.5px_rgba(0,0,0,0.1)]",  # 滑块圆钮（仿系统控件）
}

# 别的分支正在改的文件：先不动，合并后再换。数字是现存散写条数，只许减少
BASELINE = {
    "features/project/UnitChat.tsx": 17,
    "features/project/UnitChatThoughts.tsx": 7,
    "pages/ProjectChatPage.tsx": 3,
    "admin/AdminSettingsPage.tsx": 3,
    "admin/AdminCapstoneSettingsPage.tsx": 2,
    "components/EmbedViews.tsx": 3,
    "features/start/PriceDetails.tsx": 2,
}


def scan() -> dict[str, list[str]]:
    found: dict[str, list[str]] = {}
    for path in sorted(SRC.rglob("*")):
        if not path.is_file() or path.suffix not in (".ts", ".tsx"):
            continue
        text = path.read_text(encoding="utf-8")
        hits: list[str] = []
        for kind, pattern in PATTERNS.items():
            for match in pattern.findall(text):
                bare = match.split(":")[-1] if kind != "阴影" else match
                if kind == "阴影" and bare in FUNCTIONAL:
                    continue
                hits.append(f"{kind} {match}")
        if hits:
            found[path.relative_to(SRC).as_posix()] = hits
    return found


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    found = scan()
    bad: list[str] = []
    for rel, hits in found.items():
        allowed = BASELINE.get(rel, 0)
        if len(hits) > allowed:
            bad.append(f"  {rel}：{len(hits)} 处" + (f"（放行 {allowed}）" if allowed else ""))
            for kind, n in Counter(hits).most_common(8):
                bad.append(f"      {n} × {kind}")
    if "--list" in sys.argv[1:]:
        print("还在的散写：")
        for rel, hits in found.items():
            print(f"  {rel}：{len(hits)}")
    if bad:
        print("字号 / 圆角 / 阴影出现了档位以外的任意值（档位见 src/index.css 的 @theme 注释）：")
        print("\n".join(bad))
        return 1
    held = sum(len(h) for r, h in found.items() if r in BASELINE)
    print(f"字号 / 圆角 / 阴影都在档位内（放行文件 {len([r for r in found if r in BASELINE])} 个、{held} 处，待合并后再换）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
