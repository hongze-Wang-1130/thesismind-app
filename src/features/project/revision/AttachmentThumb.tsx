import { useState } from "react";
import { ImageOff } from "lucide-react";

import { cn } from "@/lib/utils";
import { Dialog } from "@/components/ui/dialog";
import { useAuthImage } from "@/features/templates/templateApi";
import type { Attachment } from "./types";

/** 意见里的一张图（批注里的图、截图）：清单里一枚缩略图，点开看大图。
 *  图走本轮的 feedback-files 地址（要带令牌，普通 <img src> 带不上，所以先取回再显示）。 */
export function AttachmentThumb({ attachment, className }: { attachment: Attachment; className?: string }) {
  const [open, setOpen] = useState(false);
  const { src, failed } = useAuthImage(attachment.url || null);
  const label = attachment.kind === "comment_image" ? "批注里的图" : "截图";
  if (!attachment.url) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={!src}
        title={`${label}：点开看大图`}
        className={cn(
          "group relative size-14 shrink-0 overflow-hidden rounded-lg border bg-muted transition-transform hover:-translate-y-0.5 hover:shadow-sm",
          "motion-reduce:transition-none motion-reduce:hover:translate-y-0",
          className,
        )}
      >
        {src ? (
          <img src={src} alt={label} className="size-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none" />
        ) : failed ? (
          <ImageOff className="m-auto size-4 text-muted-foreground" />
        ) : (
          <span aria-hidden className="skeleton absolute inset-0 rounded-none" />
        )}
        <span className="absolute inset-x-0 bottom-0 bg-background/80 px-1 text-micro leading-4 text-muted-foreground">{label}</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen} title={label} description={attachment.filename} wide>
        {src ? <img src={src} alt={label} className="mx-auto max-h-[70vh] w-auto rounded-lg border object-contain" /> : null}
      </Dialog>
    </>
  );
}
