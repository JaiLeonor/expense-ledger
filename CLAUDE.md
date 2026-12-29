# expense-ledger — project guide

A private expense ledger for one person, online. The code is public; the entries never are. How to run, deploy and
restore: `README.md`. How to drive it: `docs/feature-map/ledger.md`. Private notes are in `CLAUDE.local.md`, which
stays out of the repo.

## Decisions (don't re-ask)

- 2026-12-29: online, to use from any phone or laptop with internet. The copy on the PC is disregarded once the
  online one is live.
- 2026-12-29: Google sign-in, and only the owner's account gets in (`OWNER_EMAIL`). Our server sends the browser
  to Google and back; no Google script on our pages, no package. Signed in for 90 days from the last visit (Claude's
  choice). A Google project's "test users" list doesn't block anyone for email-only sign-in, so the
  owner check in `src/auth.js` is the only lock.
- 2026-12-29: Vercel Hobby and MongoDB Atlas, both in Hong Kong, database `expense_ledger`.
- 2026-12-29: daily copies in the database (newest 30) and a "Download backup" button, because Atlas's free plan has
  no dependable backups. No offline use.
- 2026-12-29: the design is option 2, "Week planner" (the owner's pick), as drawn: one budget line that fills up
  day by day, then a column per day with its own Add; on phones a day strip, one day's list and a fixed "Add to today".
  Font Instrument Sans. Blue is a need, orange a want, and only wants also say so in words. Adding and editing share
  one sheet. The month view is option 6 (the owner's pick, 2026-12-29):
  the same budget line, one per week, needs only; tapping a week opens it.
- 2026-12-29: the repo is public (the owner's decision), so others can see how it is built. Nothing personal goes into any tracked
  file, commit message or screenshot: no entries, amounts, budgets, addresses or account names.
- Package: `mongodb` only.

## Current status

- 2026-12-29: live. The settings are in Vercel, the new design is deployed, and the real entries were copied into the
  live database (count, totals and every field matched the file). From here on entries are added online only; the
  files of the PC version are still in the repo and on the PC, out of date from the first online entry.
- Still to do: the owner's first real Google sign-in and a look on a real iPhone; commit the branch
  `feat/online-ledger`; then tests (feature first: none run yet beyond the scratch checks), then the bug sweep.

## Rules

- `expenses*.json`, `backups/` and `.env` hold real data or secrets: never commit, print or upload them. Use made-up
  entries for every test and screenshot.
- `npm run dev` ignores `MONGODB_URI` on purpose, so it can't reach the live ledger.
- `vercel link` from this folder may connect the GitHub repo; it is deployed from this PC instead.
