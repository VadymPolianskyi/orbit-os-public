import type { AssetDef, Transaction } from '../types';

export interface TradeInfo {
  id: string;
  type: 'Buy' | 'Sell';
  symbol: string;
  amount: number;
  /** USD per unit, as stored. */
  rateUSD: number;
  valueUSD: number;
  /** Currency the price was entered in — a BRL buy is shown in reais too. */
  currency: string;
  walletId: string;
  note?: string;
}

export interface TradeMarker {
  segmentId: string;
  date: string;
  /** Net of the day: more bought than sold → buy (green), otherwise sell (red). */
  side: 'buy' | 'sell';
  trades: TradeInfo[];
}

/**
 * One marker per (segment, day) that had a Buy or Sell of a member asset, on or
 * after `fromDate`. A day with several trades is one marker listing them all,
 * coloured by the net direction, so a busy day doesn't litter the chart.
 * Auto-settle cash legs are not members (their asset is BRL/USD), so they
 * never show up here.
 */
export function tradeMarkers(
  transactions: Transaction[],
  assets: AssetDef[],
  segmentOfAsset: (a: AssetDef) => string | null,
  fromDate: string | null
): TradeMarker[] {
  const assetById = new Map(assets.map((a) => [a.id, a]));
  const byKey = new Map<string, TradeMarker>();
  for (const t of transactions) {
    if (t.transactionType !== 'Buy' && t.transactionType !== 'Sell') continue;
    if (fromDate !== null && t.date < fromDate) continue;
    const asset = assetById.get(t.assetId);
    const segmentId = asset ? segmentOfAsset(asset) : null;
    if (!asset || !segmentId) continue;
    const key = `${segmentId}|${t.date}`;
    const marker = byKey.get(key) ?? { segmentId, date: t.date, side: 'buy' as const, trades: [] };
    marker.trades.push({
      id: t.id,
      type: t.transactionType,
      symbol: asset.symbol,
      amount: t.amount,
      rateUSD: t.rate,
      valueUSD: t.amount * t.rate,
      currency: t.currency,
      walletId: t.walletId,
      note: t.note,
    });
    byKey.set(key, marker);
  }
  for (const m of byKey.values()) {
    const net = m.trades.reduce((s, x) => s + (x.type === 'Buy' ? x.valueUSD : -x.valueUSD), 0);
    m.side = net >= 0 ? 'buy' : 'sell';
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date));
}
