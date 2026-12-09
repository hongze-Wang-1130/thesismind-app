import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** 字号 / 圆角 / 阴影的自定义档位（定义在 index.css 的 @theme，2026-12 收拢）要在这里登记：
 *  tailwind-merge 不认识的 text-body-sm 会被当成文字颜色，和 text-muted-foreground 撞在一起时把字号吃掉。 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["micro", "caption", "body-sm", "body", "body-lg", "lead", "title", "heading", "heading-lg", "display-sm", "display", "display-lg"],
      radius: ["panel"],
      shadow: ["card", "float", "hero"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
