import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api";

/** 向导的全部状态都在服务端。
 *
 * 老门户把草稿同时存在浏览器 localStorage 和服务端，两边对不上时就出过"打开旧
 * 论文改个题目，下一篇变成同一个任务"这种事。这里只认服务端：``revision`` 是乐观
 * 锁，另一个标签页改过就会 409，我们刷新后重来，而不是把对方的修改覆盖掉。
 */

export type Workflow = {
  workflow_id: string;
  status: string;
  title: string;
  major: string;
  keywords: string;
  format_preset_id: string;
  reference_reservation_id: string;
  reference_preview_generation?: number;
  reference_artifact_generation?: number;
  outline_preview_generation?: number;
  outline_artifact_generation?: number;
  outline: unknown;
  draft: Record<string, unknown>;
  current_step: number;
  revision: number;
  job_id: string;
  /** 选的学校模板里定的篇幅（照上一届成品 / 规范写明，第九十八批 F）：草稿里还没有字数时，第一步先选上它 */
  template_targets?: { word_count_range?: string; chinese_reference_count?: number; english_reference_count?: number };
};

export function useWorkflow(
  workflowId: string,
  options: {
    /** 带着 step 存成功（每一步的「下一步」）：要去的那一步。向导拿它把页面推过去（地址上的 ?step=）。
     *  服务端的 current_step 只前进不后退（回看前面再点下一步不把进度写回去），可能比这一步靠后，所以不拿它当去处 */
    onStepSaved?: (step: number) => void;
  } = {},
) {
  const client = useQueryClient();

  const query = useQuery({
    queryKey: ["workflow", workflowId],
    queryFn: () => api.get<Workflow>(`/thesis-workflows/${workflowId}`),
    enabled: Boolean(workflowId),
  });

  const save = useMutation({
    mutationFn: async (input: { draft?: Record<string, unknown>; step?: number; outline?: unknown }) => {
      const current = client.getQueryData<Workflow>(["workflow", workflowId]);
      if (!current) throw new Error("草稿还没加载好，请稍候再试。");
      // outline：客户自己粘贴 / 上传并编辑过的大纲，和系统生成的落在同一处，服务端同一套校验。
      return api.patch<Workflow>(`/thesis-workflows/${workflowId}`, {
        draft: { ...(current.draft || {}), ...(input.draft || {}) },
        ...(input.outline !== undefined ? { outline: input.outline } : {}),
        current_step: input.step ?? current.current_step,
        revision: current.revision,
      });
    },
    onSuccess: (data, input) => {
      client.setQueryData(["workflow", workflowId], data);
      // 向导属于某篇论文：第 1 步填 / 改的题目、专业服务端已写回论文（project_title.adopt_from_workflow），论文页头跟着刷新
      client.invalidateQueries({ queryKey: ["project"] });
      // 问卷开关读写的是论文上的计划（2026-10-29 体检 A3）：论文页“问卷与数据”这一步跟着刷新
      client.invalidateQueries({ queryKey: ["questionnaire"] });
      if (input.step !== undefined) options.onStepSaved?.(input.step);
    },
    onError: async (error) => {
      // 409 说明别处改过了。把服务端那份取回来，而不是拿本地的盖上去。
      if ((error as { status?: number }).status === 409) {
        await client.invalidateQueries({ queryKey: ["workflow", workflowId] });
      }
    },
    // 保存失败摆在向导顶上（DraftWizard 的 save.isError），全局不再另弹一条（P2-16）
    meta: { quiet: true },
  });

  return { workflow: query.data, isLoading: query.isLoading, save };
}
