import { Eye, EyeOff } from "lucide-react";
import * as React from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** 密码框，右边一个“显示 / 隐藏”的小眼睛（2026-10-03，C 端评审 P0-6）。
 *
 *  注册页去掉了“再输一次密码”：手机上把密码输两遍是企业系统的习惯，多数人打错的是第一遍、自己看不见。能点开看一眼，
 *  就不用输第二遍。默认藏着；切换不丢光标，按钮有读屏能念的名字和按下状态。 */
export function PasswordInput({ className, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  const [shown, setShown] = React.useState(false);
  const label = shown ? "隐藏密码" : "显示密码";
  return (
    <div className="relative">
      <Input {...props} type={shown ? "text" : "password"} className={cn("pr-10", className)} />
      <button
        type="button"
        aria-label={label}
        aria-pressed={shown}
        title={label}
        // 按下时不抢走输入框的焦点：点眼睛看一眼，接着打字
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setShown((value) => !value)}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}
