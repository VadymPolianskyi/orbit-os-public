// Brazil's official geography API — public, no auth, CORS-open (confirmed via
// `curl -D -`), so this is called directly from the browser. See SOURCES.md.
import { t } from '../i18n';

const BASE = 'https://servicodados.ibge.gov.br/api/v1/localidades';

export interface Estado {
  id: number;
  sigla: string;
  nome: string;
}

export interface Municipio {
  id: number;
  nome: string;
}

export async function getEstados(): Promise<Estado[]> {
  const res = await fetch(`${BASE}/estados?orderBy=nome`);
  if (!res.ok) throw new Error(t('city.err.states'));
  return res.json();
}

export async function getMunicipios(estadoId: number): Promise<Municipio[]> {
  const res = await fetch(`${BASE}/estados/${estadoId}/municipios`);
  if (!res.ok) throw new Error(t('city.err.cities'));
  const data = await res.json();
  return (data as Municipio[]).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

// IBGE has no population field on this endpoint, so "big cities" is handled by
// pinning each state's capital (a fixed, well-known list) at the top of the
// picker — see SOURCES.md. City names are proper names, the same in both languages.
export const STATE_CAPITALS: Record<string, string> = {
  // i18n-ignore (city names)
  AC: 'Rio Branco', AL: 'Maceió', AP: 'Macapá', AM: 'Manaus', BA: 'Salvador',
  // i18n-ignore (city names)
  CE: 'Fortaleza', DF: 'Brasília', ES: 'Vitória', GO: 'Goiânia', MA: 'São Luís',
  // i18n-ignore (city names)
  MT: 'Cuiabá', MS: 'Campo Grande', MG: 'Belo Horizonte', PA: 'Belém',
  // i18n-ignore (city names)
  PB: 'João Pessoa', PR: 'Curitiba', PE: 'Recife', PI: 'Teresina',
  // i18n-ignore (city names)
  RJ: 'Rio de Janeiro', RN: 'Natal', RS: 'Porto Alegre', RO: 'Porto Velho',
  // i18n-ignore (city names)
  RR: 'Boa Vista', SC: 'Florianópolis', SP: 'São Paulo', SE: 'Aracaju', TO: 'Palmas',
};
