import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { NumberInput } from '../shared/NumberInput';
import { ASSET_CLASSES } from '../../types';
import type { AssetDef, AssetClass, AssetReference } from '../../types';
import { INSTRUMENT_TYPES, SECTORS, classifyAsset, hasRichDetail, instrumentLabel, sectorLabel, type InstrumentType } from '../../utils/assetCategories';
import { CRYPTO_CATEGORIES, cryptoCategoryOf, cryptoCategoryLabel } from '../../utils/cryptoCategories';
import { t } from '../../i18n';
import { assetClassLabel } from '../../utils/labels';

interface Props {
  asset?: AssetDef;
  defaultAssetClass?: AssetClass;
  onSave: (data: {
    symbol: string;
    assetClass: AssetClass;
    currentPrice?: number;
    description?: string;
    descriptionEn?: string;
    descriptionUa?: string;
    references?: AssetReference[];
    instrument?: InstrumentType;
    sector?: string;
  }) => void;
  onClose: () => void;
}

export function AssetForm({ asset, defaultAssetClass, onSave, onClose }: Props) {
  const [symbol, setSymbol] = useState(asset?.symbol ?? '');
  const [assetClass, setAssetClass] = useState<AssetClass>(asset?.assetClass ?? defaultAssetClass ?? 'Crypto');
  const [currentPrice, setCurrentPrice] = useState(asset?.currentPrice ?? 0);
  const [description, setDescription] = useState(asset?.description ?? '');
  // Seeded from the legacy single-language `description` when no EN write-up
  // exists yet, so switching an asset to the richer form never discards notes
  // already on file.
  const [descriptionEn, setDescriptionEn] = useState(asset?.descriptionEn ?? asset?.description ?? '');
  const [descriptionUa, setDescriptionUa] = useState(asset?.descriptionUa ?? '');
  const [references, setReferences] = useState<AssetReference[]>(asset?.references ?? []);
  // '' means "leave it derived" — only a real selection is stored as an override.
  const [instrument, setInstrument] = useState<InstrumentType | ''>(asset?.instrument ?? '');
  const [sector, setSector] = useState(asset?.sector ?? '');

  const richDetail = hasRichDetail(assetClass);
  const isCrypto = assetClass === 'Crypto';
  // `sector` holds the crypto category for coins, so a value from the other vocabulary is dropped on save.
  const validSector = isCrypto ? (CRYPTO_CATEGORIES as readonly string[]).includes(sector) : (SECTORS as readonly string[]).includes(sector);

  function updateReference(index: number, patch: Partial<AssetReference>) {
    setReferences((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }
  function removeReference(index: number) {
    setReferences((prev) => prev.filter((_, i) => i !== index));
  }

  // What the app would show if nothing is overridden, so the placeholder can
  // name it instead of a blank "Auto".
  const derived = asset ? classifyAsset({ ...asset, instrument: undefined, sector: undefined }) : undefined;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!symbol.trim()) return;
    const cleanedReferences = references
      .map((r) => ({ label: r.label.trim(), url: r.url.trim() }))
      .filter((r) => r.url);
    onSave({
      symbol: symbol.trim(),
      assetClass,
      currentPrice: currentPrice > 0 ? currentPrice : undefined,
      description: richDetail ? undefined : description.trim() || undefined,
      descriptionEn: richDetail ? descriptionEn.trim() || undefined : undefined,
      descriptionUa: richDetail ? descriptionUa.trim() || undefined : undefined,
      references: richDetail && cleanedReferences.length > 0 ? cleanedReferences : undefined,
      instrument: isCrypto ? undefined : instrument || undefined,
      sector: validSector ? sector : undefined,
    });
    onClose();
  }

  return (
    <Modal title={asset ? t('assetForm.edit') : t('assetForm.new')} onClose={onClose} size={richDetail ? 'md' : 'sm'}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('assetForm.symbol')}</label>
          <input
            type="text"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder={t('assetForm.symbolPlaceholder')}
            autoFocus
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('assetForm.class')}</label>
          <select
            value={assetClass}
            onChange={(e) => setAssetClass(e.target.value as AssetClass)}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            {ASSET_CLASSES.map((c) => (
              <option key={c} value={c}>{assetClassLabel(c)}</option>
            ))}
          </select>
        </div>
        {asset ? (
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('assetForm.currentPrice')}</label>
            <NumberInput value={currentPrice} onChange={setCurrentPrice} className="w-full" placeholder="0.00" />
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {t('assetForm.priceFallback')}
            </p>
          </div>
        ) : (
          <p className="text-xs text-slate-400 dark:text-slate-500 -mt-2">
            {t('assetForm.noPriceNeeded')}
          </p>
        )}
        {isCrypto ? (
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('assetForm.category')}</label>
            <select
              value={validSector ? sector : ''}
              onChange={(e) => setSector(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">{t('assetForm.autoWith', { value: cryptoCategoryLabel(cryptoCategoryOf({ symbol: symbol.trim().toUpperCase() })) })}</option>
              {CRYPTO_CATEGORIES.map((c) => (
                <option key={c} value={c}>{cryptoCategoryLabel(c)}</option>
              ))}
            </select>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {t('assetForm.categoryHint')}
            </p>
          </div>
        ) : (
          <>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('assetForm.type')}</label>
            <select
              value={instrument}
              onChange={(e) => setInstrument(e.target.value as InstrumentType | '')}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">{derived ? t('assetForm.autoWith', { value: instrumentLabel(derived.instrument) }) : t('assetForm.auto')}</option>
              {INSTRUMENT_TYPES.map((it) => (
                <option key={it} value={it}>{instrumentLabel(it)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('assetForm.sector')}</label>
            <select
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">{derived?.sector ? t('assetForm.autoWith', { value: sectorLabel(derived.sector) }) : t('assetForm.auto')}</option>
              {SECTORS.map((s) => (
                <option key={s} value={s}>{sectorLabel(s)}</option>
              ))}
            </select>
          </div>
        </div>
        <p className="text-xs text-slate-400 dark:text-slate-500 -mt-2">
          {t('assetForm.autoHint')}
        </p>
          </>
        )}
        {richDetail ? (
          <>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('assetForm.descEn')}</label>
              <textarea
                value={descriptionEn}
                onChange={(e) => setDescriptionEn(e.target.value)}
                placeholder={t('assetForm.descEnPlaceholder')}
                rows={4}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 resize-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('assetForm.descUa')}</label>
              <textarea
                value={descriptionUa}
                onChange={(e) => setDescriptionUa(e.target.value)}
                // i18n-ignore -- the field holds Ukrainian text, so its hint is in Ukrainian in both languages
                placeholder="Що це за актив? Бізнес-модель, токеноміка, ризики..."
                rows={4}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 resize-none"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">{t('assetForm.references')}</label>
                <button
                  type="button"
                  onClick={() => setReferences((prev) => [...prev, { label: '', url: '' }])}
                  className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 hover:dark:text-emerald-300"
                >
                  <Plus size={12} /> {t('assetForm.addReference')}
                </button>
              </div>
              {references.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  {t('assetForm.referencesHint')}
                </p>
              ) : (
                <div className="space-y-2">
                  {references.map((ref, i) => (
                    <div key={i} className="flex gap-2 items-center">
                      <input
                        type="text"
                        value={ref.label}
                        onChange={(e) => updateReference(i, { label: e.target.value })}
                        placeholder={t('assetForm.refLabelPlaceholder')}
                        className="w-2/5 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="url"
                        value={ref.url}
                        onChange={(e) => updateReference(i, { url: e.target.value })}
                        placeholder="https://..."
                        className="flex-1 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => removeReference(i)}
                        className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 hover:dark:text-red-400 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800"
                        title={t('assetForm.remove')}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('assetForm.description')}</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('assetForm.descPlaceholder')}
              rows={3}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 resize-none"
            />
          </div>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!symbol.trim()}
            className="flex-1 bg-emerald-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-emerald-700 disabled:opacity-50 transition-colors"
          >
            {asset ? t('common.save') : t('walletForm.create')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
