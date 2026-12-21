import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { formatDate, relativeDay } from '../domain/dates';
import { formatMoney } from '../domain/money';
import type { Cents, PlainDate } from '../domain/types';
import { useStore } from '../state/store';
import { I } from './icons';

/** Formatting helpers bound to the user's preferences. */
export function useFmt() {
  const { data, today } = useStore();
  const fmt = data.prefs.dateFormat;
  return {
    date: (d: PlainDate, o?: { weekday?: boolean; year?: boolean }) => formatDate(d, fmt, o),
    rel: (d: PlainDate) => relativeDay(d, today),
    money: (c: Cents, currency = data.workspace.defaultCurrency) => formatMoney(c, currency),
  };
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Modal surface shared by the drawer and the dialog: traps Tab focus inside,
 * closes on Escape or a scrim click, locks page scroll, and returns focus to
 * whatever opened it.
 */
function useModal(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const el = ref.current!;
    const first = el.querySelector<HTMLElement>('[data-autofocus]') ?? el.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
      if (e.key !== 'Tab') return;
      const f = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(n => n.offsetParent !== null);
      if (!f.length) return;
      const a = f[0]!, z = f[f.length - 1]!;
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    el.addEventListener('keydown', onKey);
    return () => { el.removeEventListener('keydown', onKey); document.body.style.overflow = prev; opener?.focus?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}

interface SurfaceProps { title: string; subtitle?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; onSubmit?: () => void }

function Surface({ kind, title, subtitle, onClose, children, footer, onSubmit }: SurfaceProps & { kind: 'drawer' | 'dialog' }) {
  const ref = useModal(onClose);
  const id = useId();
  const Body = onSubmit ? 'form' : 'div';
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div ref={ref} className={kind} role="dialog" aria-modal="true" aria-labelledby={id}>
        <Body
          style={{ display: 'contents' }}
          {...(onSubmit ? { onSubmit: (e: FormEvent) => { e.preventDefault(); onSubmit(); }, noValidate: true } : {})}
        >
          <div className="drawer-head">
            <div><h2 id={id}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close"><I.X /></button>
          </div>
          <div className="drawer-body">{children}</div>
          {footer && <div className="drawer-foot">{footer}</div>}
        </Body>
      </div>
    </>
  );
}

export const Drawer = (p: SurfaceProps) => <Surface kind="drawer" {...p} />;
export const Dialog = (p: SurfaceProps) => <Surface kind="dialog" {...p} />;

/** A small popover menu. Closes on outside click, Escape, or choosing an item. */
export function Menu({ label, children, icon = <I.More />, className = 'btn btn-ghost btn-icon btn-sm' }: { label: string; children: (close: () => void) => ReactNode; icon?: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); wrap.current?.querySelector<HTMLElement>('button')?.focus(); } };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    wrap.current?.querySelector<HTMLElement>('.menu button, .menu a')?.focus();
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);
  return (
    <div className="menu-wrap" ref={wrap} onClick={e => e.stopPropagation()}>
      <button type="button" className={className} aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>{icon}</button>
      {open && <div className="menu" role="menu">{children(close)}</div>}
    </div>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useStore();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map(t => (
        <div className="toast" key={t.id}>
          <span>{t.message}</span>
          {t.undo && <button type="button" onClick={() => { t.undo!(); dismissToast(t.id); }}>Undo</button>}
          <button type="button" aria-label="Dismiss" onClick={() => dismissToast(t.id)}><I.X width={14} height={14} /></button>
        </div>
      ))}
    </div>
  );
}

export function Switch({ label, hint, checked, onChange }: { label: ReactNode; hint?: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch">
      <span><span style={{ fontWeight: 550 }}>{label}</span>{hint && <span className="hint" style={{ display: 'block' }}>{hint}</span>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} />
    </label>
  );
}

export function Seg<T extends string | number>({ value, options, onChange, label, full }: { value: T; options: { v: T; l: ReactNode }[]; onChange: (v: T) => void; label: string; full?: boolean }) {
  return (
    <div className={`seg${full ? ' full' : ''}`} role="radiogroup" aria-label={label}>
      {options.map(o => (
        <button type="button" key={String(o.v)} role="radio" aria-checked={o.v === value} onClick={() => onChange(o.v)}>{o.l}</button>
      ))}
    </div>
  );
}

/** Save a string as a file download. */
export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** A step people often miss, made hard to overlook. */
export function Important({ children, title = 'Important' }: { children: ReactNode; title?: string }) {
  return <div className="important" role="note"><span className="important-tag"><I.Alert />{title}</span><div>{children}</div></div>;
}
