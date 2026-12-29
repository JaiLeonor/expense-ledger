// A stand-in for Google sign-in, for this computer only. It follows the same steps as Google and lets
// you pick who signs in. The live site can't reach it: api/index.js always uses the real Google.
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

export async function startFakeGoogle({ port, clientId, clientSecret, owner }) {
  const codes = new Map();
  const base = `http://localhost:${port}`;
  const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const link = (q, extra, text) => `<p><a href="/approve?${new URLSearchParams({ ...q, ...extra })}">${text}</a></p>`;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, base);
    const q = Object.fromEntries(url.searchParams);
    if (url.pathname === '/auth') {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end('<title>Stand-in Google</title><h1>Stand-in Google</h1>' + link(q, { as: owner }, 'Owner')
        + link(q, { as: 'stranger@example.com' }, 'Stranger') + link(q, { as: owner, unverified: 1 }, 'Owner, email not verified') + link(q, { cancel: 1 }, 'Cancel'));
    }
    if (url.pathname === '/approve') {
      const back = new URL(q.redirect_uri);
      back.searchParams.set('state', q.state);
      if (q.cancel) back.searchParams.set('error', 'access_denied');
      else {
        const code = randomUUID();
        codes.set(code, q);
        back.searchParams.set('code', code);
      }
      return res.writeHead(302, { location: back.href }).end();
    }
    if (url.pathname === '/token' && req.method === 'POST') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const p = Object.fromEntries(new URLSearchParams(raw));
      const asked = codes.get(p.code);
      codes.delete(p.code);
      const ok = asked && p.client_id === clientId && p.client_secret === clientSecret && p.redirect_uri === asked.redirect_uri
        && p.grant_type === 'authorization_code'
        && createHash('sha256').update(p.code_verifier || '').digest('base64url') === asked.code_challenge;
      res.writeHead(ok ? 200 : 400, { 'content-type': 'application/json' });
      if (!ok) return res.end('{"error":"invalid_grant"}');
      const claims = {
        iss: base, aud: clientId, sub: '1', email: asked.as, email_verified: !asked.unverified,
        nonce: asked.nonce, exp: Math.floor(Date.now() / 1000) + 3600, ...JSON.parse(asked.claims || '{}'),
      };
      return res.end(JSON.stringify({ id_token: `${b64({ alg: 'none' })}.${b64(claims)}.x` }));
    }
    res.writeHead(404).end();
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
  return { server, google: { authUrl: base + '/auth', tokenUrl: base + '/token', issuers: [base] } };
}
