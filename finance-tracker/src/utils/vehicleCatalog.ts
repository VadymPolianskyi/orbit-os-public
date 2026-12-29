// i18n-ignore-file — catalogue data, written out in both languages (VEHICLE_CATALOG = pt, VEHICLE_CATALOG_EN = en).
import { getLang } from '../i18n/lang';

/**
 * Catalogue data for vehicles the Garagem knows in detail. Figures are the
 * manufacturer's published ones (Honda Brasil ficha técnica, Inmetro/PBEV),
 * rounded; the maintenance plan follows Honda's 10 000 km / 12 month
 * schedule for the R18 1.8 i-VTEC + CVT, and "pontos de atenção" are the
 * issues owners and independent shops commonly report on this generation.
 * They're guidance, not a diagnosis — the owner's manual wins.
 */

export interface SpecGroup {
  title: string;
  rows: [label: string, value: string][];
}

export interface MaintenanceMilestone {
  km: number;
  items: string[];
}

export interface WatchItem {
  /** Km range where it typically shows up. */
  fromKm: number;
  toKm: number;
  title: string;
  detail: string;
  severity: 'info' | 'attention' | 'important';
}

export interface CatalogEntry {
  label: string;
  tankLiters?: number;
  headline: { label: string; value: string }[];
  specs: SpecGroup[];
  /** Each scheduled revision. Items repeat at every multiple are listed in `every`. */
  every: string[];
  milestones: MaintenanceMilestone[];
  watch: WatchItem[];
  tips: string[];
}

