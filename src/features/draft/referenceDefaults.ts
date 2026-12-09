/** 参考文献的默认篇数与年限（用户 2026-10-10：“文献篇数你按照15中文5外文默认”）。
 *
 *  学校模板 / 规范没写篇数、客户也没填时用它；草稿里存了的（客户填过、服务端补过）一律以草稿为准。
 *  和服务端同一组数（backend/reference_reservations.py 的 DEFAULT_CHINESE_REFERENCE_COUNT / DEFAULT_ENGLISH_REFERENCE_COUNT，
 *  backend/wizard_defaults.py 的 REFERENCE_DEFAULTS），改了两边一起改。 */
export const REFERENCE_DEFAULTS = {
  chinese: 15,
  english: 5,
  years: 5,
} as const;
