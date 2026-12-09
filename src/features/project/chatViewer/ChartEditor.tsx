import { useState } from "react";
import { ChevronDown, Save } from "lucide-react";

import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { PaletteSwatches } from "@/features/draw/PaletteSwatches";
import { type ChartSpec, type Described, Field, Loading, messageOf, useBlobUrl } from "@/features/project/chatViewer/shared";

/** 统计图：改数据、标题、坐标轴、配色，同一个渲染器重画，存成新版本。 */
const listText = (items: unknown[] | undefined) => (items ?? []).map((item) => (item == null ? "" : String(item))).join(", ");
const splitList = (text: string) => text.split(/[,，、\t]/).map((item) => item.trim());

export function ChartEditor({ data, base, onCancel, onSaved }: {
  data: Described; base: string; onCancel: () => void; onSaved: (version: number) => void;
}) {
  const original = data.chart?.spec ?? {};
  const series = Array.isArray(original.series);
  const [spec, setSpec] = useState<ChartSpec>(() => JSON.parse(JSON.stringify(original)) as ChartSpec);
  const [rawJson, setRawJson] = useState(() => JSON.stringify(original, null, 2));
  const [preview, setPreview] = useState<RequestInit | null>(() => ({ method: "POST", body: JSON.stringify({ v: data.version, spec: original }) }));
  const [saving, setSaving] = useState(false);
  const shown = useBlobUrl(preview ? `${base}/chart/render` : null, preview ?? undefined);
  const styles = data.chart?.styles ?? [];

  const current = (): ChartSpec | null => {
    if (series) return spec;
    try {
      return JSON.parse(rawJson) as ChartSpec;
    } catch {
      toast.error("数据格式不对", "检查一下括号和引号。");
      return null;
    }
  };
  const redraw = () => {
    const next = current();
    if (next) setPreview({ method: "POST", body: JSON.stringify({ v: data.version, spec: next }) });
  };
  const save = async () => {
    const next = current();
    if (!next || saving) return;
    setSaving(true);
    try {
      const reply = await api.post<{ version: number }>(`${base}/chart`, { v: data.version, spec: next });
      onSaved(reply.version);
    } catch (error) {
      toast.error("没存上", messageOf(error, "稍后再试"));
    } finally {
      setSaving(false);
    }
  };
  const setField = (key: string, value: unknown) => setSpec((current) => ({ ...current, [key]: value }));
  const setSeries = (index: number, key: string, value: unknown) =>
    setSpec((current) => ({ ...current, series: (current.series ?? []).map((item, at) => (at === index ? { ...item, [key]: value } : item)) }));

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <div className="flex min-h-56 flex-1 items-center justify-center overflow-hidden border-b border-border/60 bg-muted/40 p-3 lg:border-b-0 lg:border-r">
        {shown.failed ? (
          <p className="max-w-sm text-center text-body-sm leading-6 text-destructive">{shown.failed}</p>
        ) : shown.url ? (
          <img src={shown.url} alt={String(spec.title || "图")} className="max-h-full max-w-full bg-white object-contain shadow-sm" />
        ) : (
          <Loading label="正在重画" />
        )}
      </div>
      <div className="flex min-h-0 w-full flex-col lg:w-[380px]">
        <div className="min-h-0 flex-1 space-y-3 overflow-auto p-4">
          <Field label="图名">
            <Input value={String(spec.title ?? "")} onChange={(event) => setField("title", event.target.value)} />
          </Field>
          {series ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Field label="横轴标题"><Input value={String(spec.x_label ?? "")} onChange={(event) => setField("x_label", event.target.value)} /></Field>
                <Field label="纵轴标题"><Input value={String(spec.y_label ?? "")} onChange={(event) => setField("y_label", event.target.value)} /></Field>
              </div>
              {Array.isArray(spec.categories) && (
                <Field label="类别（用逗号隔开）">
                  <Input value={listText(spec.categories)} onChange={(event) => setField("categories", splitList(event.target.value))} />
                </Field>
              )}
              {(spec.series ?? []).map((item, index) => (
                <div key={index} className="space-y-2 rounded-xl border border-border p-3">
                  <div className="grid grid-cols-[1fr_6rem] gap-2">
                    <Field label={`系列 ${index + 1} 名称`}><Input value={String(item.name ?? "")} onChange={(event) => setSeries(index, "name", event.target.value)} /></Field>
                    <Field label="单位"><Input value={String(item.unit ?? "")} onChange={(event) => setSeries(index, "unit", event.target.value)} /></Field>
                  </div>
                  <Field label="数值（用逗号隔开，和类别一一对应）">
                    <Input
                      inputMode="decimal"
                      value={listText(item.data)}
                      onChange={(event) =>
                        setSeries(index, "data", splitList(event.target.value).map((cell) => (cell === "" || Number.isNaN(Number(cell)) ? cell : Number(cell))))
                      }
                    />
                  </Field>
                </div>
              ))}
            </>
          ) : (
            <Field label="图的内容">
              <Textarea value={rawJson} onChange={(event) => setRawJson(event.target.value)} rows={14} spellCheck={false} className="font-mono text-caption" />
            </Field>
          )}
          {styles.length > 0 && series && (
            <PaletteSwatches styles={styles} value={String(spec.style_preset ?? "")} onChange={(id) => setField("style_preset", id)} />
          )}
          <p className="text-caption leading-5 text-muted-foreground">
            数据来源沿用原图（{String(original.source_note ?? "未写")}）。只改你核对过的真实数据；换图型请让助手另画一张。
          </p>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border/60 p-3">
          <Button size="sm" variant="ghost" onClick={onCancel} disabled={saving}>取消</Button>
          <Button size="sm" variant="outline" onClick={redraw}>
            <ChevronDown className="-rotate-90" />
            重画看看
          </Button>
          <Button size="sm" onClick={save} loading={saving}>
            <Save />
            存成新版本
          </Button>
        </div>
      </div>
    </div>
  );
}
