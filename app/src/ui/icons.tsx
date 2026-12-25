import type { SVGProps } from 'react';
import type { EventKind } from '../domain/types';

/** Minimal 16-unit stroke icons (Lucide-style geometry, drawn here so there's no icon dependency). */
type P = SVGProps<SVGSVGElement>;
const base = (p: P) => ({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, ...p });

export const I = {
  Chat: (p: P) => <svg {...base(p)}><path d="M20 15a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z" /></svg>,
  Pin: (p: P) => <svg {...base(p)}><path d="M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v6" /></svg>,
  Share: (p: P) => <svg {...base(p)}><path d="M12 3v12M8 7l4-4 4 4" /><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" /></svg>,
  Megaphone: (p: P) => <svg {...base(p)}><path d="M3 10v4a1 1 0 0 0 1 1h3l6 4V5L7 9H4a1 1 0 0 0-1 1z" /><path d="M17 8.5a5 5 0 0 1 0 7" /><path d="M19.5 6a8.5 8.5 0 0 1 0 12" /></svg>,
  Gear: (p: P) => <svg {...base(p)}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>,
  Logo: (p: P) => <svg {...base(p)} strokeWidth={3.2}><circle cx="12" cy="12" r="6.2" /></svg>,
  List: (p: P) => <svg {...base(p)}><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M3 10h18M7 15h4" /></svg>,
  Calendar: (p: P) => <svg {...base(p)}><rect x="3" y="4.5" width="18" height="16" rx="3" /><path d="M3 9.5h18M8 3v3M16 3v3" /></svg>,
  Bank: (p: P) => <svg {...base(p)}><path d="M3 10l9-6 9 6" /><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" /></svg>,
  Qr: (p: P) => <svg {...base(p)}><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" /></svg>,
  Camera: (p: P) => <svg {...base(p)}><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>,
  Apple: (p: P) => <svg {...base(p)}><path d="M15.5 3.5c-.9.1-2 .7-2.6 1.5-.6.7-1 1.7-.9 2.6 1 .1 2-.5 2.6-1.3.6-.8 1-1.8.9-2.8zM12 8.3c-1 0-2.3-.9-3.6-.8C6.5 7.6 5 9.1 5 12c0 3.7 2.7 8.5 4.6 8.5 1 0 1.5-.6 2.4-.6s1.3.6 2.4.6c1.6 0 3.3-3.3 3.6-4.7-1.7-.7-2.6-2.1-2.6-3.8 0-1.5.8-2.7 2-3.4-.8-1.2-2-1.6-3-1.6-1.2 0-2.4.9-3.4.9z" /></svg>,
  Windows: (p: P) => <svg {...base(p)}><path d="M4 5.5l7-1v7H4zM13 4.2l7-1.2v8.5h-7zM4 12.5h7v7l-7-1zM13 12.5h7V21l-7-1.2z" /></svg>,
  Phone: (p: P) => <svg {...base(p)}><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>,
  Globe: (p: P) => <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z" /></svg>,
  Dumbbell: (p: P) => <svg {...base(p)}><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" /></svg>,
  Home: (p: P) => <svg {...base(p)}><path d="M4 11l8-7 8 7M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></svg>,
  Bolt: (p: P) => <svg {...base(p)}><path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" /></svg>,
  Drop: (p: P) => <svg {...base(p)}><path d="M12 3.5s6 6.4 6 10.6a6 6 0 0 1-12 0C6 9.9 12 3.5 12 3.5z" /></svg>,
  Wifi: (p: P) => <svg {...base(p)}><path d="M3.5 9.5a12 12 0 0 1 17 0M6.5 12.8a7.5 7.5 0 0 1 11 0M9.5 16a3 3 0 0 1 5 0" /><path d="M12 19.5h.01" /></svg>,
  Car: (p: P) => <svg {...base(p)}><path d="M5 16V12l2-5h10l2 5v4M3.5 16h17v3h-17z" /><path d="M7 19v1.5M17 19v1.5M7.5 13.5h.01M16.5 13.5h.01" /></svg>,
  Cloud: (p: P) => <svg {...base(p)}><path d="M7 18.5h10a4 4 0 0 0 .6-8 5.5 5.5 0 0 0-10.7 1.3A3.4 3.4 0 0 0 7 18.5z" /></svg>,
  Keyboard: (p: P) => <svg {...base(p)}><rect x="2.5" y="6" width="19" height="12" rx="2" /><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7.5 14h9" /></svg>,
  Users: (p: P) => <svg {...base(p)}><circle cx="9" cy="8" r="3.2" /><path d="M3 20a6 6 0 0 1 12 0" /><path d="M16 4.6a3.2 3.2 0 0 1 0 6.3M18 14.5a6 6 0 0 1 3 5.5" /></svg>,
  User: (p: P) => <svg {...base(p)}><circle cx="12" cy="8" r="3.6" /><path d="M5 20a7 7 0 0 1 14 0" /></svg>,
  Flag: (p: P) => <svg {...base(p)}><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>,
  Split: (p: P) => <svg {...base(p)}><path d="M12 21v-7M12 14 6 8M12 14l6-6M6 3v5h5M18 3v5h-5" /></svg>,
  Receipt: (p: P) => <svg {...base(p)}><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6M9 16h3" /></svg>,
  Mail: (p: P) => <svg {...base(p)}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></svg>,
  Wand: (p: P) => <svg {...base(p)}><path d="m4 20 11-11M14 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM19 11l.6 1.4L21 13l-1.4.6L19 15l-.6-1.4L17 13l1.4-.6z" /></svg>,
  Send: (p: P) => <svg {...base(p)}><path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" /></svg>,
  Tag: (p: P) => <svg {...base(p)}><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" /><circle cx="7.5" cy="7.5" r="1.3" /></svg>,
  Trend: (p: P) => <svg {...base(p)}><path d="m3 17 6-6 4 4 8-8M15 7h6v6" /></svg>,
  LogOut: (p: P) => <svg {...base(p)}><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11" /></svg>,
  Info: (p: P) => <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>,
  Help: (p: P) => <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.3M12 17h.01" /></svg>,
  Shield: (p: P) => <svg {...base(p)}><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z" /><path d="M9 12l2 2 4-4" /></svg>,
  Plus: (p: P) => <svg {...base(p)} strokeWidth={2.2}><path d="M12 5v14M5 12h14" /></svg>,
  Search: (p: P) => <svg {...base(p)}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>,
  X: (p: P) => <svg {...base(p)}><path d="M6 6l12 12M18 6L6 18" /></svg>,
  Left: (p: P) => <svg {...base(p)}><path d="M15 6l-6 6 6 6" /></svg>,
  Right: (p: P) => <svg {...base(p)}><path d="M9 6l6 6-6 6" /></svg>,
  More: (p: P) => <svg {...base(p)}><circle cx="5" cy="12" r="1.2" fill="currentColor" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /><circle cx="19" cy="12" r="1.2" fill="currentColor" /></svg>,
  Download: (p: P) => <svg {...base(p)}><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>,
  Upload: (p: P) => <svg {...base(p)}><path d="M12 15V4M7 9l5-5 5 5M5 20h14" /></svg>,
  Bell: (p: P) => <svg {...base(p)}><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></svg>,
  Sliders: (p: P) => <svg {...base(p)}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>,
  Check: (p: P) => <svg {...base(p)} strokeWidth={2.2}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>,
  Ban: (p: P) => <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></svg>,
  Trash: (p: P) => <svg {...base(p)}><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13" /></svg>,
  Edit: (p: P) => <svg {...base(p)}><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></svg>,
  Copy: (p: P) => <svg {...base(p)}><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></svg>,
  Sparkline: (p: P) => <svg {...base(p)}><path d="M3 17l5-5 4 3 8-8" /></svg>,
  External: (p: P) => <svg {...base(p)}><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>,
  Clock: (p: P) => <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
  Hourglass: (p: P) => <svg {...base(p)}><path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9" /></svg>,
  Alert: (p: P) => <svg {...base(p)}><path d="M12 3.5L2.5 20h19z" /><path d="M12 10v4.5M12 17.5h.01" /></svg>,
  Card: (p: P) => <svg {...base(p)}><rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="M2.5 10h19M6.5 15h3" /></svg>,
  Chart: (p: P) => <svg {...base(p)}><path d="M4 20V11M10 20V5M16 20v-6M21 20H3" /></svg>,
  Piggy: (p: P) => <svg {...base(p)}><path d="M5 11a7 6 0 0 1 12.5-2.5H20v4l-1.8.8a7 7 0 0 1-2.2 3.2V20h-3v-2h-3v2H7v-3.5A6 6 0 0 1 5 11z" /><path d="M15.5 10.5h.01M3 9.5c0 1 .8 1.5 2 1.5" /></svg>,
  Repeat: (p: P) => <svg {...base(p)}><path d="M17 2l3 3-3 3M20 5H8a4 4 0 0 0-4 4v1M7 22l-3-3 3-3M4 19h12a4 4 0 0 0 4-4v-1" /></svg>,
  Sun: (p: P) => <svg {...base(p)}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" /></svg>,
  Moon: (p: P) => <svg {...base(p)}><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>,
  Monitor: (p: P) => <svg {...base(p)}><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>,
  Undo: (p: P) => <svg {...base(p)}><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>,
  Sparkle: (p: P) => <svg {...base(p)}><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z" /></svg>,
  Calc: (p: P) => <svg {...base(p)}><rect x="5" y="3" width="14" height="18" rx="2.5" /><path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01" /></svg>,
  Lock: (p: P) => <svg {...base(p)}><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>,
  Inbox: (p: P) => <svg {...base(p)}><path d="M3 13l3-8h12l3 8v6H3z" /><path d="M3 13h5l1.5 2.5h5L16 13h5" /></svg>,
};

