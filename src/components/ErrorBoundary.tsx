import { Component, useState, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, ChevronDown, Copy, RefreshCw } from "lucide-react";

import { SupportContact } from "@/components/SupportContact";
import { Button, buttonVariants } from "@/components/ui/button";
import { TextButton } from "@/components/ui/text-button";
import { Toaster, toast } from "@/components/ui/toast";
import { ApiError, readSession } from "@/lib/api";
import { EMBED_MODE, PARTNER_MODE, appHref, routerPath } from "@/lib/embedMode";
import { fmtBJSeconds } from "@/lib/time";
import { cn } from "@/lib/utils";

/** 页面出错时不再整页白屏（2026-10-03 后台审计 P1-1）。
 *
 *  以前全站没有错误边界：任何一页渲染时抛错（审计里是登录页 ?next= 被塞了外站地址），React 把整个应用卸掉，只剩白屏，
 *  没有刷新、没有回首页。现在两层（大厂的做法：“页面出错了” + 刷新 / 回首页 / 联系客服 + 错误号）：
 *  - App 最外层一层（scope="app"）：连顶栏都没了的时候兜底，整页；不依赖路由、会话这些上下文，链接都是整页跳转；
 *  - AppShell 的 <Outlet> 外面一层（scope="page"）：只换掉正文，顶栏和页脚还在，点别的页就恢复（resetKey 跟着路径变）。
 *
 *  错误号：接口报的错用服务端的请求号（ApiError.requestId，客服按它查日志），只显示前 12 位、复制的是全号；
 *  页面自己的错（没有请求号）现编一个 web- 开头的，和出错的页面、北京时间一起复制给客服。 */

type ErrorId = { short: string; full: string };

function errorIdOf(error: unknown): ErrorId {
  const requestId = error instanceof ApiError ? error.requestId : "";
  if (requestId) return { short: requestId.slice(0, 12), full: requestId };
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const id = `web-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  return { short: id, full: id };
}

type Props = { children: ReactNode; scope: "app" | "page"; resetKey?: string };
/** 出错了就有错误号；null = 正常渲染 */
type State = { id: ErrorId | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { id: null };

  static getDerivedStateFromError(error: unknown): State {
    return { id: errorIdOf(error) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(`[页面出错了] 错误号 ${this.state.id?.full ?? ""}`, error, info.componentStack);
  }

  componentDidUpdate(previous: Props) {
    // 正文出错以后点了顶栏里别的页：换页就重新渲染，不用整页刷新
    if (this.state.id && previous.resetKey !== this.props.resetKey) this.setState({ id: null });
  }

  render() {
    if (this.state.id) return <ErrorFallback id={this.state.id} scope={this.props.scope} />;
    return this.props.children;
  }
}

function ErrorFallback({ id, scope }: { id: ErrorId; scope: "app" | "page" }) {
  const [contact, setContact] = useState(false);
  const [at] = useState(() => fmtBJSeconds(Date.now()));
  // 平台直营、登录着：客服工单是正式渠道（订单、交付、售后都在那儿处理）；代理的站点客服是代理
  const ticket = !PARTNER_MODE && Boolean(readSession().token);

  async function copyId() {
    const text = `错误号 ${id.full} · ${routerPath()} · ${at}（北京时间）`;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("错误号已复制", "联系客服时贴给客服");
    } catch {
      toast.info("没能复制", `错误号 ${id.full}`);
    }
  }

  return (
    <div role="alert" className={cn("flex justify-center px-4 py-16", scope === "app" && "min-h-screen items-center bg-background")}>
      <div className="w-full max-w-md text-center">
        <AlertTriangle className="mx-auto size-10 text-warning" strokeWidth={1.5} aria-hidden />
        <h1 className="mt-4 text-xl font-semibold tracking-tight">页面出错了</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          这一页没能显示出来。刷新一下通常就好；还不行可以先回首页，或者把错误号发给客服。
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button className="rounded-full px-5" onClick={() => window.location.reload()}>
            <RefreshCw />
            刷新
          </Button>
          {/* 整页跳转：出错的这一页留下的状态一并丢掉。白标嵌入没有平台首页，回论文单元列表 */}
          <a href={appHref(EMBED_MODE ? "/projects" : "/")} className={cn(buttonVariants({ variant: "outline" }), "rounded-full px-5")}>
            {EMBED_MODE ? "回我的论文" : "回首页"}
          </a>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-body-sm text-muted-foreground">
          <span>
            错误号{" "}
            <span className="font-mono text-foreground" data-no-convert>
              {id.short}
            </span>
          </span>
          <TextButton onClick={() => void copyId()} aria-label="复制错误号">
            <Copy aria-hidden />
            复制
          </TextButton>
          <TextButton tone="default" aria-expanded={contact} onClick={() => setContact((value) => !value)}>
            联系客服
            <ChevronDown className={cn("transition-transform duration-200", contact && "rotate-180")} aria-hidden />
          </TextButton>
        </div>
        {contact && (
          <div className="bubble-in mt-3 space-y-3 rounded-2xl bg-muted/60 p-4 text-left text-sm">
            {ticket && (
              <a href={appHref("/support")} className="font-medium text-link underline-offset-4 hover:underline">
                给客服留言 ›
              </a>
            )}
            <SupportContact note="把错误号和出错前在做什么一起告诉客服。" />
          </div>
        )}
      </div>
      {/* 最外层兜底时整个应用（连同里面的提示条）都卸掉了：“已复制”要有地方显示 */}
      {scope === "app" && <Toaster />}
    </div>
  );
}
