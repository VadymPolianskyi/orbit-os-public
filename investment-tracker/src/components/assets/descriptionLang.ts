import type { AssetDef } from '../../types';
import { CURATED_PROFILES } from '../../data/assetProfiles';
import { CURATED_PROFILES_PT } from '../../data/assetProfilesPt';
import { t } from '../../i18n';

/**
 * The Portuguese description of an asset, from the bundled set, or null. Shown only while the
 * asset's English description is still the bundled one (or empty): once the person has written
 * their own, a bundled translation of the old text would contradict it.
 */
export function bundledPtDescription(asset: Pick<AssetDef, 'symbol' | 'descriptionEn'>): string | null {
  const pt = CURATED_PROFILES_PT[asset.symbol];
  if (!pt) return null;
  const en = asset.descriptionEn?.trim();
  if (en && en !== CURATED_PROFILES[asset.symbol]?.en.trim()) return null;
  return pt;
}

/** A reference link's label on screen: the bundled "Official site" is translated, anything else is the person's text. */
export function referenceLabel(label: string): string {
  // i18n-ignore — the stored label written by the bundled profiles, matched to translate it
  return label === 'Official site' ? t('assets.desc.officialSite') : label;
}
