// Runs the site on this computer: turns Node's requests into the web requests the function gets on Vercel.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';

const PUBLIC = { '/google-light.png': 'image/png', '/google-dark.png': 'image/png', '/apple-touch-icon.png': 'image/png', '/icon.svg': 'image/svg+xml' };

export function serve(handle, port) {
  const server = createServer(async (req, res) => {
    try {
      if (PUBLIC[req.url]) {
        res.writeHead(200, { 'content-type': PUBLIC[req.url] });
        return res.end(await readFile(new URL('../public' + req.url, import.meta.url)));
      }
      const hasBody = !['GET', 'HEAD'].includes(req.method);
      const response = await handle(new Request(`http://localhost:${port}${req.url}`, {
        method: req.method, headers: req.headers, ...(hasBody ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
      }));
      const headers = Object.fromEntries(response.headers);
      const cookies = response.headers.getSetCookie();
      if (cookies.length) headers['set-cookie'] = cookies;
      res.writeHead(response.status, headers);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (e) {
      console.error(e);
      res.writeHead(500).end();
    }
  });
  return new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', () => resolve(server)));
}
