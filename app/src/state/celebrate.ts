import { useSyncExternalStore } from 'react';

/** "You cancelled it!" moments. The store raises one when something is marked cancelled; ui/Celebration shows it. */
export interface Cheer { key: number; itemId: string; undo: () => void }
let current: Cheer | null = null;
let n = 0;
const subs = new Set<() => void>();
const ping = () => subs.forEach(f => f());

export function celebrate(itemId: string, undo: () => void) { current = { key: ++n, itemId, undo }; ping(); }
export function endCelebration() { current = null; ping(); }
export const useCelebration = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => current);
