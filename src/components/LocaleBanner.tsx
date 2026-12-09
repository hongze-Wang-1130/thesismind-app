import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { api } from "@/lib/api";
import {
  detectLocale,
  dismissSuggestion,
  hasChosenLocale,
  localeFromCountry,
  suggestionDismissed,
  useLocale,
  type Locale,
} from "@/lib/locale";

/** 顶部一条"要不要切换语言"的提示。
 *
 * 客户第一次来：服务端按 IP 判国家（/api/v1/region），浏览器语言作兜底；两者给出的建议
 * 和当前语言不一样，就问一句。用目标语言问——香港来的看到繁体问句、美国来的看到英文
 * 问句，才知道点下去会变成什么样。问过一次（不管答什么）就不再问；页脚随时能改。
 */
const PROMPT: Record<Locale, { text: string; yes: string; no: string }> = {
  "zh-CN": { text: "检测到您可能来自中国大陆，切换到简体中文？", yes: "切换", no: "保持当前" },
  "zh-HK": { text: "偵測到您可能來自香港 / 台灣，切換到繁體中文？", yes: "切換", no: "保持目前" },
  en: { text: "It looks like you're outside China. Switch the site to English?", yes: "Switch", no: "Keep current" },
};

type Region = { country: string; source: string; suggested_locale: string };

export function LocaleBanner() {
  const { locale, setLocale } = useLocale();
  const [hidden, setHidden] = useState(() => hasChosenLocale() || suggestionDismissed());
  const region = useQuery({
    queryKey: ["region"],
    queryFn: () => api.get<Region>("/region"),
    enabled: !hidden,
    staleTime: Infinity,
    retry: false,
  });
  if (hidden) return null;
  if (region.isLoading) return null;
  const suggested: Locale | null =
    (region.data && localeFromCountry(region.data.country)) ?? detectLocale();
  if (!suggested || suggested === locale) return null;
  const prompt = PROMPT[suggested];

  const decide = (accept: boolean) => {
    if (accept) setLocale(suggested);
    else dismissSuggestion();
    setHidden(true);
  };

  return (
    <div role="region" aria-label="语言建议" className="border-b bg-secondary/70 text-sm" data-no-convert>
      <div className="mx-auto flex min-h-11 max-w-6xl flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 py-1.5">
        <span>{prompt.text}</span>
        <span className="flex gap-2">
          <button
            type="button"
            onClick={() => decide(true)}
            className="rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {prompt.yes}
          </button>
          <button
            type="button"
            onClick={() => decide(false)}
            className="rounded-full px-3 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            {prompt.no}
          </button>
        </span>
      </div>
    </div>
  );
}
