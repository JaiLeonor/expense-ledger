// Every request to the site: the sign-in pages, the ledger page and its API.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createAuth, GOOGLE, SignInError } from './auth.js';
import { BadRequest, cleanExpense, cleanSettings, isDate, isId } from './validate.js';

const MAX_BODY = 64 * 1024;
const page = (name) => readFileSync(new URL('../app/' + name, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const LEDGER = page('ledger.html');
const SIGN_IN = page('sign-in.html');

const MESSAGES = {
  stranger: "That Google account can't open this ledger.",
  cancelled: 'Sign-in was cancelled.',
  expired: 'That sign-in took too long or was started in another tab. Try again.',
  google: "Google sign-in didn't work this time. Try again.",
  offline: "The ledger can't reach its saved entries right now. Try again in a minute.",
  closed: "This ledger isn't set up yet.",
};

// Only the page's own inline script may run, named by its hash.
const scriptHashes = [...LEDGER.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`).join(' ');
const CSP = [
  "default-src 'none'", `script-src ${scriptHashes}`, "style-src 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com', "img-src 'self'", "connect-src 'self'", "form-action 'self'",
  "base-uri 'none'", "frame-ancestors 'none'", "require-trusted-types-for 'script'",
].join('; ');
const HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), geolocation=(), microphone=()',
  'x-robots-tag': 'noindex, nofollow',
};

function respond(status, body, headers = {}, cookies = []) {
  const all = new Headers({ ...HEADERS, ...headers });
  for (const c of cookies) all.append('set-cookie', c);
  return new Response(body, { status, headers: all });
}
const json = (status, value) => respond(status, JSON.stringify(value), { 'content-type': 'application/json; charset=utf-8' });
const html = (status, body, cookies) =>
  respond(status, body, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': CSP }, cookies);
const redirect = (location, cookies) => respond(303, null, { location }, cookies);

function signInPage(status = 200, reason = '', cookies = []) {
  const message = MESSAGES[reason] ? `<p class="msg" role="alert">${MESSAGES[reason]}</p>` : '';
  const body = SIGN_IN.replace('<!--message-->', message);
  return html(status, reason === 'closed' ? body.replace(/<a class="google"[\s\S]*?<\/a>/, '') : body, cookies);
}

async function readJson(request) {
  if (!(request.headers.get('content-type') || '').includes('application/json')) throw new BadRequest('expected JSON');
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw new BadRequest('request too large', 413);
  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BODY) throw new BadRequest('request too large', 413);
  try { return JSON.parse(text); } catch { throw new BadRequest('expected JSON'); }
}

const manilaDay = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });

export function createApp({ config, store, google = GOOGLE, now = Date.now, log = console }) {
  if (config.missing.length) {
    log.error('The ledger stays closed. Missing or wrong settings: ' + config.missing.join(', '));
    return async () => signInPage(503, 'closed');
  }
  const auth = createAuth({ config, store, google, now });

  async function api(request, method, url) {
    const path = url.pathname;
    // A failed backup is logged but never blocks the ledger itself.
    const backUp = () => store.dailyBackup(manilaDay(now())).catch((e) => log.error('Daily backup failed:', e.name, e.message));

    if (path === '/api/data' && method === 'GET') {
      await backUp();
      return json(200, await store.ledger());
    }
    if (path === '/api/backup' && method === 'GET') {
      const day = url.searchParams.get('date');
      if (day !== null && !isDate(day)) throw new BadRequest('date must be yyyy-mm-dd');
      const data = day ? await store.backup(day) : await store.ledger();
      if (!data) return json(404, { error: 'no backup for that day' });
      return respond(200, JSON.stringify(data, null, 2), {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': `attachment; filename="expenses-${day || manilaDay(now())}.json"`,
      });
    }
    if (path === '/api/settings' && method === 'PUT') {
      const values = cleanSettings(await readJson(request));
      await backUp();
      return json(200, await store.saveSettings(values));
    }
    if (path === '/api/expenses' && method === 'POST') {
      const body = await readJson(request);
      const rec = cleanExpense(body);
      if (body.id !== undefined && !isId(body.id)) throw new BadRequest('id is not valid');
      await backUp();
      return json(201, await store.addExpense(rec, body.id));
    }
    const id = path.startsWith('/api/expenses/') ? path.slice('/api/expenses/'.length) : '';
    if (isId(id) && method === 'PATCH') {
      const values = cleanExpense(await readJson(request), { partial: true });
      await backUp();
      const rec = await store.updateExpense(id, values);
      return rec ? json(200, rec) : json(404, { error: 'not found' });
    }
    if (isId(id) && method === 'DELETE') {
      await backUp();
      return (await store.deleteExpense(id)) ? json(200, { ok: true }) : json(404, { error: 'not found' });
    }
    return json(404, { error: 'not found' });
  }

  async function route(request, method, url) {
    const path = url.pathname;
    if (method !== 'GET' && request.headers.get('origin') !== config.baseUrl) return json(403, { error: 'forbidden' });

    if (path === '/auth/google' && method === 'GET') {
      const { location, cookies } = auth.start();
      return redirect(location, cookies);
    }
    if (path === '/auth/callback' && method === 'GET') {
      try {
        return redirect('/', await auth.finish(request, url.searchParams));
      } catch (e) {
        if (!(e instanceof SignInError)) throw e;
        if (e.reason === 'google') log.error('Sign-in failed:', e.message);
        return signInPage(e.status, e.reason, [auth.forgetPending()]);
      }
    }
    if (path === '/auth/signout' && method === 'POST') return redirect('/', await auth.end(request));

    const session = await auth.session(request);
    let response;
    if (path === '/' && method === 'GET') response = session ? html(200, LEDGER) : signInPage();
    else if (!session) response = path.startsWith('/api/') ? json(401, { error: 'signed out' }) : redirect('/');
    else if (path.startsWith('/api/')) response = await api(request, method, url);
    else response = redirect('/');
    for (const c of session?.cookies || []) response.headers.append('set-cookie', c);
    return response;
  }

  return async function handle(request) {
    const url = new URL(request.url);
    const head = request.method === 'HEAD';
    try {
      const response = await route(request, head ? 'GET' : request.method, url);
      return head ? new Response(null, response) : response;
    } catch (e) {
      if (e instanceof BadRequest) return json(e.status, { error: e.message });
      log.error('Request failed:', request.method, url.pathname, e.name, e.message);
      return url.pathname.startsWith('/api/') ? json(500, { error: 'the ledger could not do that' }) : signInPage(500, 'offline');
    }
  };
}
