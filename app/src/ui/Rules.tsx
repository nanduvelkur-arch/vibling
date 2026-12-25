import { useState } from 'react';
import { formatMoney, parseMoney, toInput } from '../domain/money';
import { allCategories, budgetRows, ruleMatches } from '../domain/rules';
import type { Category, Rule } from '../domain/types';
import { newId } from '../domain/validate';
import { useStore } from '../state/store';
import { Dialog, Seg } from './common';
import { I } from './icons';

/** Custom categories with monthly caps, and "if the name contains X" rules. */
export function RulesDialog({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<'cats' | 'rules'>('cats');
  return (
    <Dialog title="Categories & rules" subtitle="Budgets per category, and rules that sort new items for you." onClose={onClose}
      footer={<><span className="grow" /><button type="button" className="btn btn-primary" onClick={onClose}>Done</button></>}>
      <div className="adv-tabs"><Seg label="Section" full value={tab} onChange={setTab} options={[{ v: 'cats', l: <><I.Tag />Categories</> }, { v: 'rules', l: <><I.Wand />Rules</> }]} /></div>
      {tab === 'cats' ? <Categories /> : <Rules />}
    </Dialog>
  );
}

function Categories() {
  const { data, dispatch } = useStore();
  const cur = data.workspace.defaultCurrency;
  const [name, setName] = useState('');
  const [cap, setCap] = useState('');
  const rows = budgetRows(data.categories, data.items, cur);
  const save = (categories: Category[]) => dispatch({ type: 'categories', categories });
  const add = () => {
    const n = name.trim();
    if (!n) return;
    const c = parseMoney(cap, cur) ?? 0;
    const existing = data.categories.find(x => x.name.toLowerCase() === n.toLowerCase());
    save(existing ? data.categories.map(x => (x === existing ? { ...x, cap: c } : x)) : [...data.categories, { id: newId(), name: n, cap: c }]);
    setName(''); setCap('');
  };
  const setCapFor = (n: string, v: string) => {
    const c = parseMoney(v, cur) ?? 0;
    const existing = data.categories.find(x => x.name.toLowerCase() === n.toLowerCase());
    save(existing ? data.categories.map(x => (x === existing ? { ...x, cap: c } : x)) : [...data.categories, { id: newId(), name: n, cap: c }]);
  };
  return (
    <div className="rules">
      {rows.length > 0 && <ul className="budget-list">
        {rows.map(r => (
          <li key={r.name} className={r.over ? 'over' : ''}>
            <div className="bl-top">
              <b>{r.name}</b>
              <span className="tnum muted">{formatMoney(r.spent, cur)}/mo{r.cap ? <> of <input className="input input-sm tnum" aria-label={`Monthly cap for ${r.name}`} defaultValue={toInput(r.cap, cur)} onBlur={e => setCapFor(r.name, e.target.value)} /></> :
                <> · <button type="button" className="linklike" onClick={() => setCapFor(r.name, toInput(Math.ceil(r.spent / 1000) * 1000 || 5000, cur))}>set a cap</button></>}</span>
              {data.categories.some(c => c.name === r.name) && <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove ${r.name}`} title="Remove category (items keep their label)"
                onClick={() => save(data.categories.filter(c => c.name !== r.name))}><I.X /></button>}
            </div>
            {r.cap > 0 && <div className="bar" role="meter" aria-valuemin={0} aria-valuemax={r.cap} aria-valuenow={r.spent} aria-label={`${r.name}: ${Math.round(r.pct * 100)}% of cap`}><i style={{ width: `${Math.min(100, r.pct * 100)}%` }} /></div>}
          </li>
        ))}
      </ul>}
      <form className="rule-add" onSubmit={e => { e.preventDefault(); add(); }}>
        <input className="input" list="cat-names" placeholder="New category, e.g. Entertainment" value={name} maxLength={40} onChange={e => setName(e.target.value)} aria-label="Category name" />
        <input className="input tnum" inputMode="decimal" placeholder="Monthly cap" value={cap} onChange={e => setCap(e.target.value)} aria-label="Monthly cap (optional)" />
        <button type="submit" className="btn" disabled={!name.trim()}><I.Plus />Add</button>
        <datalist id="cat-names">{allCategories(data.categories, data.items).map(c => <option key={c} value={c} />)}</datalist>
      </form>
      <p className="hint">Spending counts each recurring item’s monthly cost. Items split during Review count toward each of their categories.</p>
    </div>
  );
}

function Rules() {
  const { data, dispatch, toast } = useStore();
  const partner = data.profile?.household === 'partner';
  const [r, setR] = useState<Rule>({ id: '', contains: '', category: '', tag: '', shared: false });
  const save = (rules: Rule[]) => dispatch({ type: 'rules', rules });
  const ok = r.contains.trim() && (r.category.trim() || r.tag.trim() || r.shared);
  const add = () => {
    if (!ok) return;
    save([...data.rules, { ...r, id: newId(), contains: r.contains.trim(), category: r.category.trim(), tag: r.tag.trim() }]);
    setR({ id: '', contains: '', category: '', tag: '', shared: false });
  };
  return (
    <div className="rules">
      {data.rules.length > 0 ? <ul className="rule-list">
        {data.rules.map(x => (
          <li key={x.id}>
            <span className="rule-txt">If name contains <b>“{x.contains}”</b> → {[x.category && <>category <b>{x.category}</b></>, x.tag && <>tag <b>{x.tag}</b></>, x.shared && <b>Shared</b>].filter(Boolean).map((p, i) => <span key={i}>{i > 0 && ', '}{p}</span>)}</span>
            <span className="muted tnum">{ruleMatches(x, data.items)} match{ruleMatches(x, data.items) === 1 ? '' : 'es'}</span>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Delete rule" onClick={() => save(data.rules.filter(y => y.id !== x.id))}><I.Trash /></button>
          </li>
        ))}
      </ul> : <p className="muted">No rules yet. Example: if the name contains “Netflix”, set category Entertainment and tag Recurring.</p>}
      <form className="rule-form" onSubmit={e => { e.preventDefault(); add(); }}>
        <label className="field"><span>If the name contains</span><input className="input" value={r.contains} maxLength={40} placeholder="Netflix" onChange={e => setR({ ...r, contains: e.target.value })} /></label>
        <label className="field"><span>Set category</span><input className="input" list="cat-names2" value={r.category} maxLength={40} placeholder="Entertainment" onChange={e => setR({ ...r, category: e.target.value })} /></label>
        <label className="field"><span>Add tag</span><input className="input" value={r.tag} maxLength={24} placeholder="Recurring" onChange={e => setR({ ...r, tag: e.target.value })} /></label>
        {partner && <label className="check"><input type="checkbox" checked={r.shared} onChange={e => setR({ ...r, shared: e.target.checked })} /> Mark as shared</label>}
        <button type="submit" className="btn" disabled={!ok}><I.Plus />Add rule</button>
        <datalist id="cat-names2">{allCategories(data.categories, data.items).map(c => <option key={c} value={c} />)}</datalist>
      </form>
      {data.rules.length > 0 && <button type="button" className="btn btn-sm" onClick={() => { dispatch({ type: 'applyRules' }); toast('Rules applied to your list'); }}><I.Wand />Apply rules to existing items</button>}
      <p className="hint">Rules run when you add an item. The first matching rule wins.</p>
    </div>
  );
}
