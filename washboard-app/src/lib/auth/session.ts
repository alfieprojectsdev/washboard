import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import db from '@/lib/db';
import { PLATFORM_ADMIN, isBranchAdmin, isPlatformAdmin } from './roles';

/**
 * Database-backed sessions for receptionists.
 *
 * The cookie holds only a random 256-bit session ID. Everything else lives in
 * the sessions table, so logout, password changes and user deletion take
 * effect on the next request (a signed JWT could not be revoked that way).
 * Every lookup re-reads the user row, so role and branch changes apply
 * immediately too.
 */

export interface SessionData {
  userId: number;
  branchCode: string;
  username: string;
  name: string;
  email: string | null;
  role: string;
}

export const SESSION_COOKIE_NAME = 'washboard_session';
const SESSION_DURATION = 24 * 60 * 60 * 1000; // 24 hours

function generateSessionId(): string {
  return randomBytes(32).toString('hex');
}

export async function createSession(userData: SessionData): Promise<string> {
  const sessionId = generateSessionId();
  const expiresAt = new Date(Date.now() + SESSION_DURATION);

  await db.query(
    `INSERT INTO sessions (sid, sess, expire, user_id, branch_code)
     VALUES ($1, $2, $3, $4, $5)`,
    [sessionId, JSON.stringify(userData), expiresAt, userData.userId, userData.branchCode]
  );

  return sessionId;
}

/** Returns the stored session payload, or null if missing or expired. */
export async function getSession(sessionId: string): Promise<SessionData | null> {
  try {
    const result = await db.query(`SELECT sess, expire FROM sessions WHERE sid = $1`, [sessionId]);
    if (result.rows.length === 0) {
      return null;
    }

    const { sess, expire } = result.rows[0];
    if (new Date(expire) < new Date()) {
      await destroySession(sessionId);
      return null;
    }

    return (typeof sess === 'string' ? JSON.parse(sess) : sess) as SessionData;
  } catch (err) {
    // Rethrown, not 'no session': callers answer 500, and the dashboard shows
    // 'can't reach the queue' instead of logging staff out during an outage.
    console.error('Error retrieving session:', err);
    throw err;
  }
}

export async function updateSession(sessionId: string, userData: SessionData): Promise<void> {
  const expiresAt = new Date(Date.now() + SESSION_DURATION);
  await db.query(`UPDATE sessions SET sess = $1, expire = $2 WHERE sid = $3`, [
    JSON.stringify(userData),
    expiresAt,
    sessionId,
  ]);
}

export async function destroySession(sessionId: string): Promise<void> {
  await db.query(`DELETE FROM sessions WHERE sid = $1`, [sessionId]);
}

/**
 * Issue a fresh session ID at login and drop the old one, so a session ID
 * planted before login (session fixation) is useless afterwards.
 */
export async function regenerateSession(
  oldSessionId: string | null,
  userData: SessionData
): Promise<string> {
  if (oldSessionId) {
    await destroySession(oldSessionId);
  }
  return createSession(userData);
}

export function getSessionIdFromRequest(request: NextRequest): string | null {
  return request.cookies.get(SESSION_COOKIE_NAME)?.value || null;
}

/**
 * httpOnly keeps the ID away from page scripts. sameSite=lax means the cookie
 * is not sent on cross-site POSTs, which is this app's CSRF protection; it is
 * still sent on top-level GET navigations such as scanning a QR code.
 */
