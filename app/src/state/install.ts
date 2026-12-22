import { useSyncExternalStore } from 'react';

/**
 * Chrome, Edge and Android: the browser offers to install Vibling as an app (its own window and icon, in the Start
 * menu, Dock, launcher or app drawer). We keep the browser's offer so our own "Install app" button can show it.
 */
interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let offer: InstallEvent | null = null;
let installed = false;
const subs = new Set<() => void>();
const ping = () => subs.forEach(f => f());

export function listenForInstall() {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as InstallEvent; ping(); });
  addEventListener('appinstalled', () => { offer = null; installed = true; ping(); });
}

/** true when the browser can install Vibling right now with one click */
export const useCanInstall = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => !!offer && !installed);

export async function installApp(): Promise<boolean> {
  if (!offer) return false;
  const o = offer;
  await o.prompt();
  const { outcome } = await o.userChoice;
  if (outcome === 'accepted') { offer = null; installed = true; ping(); }
  return outcome === 'accepted';
}
