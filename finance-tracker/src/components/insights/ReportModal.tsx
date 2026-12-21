import { useState } from 'react';
import { FileDown } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { useFinancialStore } from '../../store/financialStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useResolvedSavings } from '../../hooks/useResolvedSavings';
import { useSavingsStore } from '../../store/savingsStore';
import { monthName } from '../../utils/formatters';
import { monthsInYear, yearRange, getCurrentYearMonth } from '../../utils/dateUtils';
import { generateReportCSV, downloadCSV, type ReportMonth } from '../../utils/reportExport';
import { useCaixinhaFlow } from '../../hooks/useCaixinhaFlow';
import { t } from '../../i18n';

interface Props {
  year: number;
  onClose: () => void;
}

export function ReportModal({ year: initialYear, onClose }: Props) {
  const { entries, monthConfigs } = useFinancialStore();
  const { categories, subcategories } = useCategoryStore();
  const { goals } = useSavingsStore();
  const monthlySavings = useResolvedSavings();
  const { year: cy, month: cm } = getCurrentYearMonth();
  const caixinhaFlow = useCaixinhaFlow();

  const [year, setYear] = useState(initialYear);
  const [selectedMonths, setSelectedMonths] = useState<number[]>(year === cy ? [cm] : [1]);

  const years = yearRange(2024);
  const allSelected = selectedMonths.length === 12;

  function toggleMonth(m: number) {
    setSelectedMonths((prev) =>
      prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m].sort((a, b) => a - b)
    );
  }

  function handleDownload() {
    if (selectedMonths.length === 0) return;
    const months: ReportMonth[] = selectedMonths.map((month) => ({ year, month }));
    const csv = generateReportCSV({
      months,
      entries,
      monthConfigs,
      monthlySavings,
      categories,
      subcategories,
      goals,
      caixinhaNet: (y, m) => caixinhaFlow(y, m).net,
    });
    const suffix =
      months.length === 12
        ? `${year}`
        : months.length === 1
          ? `${year}-${String(months[0].month).padStart(2, '0')}`
          : `${year}-${String(months[0].month).padStart(2, '0')}_a_${String(months[months.length - 1].month).padStart(2, '0')}`;
    downloadCSV(`relatorio-financeiro-${suffix}.csv`, csv);
    onClose();
  }

  return (
    <Modal title={t('insights.rep.title')} onClose={onClose} size="sm">
      <div className="space-y-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('insights.rep.hint')}
        </p>

        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">{t('flow.year')}</label>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 dark:text-slate-100 rounded-xl px-3 py-2 text-sm focus:outline-none"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">{t('insights.rep.months')}</label>
            <button
              onClick={() => setSelectedMonths(allSelected ? [] : monthsInYear())}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              {allSelected ? t('insights.rep.clear') : t('insights.rep.wholeYear')}
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {monthsInYear().map((m) => {
              const isSelected = selectedMonths.includes(m);
              return (
                <button
                  key={m}
                  onClick={() => toggleMonth(m)}
                  className={`text-xs px-2 py-1.5 rounded-lg border font-medium transition-colors ${
                    isSelected
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400 hover:dark:border-slate-600'
                  }`}
                >
                  {monthName(m)}
                </button>
              );
            })}
          </div>
        </div>

        <button
          onClick={handleDownload}
          disabled={selectedMonths.length === 0}
          className="w-full flex items-center justify-center gap-2 bg-blue-600 text-white px-4 py-2.5 rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <FileDown size={16} />
          {t('insights.rep.download', { count: selectedMonths.length })}
        </button>
      </div>
    </Modal>
  );
}
