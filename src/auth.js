// Sign in with Google, for one person. Our server sends the browser to Google and back; the code
// Google returns is exchanged server to server, and only OWNER_EMAIL is let in.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const GOOGLE = {
  authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  issuers: ['https://accounts.google.com', 'accounts.google.com'],
};

const DAY = 864e5;
const SESSION_DAYS = 90; // from the last visit
const SIGN_IN_MINUTES = 10;

const random = () => randomBytes(32).toString('base64url');
const sha256 = (text) => createHash('sha256').update(text).digest('base64url');
const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

function readCookie(request, name) {
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return '';
}

/** Why a sign-in didn't work. `reason` picks the sentence shown on the sign-in page. */
export class SignInError extends Error {
  constructor(reason, status, detail) { super(detail || reason); this.reason = reason; this.status = status; }
}

export function createAuth({ config, store, google, now }) {
  const secure = config.baseUrl.startsWith('https:');
  const prefix = secure ? '__Host-' : '';
  const SESSION = prefix + 'session', PENDING = prefix + 'signin';
  const redirectUri = config.baseUrl + '/auth/callback';
  const cookie = (name, value, seconds) =>
    `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? '; Secure' : ''}`;

  async function readIdentity(code, verifier) {
    let response;
    try {
      response = await fetch(google.tokenUrl, {
        method: 'POST',
        body: new URLSearchParams({
          code, client_id: config.clientId, client_secret: config.clientSecret,
          redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier,
        }),
        signal: AbortSignal.timeout(8000),
      });
    } catch (e) {
      throw new SignInError('google', 502, 'Google did not answer: ' + e.name);
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok || typeof body.id_token !== 'string') {
      throw new SignInError('google', 502, `Google refused the code: ${response.status} ${body.error || ''}`);
    }
    // This token came straight from Google over HTTPS in answer to our secret, so Google's docs
    // allow skipping its signature. What it says is still checked below.
    try {
      return JSON.parse(Buffer.from(body.id_token.split('.')[1], 'base64url').toString('utf8'));
    } catch {
      throw new SignInError('google', 502, 'Google sent an unreadable token');
    }
  }

  return {
    /** Step 1: off to Google. */
    start() {
      const pending = [random(), random(), random()];
      const [state, nonce, verifier] = pending;
      const url = new URL(google.authUrl);
      url.search = new URLSearchParams({
        client_id: config.clientId, redirect_uri: redirectUri, response_type: 'code', scope: 'openid email',
        state, nonce, code_challenge: sha256(verifier), code_challenge_method: 'S256', prompt: 'select_account',
      });
      return { location: url.href, cookies: [cookie(PENDING, pending.join('.'), SIGN_IN_MINUTES * 60)] };
    },

    /** Step 2: back from Google. Returns the cookies of a signed-in browser, or throws SignInError. */
    async finish(request, params) {
      const [state, nonce, verifier] = readCookie(request, PENDING).split('.');
      if (!verifier || !same(state, params.get('state') || '')) throw new SignInError('expired', 400);
      if (params.get('error')) throw new SignInError('cancelled', 400);
      const who = await readIdentity(params.get('code') || '', verifier);
      const valid = google.issuers.includes(who.iss) && who.aud === config.clientId
        && typeof who.exp === 'number' && who.exp * 1000 > now() && same(who.nonce, nonce);
      if (!valid) throw new SignInError('google', 502, 'Google token failed its checks');
      if (who.email_verified !== true || String(who.email).toLowerCase() !== config.ownerEmail) {
        throw new SignInError('stranger', 403);
      }
      const token = random();
      await store.addSession(sha256(token), config.ownerEmail, new Date(now() + SESSION_DAYS * DAY));
      return [cookie(SESSION, token, SESSION_DAYS * 86400), cookie(PENDING, '', 0)];
    },

    forgetPending: () => cookie(PENDING, '', 0),

    /** The signed-in session, or null. Each day's first visit extends it to 90 more days. */
    async session(request) {
      const token = readCookie(request, SESSION);
      if (!token) return null;
      const hash = sha256(token);
      const found = await store.session(hash);
      if (!found || found.expiresAt.getTime() <= now() || found.email !== config.ownerEmail) return null;
      const until = now() + SESSION_DAYS * DAY;
      if (until - found.expiresAt.getTime() < DAY) return { cookies: [] };
      await store.renewSession(hash, new Date(until));
      return { cookies: [cookie(SESSION, token, SESSION_DAYS * 86400)] };
    },

    async end(request) {
      const token = readCookie(request, SESSION);
      if (token) await store.endSession(sha256(token));
      return [cookie(SESSION, '', 0)];
    },
  };
}