/**
 * Legend markers. Each event kind has its own *shape* as well as colour, so the
 * calendar reads correctly for colour-blind users and in print.
 *   trial ends ◆   last day to cancel ▲   payment due ●   done ✓
 */
export function Marker({ kind, title }: { kind: EventKind; title?: string }) {
  const shape = {
    'trial-end': <path d="M12 3l9 9-9 9-9-9z" fill="currentColor" />,
    'cancel-by': <path d="M12 3.5L22 20.5H2z" fill="currentColor" />,
    payment: <circle cx="12" cy="12" r="8" fill="currentColor" />,
    done: <><circle cx="12" cy="12" r="9.5" fill="currentColor" /><path d="M7.5 12.5l3 3 6-6.5" stroke="var(--surface)" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>,
  }[kind];
  return (
    <span className={`mk ${kind}`} title={title} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <svg viewBox="0 0 24 24">{shape}</svg>
    </span>
  );
}

export const KIND_LABEL: Record<EventKind, string> = {
  'trial-end': 'Trial ends',
  'cancel-by': 'Last day to cancel a trial',
  payment: 'Payment due',
  done: 'Done',
};

export function Legend() {
  return (
    <div className="legend" aria-label="Calendar legend">
      {(Object.keys(KIND_LABEL) as EventKind[]).map(k => (
        <span key={k}><Marker kind={k} />{KIND_LABEL[k]}</span>
      ))}
    </div>
  );
}
