import type { BadgeShape } from '../types';
import { contrastInk } from '../lib/color';

export function LineBadge({
  shape,
  code,
  color,
  size = 18,
}: {
  shape: BadgeShape;
  code: string;
  color: string;
  size?: number;
}) {
  const short = code || '—';
  const fontSize = short.length > 3 ? Math.max(7, size * 0.36) : Math.max(8, size * 0.5);
  const base: React.CSSProperties = {
    background: color,
    color: contrastInk(color),
    fontSize,
    fontWeight: 700,
    letterSpacing: '-0.01em',
    lineHeight: 1,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: size,
    flexShrink: 0,
  };
  if (shape === 'diamond') {
    return (
      <span
        style={{
          width: size,
          height: size,
          background: color,
          transform: 'rotate(45deg)',
          borderRadius: 3,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <span
          style={{
            transform: 'rotate(-45deg)',
            color: contrastInk(color),
            fontSize,
            fontWeight: 700,
            lineHeight: 1,
          }}
        >
          {short}
        </span>
      </span>
    );
  }
  if (shape === 'capsule') {
    return <span style={{ ...base, borderRadius: size / 2, padding: `0 ${size * 0.32}px`, minWidth: size }}>{short}</span>;
  }
  if (shape === 'rounded-square') {
    return (
      <span style={{ ...base, borderRadius: size * 0.26, padding: `0 ${size * 0.2}px`, minWidth: size }}>
        {short}
      </span>
    );
  }
  return <span style={{ ...base, borderRadius: '50%', width: size }}>{short}</span>;
}
