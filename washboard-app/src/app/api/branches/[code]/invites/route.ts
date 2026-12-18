import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';
import { requirePlatformAdmin } from '@/lib/auth/session';
import { createAccountToken } from '@/lib/auth/account-tokens';
import { getAppBaseUrl } from '@/lib/app-url';
import { generateQRCode } from '@/lib/magic-links/qr-code';
import { normaliseBranchCode } from '@/lib/branches';

/**
 * POST /api/branches/:code/invites  { note? } (platform admins only)
 *
 * An admin invite for any branch, without switching to it first: how a new
 * branch gets its first admin. Same rules as the Staff page's invites
 * (single use, 7 days, shown once, only the hash stored); it is listed and
 * revocable on that branch's Staff page.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { admin, denied } = await requirePlatformAdmin(request);
  if (denied) return denied;

  const code = normaliseBranchCode((await params).code);
  const branch = await db.query('SELECT branch_name, is_active FROM branches WHERE branch_code = $1', [code]);
  if (branch.rows.length === 0) {
    return NextResponse.json({ error: 'Branch not found', code: 'NOT_FOUND' }, { status: 404 });
  }
  if (branch.rows[0].is_active === false) {
    return NextResponse.json(
      { error: "This branch is deactivated, so an invite wouldn't work. Reactivate it first.", code: 'BRANCH_INACTIVE' },
      { status: 400 }
    );
  }

  let body: { note?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    // No body: an invite with no note.
  }
  const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 100) : null;

  const invite = await createAccountToken({ kind: 'invite', branchCode: code, createdBy: admin.userId, role: 'admin', note });
  const url = `${getAppBaseUrl(request)}/signup#invite=${invite.token}`;

  return NextResponse.json(
    {
      success: true,
      data: {
        invite: {
          id: invite.id,
          url,
          qrCode: await generateQRCode(url),
          expiresAt: invite.expiresAt.toISOString(),
          role: 'admin',
          note,
          branchCode: code,
          branchName: branch.rows[0].branch_name,
        },
      },
    },
    { status: 201, headers: { 'Cache-Control': 'no-store' } }
  );
}
