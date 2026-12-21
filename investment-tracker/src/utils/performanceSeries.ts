import type { SegmentId } from './segmentReturnsFeed';
import { t } from '../i18n';

export interface PerformanceSeriesConfig {
  id: string;
  label: string;
  kind: 'segment' | 'benchmark';
  segment?: SegmentId;
  /** Yahoo ticker for benchmarks. */
  symbol?: string;
  color: string;
}

/** Everything the comparison chart can draw. Segments are solid, benchmarks dashed (see BenchmarkChart). */
export const PERFORMANCE_SERIES: PerformanceSeriesConfig[] = [
  { id: 'crypto', get label() { return t('b-misc2.myCrypto'); }, kind: 'segment', segment: 'crypto', color: '#f59e0b' },
  { id: 'usStocks', get label() { return t('b-misc2.myUs'); }, kind: 'segment', segment: 'usStocks', color: '#3b82f6' },
  { id: 'brStocks', get label() { return t('b-misc2.myB3'); }, kind: 'segment', segment: 'brStocks', color: '#ec4899' },
  { id: 'sp500', label: 'S&P 500', kind: 'benchmark', symbol: '^GSPC', color: '#818cf8' }, // i18n-ignore
  { id: 'ibov', label: 'Ibovespa', kind: 'benchmark', symbol: '^BVSP', color: '#22d3ee' }, // i18n-ignore
  { id: 'btc', label: 'Bitcoin', kind: 'benchmark', symbol: 'BTC-USD', color: '#facc15' }, // i18n-ignore
];
