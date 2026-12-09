import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";

import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { fmtBJ } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { toast } from "@/components/ui/toast";

/** 请先设置新密码（2026-10-03 后台审计 P1-7）。
 *
 * 客服不再替客户定密码：超级管理员在后台重置时，服务端生成一个临时密码，客户用它登录以后，除了看自己、改密码、退出，
 * 别的接口一律 403 password_change_required。所以要登录的页面（RequireAuth）先显示这一张：说清楚是客服在什么时候
 * （北京时间）重置的，让客户把临时密码换成只有自己知道的新密码；设好了服务端换一枚新令牌，原地接着看刚才那一页。
 * 临时密码忘了的，退出后在登录页「忘记密码？」用手机号自助找回（找回同样会清掉这个标记）。 */
export function PasswordChangeRequired({ resetAt }: { resetAt: string }) {
  const { user, signOut, completePasswordChange } = useSession();
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const when = fmtBJ(resetAt);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!current) return setError("请填写临时密码");
    if (next.length < 8) return setError("新密码至少 8 位");
    if (next !== again) return setError("两次输入的新密码不一样");
    if (next === current) return setError("新密码不能和临时密码一样，换一个只有你知道的");
    setBusy(true);
    try {
      // 改密码会让这个账号的全部登录失效：服务端当场给本机换一枚新令牌，接着用它
      const reply = await api.post<{ token?: string }>("/account/password", { old_password: current, new_password: next });
      completePasswordChange(reply.token || "");
      // 顶栏头像这类在这之前被 403 挡掉的查询，换了新令牌重新取一遍
      void queryClient.invalidateQueries();
      toast.success("新密码已设置", "其他设备上的登录已退出，需要用新密码重新登录。");
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md py-6" data-testid="password-change-required">
      <div className="glass-panel announce-in rounded-3xl p-6 sm:p-8">
        <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
          <KeyRound className="size-5" aria-hidden />
        </span>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">请先设置新密码</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          <span>{when ? `客服在 ${when}（北京时间）重置了你的登录密码。` : "客服重置了你的登录密码。"}</span>
          <span>为了账号安全，请先把临时密码换成只有你自己知道的新密码，再继续使用。</span>
        </p>
        <form className="mt-6 space-y-4" onSubmit={submit}>
          {/* 浏览器的密码管理器认账号：放一个看不见的用户名框 */}
          <input type="text" autoComplete="username" className="hidden" tabIndex={-1} aria-hidden readOnly value={user?.username ?? ""} />
          <div className="space-y-2">
            <Label htmlFor="reset-current">临时密码</Label>
            <PasswordInput id="reset-current" autoComplete="current-password" autoFocus value={current} onChange={(event) => setCurrent(event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="reset-next">新密码</Label>
            <PasswordInput id="reset-next" autoComplete="new-password" placeholder="至少 8 位" value={next} onChange={(event) => setNext(event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="reset-again">再输一次新密码</Label>
            <PasswordInput id="reset-again" autoComplete="new-password" value={again} onChange={(event) => setAgain(event.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" size="lg" loading={busy} disabled={!current || !next || !again}>
            保存新密码
          </Button>
        </form>
        <p className="mt-5 text-xs text-muted-foreground">临时密码忘了？可以先退出，在登录页点「忘记密码？」用绑定的手机号重新设置；没绑手机请联系客服。</p>
        <Button variant="ghost" size="sm" className="mt-2 -ml-2" onClick={signOut}>
          退出登录
        </Button>
      </div>
    </div>
  );
}
