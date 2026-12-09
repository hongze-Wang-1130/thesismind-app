/** 品牌常量：按站点出包（多品牌，2026-10-22）。
 *
 * 一份代码出几套包：每个站点的品牌在 src/sites/<站点>/ 下（site.json 是文案和联系方式，BrandMark.tsx 是标识），
 * 构建时按 SITE 选一套（vite.config.ts 的 @site 别名；门户默认海外站，前端部署包 BUILD_TARGET=shell 一律用 neutral——
 * 代理拿去部署的包里不能有任何一个直营站点的名字、域名、标识、联系方式）。其余地方一律引用这几个常量，不要再手写品牌；
 * 网页标签标题和分享卡片（index.html 里 __BRAND_PAGE_TITLE__ 这类占位）构建时也从同一份 site.json 取（brandHtml）。
 *
 * 代理形态（白标嵌入、托管分站、部署包，PARTNER_MODE）页面上用的是代理自己的品牌（lib/embed.tsx 运行时取），这里的常量
 * 在那几种形态下不该出现；中性包里它们本来就是空的。
 *
 * 海外站的名字定为「ThesisMind」、中文副名「论心」（2026-09-17）；2026-10-03 起副标题是「写作助手」、系统文案不说用了 AI。
 */
import site from "@site/site.json";
import { BrandMark as SiteMark } from "@site/BrandMark";

/** 这一套包是哪个站点（thesismind / neutral / …）：运行时和后端 /api/v1/site 的 code 对一下，防止部署错包 */
export const SITE_CODE: string = site.code;
export const BRAND_NAME: string = site.name;
export const BRAND_CN: string = site.nameCn;
/** 一句话说清这是什么 */
export const BRAND_SLOGAN: string = site.slogan;
export const BRAND_TAGLINE: string = site.tagline;
/** 浏览器标签页、分享卡片的标题 */
export const BRAND_PAGE_TITLE: string = site.pageTitle;
/** 搜索结果和分享卡片里的一句话介绍（不说论文、不说 AI） */
export const BRAND_DESCRIPTION: string = site.description;
/** 网站域名：水印兜底文字、海报上用 */
export const BRAND_DOMAIN: string = site.domain;
/** 导出图片上的水印兜底文字（正常以服务端给的为准） */
export const BRAND_WATERMARK: string = site.watermark;

/** 标识（颜色继承父元素）。读屏念品牌名；中性包没有名字就不念。 */
export function BrandMark({ className = "size-7" }: { className?: string }) {
  return <SiteMark className={className} label={BRAND_NAME} />;
}

/** 页脚那一行联系方式。留空的不显示；微信填二维码图片地址（点开看图）或公众号链接。
 *
 *  直营站照旧显示（用户 10-03 定的："下面的GitHub等联系方式留着"），写在那个站点的 site.json 里。前端部署包是代理拿去部署在
 *  自己服务器上的：平台主人的邮箱、GitHub、X 一个字都不能带进去（2026-10-06 防泄露 B10）——部署包用的中性站点这一项是空的，
 *  产物里搜不到。托管分站、白标嵌入用的是直营站同一份产物，运行时按 PARTNER_MODE 不显示（SiteFooter、SupportContact）。 */
export type FooterContact = { kind: "email" | "wechat" | "github" | "x" | "zhihu" | "xiaohongshu"; label: string; href: string };
export const FOOTER_CONTACTS: FooterContact[] = site.footerContacts as FooterContact[];
