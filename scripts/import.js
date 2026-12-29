// Puts a ledger file (expenses.json or a downloaded backup) into the database named by MONGODB_URI.
//   npm run import -- <file>             only into an empty ledger
//   npm run import -- <file> --replace   replaces what is there; the old ledger is saved to a file first
// Prints counts and whether totals match, never the entries themselves.
import { readFileSync, writeFileSync } from 'node:fs';
import { DB_NAME } from '../src/config.js';
import { Store } from '../src/store.js';
import { cleanExpense, cleanSettings, isId } from '../src/validate.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
if (!file || !process.env.MONGODB_URI) {
  console.error('Usage: npm run import -- <file> [--replace], with MONGODB_URI set in .env');
  process.exit(1);
}
const cents = (rows) => rows.reduce((t, x) => t + Math.round(x.amount * 100), 0);
const sorted = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
const byId = (rows) => [...rows].sort((a, b) => (a.id < b.id ? -1 : 1));

const source = JSON.parse(readFileSync(file, 'utf8'));
const settings = cleanSettings(source.settings);
const expenses = source.expenses.map((x, i) => {
  if (!isId(x.id)) throw new Error(`entry ${i + 1} has no usable id`);
  return { ...cleanExpense(x), id: x.id };
});
if (new Set(expenses.map((x) => x.id)).size !== expenses.length) throw new Error('two entries share an id');
if (sorted(byId(expenses)) !== sorted(byId(source.expenses))) throw new Error('the file has fields the ledger does not know');

const store = new Store(process.env.MONGODB_URI, process.env.MONGODB_DB || DB_NAME);
try {
  const db = await store.db();
  const before = await store.ledger();
  if (before.expenses.length) {
    if (!args.includes('--replace')) throw new Error(`the ledger already holds ${before.expenses.length} entries. Add --replace to replace them.`);
    const saved = `expenses-before-import-${Date.now()}.json`;
    writeFileSync(saved, JSON.stringify(before, null, 2));
    console.log('Old ledger saved to', saved);
    await db.collection('expenses').deleteMany({});
  }
  if (expenses.length) await db.collection('expenses').insertMany(expenses.map(({ id, ...x }) => ({ _id: id, ...x })));
  await db.collection('settings').replaceOne({ _id: 'main' }, settings, { upsert: true });

  const after = await store.ledger();
  const match = sorted(byId(after.expenses)) === sorted(byId(expenses)) && sorted(after.settings) === sorted(settings);
  console.log(`In the file: ${expenses.length} entries. In the database: ${after.expenses.length}.`);
  console.log('Totals match:', cents(after.expenses) === cents(expenses), '| every field matches:', match);
  if (!match) process.exitCode = 1;
} finally {
  await store.close();
}
