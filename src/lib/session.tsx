import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { clearSession, readSession, request, setAccountGateHandler, setUnauthorizedHandler, writeSession, type SessionUser } from "@/lib/api";
import { EMBED_MODE, appHref, routerPath } from "@/lib/embedMode";
import { forgetAccountDisabled, noteAccountDisabled, noteSessionExpired } from "@/lib/sessionNotice";

type SessionValue = {
  user: SessionUser | null;
  signedIn: boolean;
  /** 后台重置过密码、还没设新密码：重置时间（北京时间，可能为空串）；不用改是 null。要登录的页面据此先让人设新密码 */
  passwordReset: string | null;
  signIn: (token: string, user: SessionUser | null) => void;
  signOut: () => void;
  /** 设好新密码：换上服务端给的新令牌，“请先设置新密码”那一页收起 */
  completePasswordChange: (token: string) => void;
};

const SessionContext = createContext<SessionValue | null>(null);

/** 账号上的“必须先改密码”标记（/auth/me 带的）。白标嵌入不管它：嵌入账号由代理管，嵌入里也不能改密码。 */
function pendingReset(user: SessionUser | null): string | null {
  if (EMBED_MODE || !user?.must_change_password) return null;
  return user.password_reset_at || "";
}

/** “账号已停用”说明页的站内路径（App.tsx 里的路由） */
export const ACCOUNT_DISABLED_PATH = "/account-disabled";

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(() => readSession().user);
  const [token, setToken] = useState(() => readSession().token);
  const [passwordReset, setPasswordReset] = useState<string | null>(() => pendingReset(readSession().user));

  const signIn = useCallback((nextToken: string, nextUser: SessionUser | null) => {
    writeSession({ token: nextToken, user: nextUser });
    setToken(nextToken);
    setUser(nextUser);
    setPasswordReset(pendingReset(nextUser));
    // 换了账号登录成功：上一个账号的停用说明不再留着
    forgetAccountDisabled();
  }, []);

  const signOut = useCallback(() => {
    // 先清本地再通知服务端：网络不通时至少这台设备上已经退出了。
    // 这枚令牌要先记下、自己带上（2026-10-03 后台审计 P1-10）：以前清完才发，请求不带令牌，服务端吊销不了，退出以后令牌照样能用。
    // keepalive：退出后紧接着整页回首页，请求不能被页面跳转掐断。
    const current = readSession().token;
    clearSession();
    setToken("");
    setUser(null);
    setPasswordReset(null);
    if (current) {
      request("/auth/logout", { method: "POST", body: "{}", keepalive: true, headers: { Authorization: `Bearer ${current}` } }).catch(() => {});
    }
  }, []);

  const completePasswordChange = useCallback((nextToken: string) => {
    const saved = readSession();
    const nextUser = saved.user ? { ...saved.user, must_change_password: false, password_reset_at: "" } : null;
    writeSession({ token: nextToken || saved.token, user: nextUser });
    setToken(nextToken || saved.token);
    setUser(nextUser);
    setPasswordReset(null);
  }, []);

  useEffect(() => {
    // 任何一个接口回 403 password_change_required（后台刚重置了密码，2026-10-03 后台审计 P1-7）：记到会话里，
    // 要登录的页面先显示“请先设置新密码”。设好新密码之前发出去、之后才回来的请求不算（被拒的不是现在这枚令牌）：
    // 不然那一页刚收起又弹出来
    setAccountGateHandler("password_change_required", (detail, rejected) => {
      if (EMBED_MODE) return;
      const saved = readSession();
      if (rejected && rejected !== saved.token) return;
      if (saved.user) writeSession({ ...saved, user: { ...saved.user, must_change_password: true, password_reset_at: detail.reset_at || "" } });
      setPasswordReset(detail.reset_at || "");
    });
    // 账号被停用（403 account_disabled，2026-10-03 后台审计 P1-2）：清掉本机会话，整页去“账号已停用”说明页
    // （原因、联系客服都在那一页）。以前停用的客户点哪一页都是一句红字或“还没有论文单元”，顶栏照样是已登录。
    // 整页跳转而不是 navigate：这个回调发生在任意接口调用里，不在路由上下文中；顺带把内存里这个账号的数据一起丢掉。
    // 被拒的不是现在这枚令牌就不算（同 401）；登录、注册这类没带令牌的请求照常处理：用停用的账号登录也去说明页。
    // 白标嵌入同样跳（说明页在 /embed 下面，客服是代理）。
    setAccountGateHandler("account_disabled", (detail, rejected) => {
      if (rejected && rejected !== readSession().token) return;
      noteAccountDisabled(detail);
      clearSession();
      setToken("");
      setUser(null);
      setPasswordReset(null);
      if (routerPath() === ACCOUNT_DISABLED_PATH) return;
      window.location.assign(appHref(ACCOUNT_DISABLED_PATH));
    });
    return () => {
      setAccountGateHandler("password_change_required", null);
      setAccountGateHandler("account_disabled", null);
    };
  }, []);

  useEffect(() => {
    if (EMBED_MODE) {
      // 白标嵌入没有登录页：会话是代理换票换来的，过期了只能回代理网站重新打开。
      // 清掉会话，页面自己切到"登录已过期，请回到某某重新打开"（EmbedGate），不跳 /login。
      // 换票之前发出去的旧请求回来的 401 不算：它会把刚换到的新会话清掉。
      setUnauthorizedHandler((rejected) => {
        if (rejected && rejected !== readSession().token) return;
        clearSession();
        setToken("");
        setUser(null);
      });
      return () => setUnauthorizedHandler(null);
    }
    // 登录过期：清掉本地会话，整页跳到登录页并带上 ?next=，登录成功后回到原地址。
    // 用整页跳转而不是 navigate：这个回调发生在任意接口调用里，不在路由上下文中。
    // 托管分站（/s/<编号>/…）的地址带 basename：登录页要留在分站里，?next= 是站内路由路径（去掉 basename）。
    // 被拒的不是现在这枚令牌就不算（改密码时服务端吊销了全部登录、给本机换了新令牌：换之前发出去的请求回来 401，
    // 不能把刚换上的新会话清掉）。
    // 登录页要说清楚为什么回到这里（“登录已过期，请重新登录”）、账号替他填好（2026-10-03 后台审计 P2-13）：
    // 记在这个标签页的 sessionStorage 里带过去，账号不进地址栏。
    setUnauthorizedHandler((rejected) => {
      if (rejected && rejected !== readSession().token) return;
      const inside = routerPath();
      const onAuthPage = /^\/(login|register|reset-password)(\/|$|\?)/.test(inside);
      if (!onAuthPage) noteSessionExpired(readSession().user?.username || "");
      clearSession();
      setToken("");
      setUser(null);
      setPasswordReset(null);
      if (onAuthPage) return;
      const here = `${inside}${window.location.search}`;
      window.location.assign(`${appHref("/login")}?next=${encodeURIComponent(here)}`);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const value = useMemo(
    () => ({ user, signedIn: Boolean(token), passwordReset, signIn, signOut, completePasswordChange }),
    [user, token, passwordReset, signIn, signOut, completePasswordChange],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession 必须放在 SessionProvider 里面");
  return value;
}

/** 顶栏「退出」、个人中心「退出登录」：清会话后整页回首页（2026-10-03 后台审计 P2-13）。
 *  以前留在原页，要登录的页就把人送到 /login?next=原页——下一位在这台设备上登录的人会被带到上一位的页面
 *  （比如别人的论文单元）。淘宝、京东、GitHub 退出后都回首页。
 *  整页跳而不是 navigate：路由的跳转是低优先级的过渡更新，“已退出”那一下先渲染，要登录的页抢先把人送去登录页；
 *  整页加载顺带把内存里上一位的论文、余额这些缓存一起清掉。用 replace：后退不回到刚才那一页。 */
export function useSignOutToHome() {
  const { signOut } = useSession();
  return useCallback(() => {
    signOut();
    window.location.replace(appHref("/"));
  }, [signOut]);
}
