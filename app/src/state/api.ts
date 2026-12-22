/**
 * Where Vibling's small server lives (calendar links, forum, owner sign-in). The Vercel site serves it for every
 * copy of the app: the Vercel site itself, GitHub Pages, the desktop app and phones.
 */
export const DEFAULT_API_HOST = 'https://vibling.vercel.app';

export function apiHost(): string {
  return /(^|\.)vibling\.vercel\.app$/.test(location.hostname) ? location.origin : DEFAULT_API_HOST;
}
