import { useQuery } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { ApiError, api, apiUrl } from "@/lib/api";
import {
  brandThemeCss,
  frameVerdict,
  letterMarkDataUrl,
  normalizeBrand,
  safeLink,
  type EmbedBrand,
  type FrameVerdict,
} from "@/lib/embedBrand";
import {
  EMBED_MODE,
  PARTNER_MODE,
  SHELL_CONFIG_ERROR,
  SITE_LOOKUP,
  SITE_MODE,
  SITE_SESSION_SUFFIX,
  setEmbedTitle,
  setSiteCode,
  siteCode,
} from "@/lib/embedMode";
import { useSession } from "@/lib/session";

/** 代理品牌：白标嵌入（docs/white_label_embed.md §3、§4）与托管分站（docs/agent_program.md §3）。
 *
 *  **嵌入**：品牌来自两处——换票（POST /embed/exchange）当场给一份，之后每次打开页面再按会话读一次
 *  （GET /embed/brand）。两份都存在 localStorage 的 thesis-embed-context-v1 里——和会话分开放：
 *  会话过期被清掉以后，过期页还得知道代理叫什么、回哪里去。
 *
 *  **分站**：品牌按分站编号或浏览器里的域名公开读（GET /embed/brand/public?agent= / ?host=），不用登录；
 *  存在 thesis-site-context-v1:<编号> 里，下次打开先用存的、再在后台刷新，不闪平台的标题和图标。
 *  登录以后再按会话读一次这位客户自己归哪家、什么计费（GET /embed/brand）：只有他就是这家分站的客户、
 *  而且这家是预存模式，充值才指向代理的联系卡片；其余照旧在平台充值。
 *
 *  直营模式下这里什么都不做：useEmbed() 返回 embed=false、site=false，不发请求、不碰标题和配色。
 */

type StoredContext = { brand: EmbedBrand | null; return_url: string; site_enabled?: boolean; code?: string };

const CONTEXT_KEY = EMBED_MODE ? "thesis-embed-context-v1" : `thesis-site-context-v1:${SITE_SESSION_SUFFIX}`;

function readContext(): StoredContext {
  if (!PARTNER_MODE) return { brand: null, return_url: "" };
  try {
    const raw = localStorage.getItem(CONTEXT_KEY);
    const value = raw ? JSON.parse(raw) : null;
    if (value && typeof value === "object") {
      return {
        brand: normalizeBrand(value.brand),
        return_url: safeLink(value.return_url),
        site_enabled: value.site_enabled !== false,
        code: typeof value.code === "string" ? value.code : "",
      };
    }
  } catch {
    // 私密窗口、禁用站点数据、损坏的 JSON：当作什么都不知道
  }
  return { brand: null, return_url: "" };
}

function writeContext(context: StoredContext) {
  try {
    localStorage.setItem(CONTEXT_KEY, JSON.stringify(context));
  } catch {
    /* 存不下就只在这一页有效 */
  }
}

// ── 标题栏、favicon、主色落到页面上 ─────────────────────────────────────────────────────

const BLANK_ICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"/>')}`;

function setFavicon(href: string, type: string) {
  let link = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  if (type) link.type = type;
  else link.removeAttribute("type");
  link.href = href;
}

/** 把品牌落到标题、favicon、主色上。brand 为空时先把平台的标识藏起来（标题"…"、空白图标），不留平台痕迹。 */
function applyEmbedChrome(brand: EmbedBrand | null) {
  if (!PARTNER_MODE) return;
  setEmbedTitle(brand?.name || "");
  if (brand?.logo_url) setFavicon(apiUrl(brand.logo_url), "");
  else if (brand?.name) setFavicon(letterMarkDataUrl(brand.name, brand.primary_color), "image/svg+xml");
  else setFavicon(BLANK_ICON, "image/svg+xml");
  const id = "embed-brand-theme";
  const css = brand?.primary_color ? brandThemeCss(brand.primary_color) : "";
  let style = document.getElementById(id) as HTMLStyleElement | null;
  if (!css) {
    style?.remove();
    return;
  }
  if (!style) {
    style = document.createElement("style");
    style.id = id;
    document.head.appendChild(style);
  }
  style.textContent = css;
}

