import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/** 构建目标：
 *
 * BUILD_TARGET=portal  网站（站点根目录）
 * BUILD_TARGET=shell   前端部署包：网站产物 + 运行时读 /config.js（接口地址等），不带 public/ 里的站点资源
 * 不设                 本地开发
 */
const target = process.env.BUILD_TARGET || "";

/** 按站点出包（多品牌，2026-10-22）：品牌在 src/sites/<站点>/（site.json + BrandMark.tsx），@site 指向这一次选的那套。
 *  门户默认海外站（SITE 不设）；前端部署包（shell）一律中性——代理拿去部署的包里不能有任何一个直营站点的品牌，
 *  设了 SITE 也不行（构建直接报错，免得手滑打出带平台名的包）。管理端照旧跟默认站点。 */
const SITES_DIR = path.resolve(__dirname, "./src/sites");
const DEFAULT_SITE = "thesismind";
const NEUTRAL_SITE = "neutral";
const site = (() => {
  const wanted = (process.env.SITE || "").trim();
  if (target === "shell") {
    if (wanted && wanted !== NEUTRAL_SITE) throw new Error(`前端部署包只能用中性站点（SITE=${NEUTRAL_SITE}），不能是 ${wanted}`);
    return NEUTRAL_SITE;
  }
  const chosen = wanted || DEFAULT_SITE;
  if (!fs.existsSync(path.join(SITES_DIR, chosen, "site.json"))) throw new Error(`没有站点 ${chosen}：src/sites/${chosen}/site.json 不存在`);
  return chosen;
})();

const TARGETS: Record<string, { base: string; outDir: string; entry: string }> = {
  portal: { base: "/", outDir: "dist-portal", entry: "index.html" },
  shell: { base: "/", outDir: "dist-shell", entry: "index.html" },
};

const chosen = TARGETS[target];

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json",
  ".wasm": "application/wasm",
};

/** 画布只许同源（和线上 deploy/nginx-frontend-locations.conf 的 location /drawio/ 同一份 CSP，2026-10-06 防泄露 B10）：
 *  本机开发也带上，画布里谁想连外部（日志、服务端导出、Google 字体……）开发时就能看到被拦。 */
const DRAWIO_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
  "font-src 'self' data:; connect-src 'self' data: blob:; media-src 'self' data: blob:; frame-src 'self' data: blob:; worker-src 'self' blob:; " +
  "child-src 'self' data: blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self' https: http://localhost:*";

/** 开发时把 draw.io 静态包挂在 /drawio/。
 *
 * 线上它由前端机 nginx 单独托管（deploy/publish-drawio.sh 推送），不进构建产物：
 * 150MB 的形状库跟着每次发版一起打包没有意义。本地放在 webapp/drawio-local/
 * （已 gitignore），没有就提示怎么拿。 */
function drawioDevServer(): Plugin {
  const root = path.resolve(__dirname, "./drawio-local");
  return {
    name: "thesis-drawio-dev-server",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url || "").split("?")[0];
        if (!url.startsWith("/drawio/")) return next();
        const relative = decodeURIComponent(url.slice("/drawio/".length)) || "index.html";
        const file = path.resolve(root, relative);
        if (!file.startsWith(root)) {
          res.statusCode = 403;
          return res.end();
        }
        if (!fs.existsSync(root)) {
          res.statusCode = 503;
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          return res.end("本地缺少 draw.io 静态包：运行 bash deploy/publish-drawio.sh --local 下载到 webapp/drawio-local/");
        }
        if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return next();
        res.setHeader("Content-Type", MIME[path.extname(file).toLowerCase()] || "application/octet-stream");
        res.setHeader("Content-Security-Policy", DRAWIO_CSP);
        fs.createReadStream(file).pipe(res);
      });
    },
  };
}

/** 入口页 index.html 的说明都写在这里，index.html 里一行注释都不留（2026-10-06 防泄露 B10）：
 *  入口页原样发给每个访客、也进代理的前端部署包，以前的注释点名了 React、Vite、src/brand.tsx、src/lib/embed.tsx，
 *  别人一看就知道我们用的什么框架。下面 stripHtmlComments() 构建时再把 HTML 注释清一遍，防有人又写回去。
 *
 *  - 第一段内联脚本：主题先于页面脚本落地，刷新不闪白。偏好存在 localStorage 的 thesis-theme；"system" 是「自动」：
 *    按本机时间，晚 7 点到早 7 点深色（与 src/lib/theme.ts 同一条规则）。
 *  - 标题、介绍、分享卡片里的 __BRAND_…__ 占位：构建时换成 src/brand.tsx 里的常量（下面的 brandHtml），改品牌只改那一个文件。
 *  - 第二段内联脚本：白标嵌入（/embed/…）与托管分站（/s/<编号>/…、子域名 / 自有域名、前端部署包）是代理的品牌——平台的
 *    标题、图标、一句话介绍和分享卡片一出现就先拿掉（App 内浏览器分享时会读它们），页面起来后换成代理的（src/lib/embed.tsx）。 */
function stripHtmlComments(): Plugin {
  return {
    name: "thesis-strip-html-comments",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        return html.replace(/<!--[\s\S]*?-->\s*/g, "");
      },
    },
  };
}

