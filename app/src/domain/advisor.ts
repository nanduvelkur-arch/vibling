/**
 * The Advisor: plain-English answers worked out on this device from the user's own list, Cash flow numbers and
 * onboarding answers. It recognises common questions (savings, paydays, biggest costs, budgets, net worth, scripts…)
 * and computes the answer; nothing is sent anywhere. Scripts for cancelling, negotiating and refunds are templates
 * filled in with the item, the dates and the user's name.
 */
import { addDays, addMonths, compare, diffDays, formatDate } from './dates';
import { assetsTotal, debtsTotal, monthlyPicture, safeToSave, type Money } from './cashflow';
import { formatMoney } from './money';
import { monthlyEquivalent, nextDue } from './recurrence';
import { budgetRows, inView, reviewQueue } from './rules';
import { cancelByOf, eventsBetween } from './selectors';
import type { AppData, PaymentItem, PlainDate, Profile } from './types';

export type Block =
  | { p: string }
  | { rows: [string, string, string?][] }
  | { total: [string, string] }
  | { script: Script }
  | { do: AdvisorAction[] };
export type AdvisorAction = { kind: 'review' | 'scripts' | 'cashflow' | 'add'; label: string } | { kind: 'item'; label: string; id: string } | { kind: 'ask'; label: string };
export interface Reply { blocks: Block[] }

export interface Ctx { data: AppData; today: PlainDate }

const cur = (d: AppData) => d.workspace.defaultCurrency;
const $ = (cents: number, d: AppData) => formatMoney(Math.round(cents), cur(d));
const $d = (dollars: number, d: AppData) => formatMoney(Math.round(dollars * 100), cur(d));
const fmtDate = (d: PlainDate, data: AppData) => formatDate(d, data.prefs.dateFormat, { weekday: true });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const active = (data: AppData) => data.items.filter(i => i.status === 'active' && inView(i, data.prefs.householdView, data.profile?.household === 'partner'));
const mo = (i: PaymentItem) => monthlyEquivalent(i.amount, i.cadence);

/* ---------- paydays ---------- */
const STEP = { week: 7, biweek: 14 } as const;
/** The next payday on or after today, from a known payday and the schedule. Null when pay is irregular or unknown. */
export function nextPayday(profile: Profile | null, today: PlainDate): PlainDate | null {
  if (!profile?.pay || profile.pay === 'irregular') return null;
  let d = profile.nextPayday;
  if (!d) return null;
  for (let n = 0; n < 400 && compare(d, today) < 0; n++) d = profile.pay === 'month' ? addMonths(d, 1) : addDays(d, STEP[profile.pay]);
  return d;
}

/* ---------- the questions it knows ---------- */
const STREAMING = /netflix|hulu|disney|max\b|hbo|prime video|paramount|peacock|apple tv|youtube|crunchyroll|spotify|apple music|audible|twitch|streaming/i;
const TELECOM = /internet|wi-?fi|broadband|fiber|comcast|xfinity|spectrum|verizon|at&t|t-?mobile|phone|mobile|cell|wireless/i;

function findItem(q: string, items: PaymentItem[]): PaymentItem | undefined {
  const t = q.toLowerCase();
  const scored = items.map(i => {
    const words = i.title.toLowerCase().split(/[^a-z0-9+]+/).filter(w => w.length > 2);
    return { i, s: t.includes(i.title.toLowerCase()) ? 100 : words.filter(w => t.includes(w)).length };
  }).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
  return scored[0]?.i;
}

