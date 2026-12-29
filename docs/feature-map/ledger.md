# Ledger and sign-in

- **Reach it:** `npm run dev`, then http://localhost:4300 (needs the `expense-ledger-mongo` container).
- **Accounts:** the stand-in Google offers Owner, Stranger, an unverified owner and Cancel. Only Owner gets in.
- **Made-up entries:** `MONGODB_URI=mongodb://127.0.0.1:27018 MONGODB_DB=expense_ledger_dev node scripts/import.js <file>`.
- **Add:** the Add button under a day (900px and wider) or "Add to today" (phones, `#ctaBtn`) opens the sheet
  (`#sheet`, form `#entry`). The date under the title can be changed.
- **Edit and delete:** tap an entry (`.k` in the columns, `.r` in the lists). Delete asks once more on the same button.
- **Find:** search and category in the top bar on a laptop, under "Find an entry" on a phone. Tapping a category under
  "Where this week went" filters too.
- **Budgets:** "Change" by the budget line sets the weekly budget in Week and the salary in Month.
- **Footer:** currency, Export CSV (the week or month on screen), Download backup, Sign out.

## Traps

- The page and the API are one function; Vercel serves only `public/` by itself.
- The page's script is allowed by its hash, worked out when the server starts: restart after editing `app/ledger.html`.
- Changes are refused without the site's own `Origin` header, so `curl` needs `-H "Origin: http://localhost:4300"`.
- A `#` in the database password cuts `MONGODB_URI` off in `.env` (the rest reads as a comment), and the site then
  says it can't reach its saved entries. Percent-encode the password.
- Any path under `/api/` answers 401 "signed out" without a session; every other unknown path goes back to `/`.
- Rent and utilities are needs, but the weekly budget leaves them out; the month counts them.
- The page opens on the current week: to look at made-up entries from another week, use the arrows or set the browser clock.
