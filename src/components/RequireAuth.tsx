import { Navigate, useLocation } from "react-router-dom";

import { EmbedExpired } from "@/components/EmbedViews";
import { PasswordChangeRequired } from "@/features/account/PasswordChangeRequired";
import { EMBED_MODE } from "@/lib/embedMode";
import { useSession } from "@/lib/session";

/** 需要登录的页面外面套这一层：没登录就送去登录页，带上原地址，登录完回来。
 *
 * 以前是在原地嵌一张登录卡。那样"我该登录"和"这系统把我的东西弄丢了"两种感受
 * 分不清，而且每个页面的登录长得都不一样。现在只有一个登录页（pages/AuthPage.tsx）。
 *
 * 这一层只是引导。真正的边界在服务端：所有业务接口都要令牌，没登录的请求一律 401。
 *
 * 白标嵌入没有登录页（会话只能由代理换票换来）：没登录就是"登录已过期，请回到某某重新打开"。
 *
 * 后台重置过密码、还没设新密码的账号（2026-10-03 后台审计 P1-7）：不管点开哪一页，先显示“请先设置新密码”，设好了
 * 原地接着看这一页（服务端在这之前对别的接口一律回 403 password_change_required）。
 */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { signedIn, passwordReset } = useSession();
  const location = useLocation();
  if (signedIn) return passwordReset !== null && !EMBED_MODE ? <PasswordChangeRequired resetAt={passwordReset} /> : <>{children}</>;
  if (EMBED_MODE) return <EmbedExpired />;
  const next = encodeURIComponent(location.pathname + location.search);
  return <Navigate to={`/login?next=${next}`} replace />;
}
