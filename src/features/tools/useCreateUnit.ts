import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { patchQuickDraft, readQuickDraft } from "@/features/draft/quick/quickDraft";

/** 小工具（出题、大纲）上的“用这个题目新建论文”：不再直接建论文（以前绕过了版本选择和报价），而是把题目、专业预填进
 *  写论文页的草稿，打开 /projects/new（2026-12-06 入口收拢：新建论文只一个入口）。不把题目放进地址。 */
export function useCreateUnit() {
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async (input: { title: string; major?: string }) => {
      const title = input.title.trim();
      const major = (input.major || "").trim();
      patchQuickDraft({
        title,
        // 换了题目：上一份免费大纲不再算数
        ...((readQuickDraft().title ?? "").trim() !== title ? { outline: null, outlineFor: "" } : {}),
        ...(major ? { major, majorTouched: true } : {}),
      });
    },
    onSuccess: () => navigate("/projects/new"),
  });
}
