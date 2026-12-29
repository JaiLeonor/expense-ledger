// Everything the ledger keeps, in MongoDB:
//   expenses  one document per entry (_id is the entry's id)
//   settings  one document, _id "main": salary and budgets
//   backups   one full copy per day the ledger is used, _id "yyyy-mm-dd", newest 30 kept
//   sessions  who is signed in: a hash of the cookie, never the cookie itself
import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';

const KEEP_BACKUPS = 30;
const fromDoc = ({ _id, ...rest }) => ({ ...rest, id: _id });
const toDoc = ({ id, ...rest }) => ({ _id: id, ...rest });

export class Store {
  constructor(uri, dbName) {
    this.uri = uri;
    this.dbName = dbName;
    this.client = null;
    this.backedUp = null;
  }

  /** One shared connection per running function; a failed attempt is retried on the next request. */
  async db() {
    this.client ??= new MongoClient(this.uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 8000, connectTimeoutMS: 8000 })
      .connect()
      .catch((e) => { this.client = null; throw e; });
    return (await this.client).db(this.dbName);
  }

  async close() {
    const client = await this.client;
    this.client = null;
    await client?.close();
  }

  // --- the ledger
  async ledger() {
    const db = await this.db();
    const [settings, expenses] = await Promise.all([
      db.collection('settings').findOne({ _id: 'main' }, { projection: { _id: 0 } }),
      db.collection('expenses').find().sort({ createdAt: 1, _id: 1 }).toArray(),
    ]);
    return { version: 1, settings: settings || {}, expenses: expenses.map(fromDoc) };
  }

  async saveSettings(values) {
    const settings = (await this.db()).collection('settings');
    if (Object.keys(values).length) await settings.updateOne({ _id: 'main' }, { $set: values }, { upsert: true });
    return (await settings.findOne({ _id: 'main' }, { projection: { _id: 0 } })) || {};
  }

  /** Adding twice with the same id saves once, so a retry on a weak connection never doubles an entry. */
  async addExpense(rec, id = randomUUID().replaceAll('-', '').slice(0, 20)) {
    const expenses = (await this.db()).collection('expenses');
    try {
      await expenses.insertOne(toDoc({ ...rec, id }));
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
    return fromDoc(await expenses.findOne({ _id: id }));
  }

  async updateExpense(id, values) {
    const expenses = (await this.db()).collection('expenses');
    const doc = Object.keys(values).length
      ? await expenses.findOneAndUpdate({ _id: id }, { $set: values }, { returnDocument: 'after' })
      : await expenses.findOne({ _id: id });
    return doc && fromDoc(doc);
  }

  async deleteExpense(id) {
    return (await (await this.db()).collection('expenses').deleteOne({ _id: id })).deletedCount === 1;
  }

  // --- backups
  /** Copies the ledger as it stands, once a day, before that day's first change. */
  async dailyBackup(day) {
    if (this.backedUp === day) return;
    const backups = (await this.db()).collection('backups');
    if (!(await backups.findOne({ _id: day }, { projection: { _id: 1 } }))) {
      const data = await this.ledger();
      if (!data.expenses.length && !Object.keys(data.settings).length) return;
      try {
        await backups.insertOne({ _id: day, savedAt: new Date(), data });
      } catch (e) {
        if (e.code !== 11000) throw e;
      }
      const old = await backups.find({}, { projection: { _id: 1 } }).sort({ _id: -1 }).skip(KEEP_BACKUPS).toArray();
      if (old.length) await backups.deleteMany({ _id: { $in: old.map((b) => b._id) } });
    }
    this.backedUp = day;
  }

  async backup(day) {
    return (await (await this.db()).collection('backups').findOne({ _id: day }))?.data ?? null;
  }

  // --- sign-in
  async addSession(hash, email, expiresAt) {
    const sessions = (await this.db()).collection('sessions');
    await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await sessions.insertOne({ _id: hash, email, expiresAt });
  }

  async session(hash) {
    return (await this.db()).collection('sessions').findOne({ _id: hash });
  }

  async renewSession(hash, expiresAt) {
    await (await this.db()).collection('sessions').updateOne({ _id: hash }, { $set: { expiresAt } });
  }

  async endSession(hash) {
    await (await this.db()).collection('sessions').deleteOne({ _id: hash });
  }
}
