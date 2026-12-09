import { useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate, useNavigationType, useSearchParams } from "react-router-dom";

import { EMBED_MODE } from "@/lib/embedMode";
import { previousEntry } from "@/lib/navTrail";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { StepTrack } from "@/components/ui/step-track";
import { Surface, SurfaceHeader } from "@/components/ui/surface";
import { useWorkflow } from "@/features/draft/useWorkflow";
import type { ProjectLite, StepProps } from "@/features/draft/steps/StepParts";
import { TopicStep } from "@/features/draft/steps/TopicStep";
import { ReferenceStep } from "@/features/draft/steps/ReferenceStep";
import { FormatStep } from "@/features/draft/steps/FormatStep";
import { OutlineStep } from "@/features/draft/steps/OutlineStep";
import { SubmitStep } from "@/features/draft/steps/SubmitStep";

/** 初稿向导：五步，每步只摆"这一步要你定的那一件事"。
 *
 *  有默认值的参数（字数、文献篇数与年限、图表数、封面信息、研究方法）先显示成一行摘要，点"修改"才展开；
 *  格式模板列表在抽屉里挑；确认页是一张汇总卡 + 收银台（本次扣费、当前余额、余额不够先拦下并给出路）+「确认支付 ¥x」。
 *  所有保存、校验、接口参数和以前完全一样：每步"下一步"存进服务端草稿，服务端 current_step 为准。
 *
 *  2026-10-06（用户：“没有返回的上一步的地方”）：除第一步外每一步都有「上一步」（描边按钮，在「下一步」左边）；步骤条上做过的
 *  步骤直接点得回去；正在看第几步写在地址上（?step=3）——浏览器后退回到上一步、前进再回来，刷新还停在这一步。
 *  「上一步」和点步骤条都只是换一页看，不存草稿、不动服务端：不会重新检索文献，也不会作废已经锁定的那一份。 */

const STEPS = [
  { no: 1, label: "选题" },
  { no: 2, label: "文献" },
  { no: 3, label: "格式" },
  { no: 4, label: "大纲" },
  { no: 5, label: "确认生成" },
];

/** 地址上的 ?step=：1–5 才算，别的（没写、写错）是 0 */
function stepParam(value: string | null): number {
  const step = Number(value);
  return Number.isInteger(step) && step >= 1 && step <= STEPS.length ? step : 0;
}

