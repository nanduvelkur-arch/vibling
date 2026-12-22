# Vibling Next: engineering overview

Vibling Next is a rebuild of the Vibling tracker as a React 19 + TypeScript app. It tracks free trials, subscriptions and bills, warns you before you're charged, and puts every deadline on a calendar. It's a static single-page app with no backend: state lives in `localStorage`. It's published at `/next/` next to the original site, so the two can be compared before one replaces the other.

```
npm install
npm run dev        # local dev server
npm test           # 23 domain tests (Vitest)
npm run build      # type-check + production build into dist/
```

Add `?today=2026-12-29` to the URL to pin "today", which is useful for demos and for checking month and year boundaries.

## Layout

```
src/
  domain/          Pure TypeScript, no React. Everything that can be wrong is here, and tested.
    types.ts         PaymentItem, Cadence, Preferences, AppData…
    dates.ts         Plain-date ("YYYY-MM-DD") arithmetic
    recurrence.ts    Charge schedules, next due date, monthly equivalents
    selectors.ts     Phases, calendar events, KPIs, filtering
    money.ts         Integer cents, parsing, Intl formatting
    ics.ts           iCalendar export (RRULE, VALARM, folding, escaping)
    csv.ts           CSV export/import (RFC 4180, formula-injection safe)
    validate.ts      Defensive loading of anything untrusted
    sample.ts        Sample data dated relative to today
    domain.test.ts
  state/
    store.tsx        Reducer + persistence + undo + cross-tab sync + notifications
    ui.tsx           Shared view state (selected day, filters, open panel)
  ui/                Reusable components: drawer/dialog, calendar, item form, panels
  pages/             My Payments, Calendar, Cash flow, Forum, About, Help, Admin (Settings for visitors)
  styles.css         Design tokens + components, light/dark/density via CSS variables
```

## Key decisions

**Dates are calendar dates, not instants.** A bill due "on the 1st" is due on the 1st wherever you are. Storing timestamps would shift it by a day for anyone west of UTC. Dates are stored as `"YYYY-MM-DD"` strings with a branded `PlainDate` type, and all arithmetic goes through `Date.UTC` day numbers, which have no daylight-saving gaps. The local time zone is read in exactly one place: `todayLocal()`.

**Recurring charges are computed from an anchor, never by stepping.** The k-th charge is `anchor + k × interval`, with the anchor's day clamped to each month's length. Stepping from the previous charge would drift (Jan 31 → Feb 28 → Mar 28 …). Computing from the anchor gives Jan 31 → Feb 28 → Mar 31 → Apr 30. `chargesBetween` skips straight to the requested window, so an item anchored years ago is still cheap to query.

**Auto-renew vs manual.** Auto-renewing items roll forward on their own. Manual items ("I pay it myself") keep a `paidThrough` date. The next due date is the first charge after it, which can be in the past, and that's what "overdue" means. Marking paid moves `paidThrough`, never the anchor, so the schedule can't drift.

**Stored status vs derived phase.** Only `active | cancelled | paid` is stored. Badges such as *Trial ending soon*, *Cancel today*, *Now charging* and *Overdue* come from `phaseOf(item, today)`, so they're always current and nothing has to be updated at midnight.

**One event stream feeds every view.** `eventsBetween()` produces the cancel-by, trial-end, payment and done events used by the mini calendar, the full month, the agenda, the Coming Up feed, the list highlighting and the "due in 7 days" KPI. They can't disagree, and the calendar legend maps one-to-one to `EventKind`.

**Money is integer minor units.** Amounts are cents (or yen) as integers, formatted only at the edges with `Intl.NumberFormat`. Totals are grouped by currency and never added across currencies, because there's no exchange-rate source.

**The math is visible.** "Monthly" means average monthly cost: yearly ÷ 12, quarterly ÷ 3, weekly × 52 ÷ 12. One-time items are excluded. Running trials aren't counted until they convert. "Saved by cancelling" locks in the monthly amount on the day of cancellation, so editing a price later doesn't rewrite history. Both KPI cards have a "How it's calculated" breakdown.

**The 7-day window** is today plus the next six days (`addDays(today, 6)`, inclusive), plus any overdue manual charges. Day arithmetic makes December → January crossings ordinary.

**Calendar export is RFC 5545-correct.** Items become all-day events. Alarms are relative to local midnight, so "9 am the morning before" is `-PT15H`. A plain `BYMONTHDAY=31` would *skip* short months, so month-end anchors use `BYMONTHDAY=28,29,30,31;BYSETPOS=-1`, which matches the app's own clamping. UIDs are stable, so re-importing updates events instead of duplicating them. The app can't offer a live subscription feed because it has no server, and the export dialog says so.

**Persistence and safety.**
- The whole app state is one serialisable `AppData` object, saved after every reducer change. That makes export, import, undo (snapshot and restore) and cross-tab sync (the `storage` event) a few lines each.
- Everything loaded (storage, JSON backups, CSV) goes through `normalize*`: invalid fields get defaults, unusable rows are dropped, and corrupt storage starts fresh instead of crashing.
- CSV export prefixes cells starting with `= + - @`, so spreadsheets don't execute them.

