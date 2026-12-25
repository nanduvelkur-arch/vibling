import { describe, expect, it } from 'vitest';
import { normalizeData } from '../domain/validate';
import type { PlainDate } from '../domain/types';
import { transferText } from './device';
import { packList, readAnyTransfer, receiveLink, unpackList } from './transfer';

const today = '2026-12-22' as PlainDate;
const data = normalizeData({
  workspace: { displayName: 'Sam', defaultCurrency: 'USD' },
  items: [
    { id: 'a', type: 'subscription', title: 'Netflix ✓ é', amount: 1799, currency: 'USD', cadence: { unit: 'month', every: 1 }, startDate: '2026-11-01', dueDate: '2027-01-01' },
    { id: 'b', type: 'trial', title: 'Max', amount: 999, currency: 'USD', cadence: { unit: 'month', every: 1 }, startDate: '2026-12-22', dueDate: '2027-01-05', trialEndsAt: '2027-01-05', cancelByDate: '2027-01-04' },
    { id: 's', type: 'bill', title: 'Sample bill', amount: 100, currency: 'USD', cadence: { unit: 'month', every: 1 }, startDate: '2026-12-01', dueDate: '2027-01-01', sample: true },
  ],
}, today);

describe('moving a list', () => {
  it('packs and unpacks, leaving sample items out', async () => {
    expect(data.items).toHaveLength(3);
    const p = await packList(data);
    expect(p[0]).toBe('z');
    expect(p).toMatch(/^[\w-]+$/);
    const back = await unpackList(p);
    expect(back?.items?.map(i => i.title)).toEqual(['Netflix ✓ é', 'Max']);
    expect(back?.workspace?.displayName).toBe('Sam');
  });
  it('reads a scanned link, a bare list and the clipboard text', async () => {
    const p = await packList(data);
    expect((await readAnyTransfer(receiveLink(p)))?.items).toHaveLength(2);
    expect((await readAnyTransfer(`  ${p}\n`))?.items).toHaveLength(2);
    expect((await readAnyTransfer(transferText(data)))?.items).toHaveLength(3);
  });
  it('refuses anything else', async () => {
    for (const bad of ['', 'hello', 'zzzz', 'j' + btoa('{"x":1}'), 'https://example.com/#/receive/', 'z!!!']) expect(await readAnyTransfer(bad)).toBeNull();
  });
  it('fits a typical list in one QR code', async () => {
    const many = normalizeData({ items: Array.from({ length: 25 }, (_, i) => ({ id: `id${i}xyz`, type: i % 3 ? 'subscription' : 'trial', title: `Service ${i}`, category: 'Streaming', amount: 999 + i, currency: 'USD', cadence: { unit: 'month', every: 1 }, startDate: '2026-12-01', dueDate: '2027-01-01', trialEndsAt: i % 3 ? undefined : '2027-01-01', url: 'https://example.com/account' })) }, today);
    const link = receiveLink(await packList(many));
    console.log('25 items ->', link.length, 'chars');
    expect(link.length).toBeLessThan(2000);
  });
});
