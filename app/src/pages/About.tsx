import { useEffect, useState } from 'react';
import { useStore } from '../state/store';
import { useUi } from '../state/ui';
import { I } from '../ui/icons';

/** The owner's own words from the site settings (edited in the site settings, shared with the classic site). */
interface Story { mission: string; problem: string }
const FALLBACK: Story = {
  mission: 'We’re two kids building a simple way to cancel what you don’t need, so there’s one less thing to worry about.',
  problem: 'Almost everyone starts a free trial or subscription to get something done, and many end up paying for a plan they forgot about. Vibling keeps track for you and warns you before you’re charged.',
};
const textOf = (html: unknown): string => {
  if (typeof html !== 'string') return '';
  const d = new DOMParser().parseFromString(html, 'text/html');
  d.querySelectorAll('h1,h2,h3').forEach(h => h.remove());
  return (d.body.textContent || '').replace(/\s+/g, ' ').trim();
};

function useStory(): Story {
  const [story, setStory] = useState(FALLBACK);
  useEffect(() => {
    let live = true;
    fetch('site.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).then(j => {
      const r = j?.info?.regions ?? {};
      if (live) setStory({ mission: textOf(r.c1) || FALLBACK.mission, problem: textOf(r.c2) || FALLBACK.problem });
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  return story;
}

export function AboutPage() {
  const { data } = useStore();
  const { open } = useUi();
  const story = useStory();
  return (
    <div className="about">
      <div>
        <h1>About Vibling</h1>
        <p className="lede">Vibling keeps your free trials, subscriptions and bills in one list. It works out the last day to cancel, warns you before you’re charged, and puts every payment on your calendar.</p>
      </div>
      <section className="card"><div className="card-body">
        <h2>Why we made it</h2>
        <p>{story.mission}</p>
        <p>{story.problem}</p>
      </div></section>
      <section className="card"><div className="card-body">
        <h2>What it does</h2>
        <ul>
          <li><b>Free trials:</b> add one when you sign up and Vibling tells you the last day to cancel.</li>
          <li><b>Subscriptions and bills:</b> see what’s due this week and what you spend each month.</li>
          <li><b>Calendar:</b> every deadline and payment on one calendar, and linked to Apple Calendar, Google Calendar or Outlook if you like.</li>
          <li><b>Cash flow:</b> money in, money out, loans and savings goals, explained in plain words.</li>
          <li><b>Forum:</b> ask a question or suggest something, and we’ll answer there.</li>
        </ul>
        <p className="muted">Your list stays on your device. There’s no account to make.</p>
      </div></section>
      <section className="card"><div className="card-body">
        <h2>How to use it</h2>
        <ol>
          <li>Add a trial, subscription or bill when you sign up for it.</li>
          <li>Check My payments now and then, or link your calendar so reminders come to you.</li>
          <li>When you cancel something, tap “I cancelled this” and the saving is counted.</li>
        </ol>
        <div className="acts">
          <button type="button" className="btn btn-primary" onClick={() => open({ kind: 'item', id: null, type: 'trial' })}><I.Plus />Add a free trial</button>
          <a className="btn" href="#/payments">{data.items.length ? 'Go to my payments' : 'Open My payments'}</a>
          <a className="btn" href="#/get">Get the app</a>
        </div>
      </div></section>
    </div>
  );
}
