import { useEffect, useState } from 'react';
import { Plus, X, Search, Loader2, ChevronDown } from 'lucide-react';
import type { CitySourceStatus, PinnedCity } from '../types';
import { getEstados, getMunicipios, STATE_CAPITALS, type Estado, type Municipio } from '../api/ibge';
import { locale, t } from '../i18n';

interface Props {
  cities: PinnedCity[];
  onAddCity: (city: PinnedCity) => void;
  onRemoveCity: (id: number) => void;
  onResearch: () => void;
  researching: boolean;
  lastResearch: string | null;
  sourceStatus: CitySourceStatus[];
}

export function CityManager({ cities, onAddCity, onRemoveCity, onResearch, researching, lastResearch, sourceStatus }: Props) {
  const [showAdd, setShowAdd] = useState(false);
  const [estados, setEstados] = useState<Estado[]>([]);
  const [selectedUf, setSelectedUf] = useState('');
  const [municipios, setMunicipios] = useState<Municipio[]>([]);
  const [selectedMunicipioId, setSelectedMunicipioId] = useState<number | ''>('');
  const [loadingMunicipios, setLoadingMunicipios] = useState(false);

  useEffect(() => {
    if (showAdd && estados.length === 0) {
      getEstados().then(setEstados).catch(() => {});
    }
  }, [showAdd, estados.length]);

  const capitalName = selectedUf ? STATE_CAPITALS[selectedUf] : undefined;
  const capital = municipios.find((m) => m.nome === capitalName);
  const alreadyPinned = (id: number) => cities.some((c) => c.id === id);

  async function handleUfChange(uf: string) {
    setSelectedUf(uf);
    setSelectedMunicipioId('');
    setMunicipios([]);
    const estado = estados.find((e) => e.sigla === uf);
    if (!estado) return;
    setLoadingMunicipios(true);
    try {
      setMunicipios(await getMunicipios(estado.id));
    } finally {
      setLoadingMunicipios(false);
    }
  }

  function addMunicipio(m: Municipio) {
    onAddCity({ id: m.id, nome: m.nome, uf: selectedUf });
  }

  function handleAddSelected() {
    const m = municipios.find((x) => x.id === selectedMunicipioId);
    if (m) addMunicipio(m);
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {cities.map((c) => (
            <span key={c.id} className="flex items-center gap-1 text-sm bg-indigo-50 dark:bg-indigo-400/10 text-indigo-700 dark:text-indigo-400 px-3 py-1.5 rounded-full font-medium">
              {c.nome}, {c.uf}
              <button onClick={() => onRemoveCity(c.id)} className="hover:text-indigo-900 hover:dark:text-indigo-300" title={t('city.remove')}>
                <X size={13} />
              </button>
            </span>
          ))}
          <button
            onClick={() => setShowAdd((s) => !s)}
            className="flex items-center gap-1 text-sm px-3 py-1.5 rounded-full border border-dashed border-slate-300 text-slate-500 dark:text-slate-400 hover:border-indigo-300 hover:dark:border-indigo-600 hover:text-indigo-600 hover:dark:text-indigo-400 transition-colors"
          >
            <Plus size={14} /> {t('city.add')}
          </button>
        </div>

        <button
          onClick={onResearch}
          disabled={researching || cities.length === 0}
          className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors"
        >
          {researching ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
          {researching ? t('city.searching') : t('city.search')}
        </button>
      </div>
      {researching && (
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400" role="status">
          {t('city.searchingHint')}
        </p>
      )}

      {showAdd && (
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('city.state')}</label>
            <select
              value={selectedUf}
              onChange={(e) => handleUfChange(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 min-w-[180px]"
            >
              <option value="">{t('city.select')}</option>
              {estados.map((e) => (
                <option key={e.id} value={e.sigla}>{e.nome} ({e.sigla})</option>
              ))}
            </select>
          </div>

          {selectedUf && capital && !alreadyPinned(capital.id) && (
            <button
              onClick={() => addMunicipio(capital)}
              className="text-sm px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-400/10 text-amber-700 dark:text-amber-400 font-medium hover:bg-amber-100 hover:dark:bg-amber-400/10 transition-colors"
            >
              {t('city.addCapital', { name: capital.nome })}
            </button>
          )}

          {selectedUf && (
            <div className="flex items-end gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('city.otherCity')}</label>
                <div className="relative">
                  <select
                    value={selectedMunicipioId}
                    onChange={(e) => setSelectedMunicipioId(e.target.value ? Number(e.target.value) : '')}
                    disabled={loadingMunicipios}
                    className="appearance-none border border-slate-200 dark:border-slate-700 rounded-lg pl-3 pr-8 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 min-w-[200px] disabled:opacity-50"
                  >
                    <option value="">{loadingMunicipios ? t('city.loading') : t('city.select')}</option>
                    {municipios.map((m) => (
                      <option key={m.id} value={m.id} disabled={alreadyPinned(m.id)}>
                        {m.nome}{alreadyPinned(m.id) ? t('city.alreadyAdded') : ''}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 pointer-events-none" />
                </div>
              </div>
              <button
                onClick={handleAddSelected}
                disabled={!selectedMunicipioId}
                className="text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50 disabled:opacity-40 transition-colors"
              >
                {t('city.addButton')}
              </button>
            </div>
          )}
        </div>
      )}

      {(lastResearch || sourceStatus.length > 0) && (
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-400 dark:text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
          {lastResearch && <span>{t('city.lastSearch', { date: new Date(lastResearch).toLocaleString(locale()) })}</span>}
          {sourceStatus.map((cs) => (
            <span key={cs.city}>
              {cs.city}:{' '}
              {cs.sources.filter((s) => !s.skipped).map((s, i, arr) => (
                <span key={s.source} className={s.ok ? '' : 'text-red-500 dark:text-red-400'}>
                  {s.source} {s.ok ? `(${s.count})` : t('city.failed')}
                  {s.ok && s.facets && s.facets.some((f) => !f.ok) && (
                    <span className="text-amber-600 dark:text-amber-400" title={s.facets.filter((f) => !f.ok).map((f) => `${f.facet}: ${f.error}`).join('\n')}>
                      {' '}· {t('city.facetsFailed', { failed: s.facets.filter((f) => !f.ok).length, total: s.facets.length })}
                    </span>
                  )}
                  {i < arr.length - 1 ? ', ' : ''}
                </span>
              ))}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
