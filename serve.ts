// Tiny static server for trying BotArena locally (Node 22, no deps).
//
//   node serve.ts          # then open http://localhost:4173
//
// The app itself needs no server and makes no network requests; this is
// only a convenience for desktop Chrome during development.

import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const gameDir = join(dirname(fileURLToPath(import.meta.url)), 'game');
const port = Number(process.env.PORT || 4173);

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

createServer((request, response) => {
  const url = new URL(request.url || '/', 'http://localhost');
  const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
  const filePath = normalize(join(gameDir, pathname));
  if (!filePath.startsWith(gameDir)) {
    response.writeHead(403).end('forbidden');
    return;
  }
  try {
    if (!statSync(filePath).isFile()) throw new Error('not a file');
    response.writeHead(200, {
      'content-type': contentTypes[extname(filePath)] || 'application/octet-stream',
    });
    response.end(readFileSync(filePath));
  } catch {
    response.writeHead(404).end('not found');
  }
}).listen(port, () => {
  console.log('BotArena at http://localhost:' + port + ' (Ctrl+C to stop)');
});
