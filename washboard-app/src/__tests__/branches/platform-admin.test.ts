import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import bcrypt from 'bcrypt';
import db from '@/lib/db';
import { createSession, getUserBySessionId, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { clearRateLimitStore } from '@/lib/auth/rate-limit';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as signup } from '@/app/api/auth/signup/route';
import { POST as tokenCheck } from '@/app/api/auth/token-check/route';
import { POST as resetPassword } from '@/app/api/auth/reset-password/route';
import { GET as listBranches, POST as createBranch } from '@/app/api/branches/route';
import { PATCH as updateBranch } from '@/app/api/branches/[code]/route';
import { POST as inviteBranchAdmin } from '@/app/api/branches/[code]/invites/route';
import { POST as switchBranch } from '@/app/api/session/branch/route';
import { GET as listStaff } from '@/app/api/staff/route';
import { POST as createInvite } from '@/app/api/staff/invites/route';
import { PATCH as updateStaff } from '@/app/api/staff/[userId]/route';
import { POST as createResetLink } from '@/app/api/staff/[userId]/reset-link/route';
import { POST as validateLink } from '@/app/api/magic-links/validate/route';
import { POST as generateLink } from '@/app/api/magic-links/generate/route';
import { POST as submitBooking } from '@/app/api/bookings/submit/route';
import { makeAdmin } from '../../../scripts/make-admin-core.mjs';

const PASSWORD = 'correct horse battery staple';
let ip = 0;

