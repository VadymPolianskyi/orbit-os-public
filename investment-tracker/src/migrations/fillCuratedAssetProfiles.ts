// i18n-ignore-file — one-off data migrations write stored text, never shown as UI.
import { useAssetStore } from '../store/assetStore';
import { curatedPatch } from '../utils/curatedProfiles';
import { hasRichDetail } from '../utils/assetCategories';

const FLAG = 'migration:fillCuratedAssetProfiles:v2';

/**
 * Fills EN/UA descriptions and reference links on Stock/Crypto assets from the
 * bundled dataset. Fills empty fields only, and runs once per dataset version
 * so text the user later clears is not resurrected on the next boot (the
 * Settings button re-runs it on demand).
 */
export function fillCuratedAssetProfiles(): void {
  if (localStorage.getItem(FLAG)) return;
  const { assets, updateAsset } = useAssetStore.getState();
  if (assets.length === 0) return;
  let filled = 0;
  for (const a of assets) {
    if (!hasRichDetail(a.assetClass)) continue;
    const patch = curatedPatch(a);
    if (patch) {
      updateAsset(a.id, patch);
      filled++;
    }
  }
  localStorage.setItem(FLAG, '1');
  console.log(`[Migration] fillCuratedAssetProfiles: filled ${filled} asset(s)`);
}
