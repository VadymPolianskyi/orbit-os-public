import type { InstrumentSectorBreakdown } from '../../selectors/portfolioSelectors';
import { INSTRUMENT_COLORS, INSTRUMENT_LABELS, type InstrumentType } from '../../utils/assetCategories';
import { NestedDonut } from './NestedDonut';

// "FIIs (real estate funds)" is a table-section title; a ring needs the short form.
const SHORT_LABEL: Partial<Record<InstrumentType, string>> = { FII: 'FIIs', Cash: 'Cash' };

/** Two-ring donut for stocks: instrument type inside, its sectors outside. */
export function InstrumentSectorChart({ data }: { data: InstrumentSectorBreakdown }) {
  return (
    <NestedDonut
      parents={data.instruments.map((i) => ({
        key: i.instrument,
        label: INSTRUMENT_LABELS[i.instrument],
        short: SHORT_LABEL[i.instrument],
        color: INSTRUMENT_COLORS[i.instrument],
        value: i.value,
      }))}
      children={data.sectors.map((s) => ({ parent: s.instrument, name: s.sector, value: s.value }))}
    />
  );
}
