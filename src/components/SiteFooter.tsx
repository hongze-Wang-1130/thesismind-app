import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { BRAND_NAME, type FooterContact } from "@/brand";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { useSupportContacts } from "@/features/support/contacts";
import { api } from "@/lib/api";
import { useVisibleProducts } from "@/lib/partnerHidden";
import { bjNowParts } from "@/lib/time";
import { toast } from "@/components/ui/toast";
import { cn as cn2 } from "@/lib/utils";
import { productEntry, type Catalog, type Category, type Product } from "@/types";

/** 站点页脚，照着苹果官网的底部来：先是脚注把话说清楚，再是整站目录，
 * 然后一行"还有别的方式"，最后是版权、法律链接和地区。
 *
 * 目录来自服务端（backend/product_catalog.py）：上线一个功能这里自动多一行，
 * 分类两组一列，和顶部菜单是同一份数据。帮助与客服、关于这两组是站点自己的，写死。
 * 客服的入口照大厂的放法（京东、淘宝的页脚都有“联系客服 / 帮助中心”）：这里是其中一处，另外是右下角悬浮按钮、
 * 头像菜单「帮助与客服」和出问题的地方（2026-10-09）。社区（论坛）同日去掉。
 */

// 正文里的 ¹ ² * 指的就是这里的条目，编号要对得上。
const NOTES = [
  "1. 参考文献来自指定学术平台上真实已发表的条目，逐条查到出处后锁定；查不到出处的条目不会写进正文，也不会出现在文末列表。",
  "2. 封面与声明页按学校上传的模板原样保留，其余部分按格式参数逐项设定；交付前按同一份参数复核一遍。",
  "3. 生成在服务器上进行，关闭页面不影响；用时与篇幅、文献数量和学校模板的复杂程度有关。",
  "4. 标注「即将上线」的功能尚未上线，目录中的说明是规划中的形态，以上线时的实际功能为准。",
  "生成的内容标有“AI 生成 · 仅供参考”，只是写作参考，详见《免责声明》。",
  "订单、交付与售后的问题请给客服留言。留言记录会保留，作为处理与退款的依据。",
];

type FootLink = { to: string; label: string };

// 「账户」不单列：一键生成已在目录里，个人中心走顶栏头像
const SITE_GROUPS: { title: string; links: FootLink[] }[] = [
  {
    title: "帮助与客服",
    links: [
      { to: "/support", label: "联系客服" },
      { to: "/partner", label: "代理合作" },
    ],
  },
  {
    title: `关于${BRAND_NAME}`,
    links: [
      { to: "/legal/privacy", label: "隐私政策" },
      { to: "/legal/terms", label: "使用条款" },
      { to: "/legal/disclaimer", label: "免责声明" },
      { to: "/legal/refunds", label: "销售与退款" },
      { to: "/legal", label: "法律信息" },
    ],
  },
];

const LEGAL_BAR: FootLink[] = [
  { to: "/legal/privacy", label: "隐私政策" },
  { to: "/legal/terms", label: "使用条款" },
  { to: "/legal/disclaimer", label: "免责声明" },
  { to: "/legal/refunds", label: "销售与退款" },
  { to: "/legal", label: "法律信息" },
];

/** 联系方式图标，单色线条，跟随文字颜色。 */
function ContactIcon({ kind }: { kind: FooterContact["kind"] }) {
  const common = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (kind) {
    case "email":
      return <svg {...common}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>;
    case "wechat":
      return <svg {...common}><path d="M9.5 4C5.9 4 3 6.5 3 9.6c0 1.7.9 3.2 2.3 4.2L4.6 16l2.5-1.3c.8.2 1.6.4 2.4.4h.5" /><path d="M14.5 8C18 8 21 10.3 21 13.2c0 1.5-.8 2.9-2 3.8l.6 2-2.2-1.1c-.9.3-1.9.5-2.9.5-3.5 0-6.5-2.3-6.5-5.2S11 8 14.5 8Z" /></svg>;
    case "github":
      return <svg {...common}><path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" /></svg>;
    case "x":
      return <svg {...common}><path d="M4 4l16 16M20 4 4 20" /></svg>;
    case "zhihu":
      return <svg {...common}><path d="M4 5h9M6 5v6a7 7 0 0 1-2 5M6 11h7l-3 8M13 11l3 8M16 5h4v14h-2l-1.5-2H16z" /></svg>;
    default:
      return <svg {...common}><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M7 15V9m3 6V9l4 6V9m3 6V9" /></svg>;
  }
}

