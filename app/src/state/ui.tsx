import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { startOfMonth } from '../domain/dates';
import type { DrillDown, FilterTab, ItemType, PlainDate } from '../domain/types';
import { useStore } from './store';
import type { Service } from '../domain/services';

/**
 * View state shared across components but not saved: the selected calendar day,
 * the day being hovered (so the feed and the calendar light each other up), the
 * visible month, list filters, and which drawer/dialog is open.
 * The mini calendar, full calendar, Coming Up feed and list all read the same
 * values, which is what keeps them in sync.
 */
export type Overlay =
  | { kind: 'none' }
  | { kind: 'item'; id: string | null; type?: ItemType; prefill?: Service; mode?: 'loan' }
  | { kind: 'customize' }
  | { kind: 'export'; ids?: string[] }
  | { kind: 'breakdown'; which: 'monthly' | 'saved' }
  | { kind: 'advisor'; tab?: 'ask' | 'scripts'; item?: string }
  | { kind: 'review' }
  | { kind: 'rules' }
  | { kind: 'onboarding'; step?: 0 | 1 | 2 };

interface Ui {
  selected: PlainDate | null; setSelected: (d: PlainDate | null) => void;
  hover: PlainDate | null; setHover: (d: PlainDate | null) => void;
  hoverItem: string | null; setHoverItem: (id: string | null) => void;
  month: PlainDate; setMonth: (d: PlainDate) => void;
  tab: FilterTab; setTab: (t: FilterTab) => void;
  drill: DrillDown; setDrill: (d: DrillDown) => void;
  query: string; setQuery: (q: string) => void;
  overlay: Overlay; open: (o: Overlay) => void; close: () => void;
}

const Ctx = createContext<Ui | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const { data, today } = useStore();
  const [selected, setSelected] = useState<PlainDate | null>(null);
  const [hover, setHover] = useState<PlainDate | null>(null);
  const [hoverItem, setHoverItem] = useState<string | null>(null);
  const [month, setMonth] = useState<PlainDate>(() => startOfMonth(today));
  const [tab, setTab] = useState<FilterTab>(data.prefs.defaultFilter);
  const [drill, setDrill] = useState<DrillDown>('none');
  const [query, setQuery] = useState('');
  const [overlay, setOverlay] = useState<Overlay>({ kind: 'none' });
  const value = useMemo<Ui>(() => ({
    selected, setSelected, hover, setHover, hoverItem, setHoverItem, month, setMonth: d => setMonth(startOfMonth(d)),
    tab, setTab, drill, setDrill, query, setQuery,
    overlay, open: setOverlay, close: () => setOverlay({ kind: 'none' }),
  }), [selected, hover, hoverItem, month, tab, drill, query, overlay]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useUi(): Ui {
  const u = useContext(Ctx);
  if (!u) throw new Error('useUi outside UiProvider');
  return u;
}
