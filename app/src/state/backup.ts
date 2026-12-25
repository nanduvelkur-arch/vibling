import type { AppData, PlainDate } from '../domain/types';
import { download } from '../ui/common';

/**
 * Lists live only in this browser, so a backup file is the safety net. We remember when the last one was made (on this
 * device) to remind people gently once they have a few things tracked.
 */
const LAST = 'vibling.backup.last';
const SNOOZE = 'vibling.backup.snooze';
const DAY = 86400000;

export function backupJson(data: AppData, today: PlainDate) {
  download(`vibling-backup-${today}.json`, JSON.stringify({ ...data, exportedAt: new Date().toISOString() }, null, 2), 'application/json');
  markBackedUp();
}
export function markBackedUp() { try { localStorage.setItem(LAST, String(Date.now())); } catch { /* storage blocked */ } }
export function snoozeBackup(days = 14) { try { localStorage.setItem(SNOOZE, String(Date.now() + days * DAY)); } catch { /* storage blocked */ } }
export function lastBackup(): number { try { return Number(localStorage.getItem(LAST) || 0); } catch { return 0; } }

/** Time for a reminder: 3+ things tracked, no backup in 30 days, and not snoozed. */
export function backupDue(count: number): boolean {
  if (count < 3) return false;
  try { if (Number(localStorage.getItem(SNOOZE) || 0) > Date.now()) return false; } catch { return false; }
  return Date.now() - lastBackup() > 30 * DAY;
}
