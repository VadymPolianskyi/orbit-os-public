import { Link } from 'react-router-dom';
import type { AssetDef, Transaction } from '../../types';
import { transactionAsset } from '../../selectors/transactionAsset';
import { t as tr } from '../../i18n';

/** The Asset column of a transaction row: a dividend names its payer, with the cash it landed in under it. */
export function TransactionAssetLabel({ transaction, assets }: { transaction: Transaction; assets: AssetDef[] }) {
  const { assetId, symbol, paidIn, payerMissing } = transactionAsset(transaction, assets);
  const detail = paidIn ? tr('tx.receivedIn', { symbol: paidIn }) : payerMissing ? tr('tx.payerMissing') : '';
  return (
    <>
      <Link to={`/asset/${assetId}`} className="text-slate-700 dark:text-slate-200 hover:text-emerald-600 hover:dark:text-emerald-400 transition-colors">
        {symbol}
      </Link>
      {detail && <span className="block text-[11px] font-normal whitespace-nowrap text-slate-400 dark:text-slate-500">{detail}</span>}
    </>
  );
}