export const VEHICLE_CATALOG: Record<string, CatalogEntry> = {
  'honda-hrv-exl-18-2021': {
    label: 'Honda HR-V EXL 1.8 FlexOne CVT · 2021',
    tankLiters: 50,
    headline: [
      { label: 'Potência', value: '140 cv' },
      { label: 'Torque', value: '17,5 kgfm' },
      { label: 'Câmbio', value: 'CVT · 7 simuladas' },
      { label: '0–100 km/h', value: '~11 s' },
    ],
    specs: [
      {
        title: 'Motor',
        rows: [
          ['Código', 'R18 · 1.8 i-VTEC FlexOne'],
          ['Cilindrada', '1.799 cm³ · 4 cilindros · 16V SOHC'],
          ['Potência', '140 cv (etanol) / 139 cv (gasolina) a 6.300 rpm'],
          ['Torque', '17,5 kgfm (etanol) / 17,3 kgfm (gasolina) a 4.800 rpm'],
          ['Comando', 'corrente (sem troca programada de correia dentada)'],
          ['Combustível', 'Flex — gasolina e/ou etanol'],
        ],
      },
      {
        title: 'Transmissão e chassi',
        rows: [
          ['Câmbio', 'CVT Earth Dreams, 7 marchas simuladas, aletas no volante'],
          ['Tração', 'dianteira'],
          ['Suspensão', 'McPherson (dianteira) · eixo de torção (traseira)'],
          ['Freios', 'disco ventilado (dianteira) · disco sólido (traseira)'],
          ['Pneus', '215/55 R17'],
        ],
      },
      {
        title: 'Dimensões',
        rows: [
          ['Comprimento', '4.294 mm'],
          ['Largura / altura', '1.772 mm / 1.605 mm'],
          ['Entre-eixos', '2.610 mm'],
          ['Porta-malas', '437 L'],
          ['Tanque', '50 L'],
          ['Peso', '~1.310 kg'],
        ],
      },
      {
        title: 'Consumo (Inmetro)',
        rows: [
          ['Gasolina', '~10,4 km/L cidade · ~12,0 km/L estrada'],
          ['Etanol', '~7,2 km/L cidade · ~8,4 km/L estrada'],
          ['Óleo do motor', '0W-20 · ~3,7 L com filtro'],
        ],
      },
    ],
    every: ['Óleo do motor 0W-20 + filtro de óleo', 'Inspeção geral: freios, suspensão, pneus, luzes e fluidos', 'Rodízio de pneus'],
    milestones: [
      { km: 10000, items: ['Filtro de ar-condicionado (cabine)'] },
      { km: 20000, items: ['Filtro de ar do motor', 'Filtro de ar-condicionado'] },
      { km: 30000, items: ['Fluido de freio (ou a cada 3 anos)', 'Filtro de ar-condicionado'] },
      { km: 40000, items: ['Fluido do câmbio CVT (HCF-2)', 'Filtro de ar do motor', 'Verificar folga de válvulas', 'Filtro de combustível (uso de etanol)'] },
      { km: 50000, items: ['Filtro de ar-condicionado', 'Inspeção de correia de acessórios'] },
      { km: 60000, items: ['Fluido de freio', 'Filtro de ar do motor', 'Pastilhas dianteiras (verificar desgaste)'] },
      { km: 70000, items: ['Filtro de ar-condicionado', 'Inspeção de amortecedores e buchas', 'Limpeza do corpo de borboleta'] },
      { km: 80000, items: ['Fluido do câmbio CVT (HCF-2)', 'Filtro de ar do motor', 'Correia de acessórios (troca preventiva)', 'Discos de freio (verificar espessura)'] },
      { km: 90000, items: ['Fluido de freio', 'Filtro de ar-condicionado'] },
      { km: 100000, items: ['Velas de ignição (irídio)', 'Líquido de arrefecimento (1ª troca, depois a cada 100 mil)', 'Filtro de ar do motor'] },
      { km: 120000, items: ['Fluido do câmbio CVT', 'Fluido de freio', 'Filtro de ar do motor', 'Bomba d’água (inspeção)'] },
    ],
    watch: [
      {
        fromKm: 50000,
        toKm: 90000,
        title: 'Câmbio CVT: trepidação ou zumbido',
        detail:
          'O ponto mais citado da HR-V 1.8. Trancos leves ao sair parado ou zumbido em aceleração costumam vir de fluido CVT vencido. Trocar o fluido (só HCF-2) a cada 40 mil km é a melhor prevenção; se a última troca foi aos 40 mil, a de 80 mil é obrigatória.',
        severity: 'important',
      },
      {
        fromKm: 50000,
        toKm: 90000,
        title: 'Coxins do motor',
        detail:
          'Vibração no volante e no banco em marcha lenta (principalmente em D, parado) indica coxim hidráulico gasto — defeito conhecido do modelo. Peça para verificar na revisão.',
        severity: 'attention',
      },
      {
        fromKm: 55000,
        toKm: 85000,
        title: 'Suspensão dianteira: amortecedores e buchas',
        detail:
          'Barulho em lombadas, carro "boiando" ou desgaste irregular do pneu. Buchas da bandeja e batentes costumam pedir troca nessa faixa; amortecedores entre 60 e 80 mil km dependendo do piso.',
        severity: 'attention',
      },
      {
        fromKm: 40000,
        toKm: 70000,
        title: 'Freios',
        detail:
          'Pastilhas dianteiras duram ~40–60 mil km; discos, ~80 mil. Chiado ou pedal mais longo = verificar. Fluido de freio a cada 3 anos, independentemente dos km.',
        severity: 'attention',
      },
      {
        fromKm: 45000,
        toKm: 70000,
        title: 'Pneus 215/55 R17',
        detail: 'Duram ~45–60 mil km com rodízio a cada revisão. Abaixo de 3 mm de sulco a frenagem na chuva piora muito — o mínimo legal é 1,6 mm.',
        severity: 'info',
      },
      {
        fromKm: 60000,
        toKm: 100000,
        title: 'Ar-condicionado',
        detail:
          'Compressor e condensador são pontos sensíveis no modelo. Se o ar demorar a gelar ou ciclar muito, faça diagnóstico cedo — o reparo fica bem mais caro se o compressor travar.',
        severity: 'info',
      },
      {
        fromKm: 60000,
        toKm: 90000,
        title: 'Correia de acessórios e tensor',
        detail: 'Chiado ao ligar frio ou ao virar o volante. É barata; trocar preventivamente aos 80 mil evita ficar na estrada.',
        severity: 'info',
      },
      {
        fromKm: 70000,
        toKm: 110000,
        title: 'Folga de válvulas',
        detail: 'O R18 não tem tucho hidráulico. Ruído de "máquina de costura" a frio indica ajuste — barato se feito na revisão.',
        severity: 'info',
      },
      {
        fromKm: 0,
        toKm: 200000,
        title: 'Bateria',
        detail: 'Duram 3–5 anos. A sua foi trocada em nov/2026 — próxima atenção por volta de 2030.',
        severity: 'info',
      },
    ],
    tips: [
      'Gasolina x etanol: o etanol compensa quando custa até ~70% da gasolina (a HR-V faz ~70% dos km/L com etanol).',
      'Peça nota detalhada de cada revisão e registre os km aqui — revisões em dia valem mais na revenda (FIPE é o teto; histórico completo aproxima o preço dele).',
      'Calibragem: 32 psi frente e trás (vazio). Verifique a cada 15 dias, com pneus frios.',
      'Use óleo 0W-20 e fluido CVT original Honda HCF-2 — fluidos genéricos são a principal causa de problema no câmbio.',
      'Em Santa Catarina o IPVA é 2% do valor venal (base FIPE) e pode ser pago à vista ou em cotas — confira o calendário da SEF/SC pelo final da placa.',
    ],
  },
};

