import type { MonthlyByClassPoint } from '../../selectors/portfolioSelectors';
import { MonthlyBreakdown } from './MonthlyBreakdown';

export function DividendsChart({ data, full = false }: { data: MonthlyByClassPoint[]; full?: boolean }) {
  return <MonthlyBreakdown data={data} kind="income" full={full} />;
}