export function answer(question: string, ctx: Ctx): Reply {
  const q = question.trim().toLowerCase();
  const { data } = ctx;
  if (!q) return help(ctx);
  if (/script|draft|negotiat|lower (my )?(bill|rate|price)|discount|retention|letter|refund|(cancel|cancellation) (email|message|chat)|write .*(email|message)/.test(q)) return scriptReply(q, ctx);
  if (/save|saving/.test(q) && /\bcut|cancel|unused|don'?t use|waste|trial/.test(q)) return savingsReply(ctx);
  if (/safe.to.save|safe to move|high.yield|hysa|emergency fund|how much (can|could|should) i (save|put|move)|put .* (in|into) savings/.test(q)) return safeReply(ctx);
  if (/pay ?check|pay ?day|before (i get|my next|next) pay|until (i get )?paid/.test(q)) return paydayReply(ctx);
  if (/net worth|assets|what am i worth/.test(q)) return worthReply(ctx);
  if (/budget|over (the )?cap|categor/.test(q)) return budgetReply(ctx);
  if (/tax|deduct|write.?off/.test(q)) return taxReply(ctx);
  if (/shared|partner|household|split with|we (pay|spend)/.test(q)) return sharedReply(ctx);
  if (/trial/.test(q) && /end|ending|expire|this week|soon|when/.test(q)) return trialsReply(ctx);
  if (/save|cut|cancel|unused|don'?t use|waste/.test(q)) return savingsReply(ctx);
  if (/biggest|most expensive|largest|top|priciest/.test(q)) return topReply(ctx);
  if (/coming up|this week|next week|due|upcoming|next (7|14|30) days/.test(q)) return upcomingReply(q, ctx);
  const on = q.match(/(?:spend|spending|pay|paying|cost)s? (?:on|for) ([a-z0-9 &+.'-]+?)\??$/);
  if (on) return spendOnReply(on[1]!.trim(), ctx);
  if (/spend|per month|monthly|a month|total|cost/.test(q)) return monthlyReply(ctx);
  if (/^(hi|hey|hello|yo|sup|good (morning|afternoon|evening))\b/.test(q)) return help(ctx, true);
  const item = findItem(q, data.items);
  if (item) return itemReply(item, ctx);
  return help(ctx);
}

function help(ctx: Ctx, hello = false): Reply {
  const name = ctx.data.profile?.firstName;
  return { blocks: [
    { p: hello && name ? `Hi ${name}! I work from your own list and Cash flow numbers, right here on this device.` : 'I can answer questions about your own payments and Cash flow, worked out on this device. Try one of these:' },
    { do: suggestions(ctx).slice(0, 4).map(label => ({ kind: 'ask' as const, label })) },
  ] };
}

/** Starter questions, ordered by what the person said matters to them. */
export function suggestions(ctx: Ctx): string[] {
  const p = ctx.data.profile;
  const byGoal: Record<string, string[]> = {
    subs: ['How much can I save if I cut unused trials?', 'Which trials end soon?'],
    bills: ['Draft a bill-negotiation script for my internet provider', 'What are my biggest costs?'],
    cashflow: ['What’s coming up before my next paycheck?', 'How much is safe to save each month?'],
    household: ['What do we share each month?', 'What’s coming up before my next paycheck?'],
  };
  const byLeak: Record<string, string> = {
    trials: 'Which trials end soon?', streaming: 'How much do I spend on streaming?',
    telecom: 'Draft a bill-negotiation script for my internet provider', impulse: 'How much is safe to save each month?',
  };
  const all = [...(byGoal[p?.goal ?? ''] ?? []), byLeak[p?.leak ?? ''], 'How much can I save if I cut unused trials?', 'What’s coming up before my next paycheck?',
    'Draft a cancellation email', 'How much do I spend a month?', 'What are my biggest costs?', 'Am I over budget anywhere?'].filter(Boolean) as string[];
  return [...new Set(all)];
}

function savingsReply({ data, today }: Ctx): Reply {
  const items = active(data).filter(i => i.currency === cur(data));
  const trials = items.filter(i => i.type === 'trial' && i.trialEndsAt && compare(today, i.trialEndsAt) < 0);
  const flagged = items.filter(i => i.flagged && !trials.includes(i));
  const picks = [...trials, ...flagged];
  if (!picks.length) {
    const top = items.filter(i => i.type === 'subscription').sort((a, b) => mo(b) - mo(a)).slice(0, 3);
    if (!top.length) return { blocks: [{ p: 'Nothing to cut yet: add your trials and subscriptions and I’ll total what cancelling would save.' }, { do: [{ kind: 'add', label: 'Add a payment' }] }] };
    const sum = top.reduce((s, i) => s + mo(i), 0);
    return { blocks: [
      { p: 'No running trials or flagged items. Your three priciest subscriptions are the usual place to look:' },
      { rows: top.map(i => [i.title, `${$(mo(i), data)}/mo`]) },
      { total: ['Cancelling all three would save', `${$(sum, data)}/mo · ${$(sum * 12, data)}/yr`] },
      { do: [{ kind: 'review', label: 'Review and flag what you don’t use' }] },
    ] };
  }
  const sum = picks.reduce((s, i) => s + mo(i), 0);
  return { blocks: [
    { p: `Cancelling ${trials.length ? `your ${plural(trials.length, 'running trial')}` : ''}${trials.length && flagged.length ? ' and ' : ''}${flagged.length ? `the ${plural(flagged.length, 'item')} you flagged` : ''} would save:` },
    { rows: picks.map(i => {
      const cb = cancelByOf(i);
      return [i.title, `${$(mo(i), data)}/mo`, cb && i.type === 'trial' ? `cancel by ${fmtDate(cb, data)}` : 'flagged'];
    }) },
    { total: ['Total', `${$(sum, data)}/mo · ${$(sum * 12, data)}/yr`] },
    { do: [{ kind: 'scripts', label: 'Draft a cancellation email' }, { kind: 'review', label: 'Review charges' }] },
  ] };
}

function trialsReply({ data, today }: Ctx): Reply {
  const trials = active(data).filter(i => i.type === 'trial' && i.trialEndsAt && compare(today, i.trialEndsAt) < 0)
    .sort((a, b) => compare(cancelByOf(a)!, cancelByOf(b)!));
  if (!trials.length) return { blocks: [{ p: 'No free trials are running. Add one when you sign up and I’ll remind you before it charges.' }] };
  return { blocks: [
    { p: `${plural(trials.length, 'trial')} running. Cancel-by dates, soonest first:` },
    { rows: trials.map(i => { const cb = cancelByOf(i)!; const n = diffDays(today, cb); return [i.title, fmtDate(cb, data), n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`]; }) },
  ] };
}

function paydayReply({ data, today }: Ctx): Reply {
  const pay = nextPayday(data.profile, today);
  const until = pay ?? addDays(today, 14);
  const evs = eventsBetween(active(data), today, addDays(until, -1), today).filter(e => e.amount > 0 && e.item.currency === cur(data));
  const sum = evs.reduce((s, e) => s + e.amount, 0);
  const head = pay ? `Before your next payday (${fmtDate(pay, data)}, ${diffDays(today, pay) <= 1 ? 'tomorrow' : `in ${diffDays(today, pay)} days`}):`
    : data.profile?.pay === 'irregular' ? 'Your pay is irregular, so here are the next 14 days:' : 'I don’t know your payday yet (set it in Settings → Profile), so here are the next 14 days:';
  if (!evs.length) return { blocks: [{ p: head }, { p: 'Nothing is due. Clear runway.' }] };
  const per = data.money.income && data.profile?.pay ? data.money.income / ({ week: 52 / 12, biweek: 26 / 12, month: 1, irregular: 1 } as const)[data.profile.pay] : 0;
  return { blocks: [
    { p: head },
    { rows: evs.slice(0, 12).map(e => [e.item.title, $(e.amount, data), fmtDate(e.date, data)]) },
    { total: [`${plural(evs.length, 'charge')}`, $(sum, data)] },
    ...(per ? [{ p: `That’s about ${Math.round(sum / 100 / per * 100)}% of a typical paycheck (${$d(per, data)}).` }] : []),
  ] };
}

function upcomingReply(q: string, { data, today }: Ctx): Reply {
  const days = /30|month/.test(q) ? 30 : /14|two weeks|next week/.test(q) ? 14 : 7;
  const evs = eventsBetween(active(data), today, addDays(today, days - 1), today).filter(e => e.kind !== 'done');
  if (!evs.length) return { blocks: [{ p: `Nothing due in the next ${days} days.` }] };
  const sum = evs.filter(e => e.item.currency === cur(data)).reduce((s, e) => s + e.amount, 0);
  return { blocks: [
    { p: `In the next ${days} days:` },
    { rows: evs.slice(0, 14).map(e => [e.item.title, e.kind === 'cancel-by' ? 'last day to cancel' : $(e.amount, data), fmtDate(e.date, data)]) },
    { total: ['Total charges', $(sum, data)] },
  ] };
}

function topReply({ data }: Ctx): Reply {
  const items = active(data).filter(i => i.currency === cur(data) && i.cadence.unit !== 'once').sort((a, b) => mo(b) - mo(a)).slice(0, 6);
  if (!items.length) return { blocks: [{ p: 'No recurring costs yet.' }] };
  const all = active(data).filter(i => i.currency === cur(data) && i.cadence.unit !== 'once').reduce((s, i) => s + mo(i), 0);
  return { blocks: [
    { p: 'Your biggest recurring costs, per month:' },
    { rows: items.map(i => [i.title, `${$(mo(i), data)}/mo`, `${Math.round(mo(i) / all * 100)}%`]) },
    ...(items.some(i => TELECOM.test(i.title) || TELECOM.test(i.category)) ? [{ do: [{ kind: 'scripts' as const, label: 'Draft a negotiation script' }] }] : []),
  ] };
}

function monthlyReply({ data }: Ctx): Reply {
  const items = active(data).filter(i => i.currency === cur(data) && i.cadence.unit !== 'once' && i.type !== 'trial');
  const subs = items.filter(i => i.type === 'subscription').reduce((s, i) => s + mo(i), 0);
  const bills = items.filter(i => i.type === 'bill').reduce((s, i) => s + mo(i), 0);
  const trials = active(data).filter(i => i.type === 'trial').reduce((s, i) => s + mo(i), 0);
  if (!subs && !bills && !trials) return { blocks: [{ p: 'Nothing recurring yet. Add a subscription or bill to see your monthly total.' }] };
  const pic = monthlyPicture(data.items, data.money, cur(data));
  return { blocks: [
    { rows: [['Subscriptions', `${$(subs, data)}/mo`], ['Bills', `${$(bills, data)}/mo`], ...(trials ? [['Trials, if they all convert', `${$(trials, data)}/mo`] as [string, string]] : [])] },
    { total: ['Every month', `${$(subs + bills, data)} · ${$((subs + bills) * 12, data)}/yr`] },
    ...(pic.inc ? [{ p: `That’s ${Math.round((subs + bills) / 100 / pic.inc * 100)}% of your monthly take-home.` }] : []),
  ] };
}

function spendOnReply(term: string, ctx: Ctx): Reply {
  const { data } = ctx;
  const re = /stream/.test(term) ? STREAMING : /internet|phone|telecom|mobile/.test(term) ? TELECOM : null;
  const running = (i: PaymentItem) => i.type === 'trial' && !!i.trialEndsAt && compare(ctx.today, i.trialEndsAt) < 0;
  const items = active(data).filter(i => i.currency === cur(data) && !running(i) && (re ? re.test(i.title) || re.test(i.category)
    : i.category.toLowerCase().includes(term) || i.title.toLowerCase().includes(term) || (i.tags ?? []).some(t => t.toLowerCase().includes(term))));
  if (!items.length) return { blocks: [{ p: `I couldn’t find anything for “${term}” in your list.` }] };
  const sum = items.reduce((s, i) => s + mo(i), 0);
  return { blocks: [
    { rows: items.sort((a, b) => mo(b) - mo(a)).map(i => [i.title, `${$(mo(i), data)}/mo`]) },
    { total: [`${term[0]!.toUpperCase()}${term.slice(1)}`, `${$(sum, data)}/mo · ${$(sum * 12, data)}/yr`] },
    ...(active(data).some(running) && active(data).filter(running).some(i => (re ?? /$^/).test(i.title)) ? [{ p: 'Free trials aren’t counted until they start charging.' }] : []),
    ...(items.length > 2 ? [{ p: 'Tip: most people only use one or two of these at a time. Rotate them: cancel, then re-subscribe for the month a show you want comes out.' }] : []),
  ] };
}

function budgetReply({ data }: Ctx): Reply {
  const rows = budgetRows(data.categories, active(data), cur(data)).filter(r => r.cap);
  if (!rows.length) return { blocks: [{ p: 'You haven’t set any category caps. Add them in Settings → Categories & rules, and I’ll keep an eye on them.' }] };
  const over = rows.filter(r => r.over);
  return { blocks: [
    { p: over.length ? `${plural(over.length, 'category', 'categories')} over the cap:` : 'Everything is within its cap.' },
    { rows: rows.map(r => [r.name, `${$(r.spent, data)} of ${$(r.cap, data)}`, `${Math.round(r.pct * 100)}%`]) },
  ] };
}

function taxReply({ data }: Ctx): Reply {
  const items = data.items.filter(i => i.taxDeductible && i.status === 'active');
  if (!items.length) return { blocks: [{ p: 'Nothing is marked tax-deductible yet. Use Review (R) to mark work software and business costs.' }, { do: [{ kind: 'review', label: 'Review charges' }] }] };
  const yr = items.filter(i => i.currency === cur(data)).reduce((s, i) => s + mo(i) * 12, 0);
  return { blocks: [
    { rows: items.map(i => [i.title, `${$(mo(i) * 12, data)}/yr`]) },
    { total: ['Marked deductible, per year', $(yr, data)] },
    { p: 'Keep the receipts. A tax professional can tell you what actually qualifies for you.' },
  ] };
}

function sharedReply({ data }: Ctx): Reply {
  if (data.profile?.household !== 'partner') return { blocks: [{ p: 'Household mode is off. Turn it on in Settings → Profile to mark costs as shared.' }] };
  const all = data.items.filter(i => i.status === 'active' && i.currency === cur(data));
  const shared = all.filter(i => i.shared), mine = all.filter(i => !i.shared);
  const s = shared.reduce((a, i) => a + mo(i), 0), m = mine.reduce((a, i) => a + mo(i), 0);
  return { blocks: [
    { rows: [['Shared', `${$(s, data)}/mo`, plural(shared.length, 'item')], ['Just yours', `${$(m, data)}/mo`, plural(mine.length, 'item')]] },
    { total: [`Your half of shared${data.profile.partnerName ? ` with ${data.profile.partnerName}` : ''}`, `${$(s / 2, data)}/mo`] },
  ] };
}

function worthReply({ data }: Ctx): Reply {
  const m: Money = data.money;
  if (!m.assets.length && !m.loans.length) return { blocks: [{ p: 'Add your accounts and loans in Cash flow → Net worth and I’ll track it month by month.' }, { do: [{ kind: 'cashflow', label: 'Open Cash flow' }] }] };
  const a = assetsTotal(m), d = debtsTotal(m), first = m.worth[0];
  return { blocks: [
    { rows: [['What you have', $d(a, data)], ['What you owe', $d(d, data)]] },
    { total: ['Net worth', $d(a - d, data)] },
    ...(first && m.worth.length > 1 ? [{ p: `Since ${first.m}, that’s ${a - d - (first.a - first.d) >= 0 ? 'up' : 'down'} ${$d(Math.abs(a - d - (first.a - first.d)), data)}.` }] : []),
  ] };
}

export function safeNumbers(data: AppData, today: PlainDate) {
  const pic = monthlyPicture(data.items, data.money, cur(data));
  const pay = nextPayday(data.profile, today) ?? addDays(today, 14);
  const dueBeforePay = eventsBetween(data.items, today, addDays(pay, -1), today).filter(e => e.item.currency === cur(data)).reduce((s, e) => s + e.amount, 0) / 100;
  const cash = data.money.assets.filter(a => a.kind === 'cash').reduce((s, a) => s + a.value, 0);
  return { pic, pay, dueBeforePay, cash, hasCash: data.money.assets.some(a => a.kind === 'cash'), ...safeToSave({ left: pic.left, committed: pic.committed, cash, dueBeforePay, cushion: data.money.cushion }) };
}

function safeReply({ data, today }: Ctx): Reply {
  const s = safeNumbers(data, today);
  if (!s.pic.inc) return { blocks: [{ p: 'I need your monthly take-home pay first. Add it at the top of Cash flow.' }, { do: [{ kind: 'cashflow', label: 'Open Cash flow' }] }] };
  return { blocks: [
    { rows: [
      ['Left over each month', $d(s.pic.left, data)],
      ['Wiggle room kept back', `− ${$d(s.buffer, data)}`, '10% of regular costs'],
    ] },
    { total: ['Safe to save each month', $d(s.monthly, data)] },
    ...(s.hasCash ? [{ p: `Right now you could also move ${$d(s.now, data)} from checking: that leaves ${$d(s.dueBeforePay, data)} for what’s due before payday plus a ${data.money.cushion}-month cushion (${$d(s.cushion, data)}).` }]
      : [{ p: 'Add your checking balance in Cash flow → Net worth to see a one-time amount you could move today.' }]),
    { do: [{ kind: 'cashflow', label: 'Open the safe-to-save calculator' }] },
  ] };
}

function itemReply(i: PaymentItem, { data, today }: Ctx): Reply {
  const due = nextDue(i, today);
  return { blocks: [
    { rows: [['Price', `${$(i.amount, data)}`], ['Per month', $(mo(i), data)], ['Per year', $(mo(i) * 12, data)], ...(due ? [['Next charge', fmtDate(due, data)] as [string, string]] : [])] },
    { do: [{ kind: 'item', label: `Open ${i.title}`, id: i.id }, { kind: 'scripts', label: 'Draft a cancellation email' }] },
  ] };
}

/* ---------- scripts ---------- */
export type ScriptKind = 'cancel' | 'lower' | 'refund';
export type Channel = 'email' | 'chat' | 'phone';
export interface Script { kind: ScriptKind; channel: Channel; itemId?: string; subject: string; body: string }

function scriptReply(q: string, ctx: Ctx): Reply {
  const kind: ScriptKind = /refund|charged|didn'?t mean/.test(q) ? 'refund' : /negotiat|lower|discount|reduce|rate|retention|price/.test(q) ? 'lower' : 'cancel';
  const channel: Channel = /chat/.test(q) ? 'chat' : /phone|call/.test(q) ? 'phone' : 'email';
  const items = active(ctx.data);
  const item = findItem(q, ctx.data.items) ?? (/internet|phone|wifi|mobile|cell/.test(q) ? items.find(i => TELECOM.test(i.title) || TELECOM.test(i.category)) : undefined);
  const s = makeScript(kind, channel, item, ctx);
  return { blocks: [
    { p: item ? `Here’s a ${channel === 'phone' ? 'call script' : channel === 'chat' ? 'chat message' : 'draft email'} for ${item.title}. Fill in anything in [brackets].` : `Here’s a draft. Pick the exact service in the Scripts tab to fill in its details.` },
    { script: s },
  ] };
}

const since = (i: PaymentItem, today: PlainDate) => {
  const m = Math.max(0, Math.round(diffDays(i.startDate, today) / 30.4));
  return m >= 24 ? `${Math.floor(m / 12)} years` : m >= 2 ? `${m} months` : '';
};

export function makeScript(kind: ScriptKind, channel: Channel, item: PaymentItem | undefined, { data, today }: Ctx): Script {
  const p = data.profile;
  const me = [p?.firstName, p?.lastName].filter(Boolean).join(' ') || '[Your name]';
  const email = p?.email || '[the email on the account]';
  const svc = item?.title ?? '[Service]';
  const price = item ? formatMoney(item.amount, item.currency) : '[$price]';
  const due = item ? nextDue(item, today) : null;
  const tenure = item ? since(item, today) : '';
  const cb = item && item.type === 'trial' ? cancelByOf(item) : null;
  const target = item ? formatMoney(Math.round(item.amount * 0.75 / 100) * 100, item.currency) : '[$target]';
  const d = (x: PlainDate) => formatDate(x, data.prefs.dateFormat, { year: true });
  const sign = `\n\nThanks,\n${me}`;
  let subject = '', body = '';
  if (kind === 'cancel') {
    subject = `Please cancel my ${svc} ${item?.type === 'trial' ? 'trial' : 'subscription'}`;
    body = channel === 'phone'
      ? `Hi, I’m calling to cancel my ${svc} ${item?.type === 'trial' ? 'free trial' : 'subscription'}. The account is under ${email}.\n\n• I’d like it cancelled today${cb ? `, before the trial ends on ${d(cb)}` : ''}, with no further charges.\n• I’m not interested in a discount or a pause, thank you.\n• Can you give me a confirmation number and send a confirmation email?\n\n(Write down the rep’s name, the time and the confirmation number.)`
      : `Hello,\n\nPlease cancel my ${svc} ${item?.type === 'trial' ? 'free trial' : 'subscription'} on the account registered to ${email}, effective immediately${cb ? `, before the trial converts on ${d(cb)}` : due ? `, so I am not charged ${price} on ${d(due)}` : ''}.\n\nPlease don’t offer a discount or pause; I’d just like it closed. Please reply in writing to confirm the cancellation and that no further charges will be made.${channel === 'email' ? sign : `\n\n${me}`}`;
  } else if (kind === 'lower') {
    subject = `Request to lower my ${svc} rate`;
    body = channel === 'phone'
      ? `Hi, I’ve been a customer${tenure ? ` for ${tenure}` : ''} on the account under ${email}. I pay ${price} a ${item?.cadence.unit ?? 'month'}, and I’m reviewing my bills.\n\n• I’ve seen new-customer offers for less than I pay. [Competitor] offers similar service for [$amount].\n• I’d like to stay, but I need the price closer to ${target}.\n• If you can’t help, could you transfer me to the retention / loyalty team?\n• Are there any promotions, autopay or paperless discounts, or a plan that fits my usage better?\n\nIf they offer something: ask for the new monthly total including fees, how long it lasts, and whether it changes my contract.`
      : `Hello,\n\nI’ve been a ${svc} customer${tenure ? ` for ${tenure}` : ''} (account: ${email}) and currently pay ${price}. I’m reviewing my monthly costs and have seen comparable plans for less, including [Competitor] at [$amount].\n\nI’d prefer to stay. Could you review my account for any current promotions, loyalty pricing or a better-fitting plan that brings my bill closer to ${target}? If that isn’t possible, I’ll need to consider switching${due ? ` before my next bill on ${d(due)}` : ''}.${channel === 'email' ? sign : `\n\n${me}`}`;
  } else {
    subject = `Refund request: ${svc} charge`;
    body = channel === 'phone'
      ? `Hi, I was charged ${price} for ${svc} on [date] on the account under ${email}. I didn’t intend to continue${cb ? ' after the free trial' : ''}, and I haven’t used the service since.\n\n• Please cancel the subscription so it doesn’t renew.\n• I’d like a full refund of the ${price} charge.\n• Can you confirm by email, with the refund amount and when it will reach my card?`
      : `Hello,\n\nI was charged ${price} for ${svc} on [date] (account: ${email}). I didn’t intend to continue${cb ? ' after my free trial' : ''} and haven’t used the service since the charge.\n\nPlease cancel the subscription so it won’t renew, and refund the ${price} charge to my original payment method. Please confirm in writing.${channel === 'email' ? sign : `\n\n${me}`}`;
  }
  return { kind, channel, itemId: item?.id, subject, body };
}

/** One-line nudges for the top of the Advisor, based on what's in the list and what the person cares about. */
export function insights({ data, today }: Ctx): string[] {
  const out: string[] = [];
  const items = active(data);
  const queue = reviewQueue(items, today).filter(i => { const k = nextDue(i, today) ?? cancelByOf(i); return k && diffDays(today, k) <= 14; });
  const soon = items.filter(i => i.type === 'trial' && cancelByOf(i) && diffDays(today, cancelByOf(i)!) >= 0 && diffDays(today, cancelByOf(i)!) <= 3);
  if (soon.length) out.push(`${plural(soon.length, 'trial')} to cancel in the next 3 days.`);
  const streams = items.filter(i => STREAMING.test(i.title) || STREAMING.test(i.category));
  if (streams.length >= 3) out.push(`${streams.length} streaming services: ${$(streams.reduce((s, i) => s + mo(i), 0), data)}/mo.`);
  const flagged = items.filter(i => i.flagged);
  if (flagged.length) out.push(`${plural(flagged.length, 'item')} flagged to cancel: ${$(flagged.reduce((s, i) => s + mo(i), 0), data)}/mo.`);
  const over = budgetRows(data.categories, items, cur(data)).filter(r => r.over);
  if (over.length) out.push(`Over budget: ${over.map(r => r.name).join(', ')}.`);
  if (queue.length) out.push(`${plural(queue.length, 'charge')} in the next 2 weeks to review.`);
  return out.slice(0, 3);
}