// 一排 36px 的圆钮挨得近（gap 4px）：热区只往上下扩到 44px，左右不扩，免得互相盖住（11-08 走查）
const contactButton = "relative inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] hover:bg-accent hover:text-foreground";

/** 一行联系方式，苹果页脚那种一排细线图标：邮箱点一下复制地址，微信点开一张小二维码，
 * 其余是普通外链。单独占一行，放在版权栏上面，不挤版权文字。
 * 邮箱、微信二维码用后台「客服联系方式」里通用那组（features/support/contacts.ts），没配、取不到退回 brand.tsx 的常量。 */
function ContactRow() {
  const { footer: items } = useSupportContacts();
  const [qrOpen, setQrOpen] = useState(false);
  const qrHolder = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!qrOpen) return;
    const close = (event: MouseEvent) => {
      if (!qrHolder.current?.contains(event.target as Node)) setQrOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [qrOpen]);
  if (!items.length) return null;

  const copyEmail = async (href: string) => {
    const address = href.replace(/^mailto:/, "");
    try {
      await navigator.clipboard.writeText(address);
      toast.success("邮箱已复制", address);
    } catch {
      window.location.href = href;
    }
  };

  return (
    <ul className="flex items-center gap-1">
      {items.map((item) => {
        if (item.kind === "email") {
          return (
            <li key={item.kind}>
              <button type="button" aria-label={`复制邮箱 ${item.href.replace(/^mailto:/, "")}`} title="点击复制邮箱" className={contactButton} onClick={() => copyEmail(item.href)}>
                <ContactIcon kind={item.kind} />
              </button>
            </li>
          );
        }
        if (item.kind === "wechat") {
          return (
            <li key={item.kind} ref={qrHolder} className="relative">
              <button type="button" aria-label="微信二维码" aria-expanded={qrOpen} title="微信" className={contactButton} onClick={() => setQrOpen((open) => !open)}>
                <ContactIcon kind={item.kind} />
              </button>
              {qrOpen && (
                <div className="glass-panel announce-in absolute bottom-full left-1/2 z-30 mb-2 w-44 -translate-x-1/2 rounded-2xl p-3 shadow-lg">
                  <img src={item.href} alt="微信二维码" className="aspect-square w-full rounded-lg bg-white object-contain" />
                  <p className="mt-2 text-center text-xs text-muted-foreground">微信扫一扫</p>
                </div>
              )}
            </li>
          );
        }
        return (
          <li key={item.kind}>
            <a href={item.href} target="_blank" rel="noreferrer" aria-label={item.label} title={item.label} className={contactButton}>
              <ContactIcon kind={item.kind} />
            </a>
          </li>
        );
      })}
    </ul>
  );
}


// 页脚的字是 12px：hit-area 把可点范围往外扩（index.css），触屏上的竖向间距也跟着放大，热区不互相盖住（11-08 走查）
const linkClass = "hit-area hover:text-foreground hover:underline underline-offset-4";

/** 站点的备案信息（后台「站点 → 运营主体与备案」填的，/api/v1/site 给出；代理的站不给）。
 *  国内备案的网站要在首页底部显示 ICP 备案号并链到工信部查询页；公安备案号同理链到公安部查询页。 */
type Filing = { icp?: string; icp_url?: string; police?: string; police_url?: string };

function FilingLinks() {
  const { data } = useQuery({
    queryKey: ["site-public"],
    queryFn: () => api.get<{ filing?: Filing }>("/site"),
    staleTime: 30 * 60 * 1000,
    meta: { quiet: true },
  });
  const filing = data?.filing;
  if (!filing?.icp && !filing?.police) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1" data-no-convert data-testid="site-filing">
      {filing.icp && (
        <a href={filing.icp_url || "https://beian.miit.gov.cn/"} target="_blank" rel="noreferrer" className={linkClass}>{filing.icp}</a>
      )}
      {filing.police && (
        <a href={filing.police_url || "https://beian.mps.gov.cn/"} target="_blank" rel="noreferrer" className={linkClass}>{filing.police}</a>
      )}
    </p>
  );
}

