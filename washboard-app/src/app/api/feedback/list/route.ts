import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';
import { requirePlatformAdmin } from '@/lib/auth/session';
// The local viewer's queries (`npm run feedback`), shared so the two can't drift.
import { device, loadFeedback, parseFilter, sender } from '../../../../../scripts/feedback-view.mjs';

interface FeedbackRow {
  id: number;
  kind: string;
  message: string;
  contact: string | null;
  page: string | null;
  user_agent: string | null;
  branch_code: string | null;
  created_at: Date;
  staff_name: string | null;
  staff_username: string | null;
}

/**
 * GET /api/feedback/list?kind=&q=&before= (platform admins only)
 *
 * Feedback from every branch, newest first, 100 at a time (`before` is the
 * last id shown). Read-only. Rows can hold a contact someone left for a
 * reply, so this is behind the platform admin login and never cached.
 */
export async function GET(request: NextRequest) {
  const { denied } = await requirePlatformAdmin(request);
  if (denied) return denied;

  const filter = parseFilter(request.nextUrl.searchParams);
  const view = await loadFeedback(db, filter);
  return NextResponse.json(
    {
      success: true,
      data: {
        items: (view.rows as FeedbackRow[]).map((r) => ({
          id: r.id,
          kind: r.kind,
          message: r.message,
          contact: r.contact,
          page: r.page,
          branchCode: r.branch_code,
          createdAt: r.created_at.toISOString(),
          sender: sender(r),
          device: device(r.user_agent),
        })),
        more: view.more,
        counts: view.counts,
        week: view.week,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