/** 品牌只写在 src/sites/<站点>/site.json 一处：入口页里的 __BRAND_NAME__、__BRAND_PAGE_TITLE__ 这类占位，开发和构建时都
 *  换成这次所选站点的值（src/brand.tsx 从同一份文件导出常量）。读不到某个占位就直接报错，宁可构建失败也不把 __BRAND_…__
 *  发到线上。 */
function brandHtml(): Plugin {
  const file = path.join(SITES_DIR, site, "site.json");
  const read = (): Record<string, string> => {
    const data = JSON.parse(fs.readFileSync(file, "utf-8")) as Record<string, unknown>;
    const text = (key: string) => String(data[key] ?? "");
    return {
      BRAND_NAME: text("name"), BRAND_CN: text("nameCn"), BRAND_SLOGAN: text("slogan"), BRAND_TAGLINE: text("tagline"),
      BRAND_PAGE_TITLE: text("pageTitle"), BRAND_DESCRIPTION: text("description"), BRAND_DOMAIN: text("domain"),
      BRAND_WATERMARK: text("watermark"),
    };
  };
  const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return {
    name: "thesis-brand-html",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        const values = read();
        return html.replace(/__(BRAND_[A-Z_]+)__/g, (_, name: string) => {
          if (!(name in values)) throw new Error(`index.html 里的 __${name}__ 在站点 ${site} 的 site.json 里没有对应的值`);
          return escape(values[name]);
        });
      },
    },
  };
}

/** 前端部署包的产物：入口页先同步加载 /config.js（应用脚本之前），再加一份代理自己的 /custom.css；
 *  去掉平台的标题和图标（React 起来后换成代理的品牌）；带一份占位 config.js 和空的 custom.css、预置头像。 */
function shellBuild(): Plugin {
  const avatars = path.resolve(__dirname, "./public/avatars");
  return {
    name: "thesis-shell-build",
    apply: "build",
    transformIndexHtml: {
      // post：等 vite 把产物的 <script>、<link> 插进去以后再改，custom.css 才能排在应用样式后面（后加载的覆盖先加载的）
      order: "post",
      handler(html) {
        return html
          .replace(/<link rel="icon"[^>]*>\s*/, "")
          // 冷启动品牌页（index.css 的 .boot-splash）里平台的标识：部署包里只留活动指示器
          .replace(/<svg class="boot-mark"[\s\S]*?<\/svg>\s*/, "")
          .replace(/<title>[^<]*<\/title>/, "<title>…</title>")
          // 平台的一句话介绍和分享卡片（brandHtml 填的）也不能跟着代理的部署包出去
          .replace(/\s*<meta (?:name="description"|property="og:[a-z_:]+")[^>]*>/g, "")
          .replace("<head>", '<head>\n    <script src="/config.js"></script>')
          .replace("</head>", '  <link rel="stylesheet" href="/custom.css" />\n  </head>');
      },
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "config.js",
        source: '// 占位：在代理后台下载前端部署包时会换成你自己的（apiBase 平台接口地址、agentCode 代理编号）\nwindow.THESIS_SHELL_CONFIG = { apiBase: "", agentCode: "" };\n',
      });
      this.emitFile({ type: "asset", fileName: "custom.css", source: "/* 你自己的样式：在页面样式之后加载，写在这里的会覆盖默认样式。 */\n" });
      if (fs.existsSync(avatars)) {
        for (const name of fs.readdirSync(avatars)) {
          const file = path.join(avatars, name);
          if (fs.statSync(file).isFile()) this.emitFile({ type: "asset", fileName: `avatars/${name}`, source: fs.readFileSync(file) });
        }
      }
      // 小工具的示例数据（问卷数据分析、统计分析的“用示例数据试一试”）：同源取 /samples/…，部署包里也要有
      const samples = path.resolve(__dirname, "./public/samples");
      if (fs.existsSync(samples)) {
        for (const name of fs.readdirSync(samples)) {
          const file = path.join(samples, name);
          if (fs.statSync(file).isFile()) this.emitFile({ type: "asset", fileName: `samples/${name}`, source: fs.readFileSync(file) });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), drawioDevServer(), brandHtml(), stripHtmlComments(), ...(target === "shell" ? [shellBuild()] : [])],
  base: chosen?.base ?? "/",
  // 部署包才认 /config.js（lib/embedMode.ts）；别的产物里这段代码直接被删掉
  define: { __SHELL_BUILD__: JSON.stringify(target === "shell") },
  publicDir: target === "shell" ? false : "public",
  resolve: {
    // @site 写在 @ 前面：别名按顺序匹配，"@site/…" 不能被 "@" 先吃掉
    alias: [
      { find: /^@site\//, replacement: `${path.join(SITES_DIR, site).replace(/\\/g, "/")}/` },
      { find: "@", replacement: path.resolve(__dirname, "./src") },
    ],
  },
  server: {
    port: 5175,
    // 开发时直接打后端，省得再开一个代理；生产是同源的 /api/v1。
    proxy: {
      "/api": { target: process.env.VITE_API_TARGET || "http://127.0.0.1:8000", changeOrigin: true },
    },
  },
  build: {
    outDir: chosen?.outDir ?? "dist",
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: chosen
        ? { [target]: path.resolve(__dirname, chosen.entry) }
        : { index: path.resolve(__dirname, "index.html") },
    },
  },
});
