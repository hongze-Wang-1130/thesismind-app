import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { InfoTip } from "@/components/ui/infotip";
import { TEMPLATE_CATEGORIES, saveWithThumbnail, type TemplateRow } from "@/features/diagrams/diagramApi";

/** 绘图工作台：存为模板弹窗。 */

export function SaveTemplateDialog({ open, onOpenChange, title, kind, getXml, getThumbnail }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  kind: string;
  getXml: () => string;
  getThumbnail: () => Promise<string>;
}) {
  const client = useQueryClient();
  const [name, setName] = useState(title);
  const [category, setCategory] = useState(TEMPLATE_CATEGORIES.includes(kind) ? kind : TEMPLATE_CATEGORIES[0]);
  const [description, setDescription] = useState("");
  const [share, setShare] = useState(false);
  useEffect(() => { if (open) setName(title); }, [open, title]);

  const create = useMutation({
    mutationFn: async () => {
      const thumbnail = await getThumbnail();
      // 带缩略图超了上限（413）就不带缩略图再存一次（对账 P1-25）
      return saveWithThumbnail((payload) => api.post<TemplateRow>("/diagrams/templates", payload),
        { title: name.trim() || title, category, description, share, xml: getXml(), thumbnail });
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["diagram-templates"] });
      toast.success("已存为模板", share ? "已提交共享申请，审核通过后大家都能用。" : "在模板库「我的模板」里。");
      onOpenChange(false);
    },
    onError: (error: Error) => toast.error("保存模板失败", error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={<span className="inline-flex items-center gap-2">存为模板<InfoTip text="把这张图的结构存起来，下次直接用；也可以分享给其他用户。" /></span>}>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="tpl-title">模板名称</Label>
          <Input id="tpl-title" value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>分类</Label>
          <Select value={category} onValueChange={setCategory} options={TEMPLATE_CATEGORIES.map((item) => ({ value: item, label: item }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tpl-desc">说明（给别人看的一句话）</Label>
          <Textarea id="tpl-desc" rows={2} value={description} placeholder="例如：研究框架图，适合实证研究类课题" onChange={(event) => setDescription(event.target.value)} />
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={share} onChange={(event) => setShare(event.target.checked)} />
          <span className="inline-flex items-center gap-1.5">
            同意共享给其他用户
            <InfoTip text="经管理员审核后进入公共模板库，显示你的昵称。不勾就只有自己能用。请勿分享含个人信息的图。" />
          </span>
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>取消</Button>
          <Button loading={create.isPending} onClick={() => create.mutate()}>保存模板</Button>
        </div>
      </div>
    </Dialog>
  );
}