function req(url: string, body?: unknown, { method = 'POST', session }: { method?: string; session?: string } = {}) {
  return new NextRequest(`http://localhost${url}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': `198.51.100.${++ip % 250}`,
      ...(session ? { cookie: `${SESSION_COOKIE_NAME}=${session}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const params = <T,>(value: T) => ({ params: Promise.resolve(value) });
const tokenFrom = (url: string, key: string) => new URLSearchParams(new URL(url).hash.slice(1)).get(key)!;
const sessionFrom = (response: Response) =>
  response.headers.get('set-cookie')!.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`))![1];

type Role = 'admin' | 'receptionist' | 'platform_admin';
interface Account {
  userId: number;
  session: string;
}

/** A user with a live session. Platform admins get `branch` as their working branch. */
async function makeUser(branch: string, username: string, role: Role, password = PASSWORD): Promise<Account> {
  const result = await db.query(
    `INSERT INTO users (branch_code, username, password_hash, name, role)
     VALUES ($1, $2, $3, $4, $5) RETURNING user_id`,
    [role === 'platform_admin' ? null : branch, username, await bcrypt.hash(password, 4), username.toUpperCase(), role]
  );
  const userId = result.rows[0].user_id;
  const session = await createSession({ userId, branchCode: branch, username, name: username, email: null, role });
  return { userId, session };
}

async function makeLink(branch: string, createdBy: number, label: string): Promise<string> {
  const token = `platform-${label}-`.padEnd(128, 'q');
  await db.query(
    `INSERT INTO customer_magic_links (branch_code, token, expires_at, created_by)
     VALUES ($1, $2, NOW() + INTERVAL '1 day', $3)`,
    [branch, token, createdBy]
  );
  return token;
}

let boss: Account; // platform admin, working in MAIN
let owner: Account; // MAIN's only admin
let rico: Account; // MAIN receptionist
let otherAdmin: Account; // OTHER's admin

beforeEach(async () => {
  await clearRateLimitStore();
  await db.query('DELETE FROM account_tokens');
  await db.query('DELETE FROM sessions');
  await db.query('DELETE FROM bookings');
  await db.query('DELETE FROM customer_magic_links');
  await db.query('UPDATE shop_status SET updated_by = NULL');
  await db.query('DELETE FROM users');
  await db.query(`DELETE FROM shop_status WHERE branch_code NOT IN ('MAIN', 'OTHER')`);
  await db.query(`DELETE FROM branches WHERE branch_code NOT IN ('MAIN', 'OTHER')`);
  await db.query(`INSERT INTO branches (branch_code, branch_name) VALUES ('OTHER', 'Other Branch') ON CONFLICT DO NOTHING`);
  await db.query(`INSERT INTO shop_status (branch_code, is_open) VALUES ('OTHER', TRUE) ON CONFLICT DO NOTHING`);
  await db.query(`UPDATE branches SET is_active = TRUE`);
  boss = await makeUser('MAIN', 'boss', 'platform_admin');
  owner = await makeUser('MAIN', 'owner', 'admin');
  rico = await makeUser('MAIN', 'rico', 'receptionist');
  otherAdmin = await makeUser('OTHER', 'olga', 'admin');
});

describe('schema', () => {
  it('ties "no branch" to the platform admin role', async () => {
    await expect(
      db.query(`INSERT INTO users (branch_code, username, password_hash, name, role) VALUES (NULL, 'x1', $1, 'X', 'admin')`, [
        'h'.repeat(60),
      ])
    ).rejects.toThrow(/branch_matches_role/);
    await expect(
      db.query(
        `INSERT INTO users (branch_code, username, password_hash, name, role) VALUES ('MAIN', 'x2', $1, 'X', 'platform_admin')`,
        ['h'.repeat(60)]
      )
    ).rejects.toThrow(/branch_matches_role/);
  });

  it('keeps platform admin usernames unique', async () => {
    await expect(makeUser('MAIN', 'boss', 'platform_admin')).rejects.toThrow(/idx_users_platform_username/);
  });
});

describe('login', () => {
  it('lets a platform admin start in any branch they name, or MAIN', async () => {
    const other = await login(req('/api/auth/login', { branch_code: 'other', username: 'boss', password: PASSWORD }));
    expect(other.status).toBe(200);
    expect((await other.json()).user).toMatchObject({ role: 'platform_admin', branchCode: 'OTHER' });
    expect((await getUserBySessionId(sessionFrom(other)))?.branchCode).toBe('OTHER');

    const unknown = await login(req('/api/auth/login', { branch_code: 'NOPE', username: 'boss', password: PASSWORD }));
    expect((await unknown.json()).user.branchCode).toBe('MAIN');

    const wrong = await login(req('/api/auth/login', { branch_code: 'MAIN', username: 'boss', password: 'not the password!' }));
    expect(wrong.status).toBe(401);
  });

  it('prefers the branch account when a username is in both places', async () => {
    // The app refuses to create such a clash; this covers one made by hand.
    await makeUser('OTHER', 'boss', 'receptionist', 'a different password!!');
    const asBranch = await login(req('/api/auth/login', { branch_code: 'OTHER', username: 'boss', password: PASSWORD }));
    expect(asBranch.status).toBe(401); // the platform admin's password doesn't open the branch account
    const asPlatform = await login(req('/api/auth/login', { branch_code: 'MAIN', username: 'boss', password: PASSWORD }));
    expect((await asPlatform.json()).user.role).toBe('platform_admin');
  });
});

describe('working branch', () => {
  it('switches for platform admins only, and scopes the staff routes to it', async () => {
    const switched = await switchBranch(req('/api/session/branch', { branch_code: 'other' }, { session: boss.session }));
    expect(switched.status).toBe(200);
    expect((await getUserBySessionId(boss.session))?.branchCode).toBe('OTHER');

    const staff = await (await listStaff(req('/api/staff', undefined, { method: 'GET', session: boss.session }))).json();
    expect(staff.staff.map((s: { username: string }) => s.username)).toEqual(['olga']);

    expect((await switchBranch(req('/api/session/branch', { branch_code: 'NOPE' }, { session: boss.session }))).status).toBe(404);
    expect((await switchBranch(req('/api/session/branch', { branch_code: 'OTHER' }, { session: owner.session }))).status).toBe(403);
    expect((await switchBranch(req('/api/session/branch', { branch_code: 'OTHER' }, { session: rico.session }))).status).toBe(403);
    expect((await getUserBySessionId(owner.session))?.branchCode).toBe('MAIN');
  });
});

describe('branches API', () => {
  it('is for platform admins only', async () => {
    for (const session of [undefined, rico.session, owner.session]) {
      const expected = session ? 403 : 401;
      expect((await listBranches(req('/api/branches', undefined, { method: 'GET', session }))).status).toBe(expected);
      expect((await createBranch(req('/api/branches', { branch_code: 'X1', branch_name: 'X' }, { session }))).status).toBe(expected);
      expect((await updateBranch(req('/x', { branch_name: 'Y' }, { method: 'PATCH', session }), params({ code: 'MAIN' }))).status).toBe(
        expected
      );
      expect((await inviteBranchAdmin(req('/x', {}, { session }), params({ code: 'MAIN' }))).status).toBe(expected);
    }
  });

  it('creates a branch with its shop status, and refuses bad or duplicate codes', async () => {
    const created = await createBranch(
      req('/api/branches', { branch_code: ' north ', branch_name: 'North Branch', location: 'Route 9', avg_service_minutes: 25 }, { session: boss.session })
    );
    expect(created.status).toBe(201);
    expect((await created.json()).data.branch).toMatchObject({
      branchCode: 'NORTH',
      branchName: 'North Branch',
      location: 'Route 9',
      avgServiceMinutes: 25,
      isActive: true,
      activeAdmins: 0,
    });
    const status = await db.query(`SELECT is_open FROM shop_status WHERE branch_code = 'NORTH'`);
    expect(status.rows[0].is_open).toBe(true);

    const again = await createBranch(req('/api/branches', { branch_code: 'NORTH', branch_name: 'Again' }, { session: boss.session }));
    expect(again.status).toBe(409);
    for (const code of ['N', 'BAD CODE', 'X'.repeat(21), '../x']) {
      const bad = await createBranch(req('/api/branches', { branch_code: code, branch_name: 'Bad' }, { session: boss.session }));
      expect(bad.status).toBe(400);
    }
    const slow = await createBranch(
      req('/api/branches', { branch_code: 'SLOW', branch_name: 'Slow', avg_service_minutes: 500 }, { session: boss.session })
    );
    expect(slow.status).toBe(400);

    const list = await (await listBranches(req('/api/branches', undefined, { method: 'GET', session: boss.session }))).json();
    expect(list.data.branches.map((b: { branchCode: string }) => b.branchCode)).toEqual(['MAIN', 'NORTH', 'OTHER']);
  });

  it('edits a branch but never its code', async () => {
    const edited = await updateBranch(
      req('/x', { branch_name: 'Main St', location: '', avg_service_minutes: 30 }, { method: 'PATCH', session: boss.session }),
      params({ code: 'main' })
    );
    expect(edited.status).toBe(200);
    expect((await edited.json()).data.branch).toMatchObject({ branchName: 'Main St', location: null, avgServiceMinutes: 30 });

    const recode = await updateBranch(req('/x', { branch_code: 'NEW' }, { method: 'PATCH', session: boss.session }), params({ code: 'MAIN' }));
    expect((await recode.json()).code).toBe('CODE_FIXED');
    expect((await updateBranch(req('/x', { branch_name: 'Z' }, { method: 'PATCH', session: boss.session }), params({ code: 'NOPE' }))).status).toBe(404);
  });

  it("invites a new branch's first admin", async () => {
    await createBranch(req('/api/branches', { branch_code: 'NORTH', branch_name: 'North Branch' }, { session: boss.session }));
    const made = await inviteBranchAdmin(req('/x', { note: 'Nora' }, { session: boss.session }), params({ code: 'NORTH' }));
    expect(made.status).toBe(201);
    const { invite } = (await made.json()).data;
    const token = tokenFrom(invite.url, 'invite');

    const check = await (await tokenCheck(req('/api/auth/token-check', { kind: 'invite', token }))).json();
    expect(check).toMatchObject({ valid: true, branchName: 'North Branch', role: 'admin', note: 'Nora' });
    const joined = await signup(req('/api/auth/signup', { invite_token: token, username: 'nora', name: 'Nora', password: PASSWORD }));
    expect(joined.status).toBe(201);
    expect((await joined.json()).user).toMatchObject({ branchCode: 'NORTH', role: 'admin' });
  });
});

describe('deactivating a branch', () => {
  it("signs out and locks out its staff, but not a platform admin working there", async () => {
    await switchBranch(req('/api/session/branch', { branch_code: 'OTHER' }, { session: boss.session }));
    const off = await updateBranch(req('/x', { is_active: false }, { method: 'PATCH', session: boss.session }), params({ code: 'OTHER' }));
    expect(off.status).toBe(200);

    expect(await getUserBySessionId(otherAdmin.session)).toBeNull();
    expect((await login(req('/api/auth/login', { branch_code: 'OTHER', username: 'olga', password: PASSWORD }))).status).toBe(401);
    expect((await getUserBySessionId(boss.session))?.branchCode).toBe('OTHER');
    expect(await getUserBySessionId(owner.session)).not.toBeNull(); // other branches untouched

    await updateBranch(req('/x', { is_active: true }, { method: 'PATCH', session: boss.session }), params({ code: 'OTHER' }));
    expect((await login(req('/api/auth/login', { branch_code: 'OTHER', username: 'olga', password: PASSWORD }))).status).toBe(200);
  });

  it('stops its booking links, and refuses new ones', async () => {
    const token = await makeLink('OTHER', otherAdmin.userId, 'inactive');
    await updateBranch(req('/x', { is_active: false }, { method: 'PATCH', session: boss.session }), params({ code: 'OTHER' }));

    const checked = await (await validateLink(req('/api/magic-links/validate', { token }))).json();
    expect(checked.data).toMatchObject({ valid: false, error: 'BRANCH_INACTIVE' });
    const booked = await submitBooking(req('/api/bookings/submit', { token, plate: 'ABC123', vehicleMake: 'Toyota', vehicleModel: 'Vios' }));
    expect(booked.status).toBe(403);
    expect((await booked.json()).code).toBe('BRANCH_INACTIVE');

    await switchBranch(req('/api/session/branch', { branch_code: 'OTHER' }, { session: boss.session }));
    const generated = await generateLink(req('/api/magic-links/generate', { branchCode: 'OTHER' }, { session: boss.session }));
    expect(generated.status).toBe(403);
  });

  it('pauses its invite and reset links until it is reactivated', async () => {
    await switchBranch(req('/api/session/branch', { branch_code: 'OTHER' }, { session: boss.session }));
    const { invite } = await (await createInvite(req('/api/staff/invites', {}, { session: boss.session }))).json();
    const token = tokenFrom(invite.url, 'invite');
    await updateBranch(req('/x', { is_active: false }, { method: 'PATCH', session: boss.session }), params({ code: 'OTHER' }));

    expect((await (await tokenCheck(req('/api/auth/token-check', { kind: 'invite', token }))).json()).valid).toBe(false);
    const blocked = await signup(req('/api/auth/signup', { invite_token: token, username: 'pat', name: 'Pat', password: PASSWORD }));
    expect(blocked.status).toBe(403);

    await updateBranch(req('/x', { is_active: true }, { method: 'PATCH', session: boss.session }), params({ code: 'OTHER' }));
    const joined = await signup(req('/api/auth/signup', { invite_token: token, username: 'pat', name: 'Pat', password: PASSWORD }));
    expect(joined.status).toBe(201);
  });
});

describe('staff guards with platform admins', () => {
  it("hides platform admins from a branch admin's staff page", async () => {
    const staff = await (await listStaff(req('/api/staff', undefined, { method: 'GET', session: owner.session }))).json();
    expect(staff.staff.map((s: { username: string }) => s.username).sort()).toEqual(['owner', 'rico']);

    const demote = await updateStaff(req('/x', { active: false }, { method: 'PATCH', session: owner.session }), params({ userId: String(boss.userId) }));
    expect(demote.status).toBe(404);
    const reset = await createResetLink(req('/x', undefined, { session: owner.session }), params({ userId: String(boss.userId) }));
    expect(reset.status).toBe(404);
  });

  it("lets a platform admin remove a branch's only admin, and act as admin there", async () => {
    // The last-admin rule can only ever stop a platform admin: a branch admin
    // acting on someone else is themselves another active admin.
    const removed = await updateStaff(req('/x', { active: false }, { method: 'PATCH', session: boss.session }), params({ userId: String(owner.userId) }));
    expect(removed.status).toBe(200);
    expect(await getUserBySessionId(owner.session)).toBeNull();
    const left = await db.query(`SELECT COUNT(*) AS n FROM users WHERE branch_code = 'MAIN' AND role = 'admin' AND disabled_at IS NULL`);
    expect(Number(left.rows[0].n)).toBe(0);

    const promoted = await updateStaff(req('/x', { role: 'admin' }, { method: 'PATCH', session: boss.session }), params({ userId: String(rico.userId) }));
    expect((await promoted.json()).user).toMatchObject({ role: 'admin', active: true });
  });

  it("can't reach another branch's staff from the working branch", async () => {
    const elsewhere = await updateStaff(req('/x', { active: false }, { method: 'PATCH', session: boss.session }), params({ userId: String(otherAdmin.userId) }));
    expect(elsewhere.status).toBe(404);
  });
});

describe('creating platform admins', () => {
  it('signup keeps platform admin usernames apart from branch usernames', async () => {
    const { invite } = await (await createInvite(req('/api/staff/invites', {}, { session: owner.session }))).json();
    const taken = await signup(
      req('/api/auth/signup', { invite_token: tokenFrom(invite.url, 'invite'), username: 'boss', name: 'B', password: PASSWORD })
    );
    expect(taken.status).toBe(409);

    process.env.OWNER_SETUP_CODE = 'platform-test-code';
    try {
      const clash = await signup(req('/api/auth/signup', { setup_code: 'platform-test-code', username: 'rico', name: 'R', password: PASSWORD }));
      expect(clash.status).toBe(409);
      const made = await signup(req('/api/auth/signup', { setup_code: 'platform-test-code', username: 'alfie', name: 'A', password: PASSWORD }));
      expect(made.status).toBe(201);
      expect((await made.json()).user).toMatchObject({ role: 'platform_admin', branchCode: 'MAIN' });
    } finally {
      delete process.env.OWNER_SETUP_CODE;
    }
  });

  it('make-admin --platform converts a branch account and cancels its reset links', async () => {
    const reset = await (await createResetLink(req('/x', undefined, { session: owner.session }), params({ userId: String(rico.userId) }))).json();

    const converted = await makeAdmin(db, { branch: 'main', username: 'Rico', platform: true });
    expect(converted.ok).toBe(true);
    const row = await db.query(`SELECT role, branch_code FROM users WHERE user_id = $1`, [rico.userId]);
    expect(row.rows[0]).toEqual({ role: 'platform_admin', branch_code: null });
    expect((await getUserBySessionId(rico.session))?.role).toBe('platform_admin'); // their session keeps working, in MAIN

    const used = await resetPassword(req('/api/auth/reset-password', { token: tokenFrom(reset.resetLink.url, 'token'), password: 'a brand new password' }));
    expect(used.status).toBe(403);

    await makeUser('OTHER', 'olga2', 'receptionist');
    await makeUser('MAIN', 'olga2', 'receptionist');
    const clash = await makeAdmin(db, { branch: 'MAIN', username: 'olga2', platform: true });
    expect(clash).toMatchObject({ ok: false });
    expect(clash.message).toContain('OTHER');

    expect((await makeAdmin(db, { branch: 'MAIN', username: 'owner' })).ok).toBe(true); // plain mode unchanged
  });
});
