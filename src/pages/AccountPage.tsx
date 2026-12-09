import { Navigate, Route, Routes } from "react-router-dom";

import { AccountLayout } from "@/features/account/AccountLayout";
import { OverviewRoute } from "@/features/account/OverviewPage";
import { ProfilePage } from "@/features/account/ProfilePage";
import { SecurityPage, ServicePage } from "@/features/account/SettingsPages";
import { EMBED_MODE, PARTNER_MODE } from "@/lib/embedMode";
import { MembershipPage } from "@/pages/MembershipPage";
import { PromoterPage } from "@/pages/PromoterPage";
import { WalletPage } from "@/pages/WalletPage";

/** 个人中心（/account/*）：一页一类事，左栏（电脑）/ 列表菜单（手机）分组导航，见 features/account/。
 *
 *  /account               概览：信息头、余额 / 会员与套餐 / 我的论文三个数、最近的论文（手机上是列表菜单）
 *  /account/theses        老地址：原来的「我的全文」（全文订单列表）2026-10-03 并进「我的论文」（/projects，C 端评审 P0-3），转过去
 *  /account/wallet        钱包：余额、充值、充值单、收支明细
 *  /account/membership    会员与套餐（白标嵌入没有）
 *  /account/invite        邀请好友（推广中心；代理的客户没有）。老地址 /account/promoter 转到这里
 *  /account/profile       个人资料
 *  /account/security      账号与安全（白标嵌入没有：账号由代理开、不能改绑）；短信提醒是这里的一个开关
 *  /account/notifications 老地址：原来的「消息通知」一页 2026-10-03 撤了（逐类开关客户用不上），转到账号与安全
 *  /account/service       联系客服（代理的客户：客服和充值都找代理）；平台直营转到客服工单 /support
 *  /account#topup         老链接（“联系某某充值”、分站的“客服”）：代理的客户转到联系客服，平台直营转到钱包
 */
export function AccountPage() {
  return (
    <Routes>
      <Route element={<AccountLayout />}>
        <Route index element={<OverviewRoute />} />
        <Route path="theses" element={<Navigate to="/projects" replace />} />
        <Route path="wallet" element={<WalletPage />} />
        <Route path="membership" element={EMBED_MODE ? <Navigate to="/account" replace /> : <MembershipPage />} />
        <Route path="invite" element={PARTNER_MODE ? <Navigate to="/account" replace /> : <PromoterPage />} />
        <Route path="promoter" element={<Navigate to={PARTNER_MODE ? "/account" : "/account/invite"} replace />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="security" element={EMBED_MODE ? <Navigate to="/account" replace /> : <SecurityPage />} />
        <Route path="notifications" element={<Navigate to="/account/security" replace />} />
        <Route path="service" element={PARTNER_MODE ? <ServicePage /> : <Navigate to="/support" replace />} />
        <Route path="*" element={<Navigate to="/account" replace />} />
      </Route>
    </Routes>
  );
}
