import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';
import { getSessionIdFromRequest, requirePlatformAdmin } from '@/lib/auth/session';
import { normaliseBranchCode } from '@/lib/branches';

/**
 * POST /api/session/branch  { branch_code } (platform admins only)
 *
 * Switches the platform admin's working branch: the branch every queue,
 * link, shop status and staff route acts on for this login. Stored on the
 * session row, so it applies to every tab of this login. Inactive branches
 * are allowed, so they can be inspected and reactivated.
 */
export async function POST(request: NextRequest) {
  const { denied } = await requirePlatformAdmin(request);
  if (denied) return denied;

  let body: { branch_code?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body', code: 'VALIDATION_ERROR' }, { status: 400 });
  }
  const code = normaliseBranchCode(body.branch_code);
  const branch = await db.query('SELECT branch_code, branch_name FROM branches WHERE branch_code = $1', [code]);
  if (branch.rows.length === 0) {
    return NextResponse.json({ error: 'Branch not found', code: 'NOT_FOUND' }, { status: 404 });
  }

  await db.query('UPDATE sessions SET branch_code = $1 WHERE sid = $2', [code, getSessionIdFromRequest(request)]);
  return NextResponse.json(
    { success: true, data: { branchCode: code, branchName: branch.rows[0].branch_name } },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
