import { useState } from 'react';
import { Newspaper, RefreshCw, ExternalLink } from 'lucide-react';
import type { AssetClass } from '../../types';
import { useAssetNews } from '../../hooks/useAssetNews';
import { formatRelativeNewsDate } from '../../utils/assetNews';
import type { NewsLang } from '../../utils/assetNews';
import { t } from '../../i18n';

interface Props {
  symbol: string;
  assetClass: AssetClass;
  /** Inside the news drawer: no card border/margin, the drawer is the frame. */
  embedded?: boolean;
}

/** "Latest news" card for the Stock/Crypto asset detail page — see assetNews.ts for the source and why it's Bing News RSS. */
export function AssetNewsCard({ symbol, assetClass, embedded = false }: Props) {
  const [lang, setLang] = useState<NewsLang>('en');
  const { items, loading, loaded, stale, error, refresh } = useAssetNews(symbol, assetClass, lang);

  return (
    <div className={embedded ? '' : 'bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5'}>
      <div className="flex items-center justify-between mb-3">
        {embedded ? (
          <span className="text-xs text-slate-400 dark:text-slate-500">Bing News</span>
        ) : (
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Newspaper size={14} /> {t('assets.news.latest')}
          </h2>
        )}
        <div className="flex items-center gap-2">
          <div className="flex gap-1">
            <button
              onClick={() => setLang('en')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                lang === 'en'
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                  : 'text-slate-400 dark:text-slate-500 hover:bg-slate-100 hover:dark:bg-slate-800'
              }`}
            >
              EN
            </button>
            <button
              onClick={() => setLang('uk')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                lang === 'uk'
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                  : 'text-slate-400 dark:text-slate-500 hover:bg-slate-100 hover:dark:bg-slate-800'
              }`}
            >
              UA
            </button>
          </div>
          <button
            onClick={refresh}
            disabled={loading}
            title={t('assets.news.refresh')}
            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 hover:dark:text-slate-200 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800 disabled:opacity-40"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {!loaded && loading ? (
        <p className="text-sm text-slate-400 dark:text-slate-500 py-2">{t('assets.news.loading')}</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-400 dark:text-slate-500 py-2">
          {error ? t('assets.news.error') : t('assets.news.none')}
        </p>
      ) : (
        <>
          {stale && (
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mb-2">{t('assets.news.stale')}</p>
          )}
          <ul className="space-y-3">
            {items.map((item, i) => (
              <li key={i} className="pb-3 last:pb-0 border-b border-slate-50 dark:border-slate-800/60 last:border-0">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-emerald-600 hover:dark:text-emerald-400 inline-flex items-start gap-1"
                >
                  {item.title} <ExternalLink size={11} className="mt-0.5 shrink-0 opacity-60" />
                </a>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                  {item.source || t('assets.news.unknownSource')}
                  {item.publishedAt && ` · ${formatRelativeNewsDate(item.publishedAt)}`}
                </p>
                {item.summary && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{item.summary}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
