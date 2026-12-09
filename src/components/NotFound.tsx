import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Compass, type LucideIcon } from "lucide-react";
import { Link, useLocation } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { EMBED_MODE } from "@/lib/embedMode";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import type { Catalog, Product } from "@/types";

/** 找不到的东西说清楚，不再悄悄把人弹走（2026-10-03 后台审计 P2-11、P1-11）：
 *  不认识的地址以前一律跳首页，旧链接、拼错的链接没有任何提示；不存在的论文单元只有一行灰字；
 *  没开放的工具点进去是一片空白。现在都是这一块：发生了什么 + 一两个去处（淘宝、京东、GitHub 的 404 都这么做）。 */
export function NotFoundPanel({
  icon: Icon = Compass,
  title,
  children,
  actions,
}: {
  icon?: LucideIcon;
  title: string;
  /** 一两句说明 */
  children: React.ReactNode;
  /** 去处：主按钮在前 */
  actions: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <Icon className="size-10 text-muted-foreground/60" strokeWidth={1.5} aria-hidden />
      <h1 className="mt-4 text-xl font-semibold tracking-tight">{title}</h1>
      <div className="mt-2 space-y-1 text-sm leading-6 text-muted-foreground">{children}</div>
      <div className="mt-6 flex flex-wrap justify-center gap-2">{actions}</div>
    </div>
  );
}

/** 主按钮 / 次按钮样式的站内链接（找不到页里的去处） */
export function PanelLink({ to, primary = false, children }: { to: string; primary?: boolean; children: React.ReactNode }) {
  return (
    <Link to={to} className={cn(buttonVariants({ variant: primary ? "default" : "outline" }), "rounded-full px-5")}>
      {children}
    </Link>
  );
}

/** 目录（backend/product_catalog.py）里登记了这个地址的功能：后台把没做出来的功能设成了开放、或者旧链接。
 *  目录多半已经在缓存里（顶栏用的同一份）；没有就最多等 1.5 秒——发版窗口里目录接口要重试十来秒，不能让人对着骨架屏干等，
 *  过了就按“没有这个页面”说，目录回来了再换成“还没开放”。 */
export function useCatalogProduct(path: string | null) {
  const catalog = useQuery({
    queryKey: ["catalog"],
    queryFn: () => api.get<Catalog>("/catalog"),
    staleTime: 5 * 60 * 1000,
    enabled: Boolean(path),
  });
  const [patient, setPatient] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setPatient(false), 1500);
    return () => window.clearTimeout(timer);
  }, []);
  const products = catalog.data?.products ?? [];
  const product: Product | undefined = path
    ? products.find((item) => item.route === path) ?? products.find((item) => (item.routes ?? []).includes(path))
    : undefined;
  return { product, loading: Boolean(path) && catalog.isLoading && patient };
}

/** 回首页 / 我的论文：找不到页的两个去处。白标嵌入没有平台首页，只给“我的论文” */
function HomeAndTheses() {
  const { signedIn } = useSession();
  if (EMBED_MODE) return <PanelLink to="/projects" primary>我的论文</PanelLink>;
  return (
    <>
      <PanelLink to="/" primary>
        回首页
      </PanelLink>
      {/* 没登录的人点“我的论文”只会被送去登录页（11-08 走查），给他看全部功能 */}
      {signedIn ? <PanelLink to="/projects">我的论文</PanelLink> : <PanelLink to="/features">看全部功能</PanelLink>}
    </>
  );
}

/** 不认识的地址（App.tsx 的 * 路由）。目录里有这个地址的（功能还没做出来，比如「毕设开发」）说“还没开放”。 */
export function NotFoundPage() {
  const { pathname } = useLocation();
  const { product, loading } = useCatalogProduct(pathname);
  if (loading) {
    return (
      <div>
        <BackLink />
        <Skeleton className="mx-auto mt-16 h-48 max-w-md rounded-2xl" />
      </div>
    );
  }
  // 左上角照样是全站同一个「返回」：站内点错进来的退回上一页，直接打开的回首页（白标嵌入回我的论文）
  if (product) {
    return (
      <div>
        <BackLink title={product.name} />
        <NotFoundPanel title={`「${product.name}」还没开放`} actions={<HomeAndTheses />}>
          {/* 没开放的功能目录里不给说明（代理防爬 2026-10-06），只说“还没开放” */}
          {product.summary && <p>{product.summary}</p>}
          <p>还在准备中，开放以后就能直接用。</p>
        </NotFoundPanel>
      </div>
    );
  }
  return (
    <div>
      <BackLink />
      <NotFoundPanel title="没有找到这个页面" actions={<HomeAndTheses />}>
        <p>地址可能输错了，或者这个页面已经搬走、下线了。</p>
      </NotFoundPanel>
    </div>
  );
}
