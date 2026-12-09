import { SiteHome } from "@/components/EmbedViews";

/** 代理分站的首页（2026-12-06 入口收拢）：和主站一样是纯介绍（components/EmbedViews 的 SiteHome），按钮去写论文页
 *  （/projects/new，那里顶上「普通版 | 高级版」；高级版按这家代理在平台管理端的开关，partners/site_composer，默认关）。
 *  以前开了分站开始框时首屏是开始框，现在不再有这一种。 */
export function SiteHomeStart() {
  return <SiteHome />;
}
