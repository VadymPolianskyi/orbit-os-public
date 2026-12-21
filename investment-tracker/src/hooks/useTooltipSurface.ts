import type { CSSProperties } from 'react';
import { useTheme } from './useTheme';

/** The translucent surface every chart popup shares: the chart stays visible behind it, the text stays readable. */
export function useTooltipSurface(): { style: CSSProperties; className: string } {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  return {
    className: 'rounded-xl px-3 py-2 text-[11px] shadow-lg',
    style: {
      background: isDark ? 'rgba(15,23,42,0.66)' : 'rgba(255,255,255,0.72)',
      border: `1px solid ${isDark ? 'rgba(148,163,184,0.25)' : 'rgba(148,163,184,0.4)'}`,
      backdropFilter: 'blur(3px)',
      color: isDark ? '#f1f5f9' : '#1e293b',
      pointerEvents: 'none',
    },
  };
}