function ProductLink({ product }: { product: Product }) {
  if (product.status === "planned") {
    // 没开放的不做成链接：点得动却什么都不发生，比点不动更让人以为系统坏了。
    return (
      <span className="text-muted-foreground/70" title="即将上线">
        {product.name}
      </span>
    );
  }
  return (
    <Link to={productEntry(product)} className={linkClass}>
      {product.name}
    </Link>
  );
}

function CategoryGroup({ category, products }: { category: Category; products: Product[] }) {
  const items = products.filter((item) => item.category === category.id);
  if (!items.length) return null;
  return (
    <div>
      <p className="font-semibold text-foreground">{category.name}</p>
      <ul className="mt-2 space-y-1.5 pointer-coarse:space-y-3">
        {items.map((item) => (
          <li key={item.id}>
            <ProductLink product={item} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SiteFooter() {
  // 脚注和整站目录只在首页铺开。工具页、个人中心这种内容不多的页面，下面拖一大块
  // 页脚会显得整页都是页脚；那里只留"更多方式"一行和版权栏。
  const compact = useLocation().pathname !== "/";
  const { data } = useQuery({
    queryKey: ["catalog"],
    queryFn: () => api.get<Catalog>("/catalog"),
    staleTime: 5 * 60 * 1000,
  });
  const categories = (data?.categories ?? []).filter((item) => item.in_menu !== false);
  const products = useVisibleProducts(data?.products ?? []);
  const year = bjNowParts().year;   // 按北京日期

  return (
    // data-site-footer：右下角的悬浮客服按钮（SupportFab）看页脚进没进屏幕，进了就让开
    <footer data-site-footer className="border-t bg-secondary text-xs text-muted-foreground">
      <div className="mx-auto max-w-5xl px-4">
        {!compact && (
        <>
        <section aria-label="说明" className="space-y-2.5 py-6 leading-relaxed">
          {NOTES.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </section>

        {/* 六个分类 + 帮助与客服 / 关于，每组一个等宽格子，按行流式排（宽屏 5 / 3） */}
        <nav
          aria-label="站点目录"
          className="grid grid-cols-2 gap-x-6 gap-y-8 border-t py-7 sm:grid-cols-3 lg:grid-cols-5"
        >
          {categories.map((category) => (
            <CategoryGroup key={category.id} category={category} products={products} />
          ))}
          {SITE_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="font-semibold text-foreground">{group.title}</p>
              <ul className="mt-2 space-y-1.5 pointer-coarse:space-y-3">
                {group.links.map((link) => (
                  <li key={link.to + link.label}>
                    <Link to={link.to} className={linkClass}>
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        </>
        )}

        {/* 「还有别的方式」和联系方式图标同一行：文字靠左、图标靠右 */}
        <div className={cn2("flex flex-wrap items-center justify-between gap-x-6 gap-y-2", compact ? "py-3" : "border-t py-3")}>
          <p>
            还有别的方式：给{" "}
            <Link to="/support" className="text-foreground underline underline-offset-4">
              客服
            </Link>{" "}
            留言，订单、交付与售后的问题都有人管。
          </p>
          <ContactRow />
        </div>

        <div className="flex flex-col gap-2 border-t py-4 sm:flex-row sm:items-center">
          <p>
            Copyright © {year} {BRAND_NAME}。保留所有权利。
          </p>
          <FilingLinks />
          <ul className="flex flex-wrap items-center sm:ml-6">
            {LEGAL_BAR.map((item, index) => (
              <li key={item.to} className="flex items-center">
                {index > 0 && <span className="mx-2.5 h-3 w-px bg-border" aria-hidden />}
                <Link to={item.to} className={linkClass}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <LocaleSwitcher className="sm:ml-auto" />
        </div>
      </div>
    </footer>
  );
}
