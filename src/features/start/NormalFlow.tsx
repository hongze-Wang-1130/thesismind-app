import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Stepper } from "@/features/draft/quick/QuickParts";
import { NormalConfirm } from "@/features/start/NormalConfirm";
import type { HomeStart } from "@/features/start/startApi";
import type { WriteForm } from "@/features/start/writeForm";
import { DocsPicker, ParamTable, TitleField, useMajorBox } from "@/features/start/WriteFields";
import { cn } from "@/lib/utils";

/** 普通版：两步（2026-12-06 用户定）。
 *  ① 题目与要求：题目框 + 参数表 + 要哪些文档（需要 / 已有 / 不需要）；
 *  ② 确认并付款：报价明细 + 会员提示 + 确认支付；大纲改成可选——「先看大纲（免费）」展开才出，能换能改，不看也能直接付款
 *     （不带大纲建论文时，初稿在生成时自己规划大纲：backend/quick_chain.create_quick_project 不带 workflow_id 的那条路）。
 *  第几步写在地址上（?step=confirm；老地址 ?step=outline 也认）：浏览器后退回到第 1 步。两步之间左右滑入（view-enter / step-forward / step-back）。 */
export function NormalFlow({ form, setup }: { form: WriteForm; setup: HomeStart }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const asked = params.get("step");
  const step: 0 | 1 = (asked === "confirm" || asked === "outline") && !form.problem() ? 1 : 0;
  const [problem, setProblem] = useState("");
  const majorBox = useMajorBox();
  const pushed = useRef(false);
  const top = useRef<HTMLDivElement>(null);
  const previous = useRef(step);
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  useEffect(() => {
    if (previous.current === step) return;
    setDirection(step > previous.current ? "forward" : "back");
    previous.current = step;
    if (step === 0) pushed.current = false;
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [step]);

  const next = () => {
    const found = form.problem();
    if (found) {
      setProblem(found.message);
      if (found.field === "major") majorBox.current?.querySelector("input")?.focus();
      if (found.field === "title") document.getElementById("start-text")?.focus();
      return;
    }
    setProblem("");
    const copy = new URLSearchParams(window.location.search);
    copy.set("step", "confirm");
    pushed.current = true;
    setParams(copy);
  };
  const back = () => {
    if (pushed.current) {
      pushed.current = false;
      navigate(-1);
      return;
    }
    const copy = new URLSearchParams(window.location.search);
    copy.delete("step");
    setParams(copy, { replace: true });
  };

  return (
    <div ref={top} className="scroll-mt-24 space-y-5">
      <Stepper current={step} onPick={(index) => { if (index === 0) back(); }} />
      {step === 0 ? (
        <div key="params" className={cn("grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-7", direction === "back" ? "step-back" : "view-enter")}>
          <div className="space-y-5">
            <TitleField form={form} setup={setup} onEnter={next} onProblem={setProblem} majorBox={majorBox} />
            <ParamTable form={form} onProblem={setProblem} majorBox={majorBox} />
          </div>
          <DocsPicker form={form} onProblem={setProblem} footer={
            <div className="space-y-2">
              {problem && <p className="view-enter px-1 text-body-sm text-destructive" role="alert">{problem}</p>}
              <Button className="press h-11 w-full rounded-full text-body" onClick={next} data-testid="start-submit">
                下一步：确认价格
                <ArrowRight className="size-4" />
              </Button>
            </div>
          } />
        </div>
      ) : (
        <div key="confirm" className="step-forward mx-auto max-w-3xl">
          <NormalConfirm form={form} onBack={back} />
        </div>
      )}
    </div>
  );
}
