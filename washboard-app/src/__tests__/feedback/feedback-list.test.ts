import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import db from '@/lib/db';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { GET as listFeedback } from '@/app/api/feedback/list/route';

const HASH = '$2b$10$abcdefghijklmnopqrstuuO3VbCmrfbHqX1bY7n6FhGZ9kqYyWf1bC';

function get(query: string, session?: string) {
  return new NextRequest(`http://localhost/api/feedback/list${query}`, {
    headers: session ? { cookie: `${SESSION_COOKIE_NAME}=${session}` } : {},
  });
}

async function makeUser(branch: string, username: string, role: 'admin' | 'receptionist' | 'platform_admin') {
  const result = await db.query(
    `INSERT INTO users (branch_code, username, password_hash, name, role) VALUES ($1, $2, $3, $4, $5) RETURNING user_id`,
    [role === 'platform_admin' ? null : branch, username, HASH, username.toUpperCase(), role]
  );
  const userId = result.rows[0].user_id;
  return { userId, session: await createSession({ userId, branchCode: branch, username, name: username, email: null, role }) };
}

let boss: { userId: number; session: string };
let owner: { userId: number; session: string };
let rico: { userId: number; session: string };

beforeEach(async () => {
  await db.query('DELETE FROM feedback');
  await db.query('DELETE FROM sessions');
  await db.query('UPDATE shop_status SET updated_by = NULL');
  await db.query('DELETE FROM users');
  await db.query(`INSERT INTO branches (branch_code, branch_name) VALUES ('OTHER', 'Other Branch') ON CONFLICT DO NOTHING`);
  boss = await makeUser('MAIN', 'boss', 'platform_admin');
  owner = await makeUser('MAIN', 'owner', 'admin');
  rico = await makeUser('MAIN', 'rico', 'receptionist');
});

async function addFeedback(kind: string, message: string, extra: { contact?: string; userId?: number; branch?: string; page?: string } = {}) {
  await db.query(
    `INSERT INTO feedback (kind, message, contact, page, user_agent, user_id, branch_code) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [kind, message, extra.contact ?? null, extra.page ?? null, 'Mozilla/5.0 (iPhone) Safari/604.1', extra.userId ?? null, extra.branch ?? null]
  );
}

describe('GET /api/feedback/list', () => {
  it('is for platform admins only', async () => {
    expect((await listFeedback(get(''))).status).toBe(401);
    expect((await listFeedback(get('', rico.session))).status).toBe(403);
    expect((await listFeedback(get('', owner.session))).status).toBe(403);
  });

  it('lists every branch newest first, with sender, device and counts', async () => {
    await addFeedback('problem', 'Queue froze', { userId: rico.userId, branch: 'MAIN' });
    await addFeedback('idea', 'Add SMS', { contact: 'm.me/jen', page: '/book/OTHER/[link]', branch: 'OTHER' });

    const response = await listFeedback(get('', boss.session));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const { data } = await response.json();
    expect(data.items.map((i: { message: string }) => i.message)).toEqual(['Add SMS', 'Queue froze']);
    expect(data.items[0]).toMatchObject({ kind: 'idea', contact: 'm.me/jen', sender: 'Customer', branchCode: 'OTHER', device: 'Safari on iOS' });
    expect(data.items[1].sender).toBe('RICO (@rico, MAIN)');
    expect(data.counts).toEqual({ problem: 1, idea: 1, other: 0 });
    expect(data.week).toBe(2);
    expect(data.more).toBe(false);
  });

  it('filters by kind and text, and pages with before', async () => {
    for (let i = 1; i <= 102; i++) await addFeedback(i % 2 ? 'problem' : 'other', `note ${i}`);
    await addFeedback('idea', 'Dark mode please', { contact: 'ana@example.com' });

    const ideas = (await (await listFeedback(get('?kind=idea', boss.session))).json()).data;
    expect(ideas.items).toHaveLength(1);
    const search = (await (await listFeedback(get('?q=EXAMPLE.COM', boss.session))).json()).data;
    expect(search.items.map((i: { message: string }) => i.message)).toEqual(['Dark mode please']);
    const bogus = (await (await listFeedback(get('?kind=bogus', boss.session))).json()).data;
    expect(bogus.items).toHaveLength(100); // unknown kind means all

    const first = (await (await listFeedback(get('', boss.session))).json()).data;
    expect(first.items).toHaveLength(100);
    expect(first.more).toBe(true);
    const last = first.items[99].id;
    const second = (await (await listFeedback(get(`?before=${last}`, boss.session))).json()).data;
    expect(second.items).toHaveLength(3);
    expect(second.more).toBe(false);
    expect(second.items.every((i: { id: number }) => i.id < last)).toBe(true);
  });
});
