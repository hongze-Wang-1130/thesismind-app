import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "@fontsource-variable/geist";
import "./index.css";
import App from "./App.tsx";
import { bootEmbedChrome } from "@/lib/embed";
import { captureInviteFromUrl } from "@/lib/invite";
import { installShellFetch } from "@/lib/shellFetch";

// 前端部署包（代理自己部署）：接口在平台的域名上，相对的 /api/… 请求补上平台地址。别的形态什么都不做。
installShellFetch();
// 白标嵌入（/embed/…）与托管分站：React 渲染之前先把上次记下的代理品牌落到标题栏、favicon、主色上，
// 平台自己的标题和图标不闪出来。直营站这一行什么都不做。
bootEmbedChrome();
// 邀请链接（?invite=码）落在哪一页都先记下来，过一会儿再注册也算这位邀请人（嵌入模式不记）
captureInviteFromUrl();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
