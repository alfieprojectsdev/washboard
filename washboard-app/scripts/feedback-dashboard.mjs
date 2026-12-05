#!/usr/bin/env node
// Read-only feedback viewer, on this machine only (same design as patas's).
//
//   DATABASE_URL=postgres://... npm run feedback
//
// Opens http://127.0.0.1:3200 (PORT overrides). Never deploy this: feedback can
// carry a contact someone left, which is personal data, and the page has no
// login. It listens on 127.0.0.1 only, answers only GET /, and refuses any
// other Host header, so a web page can't reach it through DNS rebinding.
// Production: docs/PRODUCTION_READINESS.md, "Reading feedback".
import { createServer } from 'node:http';
import pg from 'pg';
import { loadFeedback, parseFilter, renderPage } from './feedback-view.mjs';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

// Name the database host (never the credentials), so it's clear whether this
// is production or a local copy.
let source;
try {
  source = `database: ${new URL(process.env.DATABASE_URL).hostname}`;
} catch {
  console.error('DATABASE_URL is not a valid connection string.');
  process.exit(1);
}
console.log(source);

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2, connectionTimeoutMillis: 15000 });
// Neon closes idle connections; without a listener that error would end the process.
db.on('error', (e) => console.error('idle connection dropped:', e.message));
const port = Number(process.env.PORT) || 3200;
const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

createServer(async (req, res) => {
  const headers = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
  };
  const u = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
  if (!hosts.has(req.headers.host ?? '') || req.method !== 'GET' || u.pathname !== '/') {
    res.writeHead(404, headers).end('Not found');
    return;
  }
  try {
    const f = parseFilter(u.searchParams);
    // Render before writeHead: a failed query must still be able to send a 500.
    const html = renderPage(await loadFeedback(db, f), f, source);
    res.writeHead(200, headers).end(html);
  } catch (e) {
    console.error('query failed:', e.message);
    res.writeHead(500, headers).end('Query failed; see the terminal.');
  }
})
  .on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `port ${port} is in use; set PORT to another one` : e.message);
    process.exit(1);
  })
  .listen(port, '127.0.0.1', () => console.log(`feedback: http://127.0.0.1:${port}`));
