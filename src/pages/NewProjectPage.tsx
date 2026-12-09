import { WritePage } from "@/features/start/WritePage";

/** 「论文生成」（/projects/new）：全站唯一的新建论文入口（2026-12-06 入口收拢）。页面说明见 features/start/WritePage.tsx。
 *
 *  以前这里有三套：开始框（普通版 / 高级版）、一键全出自己的题目页（开始框关着时）、专业版（?mode=pro）。现在只有一套：
 *  顶上「普通版 | 高级版」，普通版两步（题目与要求 → 确认并付款，大纲可选），高级版先看价再建论文。
 *  老地址都还能用：?mode=pro / ?mode=chat → 高级版，?step=outline → 普通版第 ② 步，/projects?new=1 → 这里。 */
export function NewProjectPage() {
  return <WritePage />;
}
