import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { InfoTip } from "@/components/ui/infotip";

/** 绘图工作台左栏：导入面板。 */

export function ImportPanel({ onFile, onMerge, onNativeImport }: {
  onFile: (file: File) => void;
  onMerge: (xml: string, label: string) => void;
  /** 画布自己的「从本机导入」；返回 false 表示暂时用不了 */
  onNativeImport: () => boolean;
}) {
  const [plantuml, setPlantuml] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const render = useMutation({
    mutationFn: () => api.post<{ merge_xml: string }>("/diagrams/import/plantuml", { code: plantuml }),
    onSuccess: (reply) => onMerge(reply.merge_xml, "PlantUML 图"),
  });
  return (
    <div className="space-y-4 text-sm">
      <div className="space-y-1.5">
        <Label className="flex items-center gap-1.5">
          从本机导入
          <InfoTip text="支持 .drawio / .xml、Visio（.vsdx）、Gliffy、Lucidchart，以及 draw.io 导出的带源文件的 .png / .svg，导入后每个元素都能编辑。" />
        </Label>
        <Button
          size="sm"
          variant="outline"
          className="w-full"
          onClick={() => {
            if (!onNativeImport()) fileRef.current?.click();
          }}
        >
          选择文件…
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".drawio,.xml,.png,.svg,.vsdx"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void onFile(file);
            event.target.value = "";
          }}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="import-puml" className="flex items-center gap-1.5">
          PlantUML 代码
          <InfoTip text="服务端渲染成图片后并入画布：整体可移动缩放，内部不可拆。" />
        </Label>
        <Textarea id="import-puml" rows={7} value={plantuml} className="font-mono text-xs" placeholder={"@startuml\nAlice -> Bob: 请求\nBob --> Alice: 响应\n@enduml"} onChange={(event) => setPlantuml(event.target.value)} />
        {render.isError && <p className="text-xs text-destructive">{(render.error as Error).message}</p>}
        <Button size="sm" variant="outline" className="w-full" loading={render.isPending} disabled={!plantuml.trim()} onClick={() => render.mutate()}>
          渲染并并入
        </Button>
      </div>
      <div className="flex items-center gap-1.5 text-sm">
        <span className="font-medium">Mermaid 与 LaTeX 公式</span>
        <InfoTip text={<>Mermaid：画布菜单 → 排列 → 插入 → 高级 → Mermaid，粘贴代码即可，生成的是可编辑的图形。<br />LaTeX 公式：在任何文字里写 $$E=mc^2$$，画布会直接排版。</>} />
      </div>
    </div>
  );
}
