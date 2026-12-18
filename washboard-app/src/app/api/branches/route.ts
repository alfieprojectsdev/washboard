import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';
import { requirePlatformAdmin } from '@/lib/auth/session';
import {
  branchCodeProblem,
  branchNameProblem,
  listBranches,
  locationProblem,
  minutesProblem,
  normaliseBranchCode,
} from '@/lib/branches';

const fail = (error: string, code: string, status: number) => NextResponse.json({ error, code }, { status });
const noStore = { 'Cache-Control': 'no-store' };

/** GET /api/branches (platform admins only): every branch, with staff, queue and invite counts. */
export async function GET(request: NextRequest) {
  const { denied } = await requirePlatformAdmin(request);
  if (denied) return denied;
  return NextResponse.json({ success: true, data: { branches: await listBranches() } }, { headers: noStore });
}

/**
 * POST /api/branches  { branch_code, branch_name, location?, avg_service_minutes? } (platform admins only)
 *
 * Creates the branch and its shop status row (open, like MAIN; nobody can
 * book until someone there makes a booking link). The code can't change later.
 * 201 | 400 invalid field | 409 BRANCH_EXISTS
 */
export async function POST(request: NextRequest) {
  const { denied } = await requirePlatformAdmin(request);
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail('Invalid request body', 'VALIDATION_ERROR', 400);
  }

  const code = normaliseBranchCode(body.branch_code);
  const minutes = body.avg_service_minutes ?? 20;
  const codeProblem = branchCodeProblem(code);
  if (codeProblem) return fail(codeProblem, 'INVALID_BRANCH_CODE', 400);
  const problem = branchNameProblem(body.branch_name) ?? locationProblem(body.location) ?? minutesProblem(minutes);
  if (problem) return fail(problem, 'VALIDATION_ERROR', 400);

  const name = (body.branch_name as string).trim();
  const location = typeof body.location === 'string' && body.location.trim() ? body.location.trim() : null;

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      `INSERT INTO branches (branch_code, branch_name, location, avg_service_minutes, is_active)
       VALUES ($1, $2, $3, $4, TRUE)
       ON CONFLICT (branch_code) DO NOTHING
       RETURNING branch_code`,
      [code, name, location, minutes]
    );
    if (inserted.rows.length === 0) {
      await client.query('ROLLBACK');
      return fail(`There is already a branch with code ${code}`, 'BRANCH_EXISTS', 409);
    }
    await client.query(
      `INSERT INTO shop_status (branch_code, is_open) VALUES ($1, TRUE) ON CONFLICT (branch_code) DO NOTHING`,
      [code]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Branch create error:', err instanceof Error ? err.message : err);
    return fail('Could not create the branch', 'SERVER_ERROR', 500);
  } finally {
    client.release();
  }

  const branch = (await listBranches()).find((b) => b.branchCode === code);
  return NextResponse.json({ success: true, data: { branch } }, { status: 201, headers: noStore });
}
