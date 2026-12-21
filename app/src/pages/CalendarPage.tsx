import { useState } from 'react';
import { addDays, endOfMonth, formatMonth, startOfMonth } from '../domain/dates';
import type { CalendarView } from '../domain/types';
import { useStore } from '../state/store';
import { useUi } from '../state/ui';
import { Feed, FullMonth } from '../ui/Calendar';
import { Seg, useFmt } from '../ui/common';
import { I, Legend } from '../ui/icons';

export function CalendarPage() {
  const { data, today } = useStore();
  const { month, selected, setSelected, open } = useUi();
  const fmt = useFmt();
  const [view, setView] = useState<CalendarView>(data.prefs.defaultCalendarView);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Calendar</h1>
          <p className="sub">Every cancel-by deadline, trial end and payment in one place.</p>
        </div>
        <div className="page-actions">
          <Seg label="View" value={view} onChange={setView} options={[{ v: 'month', l: <><I.Calendar width={15} height={15} />Month</> }, { v: 'agenda', l: <><I.List width={15} height={15} />Agenda</> }]} />
          <button type="button" className="btn" onClick={() => open({ kind: 'export' })}><I.Download /><span className="lbl-long">Add all to my calendar</span></button>
          <button type="button" className="btn btn-primary" onClick={() => open({ kind: 'item', id: null })}><I.Plus />Add</button>
        </div>
      </div>
      <div style={{ marginBottom: 14 }}><Legend /></div>
      {view === 'month' ? (
        <div className="cal-layout">
          <FullMonth />
          <aside className="aside">
            {selected
              ? <Feed key={selected} from={selected} to={selected} includeDone title={fmt.date(selected, { weekday: true, year: true })} emptyText="Nothing on this day"
                  action={<button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(null)}>Close</button>} />
              : <Feed from={startOfMonth(month)} to={endOfMonth(month)} includeDone title={`All of ${formatMonth(month)}`} emptyText="Nothing this month" />}
          </aside>
        </div>
      ) : (
        <div className="agenda">
          <Feed from={today} to={addDays(today, 90)} title="Next 90 days" emptyText="Nothing coming up in the next 90 days" />
        </div>
      )}
    </>
  );
}
