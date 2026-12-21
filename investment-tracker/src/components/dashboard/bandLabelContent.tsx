/** Recharts `label` renderer for a class name drawn inside its band: white text with a dark halo, readable on any fill. */
export function bandLabelContent(text: string) {
  return function BandLabel(props: { viewBox?: { x?: number; y?: number } }) {
    const { x = 0, y = 0 } = props.viewBox ?? {};
    return (
      <text
        x={x}
        y={y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={12}
        fontWeight={700}
        fill="#fff"
        stroke="rgba(15,23,42,0.55)"
        strokeWidth={3}
        paintOrder="stroke"
        style={{ pointerEvents: 'none' }}
      >
        {text}
      </text>
    );
  };
}

/** Right-edge readout for a band: "$6,212 · 26%" in the band's own colour, just past the end of the area. */
export function endLabelContent(text: string, color: string) {
  return function EndLabel(props: { viewBox?: { x?: number; y?: number } }) {
    const { x = 0, y = 0 } = props.viewBox ?? {};
    return (
      <text x={x + 8} y={y} textAnchor="start" dominantBaseline="central" fontSize={11} fontWeight={700} fill={color} style={{ pointerEvents: 'none' }}>
        {text}
      </text>
    );
  };
}
