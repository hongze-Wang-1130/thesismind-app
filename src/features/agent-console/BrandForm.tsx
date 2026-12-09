import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { PartnerMark } from "@/components/EmbedViews";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/ui/load-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { BRAND_KEY, type BrandFields, OVERVIEW_KEY, useConsoleBrand } from "@/features/agent-console/consoleApi";
import { ApiError, api, apiUrl, userCancelled } from "@/lib/api";
import { brandPalette } from "@/lib/embedBrand";
import { uploadBusyLabel, useUploadProgress } from "@/lib/useUpload";
import { cn } from "@/lib/utils";

/** 品牌：分站、嵌入、自建前端都用这一份（和对接接口 PUT /api/v1/agent/brand 同一套校验）。
 *  图片只收这里上传的（png / jpg / webp，≤1MB，不收 svg）；地址只收 https。
 *
 *  表单按客户实际看到的品牌（effective，和分站同一份）填好：没单独设过名称的代理，分站上显示的是登记名，
 *  以前这里却是空表单、写着“你的品牌名”（用户 2026-10-03：“这里品牌为什么不显示呢”）。 */

const EMPTY: BrandFields = { name: "", logo_url: "", primary_color: "", contact: { text: "", qr_url: "", url: "" }, watermark_text: "", legal_url: "" };
/** 名称上限，和后端 agent_brand.NAME_MAX 一致（按字算） */
const NAME_MAX = 20;

function UploadButton({ label, disabled, onUploaded }: { label: string; disabled?: boolean; onUploaded: (url: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  // 上传进度（2026-12 收拢，补上一批没接的分站 logo / 二维码上传）：按钮转圈，字换成“已上传 x%”
  const upload = useUploadProgress();
  return (
    <>
      <Button type="button" size="sm" variant="outline" loading={upload.active} disabled={disabled} onClick={() => input.current?.click()}>
        {upload.active ? uploadBusyLabel(upload) : label}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          if (file.size > 1024 * 1024) {
            toast.error("图片太大了", "不能超过 1MB");
            return;
          }
          const form = new FormData();
          form.append("file", file);
          try {
            const reply = await upload.track(file.name, (options) => api.upload<{ logo_url: string }>("/agent-console/brand/logo", form, options));
            onUploaded(reply.logo_url);
          } catch (caught) {
            if (!userCancelled(caught)) toast.error("上传没有成功", (caught as Error).message);
          }
        }}
      />
    </>
  );
}

