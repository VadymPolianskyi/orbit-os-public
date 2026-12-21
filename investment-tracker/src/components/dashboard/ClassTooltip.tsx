import { ChartTooltip } from '../shared/ChartTooltip';

/** Tooltip for the per-class stacked/line charts: swatch per class, top of chart first (or by value). */
export function ClassTooltip({
  active,
  payload,
  label,
  format,
  byValue = false,
  note,
}: {
  active?: boolean;
  payload?: { name?: string | number; value?: number | string; color?: string }[];
  label?: string | number;
  format: (value: number) => string;
  byValue?: boolean;
  note?: string;
}) {
  return <ChartTooltip active={active} payload={payload} label={label} format={(v) => format(v)} order={byValue ? 'value' : 'stack'} note={note} />;
}
