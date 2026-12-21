// Search areas: pinned cities that belong to the same IBGE "região imediata"
// (e.g. Florianópolis + São José) are searched together, once, instead of one
// near-duplicate set of grounded calls per city. The calls this saves pay for
// the extra facets (sea/sunset, festivals, regional highlights).
//
// The região imediata comes from IBGE's public localidades API (no key). It's
// fetched once per pinned city and cached on the city record
// (regiaoImediataId / regiaoImediataNome); a city whose lookup fails becomes
// its own area — never worse than the old per-city behaviour.
const IBGE_URL = 'https://servicodados.ibge.gov.br/api/v1/localidades/municipios/';
const TIMEOUT_MS = 6000;

async function fetchRegion(cityId) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${IBGE_URL}${cityId}`, { signal: controller.signal });
    if (!res.ok) return null;
    const body = await res.json();
    const ri = body?.['regiao-imediata'];
    return ri && Number.isInteger(ri.id) ? { regiaoImediataId: ri.id, regiaoImediataNome: ri.nome } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// Fills in missing region info in place. Returns true if anything changed.
async function ensureRegionInfo(cities) {
  const missing = cities.filter((c) => !Number.isInteger(c.regiaoImediataId));
  const found = await Promise.all(missing.map((c) => fetchRegion(c.id)));
  let changed = false;
  missing.forEach((c, i) => {
    if (found[i]) {
      Object.assign(c, found[i]);
      changed = true;
    }
  });
  return changed;
}

// Pinned order is kept: the first pinned city of a region is its primary city
// (the one queries are phrased around and distances are measured from).
function groupIntoAreas(cities) {
  const areas = new Map();
  for (const c of cities) {
    const key = Number.isInteger(c.regiaoImediataId) ? `r${c.regiaoImediataId}` : `c${c.id}`;
    if (!areas.has(key)) areas.set(key, { id: key, primary: c, cities: [] });
    areas.get(key).cities.push(c);
  }
  return [...areas.values()].map((a) => ({
    ...a,
    label: a.cities.map((c) => `${c.nome}, ${c.uf}`).join(' + '),
    cityIds: a.cities.map((c) => c.id),
  }));
}

module.exports = { ensureRegionInfo, groupIntoAreas, fetchRegion };