/** main.tsx 在 React 渲染之前调一次：上次存下的品牌先落上去，免得平台的标题和图标闪一下。 */
export function bootEmbedChrome() {
  if (!PARTNER_MODE) return;
  applyEmbedChrome(readContext().brand);
}

// ── React 这一层 ────────────────────────────────────────────────────────────────────────

/** 分站现在能不能用：ready 正常；loading 第一次打开、品牌还在读；missing 没有这个站点；closed 站点暂停；
 *  error 读品牌时网络出错（本地也没存过）；config 前端部署包的 config.js 写错了。嵌入和直营永远是 ready。 */
export type SiteStatus = "ready" | "loading" | "missing" | "closed" | "error" | "config";

type EmbedValue = {
  /** 是不是嵌入模式（页面加载时定下，不会变） */
  embed: boolean;
  /** 是不是托管分站（路径分站、子域名、自有域名、前端部署包） */
  site: boolean;
  brand: EmbedBrand | null;
  /** 代理名；不知道时是空串 */
  name: string;
  /** 会话过期页"回到代理网站"的地址（https，已校验）；没有就是空串 */
  returnUrl: string;
  /** 品牌还在读（会话在、本地没存品牌）：先别露出工作台 */
  loading: boolean;
  frame: FrameVerdict;
  siteStatus: SiteStatus;
  /** 充值找代理（联系卡片）而不是平台：嵌入一律是；分站只有"这家的预存客户"才是 */
  partnerTopUp: boolean;
  /** 换票成功后记下品牌与回跳地址，返回洗过的品牌 */
  remember: (brand: unknown, returnUrl: unknown) => EmbedBrand | null;
};

const DIRECT: EmbedValue = {
  embed: false,
  site: false,
  brand: null,
  name: "",
  returnUrl: "",
  loading: false,
  frame: "top",
  siteStatus: "ready",
  partnerTopUp: false,
  remember: () => null,
};

const EmbedContext = createContext<EmbedValue>(DIRECT);

/** 换票页（/embed/start）：旧会话马上要被新票据换掉，不拿旧令牌去读品牌。 */
const ON_START_PAGE = EMBED_MODE && /^\/embed\/start\/?$/.test(window.location.pathname);

function EmbedModeProvider({ children }: { children: React.ReactNode }) {
  const { signedIn, user } = useSession();
  const [context, setContext] = useState<StoredContext>(readContext);

  // 每次打开页面按会话再读一次品牌：代理在后台改了名字、主色、客服，下一次打开就生效。
  // 键里带上用户：换票换了人，不能拿上一个人的缓存。
  const live = useQuery({
    queryKey: ["embed-brand", user?.id ?? 0],
    queryFn: () => api.get<unknown>("/embed/brand"),
    enabled: signedIn && !ON_START_PAGE,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (!live.data) return;
    setContext((current) => {
      const next = { ...current, brand: normalizeBrand(live.data, current.brand) };
      writeContext(next);
      return next;
    });
  }, [live.data]);

  useEffect(() => {
    applyEmbedChrome(context.brand);
  }, [context.brand]);

  const remember = useCallback((brand: unknown, returnUrl: unknown) => {
    const next: StoredContext = { brand: normalizeBrand(brand), return_url: safeLink(returnUrl) };
    writeContext(next);
    setContext(next);
    applyEmbedChrome(next.brand);
    return next.brand;
  }, []);

  // 读过一次就算有结论（直营客户的令牌读品牌是 404，也是结论）：本地没存品牌、又还没读完，才算"还在读"
  const loading = !context.brand && signedIn && !ON_START_PAGE && !live.isFetched;
  // 还在读时先说"不知道"；读完了还不知道代理登记了哪些域名，就按一个都没登记算（被框着就只给品牌页）
  const frame = frameVerdict(context.brand?.allowed_origins ?? (loading ? null : []));

  const value = useMemo<EmbedValue>(
    () => ({
      embed: true,
      site: false,
      brand: context.brand,
      name: context.brand?.name || "",
      returnUrl: context.return_url,
      loading,
      frame,
      siteStatus: "ready",
      partnerTopUp: true,
      remember,
    }),
    [context, loading, frame, remember],
  );
  return <EmbedContext.Provider value={value}>{children}</EmbedContext.Provider>;
}

