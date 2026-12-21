import type { MonthlyByClassPoint } from '../../selectors/portfolioSelectors';
import { MonthlyBreakdown } from './MonthlyBreakdown';

export function MonthlyInvestedChart({ data, full = false }: { data: MonthlyByClassPoint[]; full?: boolean }) {
  return <MonthlyBreakdown data={data} kind="flows" full={full} />;
}
