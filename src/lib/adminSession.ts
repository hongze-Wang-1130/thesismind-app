/** 管理端的钥匙。和客户端分开放：管理员的浏览器里两个身份同时存在是常事，
 *  共用一把钥匙会让客户端页面拿着管理员令牌去调接口。
 *
 *  键名沿用老后台的 thesis-admin-token-v1，新旧后台并行期间不用重新登录。
 */
const ADMIN_KEY = "thesis-admin-token-v1";

export function readAdminToken(): string {
  try {
    return localStorage.getItem(ADMIN_KEY) || "";
  } catch {
    return "";
  }
}

export function writeAdminToken(token: string) {
  try {
    localStorage.setItem(ADMIN_KEY, token);
  } catch {
    /* 存不下就只在本次会话里有效 */
  }
}

export function clearAdminToken() {
  try {
    localStorage.removeItem(ADMIN_KEY);
  } catch {
    /* 同上 */
  }
}
