import { useEffect, useRef, useState } from "react";

import { api, ApiError } from "@/lib/api";
import { GeneratedLabel } from "@/components/GeneratedLabel";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { InfoTip } from "@/components/ui/infotip";
import { readLocale } from "@/lib/locale";
import { CanvasStylePicker } from "@/components/CanvasStylePicker";
import { DiagramKindGrid, useKindStyles } from "@/features/diagrams/DiagramKinds";
import { streamAiDiagram, type AiReply } from "@/features/diagrams/diagramApi";

/** 绘图工作台左栏：按描述生成图的面板。 */

export function AutoDrawPanel({ type, onType, onKind, onPreview, onFinish, hasContent, currentXml }: {
  type: string;
  onType: (kind: string) => void;
  onKind: (kind: string) => void;
  /** 生成过程中的每张快照：画布直接显示 */
  onPreview: (xml: string) => void;
  /** 生成结束后客户的决定 */
  onFinish: (mode: "keep" | "merge" | "discard", xml: string) => void;
  /** 画布上原来有没有内容——没有就不必问"并入还是替换" */
  hasContent: () => boolean;
  /** 画布上现在的图（有内容时带一截给服务端：新结构要能和它并列、不重复它的标题） */
  currentXml: () => string;
}) {
  const [description, setDescription] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ nodes: number; edges: number } | null>(null);
  const [result, setResult] = useState<{ title: string; xml: string; askMerge: boolean } | null>(null);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);
  // 出图风格：这种图型能选的几种配色（彩色 + 黑白线稿）。选了的风格下次生成时带上；画布上已经有自动排版出的图，
  // 就地只换颜色（/diagrams/restyle：框、连线、文字、自己加的东西都不动，不占次数）。换图型后回到缺省。
  const styles = useKindStyles(type);
  const [picked, setPicked] = useState<{ type: string; style: string }>({ type, style: "" });
  const style = picked.type === type ? picked.style : "";
  const [restyling, setRestyling] = useState(false);
  const pickStyle = async (next: string) => {
    setPicked({ type, style: next });
    if (running || restyling || result?.askMerge || !hasContent()) return;
    setRestyling(true);
    try {
      const reply = await api.post<{ xml: string; changed: number }>("/diagrams/restyle", { xml: currentXml(), style: next });
      if (reply.changed > 0) {
        onFinish("keep", reply.xml);
        toast.success("已换成这种风格");
      }
    } catch (caught) {
      toast.error("这次没换成", (caught as Error).message);
    } finally {
      setRestyling(false);
    }
  };

  const generate = async () => {
    if (running || !description.trim()) return;
    setRunning(true);
    setError("");
    setResult(null);
    setProgress(null);
    const askMerge = hasContent();
    const controller = new AbortController();
    abortRef.current = controller;
    let lastXml = "";
    const finish = (title: string, xml: string) => {
      lastXml = xml;
      onPreview(xml);
      onKind(type);
      if (askMerge) {
        setResult({ title, xml, askMerge: true });
      } else {
        // 画布本来是空的：直接保留，少问一步
        onFinish("keep", xml);
        setResult({ title, xml, askMerge: false });
      }
    };
    // 画布上原来有图：带一截过去（服务端据此让新结构能和它并列、不重复它的标题，对账 P2-48）
    const request = { type, description, lang: readLocale(), current_xml: askMerge ? currentXml().slice(0, 200) : "", ...(style ? { style } : {}) };
    try {
      try {
        await streamAiDiagram(request, (event) => {
        if (event.event === "partial") {
          lastXml = event.xml;
          setProgress({ nodes: event.nodes, edges: event.edges });
          onPreview(event.xml);
        } else if (event.event === "done") {
          finish(event.title, event.xml);
        } else if (event.event === "error") {
          throw new Error(event.message);
        }
        }, controller.signal);
      } catch (streamError) {
        // 流式接口不在（后端还是老版本、或中间层不放 SSE）就退回一次性接口：结果一样，只是看不到过程。
        // 看状态码判断（以前拿错误文字里的“（404）”去匹配，可 404 时文字是服务端给的那句，永远对不上，对账 P1-1）
        const status = streamError instanceof ApiError ? streamError.status : 0;
        if (controller.signal.aborted || (status !== 404 && status !== 405)) throw streamError;
        const reply = await api.post<AiReply>("/diagrams/ai", request);
        finish(reply.title, reply.xml);
      }
    } catch (caught) {
      if (!controller.signal.aborted) {
        setError((caught as Error).message);
        onFinish("discard", lastXml);
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };
  const cancel = () => {
    abortRef.current?.abort();
    onFinish("discard", "");
    setProgress(null);
  };
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label>图型</Label>
        <DiagramKindGrid compact onlyAi value={type} onPick={(picked) => onType(picked.id)} />
      </div>
      <CanvasStylePicker info={styles} value={style || undefined} onChange={(next) => void pickStyle(next)} disabled={running || restyling} />
      <div className="space-y-1.5">
        <Label htmlFor="ai-desc" className="flex items-center gap-1.5">
          要画什么
          <InfoTip text="系统只负责结构（有哪些框、怎么连），排版是确定性的；出来后每个框都能拖、能改字。统计图要真实数据，不在这里做。" />
        </Label>
        <Textarea
          id="ai-desc"
          rows={6}
          value={description}
          placeholder="例如：问卷回收后先剔除无效问卷，再做信度检验；通过的进入相关与回归分析，不通过的修订量表后重新发放"
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {running ? (
        <div className="flex gap-2">
          <Button size="sm" className="flex-1" disabled>
            {progress ? `已画出 ${progress.nodes} 个节点、${progress.edges} 条连线…` : "正在设计结构…"}
          </Button>
          <Button size="sm" variant="outline" onClick={cancel}>停止</Button>
        </div>
      ) : (
        <Button size="sm" className="w-full" disabled={!description.trim()} onClick={() => void generate()}>生成</Button>
      )}
      {result && (
        <div className="space-y-2 rounded-lg border bg-background p-2 text-sm">
          <div className="font-medium">{result.title || type}</div>
          {/* 一句话出的图和别处的出图结果一样带法定标识（合规批 2026-10-03） */}
          <GeneratedLabel />
          {result.askMerge ? (
            <>
              <p className="text-xs text-muted-foreground">画布上现在显示的是新生成的图。原来的图还在，选一个：</p>
              <div className="flex flex-wrap gap-2 text-xs">
                <Button size="sm" variant="secondary" onClick={() => { onFinish("keep", result.xml); setResult({ ...result, askMerge: false }); }}>用它替换原图</Button>
                <Button size="sm" variant="outline" onClick={() => { onFinish("merge", result.xml); setResult({ ...result, askMerge: false }); }}>并入原图</Button>
                <Button size="sm" variant="ghost" onClick={() => { onFinish("discard", result.xml); setResult(null); }}>放弃</Button>
              </div>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">已放到画布上，每个框都能拖、能改字。</p>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- 导入面板 ----------
