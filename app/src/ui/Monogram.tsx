import { memo } from 'react';
import { monogramFor, type Glyph } from '../domain/monogram';
import { I } from './icons';

const GLYPH: Record<Glyph, (p: { width: number; height: number }) => React.ReactNode> = {
  gym: p => <I.Dumbbell {...p} />, home: p => <I.Home {...p} />, phone: p => <I.Phone {...p} />, bolt: p => <I.Bolt {...p} />,
  drop: p => <I.Drop {...p} />, wifi: p => <I.Wifi {...p} />, shield: p => <I.Shield {...p} />, car: p => <I.Car {...p} />,
  card: p => <I.Card {...p} />, cloud: p => <I.Cloud {...p} />,
};

/** The coloured badge for a payment's name. Decorative: the name is always written next to it. */
export const Monogram = memo(function Monogram({ name, size = 36, muted = false, className = '' }: { name: string; size?: number; muted?: boolean; className?: string }) {
  const m = monogramFor(name);
  const icon = Math.round(size * 0.5);
  return (
    <span className={`mono${muted ? ' muted' : ''}${className ? ` ${className}` : ''}`} aria-hidden="true"
      style={{ width: size, height: size, background: m.bg, color: m.fg, fontSize: Math.round(size * (m.text.length > 1 ? 0.36 : 0.44)) }}>
      {m.glyph ? GLYPH[m.glyph]({ width: icon, height: icon }) : m.text}
    </span>
  );
});
