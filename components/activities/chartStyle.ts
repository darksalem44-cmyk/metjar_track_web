/** مظهر موحّد لمخططات النشاط (recharts لا يقرأ أصناف Tailwind). */
export const CHART_MARGIN = { top: 8, right: 8, left: -18, bottom: 0 } as const;
export const AXIS_TICK = { fontSize: 10, fill: 'var(--text-muted)' } as const;
export const AXIS_LINE = { stroke: 'var(--border)' } as const;
export const TOOLTIP_CURSOR = { fill: 'var(--surface-variant)', opacity: 0.5 } as const;
export const TOOLTIP_STYLE = {
  borderRadius: 12,
  border: '1px solid var(--border)',
  background: 'var(--surface)',
  boxShadow: 'var(--shadow-lg)',
  padding: '8px 10px',
  fontSize: 12,
  direction: 'rtl',
} as const;
