import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { AssetDef } from '../../types';
import { t, getLang } from '../../i18n';
import { bundledPtDescription, referenceLabel } from './descriptionLang';

interface Props {
  asset: AssetDef;
  /** Stock/Crypto only — see AssetForm's RICH_DETAIL_CLASSES. */
  richDetail: boolean;
  onEdit: () => void;
}

type Lang = 'en' | 'pt' | 'uk';

/** Tab names: language codes, the same in every UI language. */
const TAB_LABELS: Record<Lang, string> = { en: 'EN', pt: 'PT', uk: 'UA' };

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * Description + references card for the asset detail page. Stock/Crypto get
 * a bilingual write-up (EN/UA) plus a reference-link list; every other class
 * keeps the original single free-text field — see AssetForm's
 * RICH_DETAIL_CLASSES for why the split is drawn there.
 */
export function AssetDescriptionCard({ asset, richDetail, onEdit }: Props) {
  const hasEn = !!asset.descriptionEn?.trim();
  const hasUa = !!asset.descriptionUa?.trim();
  // Legacy single-language notes (written before this asset had bilingual
  // fields, or on an asset reclassified into Stock/Crypto) still deserve to
  // be shown rather than silently dropped — surfaced as the English tab.
  const legacyText = asset.description?.trim();
  const effectiveHasEn = hasEn || (!hasUa && !!legacyText);

  // The bundled Portuguese text, while the English one is still the bundled one.
  const ptText = bundledPtDescription(asset);
  const [lang, setLang] = useState<Lang>(
    ptText && getLang() === 'pt' ? 'pt' : effectiveHasEn || !hasUa ? 'en' : 'uk',
  );
  // Collapsed to two lines by default: the write-up is reference material,
  // read once — it shouldn't push the numbers below the fold on every visit.
  const [expanded, setExpanded] = useState(false);

  if (!richDetail) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
        <h2 className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wide mb-1.5">{t('assets.desc.title')}</h2>
        {asset.description ? (
          <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{asset.description}</p>
        ) : (
          <button
            onClick={onEdit}
            className="text-sm text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 hover:dark:text-emerald-300"
          >
            {t('assets.desc.add')}
          </button>
        )}
      </div>
    );
  }

  const shownText =
    lang === 'en' ? asset.descriptionEn?.trim() || legacyText || '' : lang === 'pt' ? ptText || '' : asset.descriptionUa?.trim() || '';
  const references = asset.references ?? [];

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
      <div className="flex items-center justify-between mb-1.5">
        <h2 className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wide">{t('assets.desc.title')}</h2>
        {(hasEn || hasUa || legacyText || ptText) && (
          <div className="flex gap-1">
            {(['en', ...(ptText ? (['pt'] as const) : []), 'uk'] as const).map((l) => (
              <button
                key={l}
                onClick={() => setLang(l)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                  lang === l
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                    : 'text-slate-400 dark:text-slate-500 hover:bg-slate-100 hover:dark:bg-slate-800'
                }`}
              >
                {TAB_LABELS[l]}
              </button>
            ))}
          </div>
        )}
      </div>

      {shownText ? (
        <div>
          <p className={`text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap ${expanded ? '' : 'line-clamp-2'}`}>{shownText}</p>
          {shownText.length > 180 && (
            <button
              onClick={() => setExpanded((v) => !v)}
              className="mt-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 hover:dark:text-emerald-300"
            >
              {expanded ? t('assets.desc.showLess') : t('assets.desc.readMore')}
            </button>
          )}
        </div>
      ) : (
        <button
          onClick={onEdit}
          className="text-sm text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 hover:dark:text-emerald-300"
        >
          {t('assets.desc.add')} {lang === 'uk' ? t('assets.desc.inUkrainian') : t('assets.desc.inEnglish')}
        </button>
      )}

      {references.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {references.map((ref, i) => (
            <a
              key={i}
              href={ref.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 hover:text-emerald-600 hover:dark:text-emerald-400 hover:border-emerald-300 hover:dark:border-emerald-700 transition-colors"
            >
              {(ref.label && referenceLabel(ref.label)) || hostnameOf(ref.url)} <ExternalLink size={11} />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
