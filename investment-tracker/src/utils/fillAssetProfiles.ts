import type { AssetDef } from '../types';
import { hasRichDetail } from './assetCategories';
import { curatedPatch } from './curatedProfiles';

export type AssetPatch = Partial<Pick<AssetDef, 'descriptionEn' | 'descriptionUa' | 'references'>>;

/**
 * Writes the bundled EN/UA descriptions into every Stock/Crypto asset.
 * Empty fields only — text you wrote yourself is never replaced.
 * Returns the symbols the bundle has nothing for.
 */
export function fillAssetProfiles(assets: AssetDef[], save: (id: string, patch: AssetPatch) => void): { filled: number; missing: string[] } {
  let filled = 0;
  const missing: string[] = [];
  for (const a of assets) {
    if (!hasRichDetail(a.assetClass)) continue;
    const patch = curatedPatch(a);
    if (patch) {
      save(a.id, patch);
      filled++;
    }
    if (!(patch?.descriptionEn ?? a.descriptionEn) || !(patch?.descriptionUa ?? a.descriptionUa)) missing.push(a.symbol);
  }
  return { filled, missing };
}
