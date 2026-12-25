import { describe, expect, it } from 'vitest';
import { hashName, initials, inkFor, monogramFor } from './monogram';

const lum = (hex: string) => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

describe('monograms', () => {
  it('knows popular services', () => {
    expect(monogramFor('Netflix')).toMatchObject({ bg: '#E50914', text: 'N' });
    expect(monogramFor('Spotify Premium').bg).toBe('#1ED760');
    expect(monogramFor('ChatGPT Plus').text).toBe('AI');
    expect(monogramFor('Adobe Creative Cloud').text).toBe('A');
    expect(monogramFor('iCloud+').glyph).toBe('cloud');
  });
  it('gives everyday bills an icon', () => {
    expect(monogramFor('Gym membership').glyph).toBe('gym');
    expect(monogramFor('Rent').glyph).toBe('home');
    expect(monogramFor('Electric bill').glyph).toBe('bolt');
  });
  it('is stable for the same name and varies across names', () => {
    expect(monogramFor('Notion Plus')).toEqual(monogramFor('notion plus'));
    expect(hashName('a')).toBe(hashName('a'));
    const colours = new Set(['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel'].map(n => monogramFor(n).bg));
    expect(colours.size).toBeGreaterThan(4);
  });
  it('makes good initials', () => {
    expect(initials('Planet Fitness')).toBe('PF');
    expect(initials('figma')).toBe('F');
    expect(initials('Plan 2')).toBe('P');
    expect(initials('  ')).toBe('?');
    expect(initials('école')).toBe('É');
  });
  it('keeps every letter readable', () => {
    const names = ['Netflix', 'Spotify', 'Hulu', 'Amazon Prime', 'Canva', 'Duolingo', 'Grammarly', 'Instacart', 'Audible', 'Zzz random', 'Another thing', 'Rent', 'Water'];
    for (const n of names) {
      const m = monogramFor(n);
      expect(ratio(m.bg, m.fg), `${n}: ${m.fg} on ${m.bg}`).toBeGreaterThanOrEqual(2.9);
    }
    expect(inkFor('#1ED760')).toBe('#111114');
    expect(inkFor('#E50914')).toBe('#FFFFFF');
    for (let i = 0; i < 200; i++) { const m = monogramFor(`name ${i}`); expect(ratio(m.bg, m.fg)).toBeGreaterThanOrEqual(4.5); }
  });
});
