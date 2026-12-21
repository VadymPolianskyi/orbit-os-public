import type { AssetDef } from '../types';
import { CURATED_PROFILES } from '../data/assetProfiles';
import type { AssetPatch } from './fillAssetProfiles';

/**
 * Patch for an asset from the bundled, hand-reviewed dataset. Reuses buildPatch
 * so the same rule holds: only empty fields are filled, and references already
 * on the asset are kept.
 */
export function curatedPatch(asset: AssetDef): AssetPatch | null {
  const c = CURATED_PROFILES[asset.symbol];
  if (!c) return null;
  const patch: AssetPatch = {};
  if (!asset.descriptionEn?.trim()) patch.descriptionEn = c.en;
  if (!asset.descriptionUa?.trim()) patch.descriptionUa = c.ua;
  const known = new Set((asset.references ?? []).map((r) => r.url));
  const added = (c.refs ?? []).filter((r) => !known.has(r.url));
  if (added.length > 0) patch.references = [...(asset.references ?? []), ...added];
  return Object.keys(patch).length > 0 ? patch : null;
}
