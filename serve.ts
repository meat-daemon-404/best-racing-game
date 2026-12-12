// Apex Drift dev server: serves this repository root on port 8080 so the
// game can be played at http://localhost:8080/game/ — plain static files,
// no build step, no network request beyond localhost.

import { createServer } from 'node:http';
import { readFileSync, existsSync, lstatSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT ?? 8080);

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

const server = createServer((req, res) => {
  let url: URL;
  let path: string;
  try {
    url = new URL(req.url ?? '/', 'http://localhost');
    path = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end('bad request');
    return;
  }
  // Keep relative module imports under /game/ and preserve ?shot= and ?seed=.
  if (url.pathname === '/' || url.pathname === '/game') {
    res.writeHead(302, { location: '/game/' + url.search }).end();
    return;
  }
  let file = join(here, path);
  if (!file.startsWith(here) || !existsSync(file)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found\n');
    return;
  }
  // A directory URL serves its index.html.
  if (lstatSync(file).isDirectory()) {
    file = join(file, 'index.html');
    path = `${path.replace(/\/$/, '')}/index.html`;
    if (!existsSync(file)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('not found\n');
      return;
    }
  }
  try {
    const body = readFileSync(file);
    res.writeHead(200, { 'content-type': mime[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('cannot read file\n');
  }
});

server.listen(port, () => {
  console.log(`Apex Drift dev server: http://localhost:${port}/game/`);
});
