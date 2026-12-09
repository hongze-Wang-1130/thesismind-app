import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { PARTNER_MODE } from "@/lib/embedMode";

/** 短信提醒的个人设置（后端 sms_notify）：只发和你的账号、订单有关的提醒，不发广告。
 *
 *  2026-10-03 起个人中心不再逐类开关（用户：“这个我感觉没有必要吧，客户没有必要选择这个”，「消息通知」一页撤了）：
 *  「账号与安全」列表里一行「接收短信提醒」（components/IdentityCard.tsx），一个开关把可选类一起开 / 关，账号安全类始终发。
 *  那一行只在提醒真发得出去时摆（deliverable：现在生产用的阿里云短信认证只能发验证码，是 false）。
 *  代理的客户（嵌入 / 分站）不收平台署名的短信，不去读。 */

export type SmsPrefs = {
  /** 这个账号能不能设（代理的客户、后台一类都没开时是 false） */
  available: boolean;
  /** 提醒现在真发得出去：通道能发提醒、至少一类可选提醒开着且配好了模板编号 */
  deliverable: boolean;
  /** 可选类还有开着的（总开关的状态；以前逐类关过一部分的也算开着） */
  optional_enabled: boolean;
  /** 打码的手机号 */
  phone: string;
  phone_bound: boolean;
  phone_verified: boolean;
};

export const SMS_PREFS_KEY = ["sms-preferences"] as const;

export function useSmsPreferences() {
  return useQuery({
    queryKey: SMS_PREFS_KEY,
    queryFn: () => api.get<SmsPrefs>("/account/sms-preferences"),
    enabled: !PARTNER_MODE,
  });
}

/** 「接收短信提醒」拨一下：可选类一起开 / 关（PUT {optional}），回来的就是新设置。失败由全站的变更出错提示接住。 */
export function useSaveSmsReminders() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => api.put<SmsPrefs>("/account/sms-preferences", { optional: on }),
    onSuccess: (data, on) => {
      client.setQueryData(SMS_PREFS_KEY, data);
      if (on) toast.success("已打开短信提醒", "论文生成完成、充值到账时会发短信告诉你。");
      else toast.success("已关闭短信提醒", "改密码、换绑手机的安全提醒照常发送。");
    },
  });
}
