import { describe, expect, it } from 'vitest';
import { answer, makeScript, nextPayday, suggestions, type Block } from './advisor';
import { safeToSave, withWorthPoint } from './cashflow';
import { applyRule, budgetRows, reviewQueue, spendByCategory } from './rules';
import type { PlainDate } from './types';
import { normalizeData } from './validate';

const today = '2026-12-22' as PlainDate;
const data = normalizeData({
  items: [
    { id: 'n', type: 'subscription', title: 'Netflix', category: 'Streaming', amount: 1799, currency: 'USD', cadence: { unit: 'month', every: 1 }, startDate: '2025-01-01', dueDate: '2027-01-01' },
    { id: 'h', type: 'subscription', title: 'Hulu', category: 'Streaming', amount: 999, currency: 'USD', cadence: { unit: 'month', every: 1 }, startDate: '2026-01-01', dueDate: '2026-12-28', flagged: true },
    { id: 's', type: 'trial', title: 'Spotify', category: 'Music', amount: 1199, currency: 'USD', cadence: { unit: 'month', every: 1 }, startDate: '2026-12-01', dueDate: '2026-12-26', trialEndsAt: '2026-12-26' },
    { id: 'i', type: 'bill', title: 'Comcast Internet', category: 'Utilities', amount: 8000, currency: 'USD', cadence: { unit: 'month', every: 1 }, startDate: '2024-06-01', dueDate: '2026-12-24', autoRenew: true,
      splits: [{ category: 'Utilities', amount: 6000 }, { category: 'Work', amount: 2000 }], taxDeductible: true },
  ],
  money: { income: 4000, assets: [{ id: 'c', name: 'Checking', kind: 'cash', value: 3000 }] },
  profile: { firstName: 'Nandu', lastName: 'V', email: 'n@example.com', goal: 'bills', pay: 'biweek', nextPayday: '2026-12-04', leak: 'telecom', household: 'solo' },
  categories: [{ id: 'x', name: 'Streaming', cap: 2000 }],
  rules: [{ id: 'r', contains: 'netflix', category: 'Entertainment', tag: 'Recurring' }],
}, today);
const text = (bs: Block[]) => JSON.stringify(bs);

describe('advisor', () => {
  it('rolls paydays forward on the schedule', () => {
    expect(nextPayday(data.profile, today)).toBe('2027-01-01'); // Dec 4 + 14 + 14 = Jan 1
    expect(nextPayday({ ...data.profile!, pay: 'irregular' }, today)).toBeNull();
  });
  it('totals savings from running trials and flagged items', () => {
    const r = text(answer('How much can I save if I cut unused trials?', { data, today }).blocks);
    expect(r).toContain('Spotify'); expect(r).toContain('Hulu');
    expect(r).toContain('$21.98/mo'); // 11.99 + 9.99
  });
  it('lists what is due before the next paycheck', () => {
    const r = text(answer('What’s coming up before my next paycheck?', { data, today }).blocks);
    expect(r).toContain('Comcast Internet'); expect(r).toContain('Hulu'); expect(r).toContain('Spotify');
    expect(r).not.toContain('Netflix'); // due Jan 1, on payday
  });
  it('answers spend-on questions and budgets', () => {
    expect(text(answer('How much do I spend on streaming?', { data, today }).blocks)).toContain('$27.98/mo');
    expect(text(answer('Am I over budget anywhere?', { data, today }).blocks)).toContain('Streaming');
  });
  it('drafts a negotiation script for the internet provider with the user’s details', () => {
    const r = answer('Draft a bill-negotiation script for my internet provider', { data, today }).blocks.find(b => 'script' in b);
    expect(r && 'script' in r && r.script.kind).toBe('lower');
    const s = (r as { script: { body: string } }).script.body;
    expect(s).toContain('Comcast Internet'); expect(s).toContain('$80.00'); expect(s).toContain('n@example.com'); expect(s).toContain('Nandu V');
  });
  it('makes cancel and refund scripts for each channel', () => {
    const sp = data.items.find(i => i.id === 's')!;
    expect(makeScript('cancel', 'email', sp, { data, today }).body).toMatch(/before the trial converts/);
    expect(makeScript('refund', 'phone', sp, { data, today }).body).toMatch(/full refund/);
    expect(makeScript('cancel', 'chat', undefined, { data, today }).body).toContain('[Service]');
  });
  it('orders suggestions by the onboarding answers', () => {
    expect(suggestions({ data, today })[0]).toMatch(/negotiation/);
  });
});

describe('rules, budgets and review', () => {
  it('applies the first matching rule', () => {
    const n = applyRule(data.items[0]!, data.rules);
    expect(n.category).toBe('Entertainment'); expect(n.tags).toEqual(['Recurring']);
    expect(applyRule(data.items[0]!, data.rules, true).category).toBe('Streaming');
  });
  it('counts split items toward each category', () => {
    const m = spendByCategory(data.items, 'USD');
    expect(m.get('Work')).toBe(2000); expect(m.get('Utilities')).toBe(6000);
    const b = budgetRows(data.categories, data.items, 'USD').find(r => r.name === 'Streaming')!;
    expect(b.spent).toBe(2798); expect(b.over).toBe(true);
  });
  it('queues unreviewed items soonest first and drops reviewed ones', () => {
    expect(reviewQueue(data.items, today).map(i => i.id)).toEqual(['i', 's', 'h', 'n']);
    const done = data.items.map(i => (i.id === 'i' ? { ...i, reviewedFor: '2026-12-24' as PlainDate } : i));
    expect(reviewQueue(done, today).map(i => i.id)).not.toContain('i');
  });
  it('keeps the split only when it adds up', () => {
    const d = normalizeData({ items: [{ ...data.items[3], splits: [{ category: 'A', amount: 1 }, { category: 'B', amount: 2 }] }] }, today);
    expect(d.items[0]!.splits).toBeUndefined();
  });
});

describe('safe to save and net worth', () => {
  it('keeps a buffer and a cushion', () => {
    const s = safeToSave({ left: 1000, committed: 2000, cash: 5000, dueBeforePay: 300, cushion: 1 });
    expect(s.monthly).toBe(800); // 1000 − 200 buffer
    expect(s.now).toBe(2700); // 5000 − 300 − 2000
    expect(safeToSave({ left: 10, committed: 100, cash: 0, dueBeforePay: 0, cushion: 1 }).monthly).toBe(0);
  });
  it('records one point per month', () => {
    const m1 = withWorthPoint(data.money, today);
    expect(m1.worth).toEqual([{ m: '2026-12', a: 3000, d: 0 }]);
    const m2 = withWorthPoint({ ...m1, assets: [{ ...m1.assets[0]!, value: 3500 }] }, today);
    expect(m2.worth).toHaveLength(1); expect(m2.worth[0]!.a).toBe(3500);
    expect(withWorthPoint(m2, '2027-01-03' as PlainDate).worth).toHaveLength(2);
  });
});
