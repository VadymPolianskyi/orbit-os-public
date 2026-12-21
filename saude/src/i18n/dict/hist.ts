import { defineDict } from '../lang';

export default defineDict(
  {
    'hist.since': 'Since {d}: {from} → {to} {unit} · {n} measurements',
    'hist.single': 'Only one measurement so far. The history appears with the next exam that includes it.',
    'hist.first': 'first',
    'hist.same': 'same',
    'hist.thisOne': 'this exam',
    'hist.count_one': '{count} result',
    'hist.count_other': '{count} results',
    'hist.open': 'Show {name} history',
    'hist.vsPrevious': 'Change since the previous exam',
  },
  {
    'hist.since': 'Desde {d}: {from} → {to} {unit} · {n} medições',
    'hist.single': 'Só uma medição até agora. O histórico aparece quando houver outro exame com este item.',
    'hist.first': 'primeira',
    'hist.same': 'igual',
    'hist.thisOne': 'este exame',
    'hist.count_one': '{count} medição',
    'hist.count_other': '{count} medições',
    'hist.open': 'Ver histórico de {name}',
    'hist.vsPrevious': 'Variação desde o exame anterior',
  },
);
