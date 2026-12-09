import { useQuery } from "@tanstack/react-query";

import { api, apiUrl } from "@/lib/api";
import { detectMarkKey } from "@/lib/detectBrands";

/** 检测系统的标识图（后台「资料库 → 检测系统标识」上传的；后端 backend/detection/marks.py）。
 *
 *  清单一次拿全：{ 系统编号: 图地址 + 版本号 + 是不是横向标识 }。接口不要登录，代理分站、嵌入版一样拿得到。
 *  没传图的系统不在清单里——画的地方（components/DetectMark.tsx）回到自己画的字标；清单读不到也一样，不报错。
 *  地址里带版本号，图本身长期缓存；清单 5 分钟内不重复取。 */

export type DetectMarkImage = {
  /** 浏览器直接能请求的地址（前端部署包已补上平台域名） */
  src: string;
  v: string;
  /** 横向标识（图里多半已经带了名字）：筛选条上就不在旁边再写一遍系统名 */
  wide: boolean;
};

type Reply = { marks?: Record<string, { url?: string; v?: string; wide?: boolean }> };

export const DETECT_MARKS_KEY = ["detect-marks"] as const;

const EMPTY: Record<string, DetectMarkImage> = {};

export function useDetectMarks(): Record<string, DetectMarkImage> {
  const query = useQuery({
    queryKey: DETECT_MARKS_KEY,
    queryFn: async () => {
      const reply = await api.get<Reply>("/detection/marks");
      const out: Record<string, DetectMarkImage> = {};
      for (const [key, item] of Object.entries(reply?.marks ?? {})) {
        // 只认站内上传接口给的地址，别的一律当没有
        if (item && typeof item.url === "string" && item.url.startsWith("/api/v1/detection/marks/")) {
          out[key] = { src: apiUrl(item.url), v: String(item.v ?? ""), wide: Boolean(item.wide) };
        }
      }
      return out;
    },
    staleTime: 5 * 60_000,
    retry: false,
    meta: { quiet: true },
  });
  return query.data ?? EMPTY;
}

/** 这个系统（名字或编号）有没有上传的标识图 */
export function useDetectMarkImage(name: string): DetectMarkImage | null {
  const marks = useDetectMarks();
  const key = detectMarkKey(name);
  return (key && marks[key]) || null;
}
