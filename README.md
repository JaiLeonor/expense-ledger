# Expense Ledger

A private expense ledger for one person, for phones and laptops. Only the Google account in `OWNER_EMAIL` can open it.
The entries live in MongoDB, never in this repo.

- `app/` the two pages: the ledger and the sign-in page
- `api/index.js` the one function Vercel runs; the code is in `src/`
- `scripts/` tools for this computer only, never uploaded

## Run it here, with made-up data

    docker start expense-ledger-mongo   # first time: docker run -d --name expense-ledger-mongo -p 127.0.0.1:27018:27017 mongo:8.0
    npm run dev                         # http://localhost:4300

Sign-in goes to a stand-in Google where you choose who signs in. This never touches the live ledger.

## Put a new version online

    npx --yes vercel@68.6.0 deploy --prod --yes

`.vercelignore` lists what is uploaded. Settings live in Vercel under the names in `.env.example`; if one is
missing, the site stays shut.

## Backups

- "Download backup" in the ledger saves everything as one file.
- The database also keeps a copy for each day the ledger is used, taken before that day's first change (newest 30).
  While signed in, open `/api/backup?date=2026-12-29` to download that day's copy.
- To put a backup back: `npm run import -- <file> --replace`. It saves the current ledger to a file first.