**UX choices.**
- The add/edit form is a slide-over drawer (a bottom sheet on phones). It shows a live plain-English summary ("Cancel by Mon, Jan 4 to pay nothing… we'll remind you Sun, Jan 3 and Mon, Jan 4") so dates can be checked before saving.
- Destructive actions use toasts with Undo instead of confirmation dialogs. "Clear all" is the exception and asks first.
- KPI cards are buttons: they filter the list, and pressing again clears the filter.
- Legend markers differ by *shape* (◆ ▲ ● ✓) as well as colour, for colour-blind users and print.
- Keyboard: `N` adds an item, `/` searches, `G` then a letter switches pages, and `Esc` closes panels. Drawers and dialogs trap focus and return it on close.
- Theme (light, dark, auto) and density are CSS variables on `<html>`. A tiny inline script applies the saved theme before first paint.
- Figures use `tabular-nums` throughout.

## Publishing

This app is the main site. `scripts/build-site.sh` builds it into `site/` and puts the classic single-file site (`web/`)
at `site/classic/`. GitHub Pages, Vercel and the desktop app all use that script.

- **Old links.** Policy and download pages (`#terms`, `#privacy`, `#refunds`, `#contact`, `#get`) are this app's own pages
  (`pages/Legal.tsx`, business details from `site.json`). `main.tsx` forwards only classic-only pages (`#forum`,
  `#code`, `#start`) to `classic/`; `#money` opens `#/cashflow`. `#trials` maps to My payments. `site/next/` redirects to the root, hash kept.
- **Classic data.** On a first visit with nothing saved, `domain/legacy.ts` converts the classic list
  (`localStorage['trialTracker.v1']`). Otherwise the list starts empty; sample data loads only on request. Admin, then Classic Vibling, can bring it over later too.
  The classic Cash flow numbers (`trialTracker.v1.money`) come over once into `AppData.money`. Data saved before
  `examplesCleared` existed has its automatic example items removed once.
- **Cash flow.** `domain/cashflow.ts` (amount parsing, monthly totals, avalanche payoff, 12-month buckets, all tested)
  and `pages/CashFlow.tsx`. Money amounts there are dollars, not cents, to match the classic format.
- **Service workers.** `public/sw.js` sits at the address the classic worker used, so browsers replace it. On first
  activation it deletes the classic cache (`vibling-v5`) and reloads open tabs. The classic site at `/classic/` has its own
  worker and cache (`vibling-classic-*`), and each worker removes only its own old caches.

- **Calendar link.** `state/calendarLink.ts` keeps a random feed id and a separate random key in
  `localStorage['vibling.calendarLink.v1']` (never in backups). While linked, `useCalendarAutoSync` uploads
  `buildIcs(active, …, { feed: true })` 1.5 s after any change, skipping uploads when nothing but the timestamp changed,
  and retries every 5 minutes after a failure. The server is `api/cal.js` (Vercel function, no dependencies; tests in
  `scripts/test-api.cjs`, run by `build-site.sh`): `GET /cal/<id>.ics` (rewrite in `vercel.json`), `PUT`/`DELETE
  /api/cal?id=` with `Authorization: Bearer <key>`. It stores `{ sha256(key), ics, at }` in Upstash Redis over REST,
  checks the upload looks like a calendar file (size, line shapes, event count) and answers 503 until the database is
  connected. `sw.js` leaves `/cal/` and `/api/` to the network.

- **Forum and owner.** `api/forum.js` (posts, replies, pin, answered, delete) and `api/owner.js` (passcode → 30-day
  HMAC token in `X-Owner-Token`) share helpers in `api/_lib.js` and the same Upstash store. Keys: `f:ids` (zset by last
  activity), `f:p:<id>`, `f:r:<id>` (list), `f:pinned`. Authors get a random key (only its hash is stored) to delete their
  own posts. Rate limits per IP and per day; honeypot field `website`. Tests: `scripts/test-forum.cjs` with
  `scripts/fake-redis.cjs`. Client: `state/owner.ts` (the owner hash in `site.json` is checked first, then a token is
  fetched), `pages/Forum.tsx` (`#/forum`, `#/forum/<id>`). The Admin tab reads "Settings" unless the owner is signed in.
- **iPhone and iPad.** `state/device.ts`: standalone detection (`data-standalone` on `<html>`), `storage.persist()`,
  notifications through `registration.showNotification` (required in iOS Home Screen apps), and a copy/paste
  transfer (`VIBLING-LIST-1:` + base64 JSON), because Home Screen apps don't share storage with Safari.
  `ui/InstallHint.tsx` shows the Add to Home Screen tip in Safari. Inputs are 16px on touch screens so iOS doesn't zoom.
- **Look.** Solid surfaces, 1px borders, small radii, no gradients or backdrop blur (the "Plain look" block at the end
  of `styles.css` overrides earlier component rules). The top bar and phone tab bar are full-width and respect safe areas.

## Not done yet
- No accounts or sync between devices. Linked calendars update only while the app is open on the linking device.
- Browser notifications fire only while a tab is open. Calendar alarms are the reliable reminder, and the UI says so.
