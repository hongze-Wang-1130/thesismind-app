import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";

import { api } from "@/lib/api";
import { PARTNER_MODE } from "@/lib/embedMode";
import { previewMessage, providerStatus, startUrl, type SocialProvider } from "@/lib/socialLogin";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { WeChatLoginDialog, startWeChatLogin } from "@/components/WeChatMpLogin";

/** 第三方一键登录（微信 / QQ / GitHub / Google）的界面：各家的官方标志（ProviderIcon）、登录 / 注册页的「其他登录方式」。
 *  （个人中心「账号安全」里的「第三方账号」在 components/IdentityCard.tsx。）
 *
 *  都只在平台自己的站点出现：白标嵌入、代理分站、前端部署包（PARTNER_MODE）一律不显示。
 *  按钮只列服务端回来的几家：on（.env 配齐 + 后台开放）能点；preview（后台选了「只显示图标」）画成灰的“即将开放”，
 *  点了只提示一句、不跳转。一家都没有时整块不出现。
 *
 *  标志一律用各家官方的图形，内联 SVG、不外链图片，不改形状、颜色和比例（出处写在 PROVIDER_MARKS 上面）。
 */

// ───────────────────────── 各家官方标志 ─────────────────────────
//
// - Google：Google 登录品牌规范（developers.google.com/identity/branding-guidelines）官方圆形按钮素材
//   branding_guideline_sample_lt_rd_sl.svg 里的标准四色 “G”，四段路径和颜色原样照抄（那份素材里 G 占 40×40 的中间 20×20，
//   这里 viewBox 只框出那 20×20）。规范：G 只能是标准彩色版，放在白底（浅色主题）/ #131314（深色主题）上，见 ProviderIcon 的底座。
// - GitHub：GitHub 官方图标库 Primer Octicons 的 mark-github-24（Invertocat，@primer/octicons 19.38.0，
//   MIT License，Copyright (c) GitHub Inc.）。只用黑、白两色（github.com/logos）：浅色主题黑、深色主题白。
// - 微信：simple-icons 16.33.0（CC0）的 WeChat 路径（微信开放平台的登录图标只有 PNG，拿不到矢量），
//   颜色取微信品牌指引（newsroom.wechat.com/newsRooms/BrandingGuidelines）的标准绿 #07C160；全彩标志在白底、深色底上都可用。
// - QQ：simple-icons 16.33.0（CC0）的 QQ 企鹅剪影（QQ 互联的素材也只有 PNG），颜色取《QQ 品牌书》（腾讯 ISUX，2016）的
//   QQ 蓝 #12B7F5（PANTONE 2995 C）：品牌书允许 QQ 蓝的企鹅剪影放在白底和黑 / 深色底上。

const WECHAT_GREEN = "#07C160";
const QQ_BLUE = "#12B7F5";

function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="10 10 20 20" className={className} aria-hidden="true" data-mark="google">
      <path
        d="M29.6 20.2273C29.6 19.5182 29.5364 18.8364 29.4182 18.1818H20V22.05H25.3818C25.15 23.3 24.4455 24.3591 23.3864 25.0682V27.5773H26.6182C28.5091 25.8364 29.6 23.2727 29.6 20.2273Z"
        fill="#4285F4"
      />
      <path
        d="M20 30C22.7 30 24.9636 29.1045 26.6181 27.5773L23.3863 25.0682C22.4909 25.6682 21.3454 26.0227 20 26.0227C17.3954 26.0227 15.1909 24.2636 14.4045 21.9H11.0636V24.4909C12.7091 27.7591 16.0909 30 20 30Z"
        fill="#34A853"
      />
      <path
        d="M14.4045 21.9C14.2045 21.3 14.0909 20.6591 14.0909 20C14.0909 19.3409 14.2045 18.7 14.4045 18.1V15.5091H11.0636C10.3864 16.8591 10 18.3864 10 20C10 21.6136 10.3864 23.1409 11.0636 24.4909L14.4045 21.9Z"
        fill="#FBBC04"
      />
      <path
        d="M20 13.9773C21.4681 13.9773 22.7863 14.4818 23.8227 15.4727L26.6909 12.6045C24.9591 10.9909 22.6954 10 20 10C16.0909 10 12.7091 12.2409 11.0636 15.5091L14.4045 18.1C15.1909 15.7364 17.3954 13.9773 20 13.9773Z"
        fill="#E94235"
      />
    </svg>
  );
}

