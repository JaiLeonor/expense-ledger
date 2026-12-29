// Settings come from environment variables. Anything missing or malformed keeps the whole site shut.
export const DB_NAME = 'expense_ledger';

export function readConfig(env) {
  const text = (name) => String(env[name] || '').trim();
  const config = {
    mongoUri: text('MONGODB_URI'),
    dbName: text('MONGODB_DB') || DB_NAME,
    clientId: text('GOOGLE_CLIENT_ID'),
    clientSecret: text('GOOGLE_CLIENT_SECRET'),
    ownerEmail: text('OWNER_EMAIL').toLowerCase(),
    baseUrl: '',
  };
  const missing = [];
  if (!/^mongodb(\+srv)?:\/\//.test(config.mongoUri)) missing.push('MONGODB_URI');
  if (!config.clientId) missing.push('GOOGLE_CLIENT_ID');
  if (!config.clientSecret) missing.push('GOOGLE_CLIENT_SECRET');
  if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(config.ownerEmail)) missing.push('OWNER_EMAIL');
  try {
    const url = new URL(text('BASE_URL'));
    const local = url.protocol === 'http:' && url.hostname === 'localhost';
    if (url.protocol !== 'https:' && !local) throw new Error('not https');
    config.baseUrl = url.origin;
  } catch {
    missing.push('BASE_URL');
  }
  return { ...config, missing };
}
