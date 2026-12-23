// Static, loopback-only demo. Serve only public inference assets.
import http from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const types = {
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.rgba': 'application/octet-stream',
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.tflite': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.pdf': 'application/pdf',
  '.xml': 'application/xml; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.sha256': 'text/plain; charset=utf-8',
  '.bib': 'application/x-bibtex',
  '.ris': 'application/x-research-info-systems',
};
const port = Number(process.env.PORT ?? 8044);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Invalid port.');
const prefix = process.env.DEMO_PREFIX || '/';
if (!/^\/(?:[a-z0-9-]+\/)?$/.test(prefix)) throw Error('Invalid URL prefix.');
const server = http.createServer(async (req, res) => {
  const done = (status, body) => {
    res.writeHead(status);
    res.end(body);
  };
  if (!['GET', 'HEAD'].includes(req.method)) return done(405);
  if (!['127.0.0.1', 'localhost'].some((h) => req.headers.host === h + ':' + server.address().port))
    return done(403);
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; img-src 'self' blob:; object-src 'none'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
  try {
    const reqPath = new URL(req.url, 'http://127.0.0.1').pathname;
    if (!reqPath.startsWith(prefix)) return done(404);
    let name = reqPath.slice(prefix.length);
    if (!name || name === 'index.html') name = 'demo/index.html';
    if (['paper/', 'publications/', 'data/'].includes(name)) name += 'index.html';
    const trial = /^research\/pairs\/6217-(?:refit|covers|mixed)\/correction\.tflite$/.test(name);
    const resource = ['llms.txt', 'sitemap.xml', 'publications/index.html', 'data/index.html',
      'data/occlusion.csv', 'data/occlusion.csv.sha256'].includes(name);
    if ((!resource && !trial && !/^(?:demo|assets|src|paper)\/[a-zA-Z0-9._\/-]+$/.test(name)) || name.includes('..'))
      return done(404);
    const type = types[extname(name)];
    if (!type) return done(404);
    const path = resolve(root, name);
    if (!path.startsWith(root + sep) || (await realpath(path)) !== path) return done(404);
    const bytes = await readFile(path);
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', bytes.length);
    done(200, req.method === 'HEAD' ? undefined : bytes);
  } catch {
    done(404);
  }
});
server.listen(port, '127.0.0.1', () =>
  console.log('StrandKit demo at http://127.0.0.1:' + server.address().port + prefix),
);