/** The same catalogue in English. Same figures, same keys; catalogFor() picks by language. */
export const VEHICLE_CATALOG_EN: Record<string, CatalogEntry> = {
  'honda-hrv-exl-18-2021': {
    label: 'Honda HR-V EXL 1.8 FlexOne CVT · 2021',
    tankLiters: 50,
    headline: [
      { label: 'Power', value: '140 hp' },
      { label: 'Torque', value: '17,5 kgfm' },
      { label: 'Transmission', value: 'CVT · 7 simulated' },
      { label: '0–100 km/h', value: '~11 s' },
    ],
    specs: [
      {
        title: 'Engine',
        rows: [
          ['Code', 'R18 · 1.8 i-VTEC FlexOne'],
          ['Displacement', '1.799 cm³ · 4 cylinders · 16V SOHC'],
          ['Power', '140 hp (ethanol) / 139 hp (petrol) at 6.300 rpm'],
          ['Torque', '17,5 kgfm (ethanol) / 17,3 kgfm (petrol) at 4.800 rpm'],
          ['Camshaft drive', 'chain (no scheduled timing-belt change)'],
          ['Fuel', 'Flex — petrol and/or ethanol'],
        ],
      },
      {
        title: 'Transmission and chassis',
        rows: [
          ['Transmission', 'CVT Earth Dreams, 7 simulated gears, steering-wheel paddles'],
          ['Drive', 'front-wheel'],
          ['Suspension', 'McPherson (front) · torsion beam (rear)'],
          ['Brakes', 'ventilated disc (front) · solid disc (rear)'],
          ['Tyres', '215/55 R17'],
        ],
      },
      {
        title: 'Dimensions',
        rows: [
          ['Length', '4.294 mm'],
          ['Width / height', '1.772 mm / 1.605 mm'],
          ['Wheelbase', '2.610 mm'],
          ['Boot', '437 L'],
          ['Tank', '50 L'],
          ['Weight', '~1.310 kg'],
        ],
      },
      {
        title: 'Consumption (Inmetro)',
        rows: [
          ['Petrol', '~10,4 km/L city · ~12,0 km/L highway'],
          ['Ethanol', '~7,2 km/L city · ~8,4 km/L highway'],
          ['Engine oil', '0W-20 · ~3,7 L with filter'],
        ],
      },
    ],
    every: ['Engine oil 0W-20 + oil filter', 'General inspection: brakes, suspension, tyres, lights and fluids', 'Tyre rotation'],
    milestones: [
      { km: 10000, items: ['Cabin air-conditioning filter'] },
      { km: 20000, items: ['Engine air filter', 'Air-conditioning filter'] },
      { km: 30000, items: ['Brake fluid (or every 3 years)', 'Air-conditioning filter'] },
      { km: 40000, items: ['CVT fluid (HCF-2)', 'Engine air filter', 'Check valve clearance', 'Fuel filter (ethanol use)'] },
      { km: 50000, items: ['Air-conditioning filter', 'Accessory belt inspection'] },
      { km: 60000, items: ['Brake fluid', 'Engine air filter', 'Front brake pads (check wear)'] },
      { km: 70000, items: ['Air-conditioning filter', 'Shock absorber and bushing inspection', 'Throttle body cleaning'] },
      { km: 80000, items: ['CVT fluid (HCF-2)', 'Engine air filter', 'Accessory belt (preventive change)', 'Brake discs (check thickness)'] },
      { km: 90000, items: ['Brake fluid', 'Air-conditioning filter'] },
      { km: 100000, items: ['Spark plugs (iridium)', 'Coolant (1st change, then every 100k)', 'Engine air filter'] },
      { km: 120000, items: ['CVT fluid', 'Brake fluid', 'Engine air filter', 'Water pump (inspection)'] },
    ],
    watch: [
      {
        fromKm: 50000,
        toKm: 90000,
        title: 'CVT transmission: judder or whine',
        detail:
          'The most cited weak point of the HR-V 1.8. Slight jolts pulling away or a whine under acceleration usually come from old CVT fluid. Changing the fluid (HCF-2 only) every 40k km is the best prevention; if the last change was at 40k, the 80k one is a must.',
        severity: 'important',
      },
      {
        fromKm: 50000,
        toKm: 90000,
        title: 'Engine mounts',
        detail:
          'Vibration in the steering wheel and seat at idle (mostly in D, standing still) points to a worn hydraulic mount — a known issue on this model. Ask for a check at the service.',
        severity: 'attention',
      },
      {
        fromKm: 55000,
        toKm: 85000,
        title: 'Front suspension: shock absorbers and bushings',
        detail:
          'Noise over speed bumps, a "floaty" car or uneven tyre wear. Control-arm bushings and bump stops usually need replacing in this range; shock absorbers between 60 and 80k km depending on the roads.',
        severity: 'attention',
      },
      {
        fromKm: 40000,
        toKm: 70000,
        title: 'Brakes',
        detail:
          'Front pads last ~40–60k km; discs, ~80k. Squealing or a longer pedal = check. Brake fluid every 3 years, regardless of km.',
        severity: 'attention',
      },
      {
        fromKm: 45000,
        toKm: 70000,
        title: 'Tyres 215/55 R17',
        detail: 'They last ~45–60k km with rotation at every service. Below 3 mm of tread, braking in the rain gets much worse — the legal minimum is 1,6 mm.',
        severity: 'info',
      },
      {
        fromKm: 60000,
        toKm: 100000,
        title: 'Air conditioning',
        detail:
          'Compressor and condenser are sensitive on this model. If the air takes long to cool or cycles a lot, get it diagnosed early — the repair costs much more if the compressor seizes.',
        severity: 'info',
      },
      {
        fromKm: 60000,
        toKm: 90000,
        title: 'Accessory belt and tensioner',
        detail: 'Squeal on a cold start or when turning the wheel. It is cheap; a preventive change at 80k avoids getting stranded.',
        severity: 'info',
      },
      {
        fromKm: 70000,
        toKm: 110000,
        title: 'Valve clearance',
        detail: 'The R18 has no hydraulic lifters. A "sewing machine" noise when cold means it needs adjusting — cheap if done at the service.',
        severity: 'info',
      },
      {
        fromKm: 0,
        toKm: 200000,
        title: 'Battery',
        detail: 'They last 3–5 years. Yours was replaced in Nov/2026 — next check around 2030.',
        severity: 'info',
      },
    ],
    tips: [
      'Petrol vs ethanol: ethanol pays off when it costs up to ~70% of petrol (the HR-V does ~70% of the km/L on ethanol).',
      'Ask for an itemised invoice at every service and log the km here — a full service history is worth more at resale (FIPE is the ceiling; a complete history brings the price closer to it).',
      'Tyre pressure: 32 psi front and rear (unloaded). Check every 15 days, with cold tyres.',
      'Use 0W-20 oil and genuine Honda HCF-2 CVT fluid — generic fluids are the main cause of transmission problems.',
      'In Santa Catarina the IPVA is 2% of the assessed value (FIPE base) and can be paid in full or in instalments — check the SEF/SC calendar by your plate’s last digit.',
    ],
  },
};

export function catalogFor(id?: string): CatalogEntry | undefined {
  if (!id) return undefined;
  return (getLang() === 'pt' ? VEHICLE_CATALOG : VEHICLE_CATALOG_EN)[id];
}

/** Plan items due at the next scheduled revision (km). */
export function milestoneAt(entry: CatalogEntry, km: number): MaintenanceMilestone | undefined {
  return entry.milestones.find((m) => m.km === km);
}

/** Watch items relevant around a km figure (± the next service interval). */
export function watchAround(entry: CatalogEntry, km: number, aheadKm = 10000): WatchItem[] {
  const order = { important: 0, attention: 1, info: 2 } as const;
  return entry.watch
    .filter((w) => w.toKm >= km && w.fromKm <= km + aheadKm)
    .sort((a, b) => order[a.severity] - order[b.severity]);
}