function GitHubMark({ className }: { className?: string }) {
  // 黑 / 白跟着主题走（html.dark）；只用这两种颜色
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" data-mark="github">
      <path
        className="fill-black dark:fill-white"
        d="M10.226 17.284c-2.965-.36-5.054-2.493-5.054-5.256 0-1.123.404-2.336 1.078-3.144-.292-.741-.247-2.314.09-2.965.898-.112 2.111.36 2.83 1.01.853-.269 1.752-.404 2.853-.404 1.1 0 1.999.135 2.807.382.696-.629 1.932-1.1 2.83-.988.315.606.36 2.179.067 2.942.72.854 1.101 2 1.101 3.167 0 2.763-2.089 4.852-5.098 5.234.763.494 1.28 1.572 1.28 2.807v2.336c0 .674.561 1.056 1.235.786 4.066-1.55 7.255-5.615 7.255-10.646C23.5 6.188 18.334 1 11.978 1 5.62 1 .5 6.188 .5 12.545c0 4.986 3.167 9.12 7.435 10.669.606.225 1.19-.18 1.19-.786V20.63a2.9 2.9 0 0 1-1.078.224c-1.483 0-2.359-.808-2.987-2.313-.247-.607-.517-.966-1.034-1.033-.27-.023-.359-.135-.359-.27 0-.27.45-.471.898-.471.652 0 1.213.404 1.797 1.235.45.651.921.943 1.483.943.561 0 .92-.202 1.437-.719.382-.381.674-.718.944-.943"
      />
    </svg>
  );
}

function WeChatMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" data-mark="wechat">
      <path
        fill={WECHAT_GREEN}
        d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.596-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.98c0-3.21-2.931-5.837-6.656-6.088V8.89c-.135-.01-.27-.027-.407-.03zm-2.53 3.274c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.969-.982z"
      />
    </svg>
  );
}

function QQMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" data-mark="qq">
      <path
        fill={QQ_BLUE}
        d="M21.395 15.035a40 40 0 0 0-.803-2.264l-1.079-2.695c.001-.032.014-.562.014-.836C19.526 4.632 17.351 0 12 0S4.474 4.632 4.474 9.241c0 .274.013.804.014.836l-1.08 2.695a39 39 0 0 0-.802 2.264c-1.021 3.283-.69 4.643-.438 4.673.54.065 2.103-2.472 2.103-2.472 0 1.469.756 3.387 2.394 4.771-.612.188-1.363.479-1.845.835-.434.32-.379.646-.301.778.343.578 5.883.369 7.482.189 1.6.18 7.14.389 7.483-.189.078-.132.132-.458-.301-.778-.483-.356-1.233-.646-1.846-.836 1.637-1.384 2.393-3.302 2.393-4.771 0 0 1.563 2.537 2.103 2.472.251-.03.581-1.39-.438-4.673"
      />
    </svg>
  );
}

/** 认不出来的一家：一个中性的带勾圆（不冒充任何一家的标志），颜色跟着文字走 */
function GenericMark({ className }: { className?: string }) {
  const maskId = useId();
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" data-mark="generic">
      <mask id={maskId}>
        <rect width="24" height="24" fill="white" />
        <path d="M8 12.5l2.6 2.6L16 9.7" stroke="black" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </mask>
      <circle cx="12" cy="12" r="9" fill="currentColor" mask={`url(#${maskId})`} />
    </svg>
  );
}

const PROVIDER_MARKS: Record<string, (props: { className?: string }) => React.JSX.Element> = {
  wechat: WeChatMark,
  wechat_mp: WeChatMark,
  qq: QQMark,
  github: GitHubMark,
  google: GoogleMark,
};

/** 圆形底座：Google 登录按钮规范的配色——浅色主题白底 + 1px 内描边 #747775，深色主题 #131314 + #8E918F。
 *  四家共用同一个底座（一排看着是一家人）；标志占底座的一半（Google 官方 40px 按钮里 G 是 20px）。 */
const FRAME = "relative inline-flex shrink-0 items-center justify-center rounded-full border border-[#747775] bg-white dark:border-[#8E918F] dark:bg-[#131314]";

/** 第三方登录各家的官方标志。`provider` = wechat / qq / github / google（认不出来的画一个中性的圆）。
 *
 *  - 默认只画标志本身，大小用 className 定（默认 size-5）。GitHub 的黑 / 白跟着页面主题切换，
 *    所以别把它放在和主题反着来的底色上（要底色就用 framed）。
 *  - `framed`：连圆形底座一起画（白底 / 深色主题 #131314，见 FRAME），className 定底座大小（默认 size-11），标志占一半。
 *    登录页「其他登录方式」那一排、回调页都用这个。
 *  - 纯装饰（aria-hidden）：可读的名字由外面的按钮 / 文字给。 */
export function ProviderIcon({ provider, className, framed = false }: { provider: string; className?: string; framed?: boolean }) {
  const Mark = PROVIDER_MARKS[provider] ?? GenericMark;
  if (!framed) return <Mark className={cn("size-5 shrink-0", className)} />;
  return (
    <span className={cn(FRAME, "size-11", className)} aria-hidden="true" data-provider-icon={provider}>
      <Mark className="size-1/2" />
    </span>
  );
}

// ───────────────────────── 登录 / 注册页：其他登录方式 ─────────────────────────

const ITEM =
  "group flex w-full max-w-[4.5rem] flex-col items-center gap-1.5 rounded-xl py-1 text-xs outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50";

