import { Button } from "@/components/ui/button";
import { useWorkflow, type Workflow } from "@/features/draft/useWorkflow";

/** 初稿向导各步共用的属性类型与「上一步」按钮。 */

export type ProjectLite = { id: string; school: string; major: string };

export type StepProps = {
  workflow: Workflow;
  save: ReturnType<typeof useWorkflow>["save"];
  project?: ProjectLite;
  /** 回到某一步看看（确认页的"修改"）：和点步骤条一样，只换页面，不动服务端 */
  goto?: (step: number) => void;
  /** 「上一步」：只换页面，不存草稿（第一步没有） */
  back?: () => void;
};

/** 每一步主按钮左边的「上一步」：描边的次要按钮；正在保存时先别点（存完服务端会把页面推到下一步） */
export function BackStep({ onBack, disabled }: { onBack?: () => void; disabled?: boolean }) {
  if (!onBack) return null;
  return (
    <Button variant="outline" disabled={disabled} onClick={onBack} data-testid="wizard-back">
      上一步
    </Button>
  );
}
