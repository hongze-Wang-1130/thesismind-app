import { Moon, Sun, SunMoon } from "lucide-react";

import { navButtonClass } from "@/lib/segmented";
import { useTheme, type ThemePreference } from "@/lib/theme";
import { cn } from "@/lib/utils";

const ORDER: ThemePreference[] = ["light", "dark", "system"];
const LABEL: Record<ThemePreference, string> = { light: "浅色", dark: "深色", system: "自动（晚 7 点到早 7 点深色）" };

/** 顶栏上那颗日夜按钮：点一下在 浅色 → 深色 → 自动 之间轮换。
 * 图标转一下、颜色淡入，和玻璃导航是一套质感。
 * variant="bar"：门户顶栏右边那一排（lib/segmented.ts 的 navButtonClass：只有图标，悬停一抹灰）；登录页角上、管理端照旧是玻璃圆钮。 */
export function ThemeToggle({ className, variant = "glass" }: { className?: string; variant?: "glass" | "bar" }) {
  const { preference, dark, setTheme } = useTheme();
  const next = ORDER[(ORDER.indexOf(preference) + 1) % ORDER.length];
  const Icon = preference === "system" ? SunMoon : dark ? Moon : Sun;
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      title={`当前：${LABEL[preference]}，点击切到${LABEL[next]}`}
      aria-label={`主题：${LABEL[preference]}`}
      className={
        variant === "bar"
          ? navButtonClass({ className: cn("size-9", className) })
          : cn(
              "glass flex size-9 items-center justify-center rounded-full text-muted-foreground transition-all duration-300 hover:text-foreground active:scale-95",
              className,
            )
      }
    >
      <Icon key={preference} className="size-4 announce-in" />
    </button>
  );
}
