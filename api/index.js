// The one Vercel function: every address on the site comes here (see vercel.json).
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config.js';
import { Store } from '../src/store.js';

const config = readConfig(process.env);
const handle = createApp({ config, store: config.missing.length ? null : new Store(config.mongoUri, config.dbName) });

export default { fetch: (request) => handle(request) };