export function setSessionCookie(response: NextResponse, sessionId: string): void {
  response.cookies.set(SESSION_COOKIE_NAME, sessionId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_DURATION / 1000,
    path: '/',
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.delete(SESSION_COOKIE_NAME);
}

/**
 * Resolve a session ID to the current user, re-reading the users table.
 * Used by API routes (via getCurrentUser) and by server pages, which read the
 * cookie through next/headers instead of a NextRequest.
 */
export async function getUserBySessionId(sessionId: string | null | undefined): Promise<SessionData | null> {
  if (!sessionId) {
    return null;
  }

  const sessionData = await getSession(sessionId);
  if (!sessionData) {
    return null;
  }

  try {
    // Branch staff work in their own branch. A platform admin has no branch
    // (branch_code NULL) and works in the one stored on the session row.
    const result = await db.query(
      `SELECT u.user_id, u.username, u.name, u.email, u.role,
              COALESCE(u.branch_code, s.branch_code) AS branch_code,
              b.is_active
       FROM sessions s
       JOIN users u ON u.user_id = s.user_id
       LEFT JOIN branches b ON b.branch_code = COALESCE(u.branch_code, s.branch_code)
       WHERE s.sid = $1 AND u.user_id = $2 AND u.disabled_at IS NULL`,
      [sessionId, sessionData.userId]
    );

    const user = result.rows[0];
    // Deleted, access removed, or (for branch staff) their branch was
    // deactivated: end the session now. Platform admins may work in an
    // inactive branch, so they can reactivate it.
    if (!user || !user.branch_code || (user.role !== PLATFORM_ADMIN && user.is_active === false)) {
      await destroySession(sessionId);
      return null;
    }

    return {
      userId: user.user_id,
      branchCode: user.branch_code,
      username: user.username,
      name: user.name,
      email: user.email,
      role: user.role,
    };
  } catch (err) {
    console.error('Error fetching user from database:', err);
    throw err;
  }
}

export async function getCurrentUser(request: NextRequest): Promise<SessionData | null> {
  return getUserBySessionId(getSessionIdFromRequest(request));
}

/** Deletes expired sessions. Called opportunistically from the login route. */
export async function cleanupExpiredSessions(): Promise<number> {
  const result = await db.query(`DELETE FROM sessions WHERE expire < $1`, [new Date()]);
  return result.rowCount || 0;
}

export async function isAuthenticated(
  request: NextRequest
): Promise<{ authenticated: boolean; session: SessionData | null }> {
  const sessionData = await getCurrentUser(request);
  return sessionData
    ? { authenticated: true, session: sessionData }
    : { authenticated: false, session: null };
}

/**
 * Log a user in on this response: fresh session ID (the old one, if any, is
 * destroyed), cookie set, last_login_at updated. Used by login, invite
 * signup, owner setup and password reset.
 */
export async function startSession(request: NextRequest, response: NextResponse, user: SessionData): Promise<void> {
  const sessionId = await regenerateSession(getSessionIdFromRequest(request), user);
  setSessionCookie(response, sessionId);
  await db.query('UPDATE users SET last_login_at = NOW() WHERE user_id = $1', [user.userId]);
}

type Guarded = { admin: SessionData; denied?: undefined } | { admin?: undefined; denied: NextResponse };

/**
 * For admin-only API routes: the logged-in admin, or the 401/403 response to
 * return. Admins manage the session's branch only: their own, or for a
 * platform admin the working branch.
 */
export async function requireAdmin(request: NextRequest): Promise<Guarded> {
  const user = await getCurrentUser(request);
  if (!user) {
    return { denied: NextResponse.json({ error: 'Unauthorized', code: 'NOT_AUTHENTICATED' }, { status: 401 }) };
  }
  if (!isBranchAdmin(user)) {
    return { denied: NextResponse.json({ error: 'Only the shop owner can do this', code: 'FORBIDDEN' }, { status: 403 }) };
  }
  return { admin: user };
}

/** For platform-admin-only API routes (branches, switching branch). */
export async function requirePlatformAdmin(request: NextRequest): Promise<Guarded> {
  const user = await getCurrentUser(request);
  if (!user) {
    return { denied: NextResponse.json({ error: 'Unauthorized', code: 'NOT_AUTHENTICATED' }, { status: 401 }) };
  }
  if (!isPlatformAdmin(user)) {
    return { denied: NextResponse.json({ error: 'Only a platform admin can do this', code: 'FORBIDDEN' }, { status: 403 }) };
  }
  return { admin: user };
}

/**
 * Where a platform admin starts when they name no existing branch: MAIN if
 * it exists, otherwise the first active branch, otherwise any branch.
 */
export async function defaultBranchCode(): Promise<string | null> {
  const result = await db.query(
    `SELECT branch_code FROM branches
     ORDER BY branch_code = 'MAIN' DESC, is_active IS NOT FALSE DESC, branch_code
     LIMIT 1`
  );
  return result.rows[0]?.branch_code ?? null;
}

/** Receptionists may only act on their own branch. */
export function ensureBranchAccess(user: Pick<SessionData, 'branchCode'>, branchCode: string): boolean {
  return user.branchCode === branchCode.toUpperCase();
}
