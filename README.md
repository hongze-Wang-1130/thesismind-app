# ThesisMind 网站前端

ThesisMind（论心 · 写作助手）网站的前端源码：首页、写论文、我的论文、写作工作台、各类小工具、账户与钱包等客户看得到的页面。

技术栈：React 19 + TypeScript + Vite，样式用 Tailwind CSS，数据请求用 TanStack Query。

## 本地运行

需要 Node.js 22 及以上。

```bash
npm install
npm run dev          # http://localhost:5175
```

开发服务器会把 `/api` 转发到 `VITE_API_TARGET`（默认 `http://127.0.0.1:8000`）。没有本地接口服务时，可以指向线上接口，用自己注册的账号登录调试：

```bash
VITE_API_TARGET=https://www.thesismindai.cn npm run dev
```

注意：指向线上时，下单、付款、充值都是真实操作。

## 构建

```bash
npm run build                          # 类型检查 + 构建（输出到 dist/）
BUILD_TARGET=portal npm run build      # 网站产物（输出到 dist-portal/）
BUILD_TARGET=shell npm run build       # 前端部署包（输出到 dist-shell/，运行时读 /config.js）
npm run lint
```

## 目录

```
src/
  pages/        页面
  features/     按功能分的模块（写论文、工作台、小工具……）
  components/   通用组件（components/ui 是基础控件）
  lib/          接口请求、工具函数
  sites/        站点品牌（名称、标志、页脚链接）
public/         静态资源（校徽、示例文件等）
scripts/        代码检查脚本
```

## 参与改进

欢迎提 Issue 和 Pull Request。提交前请先跑一遍 `npm run build` 和 `npm run lint`，保证类型检查和构建都通过。

界面风格：主色黑白灰，磨砂玻璃材质、分段控件式选中态，动画克制；共用的材质类都在 `src/index.css`，新页面请复用，不要另起一套。
