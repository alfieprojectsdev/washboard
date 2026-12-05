// The local feedback viewer (scripts/feedback-view.mjs and the
// scripts/feedback-dashboard.mjs server). Queries run on the same PGlite
// database as the app tests; the server is spawned against a database that
// can't be reached, which is enough to check its Host and method guards.
import { spawn, type ChildProcess } from 'node:child_process';
import { request } from 'node:http';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import db from '@/lib/db';
import { FEEDBACK_DAYS as APP_FEEDBACK_DAYS } from '@/lib/feedback';
import {
  device,
  esc,
  FEEDBACK_DAYS,
  listQuery,
  loadFeedback,
  PAGE_SIZE,
  parseFilter,
  renderPage,
  sender,
} from '../../../scripts/feedback-view.mjs';

const HASH = '$2b$12$'.padEnd(60, 'x');
const filter = (q = '') => parseFilter(new URLSearchParams(q));

async function add(kind: string, message: string, extra: { contact?: string; page?: string; userId?: number } = {}) {
  await db.query(
    `INSERT INTO feedback (kind, message, contact, page, user_agent, user_id, branch_code) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [kind, message, extra.contact ?? null, extra.page ?? null, 'Mozilla/5.0 (Linux; Android 14) Chrome/130', extra.userId ?? null, extra.userId ? 'MAIN' : null]
  );
}

describe('feedback viewer queries', () => {
  let staffId: number;
  beforeEach(async () => {
    await db.query('DELETE FROM feedback');
    await db.query(`DELETE FROM users WHERE username = 'fv_staff'`);
    const u = await db.query(
      `INSERT INTO users (branch_code, username, password_hash, name) VALUES ('MAIN', 'fv_staff', $1, 'Rico Reyes') RETURNING user_id`,
      [HASH]
    );
    staffId = u.rows[0].user_id;
  });

  it('lists newest first with counts per kind and who sent it', async () => {
    await add('problem', 'QR code did not scan', { page: '/book/MAIN/[link]' });
    await add('idea', 'Add a print button', { page: '/dashboard', userId: staffId });
    await add('other', 'Thanks!', { contact: 'm.me/juan' });

    const v = await loadFeedback(db, filter());
    expect(v.rows.map((r: { message: string }) => r.message)).toEqual(['Thanks!', 'Add a print button', 'QR code did not scan']);
    expect(v.counts).toEqual({ problem: 1, idea: 1, other: 1 });
    expect(v.week).toBe(3);
    expect(v.more).toBe(false);
    expect(v.rows.map(sender)).toEqual(['Visitor', 'Rico Reyes (@fv_staff, MAIN)', 'Customer']);
  });

  it('filters by kind and searches message, contact, page and staff name', async () => {
    await add('problem', 'Slow page', { page: '/dashboard', userId: staffId });
    await add('idea', 'Dark mode', { contact: 'juan@example.com' });
    await add('problem', 'Link expired', { page: '/book/MAIN/[link]' });

    expect((await loadFeedback(db, filter('kind=problem'))).rows).toHaveLength(2);
    expect((await loadFeedback(db, filter('q=EXAMPLE.com'))).rows[0].message).toBe('Dark mode');
    expect((await loadFeedback(db, filter('q=/book'))).rows[0].message).toBe('Link expired');
    expect((await loadFeedback(db, filter('q=rico'))).rows[0].message).toBe('Slow page');
    expect((await loadFeedback(db, filter('kind=idea&q=slow'))).rows).toHaveLength(0);
  });

  it('pages with ?before= and says when there is an older page', async () => {
    for (let i = 0; i < PAGE_SIZE + 2; i++) await add('other', `m${i}`);
    const first = await loadFeedback(db, filter());
    expect(first.rows).toHaveLength(PAGE_SIZE);
    expect(first.more).toBe(true);
    const older = await loadFeedback(db, filter(`before=${first.rows.at(-1).id}`));
    expect(older.rows.map((r: { message: string }) => r.message)).toEqual(['m1', 'm0']);
    expect(older.more).toBe(false);
  });

  it('ignores bad filter values and keeps the search parameterised', () => {
    expect(filter('kind=drop&before=-3')).toEqual({ kind: null, q: '', before: null });
    const q = listQuery(filter("q=x'); DROP TABLE feedback;--"));
    expect(q.text).not.toContain('DROP');
    expect(q.params).toEqual(["x'); drop table feedback;--"]);
  });
});

describe('feedback viewer page', () => {
  it('escapes everything a submitter wrote', () => {
    const html = renderPage(
      {
        rows: [{ id: 1, kind: 'problem', message: '<script>alert(1)</script>', contact: '"><img src=x>', page: '/x?<b>', user_agent: null, created_at: new Date(), staff_name: null, staff_username: null, branch_code: null }],
        more: false,
        counts: { problem: 1, idea: 0, other: 0 },
        week: 1,
      },
      filter(),
      'database: localhost'
    );
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<img src=x>');
    expect(html).toContain('&lt;script&gt;');
    expect(esc(`<&>"'`)).toBe('&lt;&amp;&gt;&quot;&#39;');
  });

  it('states the same retention the app enforces', () => {
    expect(FEEDBACK_DAYS).toBe(APP_FEEDBACK_DAYS);
  });

  it('labels common phones and browsers', () => {
    expect(device('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Version/17.0 Mobile Safari/604.1')).toBe('Safari on iOS');
    expect(device('Mozilla/5.0 (Linux; Android 14) [FBAN/EMA;FBAV/400.0]')).toBe('Facebook in-app on Android');
    expect(device(null)).toBe('');
  });
});

describe('scripts/feedback-dashboard.mjs', () => {
  // A port per worker run, so a stray server on one fixed port can't break this.
  const port = 32000 + Math.floor(Math.random() * 2000);
  let child: ChildProcess;
  // node:http, because fetch won't send a Host header of our choosing.
  const get = (p: string, host = `127.0.0.1:${port}`, method = 'GET') =>
    new Promise<number>((resolve, reject) => {
      const r = request({ host: '127.0.0.1', port, path: p, method, headers: { host } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      r.on('error', reject).end();
    });

  beforeAll(async () => {
    const env = { ...process.env, DATABASE_URL: 'postgres://nobody@127.0.0.1:1/none', PORT: String(port) };
    child = spawn(process.execPath, [path.join(process.cwd(), 'scripts', 'feedback-dashboard.mjs')], { env });
    await new Promise<void>((resolve, reject) => {
      child.stdout!.on('data', (d) => String(d).includes('feedback: http') && resolve());
      child.on('exit', (code) => reject(new Error(`exited ${code}`)));
    });
  });
  afterAll(() => {
    child?.kill();
  });

  it('refuses other hosts, methods and paths', async () => {
    expect(await get('/', 'evil.example')).toBe(404);
    expect(await get('/', `127.0.0.1:${port}`, 'POST')).toBe(404);
    expect(await get('/admin')).toBe(404);
  });

  it('reports a database it cannot reach without crashing', async () => {
    expect(await get('/')).toBe(500);
    expect(child.exitCode).toBeNull();
  });

  it('refuses to start without DATABASE_URL', async () => {
    const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(port + 1) };
    delete env.DATABASE_URL;
    const code = await new Promise((resolve) =>
      spawn(process.execPath, [path.join(process.cwd(), 'scripts', 'feedback-dashboard.mjs')], { env }).on('exit', resolve)
    );
    expect(code).toBe(1);
  });
});