type PublicBrandReply = Record<string, unknown> & { code?: string; site_enabled?: boolean };

function SiteModeProvider({ children }: { children: React.ReactNode }) {
  const { signedIn, user } = useSession();
  const [context, setContext] = useState<StoredContext>(readContext);

  // 公开品牌：按编号（路径分站、部署包）或域名（子域名、自有域名）。404 = 没有这个站点，不重试
  const site = useQuery({
    queryKey: ["site-brand", SITE_LOOKUP],
    queryFn: () => api.get<PublicBrandReply>(`/embed/brand/public?${SITE_LOOKUP}`),
    enabled: Boolean(SITE_LOOKUP) && !SHELL_CONFIG_ERROR,
    staleTime: 5 * 60 * 1000,
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });
  // 登录后：这位客户自己归哪家、什么计费（决定充值入口指向平台还是代理）。直营客户是 404，也是结论
  const mine = useQuery({
    queryKey: ["embed-brand", user?.id ?? 0],
    queryFn: () => api.get<Record<string, unknown>>("/embed/brand"),
    enabled: signedIn,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (!site.data) return;
    const code = String(site.data.code || "");
    setSiteCode(code);
    setContext((current) => {
      const next: StoredContext = {
        brand: normalizeBrand(site.data, current.brand),
        return_url: "",
        site_enabled: site.data.site_enabled !== false,
        code,
      };
      writeContext(next);
      return next;
    });
  }, [site.data]);

  useEffect(() => {
    // 存过的编号先用上：域名分站第一次打开时还要等接口，第二次打开起马上就能注册
    if (context.code) setSiteCode(context.code);
    applyEmbedChrome(context.brand);
  }, [context.brand, context.code]);

  const missing = site.error instanceof ApiError && site.error.status === 404;
  let siteStatus: SiteStatus;
  if (SHELL_CONFIG_ERROR) siteStatus = "config";
  else if (!SITE_LOOKUP || missing) siteStatus = "missing";
  else if (site.data) siteStatus = site.data.site_enabled === false ? "closed" : "ready";
  else if (context.brand) siteStatus = context.site_enabled === false ? "closed" : "ready";
  else siteStatus = site.isError ? "error" : "loading";

  const prepaidHere =
    Boolean(mine.data) && String(mine.data?.code || "") === siteCode() && String(mine.data?.billing_mode || "") === "prepaid";

  const value = useMemo<EmbedValue>(
    () => ({
      embed: false,
      site: true,
      brand: context.brand,
      name: context.brand?.name || "",
      returnUrl: "",
      loading: siteStatus === "loading",
      frame: "top",
      siteStatus,
      partnerTopUp: prepaidHere,
      remember: () => context.brand,
    }),
    [context.brand, siteStatus, prepaidHere],
  );
  return <EmbedContext.Provider value={value}>{children}</EmbedContext.Provider>;
}

/** 放在 SessionProvider 里面、路由外面。直营模式下只是原样渲染子组件。 */
export function EmbedProvider({ children }: { children: React.ReactNode }) {
  if (EMBED_MODE) return <EmbedModeProvider>{children}</EmbedModeProvider>;
  if (SITE_MODE) return <SiteModeProvider>{children}</SiteModeProvider>;
  return <>{children}</>;
}

export function useEmbed(): EmbedValue {
  return useContext(EmbedContext);
}