function ProviderButton({ item, next, invite }: { item: SocialProvider; next: string; invite?: { code: string; source: "link" | "code" } | null }) {
  const preview = providerStatus(item) === "preview";
  const [qrOpen, setQrOpen] = useState(false);
  const circle = (
    <span className="relative inline-flex rounded-full">
      <ProviderIcon
        provider={item.id}
        framed
        className={cn(
          "size-11 transition-[box-shadow,opacity] duration-200",
          // 即将开放：整个按钮淡一些（Google 规范里不可用状态就是降透明度，不改标志的颜色）
          preview ? "opacity-50 dark:opacity-60" : "group-hover:shadow-[0_1px_2px_0_rgba(60,64,67,0.3),0_1px_3px_1px_rgba(60,64,67,0.15)]",
        )}
      />
      {!preview && (
        // 悬停 / 按下的状态层（Google 规范：#303030 盖 8% / 12%；深色主题反过来用白）
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full bg-[#303030] opacity-0 transition-opacity duration-200 group-hover:opacity-[0.08] group-focus-visible:opacity-[0.12] group-active:opacity-[0.12] dark:bg-white"
        />
      )}
    </span>
  );
  if (preview) {
    return (
      <button
        type="button"
        className={cn(ITEM, "cursor-pointer text-muted-foreground")}
        title="即将上线"
        aria-label={`${item.name}登录即将上线`}
        data-provider={item.id}
        data-status="preview"
        onClick={() => toast.info(previewMessage(item.name))}
      >
        {circle}
        <span className="leading-tight opacity-70">{item.name}</span>
        <span className="-mt-1 text-micro leading-tight opacity-70">即将上线</span>
      </button>
    );
  }
  if (item.flow === "wechat_mp") {
    // 服务号登录：电脑上弹扫码框（扫码关注即登录），微信里整页去静默授权
    return (
      <>
        <button
          type="button"
          aria-label={`用${item.name}登录`}
          className={cn(ITEM, "cursor-pointer text-muted-foreground hover:text-foreground")}
          data-provider={item.id}
          data-status="on"
          onClick={() => startWeChatLogin(next, invite, () => setQrOpen(true))}
        >
          {circle}
          <span className="leading-tight">{item.name}</span>
        </button>
        <WeChatLoginDialog open={qrOpen} onOpenChange={setQrOpen} next={next} invite={invite} />
      </>
    );
  }
  return (
    <a
      href={startUrl(item.id, next, invite)}
      aria-label={`用${item.name}登录`}
      className={cn(ITEM, "text-muted-foreground hover:text-foreground")}
      data-provider={item.id}
      data-status="on"
    >
      {circle}
      <span className="leading-tight">{item.name}</span>
    </a>
  );
}

/** 登录 / 注册页的「其他登录方式」。能用的几家整页跳到服务端的 start 接口，对方授权完回到 /oauth/callback。 */
export function SocialLoginButtons({ next, invite }: { next: string; invite?: { code: string; source: "link" | "code" } | null }) {
  const providers = useQuery({
    queryKey: ["social-login-providers"],
    queryFn: () => api.get<{ providers: SocialProvider[] }>("/auth/oauth/providers"),
    enabled: !PARTNER_MODE,
    staleTime: 60_000,
  });
  const items = providers.data?.providers ?? [];
  if (PARTNER_MODE || items.length === 0) return null;
  // 不在这个网址上完成的几家（例如微信只认备案后的 .cn 域名）：按要跳去的域名合在一起说一句。只说能用的几家
  const bounces = new Map<string, string[]>();
  for (const item of items) {
    if (!item.bounce_host || providerStatus(item) !== "on") continue;
    bounces.set(item.bounce_host, [...(bounces.get(item.bounce_host) ?? []), item.name]);
  }
  return (
    <div className="mt-6" data-testid="social-login">
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        其他登录方式
        <span className="h-px flex-1 bg-border" />
      </div>
      {/* 圆形图标 + 下面一行名字，一家一格、整排居中：格子最宽 4.5rem，窄屏上一起收窄（375px 的手机四家也在一行） */}
      <ul
        className="mt-4 grid justify-center gap-x-3 gap-y-3 sm:gap-x-6"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 4.5rem))` }}
      >
        {items.map((item) => (
          <li key={item.id} className="flex justify-center">
            <ProviderButton item={item} next={next} invite={invite} />
          </li>
        ))}
      </ul>
      {[...bounces.entries()].map(([host, names]) => {
        const joined = names.join("、");
        // 一整句放在一个文本节点里：切到英文时按整句翻（translations-en.ts 的 EN_PATTERNS），域名本来就是 ASCII，繁体转换动不了它
        return (
          <p key={host} className="mt-3 text-center text-2xs text-muted-foreground">
            {`${joined}${/[A-Za-z0-9]$/.test(joined) ? " " : ""}登录会跳到 ${host} 完成`}
          </p>
        );
      })}
    </div>
  );
}
