import { useTheme } from '../../hooks/useTheme';

/**
 * Chrome shared by the Anual tab's charts. The old charts hard-coded the light
 * grid colour (#f1f5f9), which turned into bright dashed lines on dark; here the
 * grid is a solid hairline one step off the card surface in either theme.
 */
export function useChartTheme() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  return {
    isDark,
    grid: isDark ? '#1e293b' : '#f1f5f9',
    axis: isDark ? '#334155' : '#e2e8f0',
    tick: isDark ? '#94a3b8' : '#64748b',
    cursor: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(100,116,139,0.06)',
    spent: isDark ? '#60a5fa' : '#2563eb',
    plannedGhost: isDark ? '#334155' : '#e2e8f0',
    salary: isDark ? '#34d399' : '#059669',
    positive: isDark ? '#34d399' : '#10b981',
    negative: isDark ? '#fb7185' : '#e11d48',
    other: isDark ? '#475569' : '#cbd5e1',
  };
}

// i18n-ignore (money axis, same in both languages)
export const kAxis = (v: number) =>
  // i18n-ignore
  Math.abs(v) >= 1000 ? `R$${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}k` : `R$${v}`;
