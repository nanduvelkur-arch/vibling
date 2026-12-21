import { useStore } from '../state/store';
import { useUi } from '../state/ui';
import { I } from '../ui/icons';

const FEATURES = [
  { icon: <I.Hourglass />, tone: 'trial', title: 'Catch every free trial', text: 'Add a trial in seconds. Vibling works out the last day to cancel and warns you before it turns into a paid plan.' },
  { icon: <I.Calendar />, tone: 'payment', title: 'One calendar for every charge', text: 'Trial deadlines, subscriptions and bills on one monthly calendar, and in your own calendar app with reminders.' },
  { icon: <I.Piggy />, tone: 'done', title: 'See what you save', text: 'Mark something cancelled and its monthly cost is added to your savings, with the math shown.' },
  { icon: <I.Lock />, tone: 'warn', title: 'Private by design', text: 'No account and no server. Your list stays in this browser, and you can export or delete it any time.' },
];

export function AboutPage() {
  const { data } = useStore();
  const { open } = useUi();
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <section className="hero">
        <span className="eyebrow"><I.Sparkle width={14} height={14} />Trials, subscriptions and bills</span>
        <h1>Never pay for something you meant to cancel.</h1>
        <p>Vibling keeps every free trial, subscription and bill in one place, tells you the last day to cancel, and puts every charge on your calendar.</p>
        <div className="acts">
          <button type="button" className="btn btn-primary" onClick={() => open({ kind: 'item', id: null, type: 'trial' })}><I.Plus />Add a free trial</button>
          <a className="btn" href="#/payments">{data.items.length ? 'Go to my payments' : 'See the dashboard'}</a>
        </div>
      </section>
      <div className="features">
        {FEATURES.map(f => (
          <div className="card feature" key={f.title}>
            <span className="kpi-ico" style={{ background: `var(--${f.tone}-soft)`, color: `var(--${f.tone})` }}>{f.icon}</span>
            <h3>{f.title}</h3>
            <p>{f.text}</p>
          </div>
        ))}
      </div>
      <section className="card"><div className="card-body" style={{ display: 'grid', gap: 14 }}>
        <h2>How it works</h2>
        <ol className="steps">
          <li><div><b>Add it when you sign up.</b> <span className="muted">Name, price, and when the trial ends or the next charge is due.</span></div></li>
          <li><div><b>Get warned in time.</b> <span className="muted">Vibling flags trials as they get close and can add reminders to your calendar for the morning before and the morning of.</span></div></li>
          <li><div><b>Cancel or keep it.</b> <span className="muted">Tap “I cancelled it” and the saving is counted, or keep it and it becomes a subscription.</span></div></li>
        </ol>
      </div></section>
    </div>
  );
}
