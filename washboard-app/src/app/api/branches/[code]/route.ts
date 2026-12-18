import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';
import { requirePlatformAdmin } from '@/lib/auth/session';
import { branchNameProblem, listBranches, locationProblem, minutesProblem, normaliseBranchCode } from '@/lib/branches';

const fail = (error: string, code: string, status: number) => NextResponse.json({ error, code }, { status });

/**
 * PATCH /api/branches/:code  { branch_name?, location?, avg_service_minutes?, is_active? } (platform admins only)
 *
 * The code itself can't change. Deactivating signs the branch's staff out
 * and stops its logins, booking links and invite/reset links (they work
 * again if it is reactivated in time). Nothing is deleted; customers already
 * queued keep their status page.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { admin, denied } = await requirePlatformAdmin(request);
  if (denied) return denied;

  const code = normaliseBranchCode((await params).code);
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail('Invalid request body', 'VALIDATION_ERROR', 400);
  }

  const sets: string[] = [];
  const values: unknown[] = [];
  const set = (column: string, value: unknown) => {
    values.push(value);
    sets.push(`${column} = $${values.length}`);
  };

  if (body.branch_name !== undefined) {
    const problem = branchNameProblem(body.branch_name);
    if (problem) return fail(problem, 'VALIDATION_ERROR', 400);
    set('branch_name', (body.branch_name as string).trim());
  }
  if (body.location !== undefined) {
    const problem = locationProblem(body.location);
    if (problem) return fail(problem, 'VALIDATION_ERROR', 400);
    set('location', typeof body.location === 'string' && body.location.trim() ? body.location.trim() : null);
  }
  if (body.avg_service_minutes !== undefined) {
    const problem = minutesProblem(body.avg_service_minutes);
    if (problem) return fail(problem, 'VALIDATION_ERROR', 400);
    set('avg_service_minutes', body.avg_service_minutes);
  }
  if (body.is_active !== undefined) {
    if (typeof body.is_active !== 'boolean') return fail('Invalid active value', 'VALIDATION_ERROR', 400);
    set('is_active', body.is_active);
  }
  if (body.branch_code !== undefined && normaliseBranchCode(body.branch_code) !== code) {
    return fail("A branch code can't be changed", 'CODE_FIXED', 400);
  }
  if (sets.length === 0) return fail('Nothing to change', 'NO_UPDATES', 400);

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    // The same lock queue writes and staff changes take, so a deactivation
    // doesn't interleave with them. Then re-check the actor, as the staff
    // routes do.
    const locked = await client.query('SELECT is_active FROM branches WHERE branch_code = $1 FOR UPDATE', [code]);
    if (locked.rows.length === 0) {
      await client.query('ROLLBACK');
      return fail('Branch not found', 'NOT_FOUND', 404);
    }
    const actor = await client.query(
      `SELECT 1 FROM users WHERE user_id = $1 AND role = 'platform_admin' AND disabled_at IS NULL`,
      [admin.userId]
    );
    if (actor.rows.length === 0) {
      await client.query('ROLLBACK');
      return fail('Only a platform admin can do this', 'FORBIDDEN', 403);
    }

    values.push(code);
    await client.query(`UPDATE branches SET ${sets.join(', ')} WHERE branch_code = $${values.length}`, values);
    if (body.is_active === false) {
      await client.query(
        'DELETE FROM sessions WHERE user_id IN (SELECT user_id FROM users WHERE branch_code = $1)',
        [code]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Branch update error:', err instanceof Error ? err.message : err);
    return fail('Could not update the branch', 'SERVER_ERROR', 500);
  } finally {
    client.release();
  }

  const branch = (await listBranches()).find((b) => b.branchCode === code);
  return NextResponse.json({ success: true, data: { branch } }, { headers: { 'Cache-Control': 'no-store' } });
}