export function DraftWizard({ workflowId, project }: { workflowId: string; project?: ProjectLite }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  // 正在看的这一步（给保存成功的回调读：回调里拿不到这一帧之后才算出来的值）
  const activeRef = useRef(0);
  // 换一步：把 ?step= 写进地址（别的参数照留，比如 ?stage=draft）。push 往前叠一条记录（后退键回得来），replace 原地改。
  // 按浏览器里眼下的地址算：路由换页放在 startTransition 里，这一帧的 searchParams 可能还是上一个地址
  const writeStep = useCallback(
    (step: number, mode: "push" | "replace") => {
      const next = new URLSearchParams(window.location.search);
      next.set("step", String(step));
      setSearchParams(next, { replace: mode === "replace" });
    },
    [setSearchParams],
  );
  // 「下一步」存成功（服务端把 current_step 推到了下一步）：页面跟过去，往前叠一条记录，浏览器后退回到刚才那一步。
  // 以前是盯着服务端的 current_step 变没变：回看上一步再点「下一步」时 current_step 没变，页面就停在原地不动
  const { workflow, isLoading, save } = useWorkflow(workflowId, {
    onStepSaved: (step) => {
      if (step !== activeRef.current) writeStep(step, "push");
    },
  });

  // 走到了哪一步只认服务端（current_step：每一步「下一步」存成功才往前推）。以前这里是 max(服务端, 正在看的)：
  // 客户在步骤条上直接点第 5 步，前 4 步全打上勾，第 5 步的「开始生成」也能点、点了被服务端拒（C 端评审 P1-4）
  const serverStep = workflow?.current_step || 0;
  const reached = serverStep || 1;
  // 正在看第几步写在地址上（?step=3）：浏览器后退 / 前进在几步之间走，刷新还停在这一步。
  // 没写、或者写的那一步还没走到（旧链接）：看服务端走到的那一步
  const urlStep = stepParam(searchParams.get("step"));
  const active = urlStep ? Math.min(urlStep, reached) : reached;
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  // 地址上没写第几步（刚进来）、或者写的那一步还没走到（旧链接、别处把进度改回去了）：原地改成正在显示的这一步，
  // 后退、刷新才对得上
  useEffect(() => {
    if (!serverStep || urlStep === active) return;
    writeStep(active, "replace");
  }, [serverStep, urlStep, active, writeStep]);

  // 上一次看的是第几步：往前走新的一步从右边滑进来，回看从左边
  const previous = useRef(0);
  useEffect(() => {
    previous.current = active;
  }, [active]);

  if (isLoading || !workflow) return <Skeleton className="h-64 rounded-2xl" />;

  // 点步骤条、确认页的「修改」：只换页面看，不动服务端
  const goto = (step: number) => {
    if (step >= 1 && step <= reached && step !== active) writeStep(step, "push");
  };
  // 「上一步」：紧挨着的上一条记录正好是上一步（从那一步点「下一步」过来的）就退回去，前进键还能再回来；
  // 不是（刷新过、从步骤条跳过来的）就往前叠一条。白标嵌入在代理网站的 iframe 里，不动整页的历史，一律叠一条
  const back = () => {
    const target = active - 1;
    if (target < 1) return;
    const before = previousEntry(location, navigationType);
    if (!EMBED_MODE && before) {
      const url = new URL(before, "https://step.invalid");
      if (url.pathname === location.pathname && stepParam(url.searchParams.get("step")) === target) {
        navigate(-1);
        return;
      }
    }
    writeStep(target, "push");
  };
  const props: StepProps = { workflow, save, project, goto, back: active > 1 ? back : undefined };
  // 从隐藏变成显示时动画会重放一次：新的一步滑进来（关掉动效时静止）
  const motion = previous.current && active < previous.current ? "step-back" : "step-forward";

  return (
    <Surface className="space-y-6">
      <SurfaceHeader
        title="初稿"
        info="五步：定题目 → 备文献 → 选格式 → 定大纲 → 确认生成。每一步都有默认值，没特别要求直接点「下一步」；前面定的随时能点上面的步骤回去改。"
      />
      <StepTrack
        ariaLabel="初稿的步骤"
        size="sm"
        active={String(active)}
        onPick={(key) => goto(Number(key))}
        items={STEPS.map((item) => ({
          key: String(item.no),
          label: item.label,
          // 做完的步骤打勾（回看前面某一步时后面已经做完的也还是勾），正在看的这一步圆圈加深；
          // 做过的步骤直接点得回去；还没走到的步骤不打勾、也点不了——只能回到做过的步骤
          state: item.no < reached && item.no !== active ? "done" : item.no === active ? "current" : "todo",
          disabled: item.no > reached,
        }))}
      />
      {save.isError && (
        <p className="text-sm text-destructive">{(save.error as Error).message}</p>
      )}
      {/* 五步都常驻只是隐藏：切到别的步再切回来，检索进度条、正在生成的大纲、没保存的输入都还在，
          不会因为组件被卸载而"消失"。 */}
      {/* 第 1、3 步按服务端那一份的版本号重新挂：论文页顶上改了题目 / 专业（同步进向导）、另一个标签页存过（409 后取回最新），
          框里显示的是服务端现在的值，不拿本页的旧值再盖回去（2026-10-29 体检 A9） */}
      <div className={cn(active !== 1 ? "hidden" : motion)}><TopicStep key={`topic-${workflow.revision}`} {...props} /></div>
      <div className={cn(active !== 2 ? "hidden" : motion)}><ReferenceStep {...props} /></div>
      <div className={cn(active !== 3 ? "hidden" : motion)}><FormatStep key={`format-${workflow.revision}`} {...props} /></div>
      <div className={cn(active !== 4 ? "hidden" : motion)}><OutlineStep {...props} /></div>
      <div className={cn(active !== 5 ? "hidden" : motion)}><SubmitStep {...props} /></div>
    </Surface>
  );
}
