// washboard-app/src/app/api/auth/login/route.ts
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcrypt';
import db from '@/lib/db';
import { applyRateLimit, loginLimiter } from '@/lib/auth/rate-limit';
import { SessionData, cleanupExpiredSessions, defaultBranchCode, startSession } from '@/lib/auth/session';

/**
 * POST /api/auth/login
 *
 * Authenticates a receptionist user with username, password, and branch code.
 *
 * P0 Security Features:
 * - Rate limiting (5 attempts per 15 minutes)
 * - Session regeneration after successful login (prevents session fixation)
 * - Generic error messages (prevents username enumeration)
 * - bcrypt password comparison
 * - Correct index usage (branch_code, username)
 * - Database-backed session storage
 *
 * Request Body:
 * {
 *   "branch_code": string,   // Branch identifier (e.g., "MAIN")
 *   "username": string,      // Username (case-insensitive)
 *   "password": string       // Plain text password (will be compared with hash)
 * }
 *
 * Response:
 * 200 - { success: true, user: { userId, branchCode, username, name, email, role } }
 * 400 - { error: string, code: string } (missing fields)
 * 401 - { error: "Invalid credentials", code: "INVALID_CREDENTIALS" }
 * 429 - { error: string, code: "RATE_LIMIT_EXCEEDED" }
 * 500 - { error: string, code: "SERVER_ERROR" }
 */
export async function POST(request: NextRequest) {
  try {
    // P0 Security: Apply rate limiting (5 attempts per 15 minutes)
    const rateLimitResult = await applyRateLimit(request, loginLimiter, 'login');
    if (rateLimitResult) {
      return rateLimitResult; // Rate limit exceeded
    }

    const body = await request.json();
    const { branch_code, username, password } = body;

    // Validate required fields
    if (!branch_code || !username || !password) {
      return NextResponse.json(
        {
          error: 'Missing required fields: branch_code, username, password',
          code: 'MISSING_FIELDS',
        },
        { status: 400 }
      );
    }

    // Normalize inputs
    const normalizedBranchCode = branch_code.toUpperCase().trim();
    const normalizedUsername = username.toLowerCase().trim();

    // One query, one bcrypt compare: the branch account with this username,
    // or else a platform admin with it (they belong to no branch and may type
    // any branch code). A branch account wins a name clash, so a platform
    // admin's access always needs the platform admin's own password. Staff of
    // a deactivated branch can't log in.
    const result = await db.query(
      `SELECT u.user_id, u.branch_code, u.username, u.password_hash, u.name, u.email, u.role
       FROM users u
       LEFT JOIN branches b ON b.branch_code = u.branch_code
       WHERE u.username = $2 AND u.disabled_at IS NULL
         AND (u.branch_code = $1 OR u.branch_code IS NULL)
         AND (u.branch_code IS NULL OR b.is_active IS NOT FALSE)
       ORDER BY u.branch_code IS NULL
       LIMIT 1`,
      [normalizedBranchCode, normalizedUsername]
    );

    // P0 Security: Generic error message (prevents username enumeration)
    if (result.rows.length === 0) {
      return NextResponse.json(
        { error: 'Invalid credentials', code: 'INVALID_CREDENTIALS' },
        { status: 401 }
      );
    }

    const user = result.rows[0];

    // P0 Security: bcrypt password comparison
    const isValidPassword = await bcrypt.compare(password, user.password_hash);

    if (!isValidPassword) {
      return NextResponse.json(
        { error: 'Invalid credentials', code: 'INVALID_CREDENTIALS' },
        { status: 401 }
      );
    }

    // A platform admin's working branch: the one they typed if it exists,
    // otherwise the default.
    let branchCode: string | null = user.branch_code;
    if (branchCode === null) {
      const typed = await db.query('SELECT 1 FROM branches WHERE branch_code = $1', [normalizedBranchCode]);
      branchCode = typed.rows.length > 0 ? normalizedBranchCode : await defaultBranchCode();
      if (!branchCode) {
        return NextResponse.json({ error: 'There are no branches yet', code: 'NO_BRANCHES' }, { status: 503 });
      }
    }

    // Prepare user session data (exclude password_hash)
    const userData: SessionData = {
      userId: user.user_id,
      branchCode,
      username: user.username,
      name: user.name,
      email: user.email,
      role: user.role,
    };

    // Nothing else deletes expired sessions (there is no cron), so sweep them
    // here. Logins are rare and the DELETE uses idx_session_expire.
    await cleanupExpiredSessions().catch((err) => console.error('Session cleanup failed:', err));

    // Fresh session ID (prevents session fixation), secure cookie, last_login_at.
    const response = NextResponse.json({ success: true, user: userData }, { status: 200 });
    await startSession(request, response, userData);
    return response;
  } catch (err: unknown) {
    console.error('Login error:', err);

    // Don't expose internal error details to client
    return NextResponse.json(
      {
        error: 'An error occurred during login. Please try again.',
        code: 'SERVER_ERROR',
      },
      { status: 500 }
    );
  }
}