export function BrandForm({ disabled }: { disabled: boolean }) {
  const client = useQueryClient();
  const brand = useConsoleBrand();
  const [draft, setDraft] = useState<BrandFields>(EMPTY);
  const [error, setError] = useState<{ field: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // 预填的登记名超过上限、截过了：提示一句（门户审计 P2-22：以前原样填进去，到保存时才报“最多 20 个字”）
  const [clipped, setClipped] = useState(false);
  useEffect(() => {
    if (!brand.data) return;
    const saved = brand.data.brand;
    // 名称没单独设过：填上客户现在看到的那个（代理登记的名称），保存后就成了正式的品牌名
    const full = saved.name || brand.data.effective?.name || "";
    const chars = Array.from(full);
    const tooLong = !saved.name && chars.length > NAME_MAX;
    const name = tooLong ? chars.slice(0, NAME_MAX).join("") : full;
    setClipped(tooLong);
    setDraft({ ...EMPTY, ...saved, name, contact: { ...EMPTY.contact, ...saved.contact } });
  }, [brand.data]);
  if (brand.isLoading) return <Skeleton className="h-64" />;
  if (brand.isError) return <LoadError title="品牌设置读不到" error={brand.error} compact retrying={brand.isFetching} onRetry={() => void brand.refetch()} />;
  const source = brand.data?.name_source ?? "brand";

  const set = <K extends keyof BrandFields>(key: K, value: BrandFields[K]) => setDraft((prev) => ({ ...prev, [key]: value }));
  const setContact = (key: keyof BrandFields["contact"], value: string) => setDraft((prev) => ({ ...prev, contact: { ...prev.contact, [key]: value } }));
  const palette = /^#[0-9a-fA-F]{6}$/.test(draft.primary_color) ? brandPalette(draft.primary_color) : null;
  const fieldError = (field: string) => (error?.field === field ? <p className="text-xs text-destructive">{error.message}</p> : null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.put("/agent-console/brand", {
        name: draft.name.trim(),
        logo_url: draft.logo_url,
        primary_color: draft.primary_color.trim(),
        contact: { text: draft.contact.text.trim(), qr_url: draft.contact.qr_url, url: draft.contact.url.trim() },
        watermark_text: draft.watermark_text.trim(),
        legal_url: draft.legal_url.trim(),
      });
      toast.success("品牌已保存", "分站、嵌入页和自建前端下一次打开就用新的。");
      // 概览的页头名称、上手清单“设好品牌”跟着变
      client.invalidateQueries({ queryKey: BRAND_KEY });
      client.invalidateQueries({ queryKey: OVERVIEW_KEY });
    } catch (caught) {
      const detail = caught instanceof ApiError ? (caught.detail as { field?: string } | null) : null;
      setError({ field: String(detail?.field || ""), message: (caught as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void save();
      }}
    >
      {source !== "brand" && (
        <p className="rounded-xl bg-secondary/60 px-4 py-2.5 text-body-sm text-muted-foreground">
          还没单独设置品牌，现在用的是{source === "code" ? "代理编号" : "代理名称"}「<span data-no-convert>{brand.data?.effective?.name}</span>」。改好名称、logo 和客服联系方式后点「保存品牌」。
        </p>
      )}
      {/* 预览：页头上客户看到的样子 */}
      <div className="flex items-center gap-3 rounded-xl border bg-background px-4 py-3">
        <PartnerMark brand={{ name: draft.name, logo_url: draft.logo_url }} className="size-8" />
        <span className="min-w-0 flex-1 truncate font-semibold" data-no-convert>
          {draft.name || "你的品牌名"}
        </span>
        <span
          className="rounded-full px-3 py-1 text-xs transition-colors duration-300"
          style={palette ? { background: palette.light, color: palette.lightText } : undefined}
        >
          {palette ? "主色按钮" : "默认配色"}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="brand-name">名称（必填，≤{NAME_MAX} 字）</Label>
          <Input id="brand-name" maxLength={NAME_MAX} value={draft.name} onChange={(event) => set("name", event.target.value)} />
          {clipped && (
            <p className="text-xs text-muted-foreground">
              登记的名称超过 {NAME_MAX} 个字，这里先截成前 {NAME_MAX} 个字，可以再改。
            </p>
          )}
          {fieldError("name")}
        </div>
        <div className="space-y-2">
          <Label htmlFor="brand-color">主色</Label>
          <div className="flex items-center gap-2">
            <input
              aria-label="选主色"
              type="color"
              className="h-9 w-11 shrink-0 cursor-pointer rounded-md border bg-background p-1"
              value={palette ? draft.primary_color : "#1f6feb"}
              onChange={(event) => set("primary_color", event.target.value)}
            />
            <Input id="brand-color" placeholder="#1f6feb（留空用默认）" value={draft.primary_color} onChange={(event) => set("primary_color", event.target.value)} />
          </div>
          {fieldError("primary_color")}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Logo</p>
        <div className="flex flex-wrap items-center gap-2">
          {draft.logo_url ? (
            <img src={apiUrl(draft.logo_url)} alt="" className="size-10 rounded-md border object-contain" />
          ) : (
            <span className="text-xs text-muted-foreground">没有 logo 时用名字的第一个字</span>
          )}
          <UploadButton label={draft.logo_url ? "换一张" : "上传 logo"} disabled={disabled} onUploaded={(url) => set("logo_url", url)} />
          {draft.logo_url && (
            <Button type="button" size="sm" variant="ghost" onClick={() => set("logo_url", "")}>
              不用 logo
            </Button>
          )}
        </div>
        {fieldError("logo_url")}
      </div>

      <div className="space-y-2">
        <Label htmlFor="brand-contact">客服联系方式（充值、客服都指向这里；可以分行写，客户那边按行显示）</Label>
        <Textarea
          id="brand-contact"
          rows={3}
          maxLength={120}
          placeholder={"例如 微信 lunwen123\n工作日 9:00–21:00"}
          value={draft.contact.text}
          onChange={(event) => setContact("text", event.target.value)}
        />
        {fieldError("contact.text")}
        <div className="flex flex-wrap items-center gap-2">
          {draft.contact.qr_url && <img src={apiUrl(draft.contact.qr_url)} alt="客服二维码" className="size-14 rounded-md border bg-white object-contain" />}
          <UploadButton label={draft.contact.qr_url ? "换二维码" : "上传客服二维码"} disabled={disabled} onUploaded={(url) => setContact("qr_url", url)} />
          {draft.contact.qr_url && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setContact("qr_url", "")}>
              去掉二维码
            </Button>
          )}
        </div>
        {fieldError("contact.qr_url")}
        <Input placeholder="客服页面链接（选填，https://…）" value={draft.contact.url} onChange={(event) => setContact("url", event.target.value)} />
        {fieldError("contact.url")}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="brand-legal">服务条款链接（选填）</Label>
          <Input id="brand-legal" placeholder="https://…" value={draft.legal_url} onChange={(event) => set("legal_url", event.target.value)} />
          {fieldError("legal_url")}
        </div>
        <div className="space-y-2">
          <Label htmlFor="brand-watermark">出图水印（选填，≤40 字）</Label>
          <Input
            id="brand-watermark"
            maxLength={40}
            placeholder={brand.data?.effective_watermark || "默认：名称 · 你的域名"}
            value={draft.watermark_text}
            onChange={(event) => set("watermark_text", event.target.value)}
          />
          {fieldError("watermark_text")}
        </div>
      </div>

      {error && !["name", "primary_color", "logo_url", "contact.text", "contact.qr_url", "contact.url", "legal_url", "watermark_text"].includes(error.field) && (
        <p className="text-sm text-destructive">{error.message}</p>
      )}
      <Button type="submit" className={cn("rounded-full")} loading={busy} disabled={disabled || !draft.name.trim()}>
        保存品牌
      </Button>
    </form>
  );
}
