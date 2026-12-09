import type { SetURLSearchParams } from "react-router-dom";

/** 改地址里的几个参数（其余的照旧）：值为空就去掉。工具出了结果把编号放进地址（?run= / ?job= / ?company=），
 *  刷新、后退都还在（2026-10-29 体检 B9） */
export function patchParams(setParams: SetURLSearchParams, values: Record<string, string>, replace = false) {
  setParams((current) => {
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return next;
  }, { replace });
}
