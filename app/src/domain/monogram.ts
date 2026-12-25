/**
 * A small coloured badge for any payment name: the service's own colour when we know it (Netflix red, Spotify
 * green…), a simple icon for everyday bills (rent, phone, power…), and otherwise a steady colour picked from the
 * name, so "Notion" looks the same on every screen and every visit.
 *
 * The letter colour is chosen for contrast (white, or near-black on light brand colours like Spotify's green),
 * so every badge stays readable. No images and no network: just a colour, one or two letters, or an icon name.
 */
export type Glyph = 'gym' | 'home' | 'phone' | 'bolt' | 'drop' | 'wifi' | 'shield' | 'car' | 'card' | 'cloud';
export interface Monogram { bg: string; fg: string; text: string; glyph?: Glyph }

/** Known services: a pattern on the name, the brand colour, and the letters to show. */
const BRANDS: [RegExp, string, string][] = [
  [/netflix/, '#E50914', 'N'], [/spotify/, '#1ED760', 'S'], [/youtube/, '#FF0033', 'YT'], [/disney/, '#113CCF', 'D+'],
  [/hulu/, '#1CE783', 'h'], [/\bmax\b|hbo/, '#002BE7', 'M'], [/prime video|amazon|\bprime\b/, '#FF9900', 'a'],
  [/apple tv/, '#1D1D1F', 'tv'], [/apple music/, '#FA233B', '♪'], [/icloud/, '#3693F3', ''], [/apple one|apple/, '#1D1D1F', ''],
  [/paramount/, '#0064FF', 'P+'], [/peacock/, '#1D1D1F', 'P'], [/crunchyroll/, '#F47521', 'C'], [/twitch/, '#9146FF', 'T'],
  [/adobe|photoshop|lightroom|creative cloud/, '#DA1F26', 'A'], [/figma/, '#A259FF', 'F'], [/canva/, '#00C4CC', 'C'],
  [/notion/, '#1D1D1F', 'N'], [/slack/, '#4A154B', 'S'], [/zoom/, '#0B5CFF', 'Z'], [/dropbox/, '#0061FE', ''],
  [/google one|google drive|google/, '#4285F4', 'G'], [/microsoft|office|xbox|365/, '#0078D4', 'M'],
  [/chatgpt|openai/, '#10A37F', 'AI'], [/claude/, '#D97757', 'C'], [/github/, '#1F2328', 'GH'], [/grammarly/, '#15C39A', 'G'],
  [/duolingo/, '#58CC02', 'D'], [/audible/, '#F8991C', 'A'], [/kindle/, '#1D1D1F', 'K'], [/nintendo/, '#E60012', 'N'],
  [/playstation|\bps\+|ps plus/, '#0070D1', 'PS'], [/steam/, '#1B2838', 'S'], [/patreon/, '#FF424D', 'P'],
  [/nyt|new york times/, '#1D1D1F', 'T'], [/headspace/, '#FF7E1D', 'H'], [/calm\b/, '#3A6FF7', 'C'], [/strava/, '#FC4C02', 'S'],
  [/peloton/, '#1D1D1F', 'P'], [/uber/, '#1D1D1F', 'U'], [/doordash/, '#FF3008', 'D'], [/instacart/, '#0AAD0A', 'I'],
  [/costco/, '#E31837', 'C'], [/walmart/, '#0071CE', 'W'], [/linkedin/, '#0A66C2', 'in'], [/1password/, '#0572EC', '1P'],
  [/nordvpn|vpn/, '#4687FF', 'V'], [/verizon/, '#EE0000', 'V'], [/t-?mobile/, '#E20074', 'T'], [/at&t|\batt\b/, '#00A8E0', 'A'],
];

/** Everyday bills get an icon instead of a letter. */
const GLYPHS: [RegExp, Glyph][] = [
  [/gym|fitness|yoga|pilates|crossfit|climb/, 'gym'], [/rent|mortgage|hoa|housing|apartment/, 'home'],
  [/phone|mobile|cell/, 'phone'], [/electric|power|energy|utilit/, 'bolt'], [/water|sewer/, 'drop'],
  [/internet|wifi|wi-fi|broadband|fiber|comcast|xfinity|spectrum/, 'wifi'], [/insurance|insure/, 'shield'],
  [/car\b|auto|parking|toll|gas\b|fuel/, 'car'], [/credit card|loan|visa|mastercard|amex/, 'card'], [/storage|backup|cloud/, 'cloud'],
];

/** Steady colours for everything else: all readable with white letters (4.5:1 or better). */
const PALETTE = ['#2563EB', '#7C3AED', '#DB2777', '#DC2626', '#C2410C', '#B45309', '#047857', '#0F766E', '#0E7490', '#4F46E5', '#A21CAF', '#475569'];

/** FNV-1a: a tiny, stable hash so the same name always gets the same colour. */
export function hashName(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

const lum = (hex: string) => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** White letters unless near-black ones are clearly easier to read on this colour. */
export function inkFor(bg: string): string {
  const L = lum(bg);
  return contrast(L, 1) >= 4.5 || contrast(L, 1) >= contrast(L, lum('#111114')) ? '#FFFFFF' : '#111114';
}

/** One or two letters from a name: "Planet Fitness" → "PF", "notion" → "N". */
export function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s&+]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const first = [...words[0]!][0] ?? '?';
  const second = words.length > 1 ? [...words[1]!][0] ?? '' : '';
  return (first + (/\p{N}/u.test(second) || words.length < 2 ? '' : second)).toUpperCase();
}

export function monogramFor(name: string): Monogram {
  const n = name.toLowerCase().trim();
  for (const [re, bg, text] of BRANDS) {
    if (re.test(n)) return { bg, fg: inkFor(bg), text: text || initials(name), glyph: text ? undefined : /icloud|dropbox/.test(n) ? 'cloud' : undefined };
  }
  const bg = PALETTE[hashName(n || '?') % PALETTE.length]!;
  for (const [re, glyph] of GLYPHS) if (re.test(n)) return { bg, fg: '#FFFFFF', text: initials(name), glyph };
  return { bg, fg: '#FFFFFF', text: initials(name) };
}
