// The same checks the ledger's original local program made, plus types for the remaining fields.
export class BadRequest extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const TEXT = ['description', 'category', 'kind', 'note', 'budgetMonth'];
const TIMES = ['createdAt', 'editedAt'];
const SETTINGS = ['budget', 'weeklyBudget', 'monthlyNeeds', 'monthlyWants'];
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function cleanExpense(body, { partial = false } = {}) {
  if (!isObject(body)) throw new BadRequest('expected an object');
  const rec = {};
  if (!partial || 'date' in body) {
    if (!isDate(body.date)) throw new BadRequest('date must be yyyy-mm-dd');
    rec.date = body.date;
  }
  if (!partial || 'amount' in body) {
    if (!Number.isFinite(body.amount) || body.amount <= 0) throw new BadRequest('amount must be a number above zero');
    rec.amount = body.amount;
  }
  for (const k of TEXT) if (k in body) {
    if (typeof body[k] !== 'string') throw new BadRequest(k + ' must be text');
    rec[k] = body[k];
  }
  for (const k of TIMES) if (k in body) {
    if (!Number.isFinite(body[k])) throw new BadRequest(k + ' must be a number');
    rec[k] = body[k];
  }
  if ('example' in body) {
    if (typeof body.example !== 'boolean') throw new BadRequest('example must be true or false');
    rec.example = body.example;
  }
  return rec;
}

export function cleanSettings(body) {
  if (!isObject(body)) throw new BadRequest('expected an object');
  const out = {};
  for (const k of SETTINGS) if (k in body) {
    if (!Number.isFinite(body[k]) || body[k] < 0) throw new BadRequest(k + ' must be a number');
    out[k] = body[k];
  }
  return out;
}

export const isId = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);
