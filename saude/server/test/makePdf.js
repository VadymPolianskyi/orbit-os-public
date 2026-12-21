// A minimal one-font PDF with one text line per row, so lab-report tests need no real report
// (real reports carry personal data and never go in the repo). Latin-1 text via WinAnsiEncoding.
export function makePdf(pages) {
  const esc = (s) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const objs = [];
  const add = (body) => objs.push(body) && objs.length;
  const catalog = add(null);
  const pagesObj = add(null);
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const kids = [];
  for (const lines of pages) {
    const ops = lines.map((l, i) => `BT /F1 9 Tf 40 ${800 - i * 12} Td (${esc(l)}) Tj ET`).join('\n');
    const stream = Buffer.from(ops, 'latin1');
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream.toString('latin1')}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

// Lines in the shape of a DASA / Santa Luzia report. Patient and doctor are made up.
export const LAB_PAGE_1 = [
  'Exame Resultado Valor de Referência',
  'Data de Coleta/Recebimento: 12/08/2026 Hora Aproximada: 08:42 BRT',
  'Hemograma com Contagem de Plaquetas',
  '(Material: Sangue Total)',
  'Eritrócitos 5,55 10^6/µL 4,50 a 5,50 10^6/µL',
  'Hemoglobina 14,7 g/dL 13,0 a 17,0 g/dL',
  'Série Branca (Método: Impedância / Colorimetria / Fluorescência /',
  'Avaliação Microscópica)',
  '% /µL',
  'Leucócitos 100 4.300 100 % 4.000 a 10.000 /µL',
  'Neutrófilos 42,3 1.819 40,0 a 80,0 % 1.800 a 7.800 /µL',
  'Contagem de Plaquetas 249.000 /µL 150.000 a 450.000 /µL',
  'Assinado eletronicamente por Fulana Exemplo - CRF 00000 (12/08/2026 14:14 BRT)',
  '8a4386e0ebc63def7af74bc0626993ba57abb7f61e2c2f92594811195f113203',
  '0000.0000.0000 / CIP 0000000000',
  'FULANO DE TAL DN: 29/05/1998 (28 Anos) SEXO: Masculino',
  'Solicitante Ciclano Medico Exemplo Telefone:',
  'PG 1 de 2',
];
export const LAB_PAGE_2 = [
  'Exame Resultado Valor de Referência',
  'Data de Coleta/Recebimento: 12/08/2026 Hora Aproximada: 08:42 BRT',
  'Transaminase',
  'oxalacética - TGO',
  '(Aspartato amino',
  'transferase)',
  '28 U/L 13 a 39 U/L',
  '(Material: Soro) (Método: Enzimático)',
  'HDL - Colesterol 40 mg/dL (Vide Intervalo de Referência Abaixo)',
  'Com jejum: Superior a 40 mg/dL',
  'Sem jejum: Superior a 40 mg/dL',
  'Nota:',
  'Resultados de triglicérides, em 3 coletas diferentes, superiores a 1.000 mg/dL em adultos e',
  'superiores a 880 mg/dL em crianças e adolescentes independentemente do jejum.',
  '*eGFR 89 mL/min/1,73m² Superior a 90 mL/min/1,73m²',
  'Estradiol 48,8 pg/mL (Vide Intervalo de Referência Abaixo)',
  'Superior a 18 anos: Inferior a 31,5 pg/mL',
  'Histórico Estradiol',
  'Data 12/05/2026 08:42 12/08/2026 07:22',
  'Resultado 36,6 pg/mL 48,8 pg/mL',
  'IGF-1 (Fator de',
  'crescimento',
  'semelhante à insulina',
  '1)',
  '194,0 ng/mL (Vide Intervalo de Referência Abaixo)',
  'Tabela de Referência - IGF-1 (Fator de crescimento semelhante à insulina 1)',
  'Masculino',
  '20 a 24 anos: 116 a 358',
  '25 a 29 anos: 84 a 259',
  'Feminino',
  '25 a 29 anos: 99 a 270',
  'PSA Total 0,31 ng/mL Inferior a 4,00 ng/mL',
  'HOMA-IR 1,53 Inferior a 2,70',
  'PG 2 de 2',
];
