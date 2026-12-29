// Runs the ledger on this computer with made-up data and a stand-in Google: npm run dev
// It never uses the live database: MONGODB_URI from .env is ignored here on purpose.
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config.js';
import { Store } from '../src/store.js';
import { startFakeGoogle } from './fake-google.js';
import { serve } from './serve.js';

const port = Number(process.env.PORT) || 4300;
const config = readConfig({
  MONGODB_URI: process.env.DEV_MONGODB_URI || 'mongodb://127.0.0.1:27018',
  MONGODB_DB: process.env.DEV_MONGODB_DB || 'expense_ledger_dev',
  GOOGLE_CLIENT_ID: 'dev-client', GOOGLE_CLIENT_SECRET: 'dev-secret',
  OWNER_EMAIL: 'owner@example.com', BASE_URL: `http://localhost:${port}`,
});
const { google } = await startFakeGoogle({ port: port + 1, clientId: config.clientId, clientSecret: config.clientSecret, owner: config.ownerEmail });
await serve(createApp({ config, store: new Store(config.mongoUri, config.dbName), google }), port);
console.log(`Ledger (made-up data) at http://localhost:${port}`);
