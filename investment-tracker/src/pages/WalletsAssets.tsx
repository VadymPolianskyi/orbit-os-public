import { useState, Fragment } from 'react';
import { Plus, Pencil, Trash2, ChevronRight, Eye, EyeOff, PiggyBank } from 'lucide-react';
import { useWalletStore } from '../store/walletStore';
import { useAssetStore } from '../store/assetStore';
import { useTransactionStore } from '../store/transactionStore';
import { WalletForm } from '../components/settings/WalletForm';
import { AssetForm } from '../components/settings/AssetForm';
import { EmptyState } from '../components/shared/EmptyState';
import { FillProfilesSection } from '../components/settings/FillProfilesSection';
import { BackupSection } from '../components/settings/BackupSection';
import { ClassColorsSection } from '../components/settings/ClassColorsSection';
import { RebuildHistorySection } from '../components/settings/RebuildHistorySection';
import type { Caixinha, Currency, Wallet, AssetDef } from '../types';
import { t } from '../i18n';
import { assetClassLabel } from '../utils/labels';

export function WalletsAssets() {
  const { wallets, addWallet, updateWallet, toggleWalletHidden, deleteWallet, addCaixinha, renameCaixinha, removeCaixinha } = useWalletStore();
  const { assets, addAsset, updateAsset, deleteAsset } = useAssetStore();
  const { transactions, clearCaixinha } = useTransactionStore();

  const [editingWallet, setEditingWallet] = useState<Wallet | undefined>();
  const [showWalletForm, setShowWalletForm] = useState(false);
  // A caixinha dialog: new (no `caixinha`) or rename, always inside one wallet.
  const [caixinhaDialog, setCaixinhaDialog] = useState<{ wallet: Wallet; caixinha?: Caixinha } | undefined>();
  const [editingAsset, setEditingAsset] = useState<AssetDef | undefined>();
  const [showAssetForm, setShowAssetForm] = useState(false);

  function walletUsage(id: string) {
    return transactions.filter((tx) => tx.walletId === id).length;
  }
  function caixinhaUsage(walletId: string, caixinhaId: string) {
    return transactions.filter((tx) => tx.walletId === walletId && tx.caixinhaId === caixinhaId).length;
  }
  function assetUsage(id: string) {
    return transactions.filter((tx) => tx.assetId === id).length;
  }

  function handleDeleteWallet(w: Wallet) {
    // Deleting a wallet that still has transactions used to orphan them — they
    // kept counting toward holdings under a wallet that no longer exists.
    // (A caixinha's transactions belong to the wallet, so they are counted here.)
    const uses = walletUsage(w.id);
    if (uses > 0) {
      alert(t('wallets.walletInUse', { name: w.name, count: uses }));
      return;
    }
    const n = w.caixinhas?.length ?? 0;
    if (!confirm(n > 0 ? t('wallets.confirmDeleteWithCaixinhas', { name: w.name, count: n }) : t('wallets.confirmDelete', { name: w.name }))) return;
    deleteWallet(w.id);
  }

  function handleDeleteCaixinha(w: Wallet, c: Caixinha) {
    const uses = caixinhaUsage(w.id, c.id);
    // Deleting only removes the label: its transactions stay in the wallet, back
    // on the main balance, so the wallet's total never changes.
    const msg = uses > 0
      ? `${t('wallets.confirmDeleteCaixinha', { name: c.name })}\n\n${t('wallets.caixinhaTxStay', { count: uses, wallet: w.name })}`
      : t('wallets.confirmDeleteCaixinha', { name: c.name });
    if (!confirm(msg)) return;
    clearCaixinha(w.id, c.id);
    removeCaixinha(w.id, c.id);
  }

  function handleDeleteAsset(a: AssetDef) {
    const uses = assetUsage(a.id);
    if (uses > 0) {
      alert(t('wallets.assetInUse', { symbol: a.symbol, count: uses }));
      return;
    }
    if (!confirm(t('wallets.confirmDeleteAsset', { symbol: a.symbol }))) return;
    deleteAsset(a.id);
  }

  function handleSaveWallet(name: string, defaultCurrency: Currency | undefined) {
    if (editingWallet) {
      updateWallet(editingWallet.id, { name, defaultCurrency });
    } else {
      addWallet(name, defaultCurrency);
    }
  }

  function handleSaveCaixinha(name: string) {
    if (!caixinhaDialog) return;
    const { wallet, caixinha } = caixinhaDialog;
    if (caixinha) renameCaixinha(wallet.id, caixinha.id, name);
    else if (!addCaixinha(wallet.id, name)) alert(t('wallets.caixinhaExists', { wallet: wallet.name, name }));
  }

  function closeWalletForm() {
    setShowWalletForm(false);
    setEditingWallet(undefined);
  }

  const showingWalletForm = showWalletForm || !!editingWallet;

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mb-5">{t('layout.nav.settings')}</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Wallets */}
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{t('wallets.wallets')}</h2>
            <button
              onClick={() => setShowWalletForm(true)}
              className="flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 hover:dark:text-emerald-300"
            >
              <Plus size={14} /> {t('wallets.add')}
            </button>
          </div>
          {wallets.length === 0 ? (
            <EmptyState icon="👛" title={t('wallets.noWallets')} description={t('wallets.noWalletsHint')} />
          ) : (
            <ul className="divide-y divide-slate-50 dark:divide-slate-800/60">
              {wallets.map((w) => {
                const caixinhas = w.caixinhas ?? [];
                return (
                  <Fragment key={w.id}>
                    <li key={w.id} className={`flex items-center justify-between px-4 py-2.5 group ${w.hidden ? 'opacity-50' : ''}`}>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{w.name}</span>
                        {w.defaultCurrency && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">{w.defaultCurrency}</span>
                        )}
                        {w.hidden && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500">{t('wallets.hidden')}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => setCaixinhaDialog({ wallet: w })}
                          title={t('wallets.addCaixinha')}
                          className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-emerald-600 hover:dark:text-emerald-400 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800 text-xs font-medium"
                        >
                          <Plus size={13} />
                        </button>
                        <button
                          onClick={() => toggleWalletHidden(w.id)}
                          title={w.hidden ? t('wallets.unhide') : t('wallets.hide')}
                          className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 hover:dark:text-slate-200 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800"
                        >
                          {w.hidden ? <Eye size={13} /> : <EyeOff size={13} />}
                        </button>
                        <button onClick={() => setEditingWallet(w)} className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 hover:dark:text-slate-200 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800">
                          <Pencil size={13} />
                        </button>
                        <button onClick={() => handleDeleteWallet(w)} className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 hover:dark:text-red-400 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </li>
                    {caixinhas.map((c) => (
                      <li key={c.id} className="flex items-center justify-between pl-8 pr-4 py-2 group bg-slate-50/60 dark:bg-slate-800/20">
                        <div className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400">
                          <ChevronRight size={12} className="text-slate-300 dark:text-slate-600 shrink-0" />
                          <PiggyBank size={12} className="shrink-0" />
                          {c.name}
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500">
                            {t('wallets.caixinhaTxn', { count: caixinhaUsage(w.id, c.id) })}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button onClick={() => setCaixinhaDialog({ wallet: w, caixinha: c })} title={t('wallets.rename')} className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 hover:dark:text-slate-200 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800">
                            <Pencil size={13} />
                          </button>
                          <button
                            onClick={() => handleDeleteCaixinha(w, c)}
                            title={t('wallets.deleteCaixinha')}
                            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 hover:dark:text-red-400 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </li>
                    ))}
                  </Fragment>
                );
              })}
            </ul>
          )}
        </div>

        {/* Assets */}
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{t('wallets.assets')}</h2>
            <button
              onClick={() => setShowAssetForm(true)}
              className="flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 hover:dark:text-emerald-300"
            >
              <Plus size={14} /> {t('wallets.add')}
            </button>
          </div>
          {assets.length === 0 ? (
            <EmptyState icon="🏷️" title={t('wallets.noAssets')} description={t('wallets.noAssetsHint')} />
          ) : (
            <ul className="divide-y divide-slate-50 dark:divide-slate-800/60">
              {assets.map((a) => (
                <li key={a.id} className="flex items-center justify-between px-4 py-2.5 group">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{a.symbol}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">{assetClassLabel(a.assetClass)}</span>
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => setEditingAsset(a)} className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 hover:dark:text-slate-200 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800">
                      <Pencil size={13} />
                    </button>
                    <button onClick={() => handleDeleteAsset(a)} className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 hover:dark:text-red-400 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <FillProfilesSection />
      <ClassColorsSection />
      <RebuildHistorySection />
      <BackupSection />

      {showingWalletForm && (
        <WalletForm
          wallet={editingWallet}
          onSave={handleSaveWallet}
          onClose={closeWalletForm}
        />
      )}

      {caixinhaDialog && (
        <WalletForm
          caixinhaOf={caixinhaDialog.wallet}
          initialName={caixinhaDialog.caixinha?.name}
          onSave={(name) => handleSaveCaixinha(name)}
          onClose={() => setCaixinhaDialog(undefined)}
        />
      )}

      {(showAssetForm || editingAsset) && (
        <AssetForm
          asset={editingAsset}
          onSave={(data) => (editingAsset
            ? updateAsset(editingAsset.id, data)
            : addAsset(data.symbol, data.assetClass, data.currentPrice, data.description, {
                instrument: data.instrument,
                sector: data.sector,
                descriptionEn: data.descriptionEn,
                descriptionUa: data.descriptionUa,
                references: data.references,
              }))}
          onClose={() => { setShowAssetForm(false); setEditingAsset(undefined); }}
        />
      )}
    </div>
  );
}
