/**
 * Categories with monthly caps, auto-rules, the review queue, and household filtering.
 * Plain functions over plain data, so they're easy to test and reuse in the Advisor.
 */
import { monthlyEquivalent } from './recurrence';
import { keyDateOf } from './selectors';
import type { Category, PaymentItem, PlainDate, Rule } from './types';

/** The first rule whose text appears in the name (case-insensitive). */
export function ruleFor(title: string, rules: Rule[]): Rule | undefined {
  const t = title.toLowerCase();
  return rules.find(r => r.contains && t.includes(r.contains.toLowerCase()));
}

/** Apply the first matching rule. With `onlyEmpty`, an existing category is kept (used when adding). */
export function applyRule(item: PaymentItem, rules: Rule[], onlyEmpty = false): PaymentItem {
  const r = ruleFor(item.title, rules);
  if (!r) return item;
  const out = { ...item };
  if (r.category && !(onlyEmpty && item.category)) out.category = r.category;
  if (r.tag && !(item.tags ?? []).some(t => t.toLowerCase() === r.tag.toLowerCase())) out.tags = [...(item.tags ?? []), r.tag].slice(0, 6);
  if (r.shared) out.shared = true;
  return out;
}

/** How many items a rule would touch right now. */
export const ruleMatches = (rule: Rule, items: PaymentItem[]) => items.filter(i => i.title.toLowerCase().includes(rule.contains.toLowerCase())).length;

/**
 * Monthly spend per category for active, recurring items in `currency` (cents). A split item counts toward each of
 * its categories in proportion; items with no category count as "Uncategorized". Trials count from when they'd convert.
 */
export function spendByCategory(items: PaymentItem[], currency: string): Map<string, number> {
  const out = new Map<string, number>();
  const add = (k: string, v: number) => out.set(k, (out.get(k) ?? 0) + v);
  for (const i of items) {
    if (i.status !== 'active' || i.currency !== currency || i.cadence.unit === 'once' || i.amount <= 0) continue;
    const mo = monthlyEquivalent(i.amount, i.cadence);
    if (i.splits?.length) for (const s of i.splits) add(s.category, Math.round(mo * s.amount / i.amount));
    else add(i.category || 'Uncategorized', mo);
  }
  return out;
}

export interface BudgetRow { name: string; spent: number; cap: number; pct: number; over: boolean }
/** Each category with a cap, plus any category that has spending, sorted by how close to the cap. */
export function budgetRows(categories: Category[], items: PaymentItem[], currency: string): BudgetRow[] {
  const spend = spendByCategory(items, currency);
  const rows = new Map<string, BudgetRow>();
  for (const c of categories) {
    const spent = spend.get(c.name) ?? [...spend].find(([k]) => k.toLowerCase() === c.name.toLowerCase())?.[1] ?? 0;
    rows.set(c.name.toLowerCase(), { name: c.name, spent, cap: c.cap, pct: c.cap ? spent / c.cap : 0, over: c.cap > 0 && spent > c.cap });
  }
  for (const [k, spent] of spend) if (!rows.has(k.toLowerCase())) rows.set(k.toLowerCase(), { name: k, spent, cap: 0, pct: 0, over: false });
  return [...rows.values()].sort((a, b) => (b.cap ? b.pct : -1) - (a.cap ? a.pct : -1) || b.spent - a.spent);
}

/** Every category name in use: custom ones first, then ones typed on items. */
export function allCategories(categories: Category[], items: PaymentItem[]): string[] {
  const seen = new Set<string>(), out: string[] = [];
  for (const n of [...categories.map(c => c.name), ...items.flatMap(i => [i.category, ...(i.splits ?? []).map(s => s.category)])]) {
    const k = n.trim().toLowerCase();
    if (k && !seen.has(k)) { seen.add(k); out.push(n.trim()); }
  }
  return out;
}

/**
 * The review queue: active items not yet reviewed for their current key date (next charge, or cancel-by for a
 * running trial), soonest first. Reviewing records that date, so the item comes back when its next charge rolls round.
 */
export function reviewQueue(items: PaymentItem[], today: PlainDate): PaymentItem[] {
  return items
    .filter(i => i.status === 'active')
    .map(i => ({ i, k: keyDateOf(i, today) }))
    .filter(({ i, k }) => k && i.reviewedFor !== k)
    .sort((a, b) => (a.k! < b.k! ? -1 : a.k! > b.k! ? 1 : 0))
    .map(({ i }) => i);
}

/** Household mode: "My view" shows only items that aren't shared. */
export const inView = (i: PaymentItem, view: 'household' | 'mine', partner: boolean) => !partner || view === 'household' || !i.shared;
