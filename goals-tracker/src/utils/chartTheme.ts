// Recharts renders to SVG with inline styles, so Tailwind dark: classes don't
// reach it — components branch on `theme` and pick a hardcoded hex pair
// instead, matching the pattern used across the rest of the suite's charts.
export function chartColors(isDark: boolean) {
  return {
    grid: isDark ? '#334155' : '#e2e8f0',
    tick: isDark ? '#94a3b8' : '#64748b',
    tooltipBg: isDark ? '#0f172a' : '#ffffff',
    tooltipBorder: isDark ? '#334155' : '#e2e8f0',
    tooltipText: isDark ? '#f1f5f9' : '#1e293b',
  };
}

export function tooltipStyle(isDark: boolean) {
  const c = chartColors(isDark);
  return { borderRadius: '10px', border: `1px solid ${c.tooltipBorder}`, fontSize: 12, background: c.tooltipBg, color: c.tooltipText };
}
