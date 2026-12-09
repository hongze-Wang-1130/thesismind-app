import { AccountHeader } from "@/features/account/AccountChrome";
import { QuickPayCard } from "@/features/wallet/QuickPayCard";
import { TransactionList } from "@/features/wallet/TransactionList";
import { WalletSection } from "@/features/wallet/WalletSection";

/** 个人中心 →「钱包」（/account/wallet）：余额、充值、还没结果的充值单，以及全部收支（全部 / 充值 / 消费 / 退款，按月分组，
 *  加载更多，点开看详情）。嵌入模式也有：余额和明细照常，充值换成联系代理。 */
export function WalletPage() {
  return (
    <>
      <AccountHeader title="钱包" />
      <div className="space-y-8">
        <WalletSection />
        <QuickPayCard />
        <section className="space-y-3">
          <h2 className="text-title font-semibold tracking-tight">账单</h2>
          <TransactionList />
        </section>
      </div>
    </>
  );
}
