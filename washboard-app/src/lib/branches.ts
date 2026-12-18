// Branch fields and the platform admin's branch list. See docs/PLATFORM_ADMIN.md.
import db from '@/lib/db';

// Codes appear in booking URLs (/book/MAIN/...) and are referenced by every
// table without ON UPDATE CASCADE, so they are fixed once created.
export const BRANCH_CODE_RULE = /^[A-Z0-9-]{2,20}$/;

export const normaliseBranchCode = (code: unknown) => (typeof code === 'string' ? code.trim().toUpperCase() : '');

export function branchCodeProblem(code: string): string | null {
  return BRANCH_CODE_RULE.test(code) ? null : 'Branch code must be 2-20 letters, numbers or hyphens';
}

export function branchNameProblem(name: unknown): string | null {
  return typeof name === 'string' && name.trim().length > 0 && name.trim().length <= 100
    ? null
    : 'Branch name is required (at most 100 characters)';
}

export function locationProblem(location: unknown): string | null {
  if (location === undefined || location === null || location === '') return null;
  return typeof location === 'string' && location.trim().length <= 200 ? null : 'Location must be at most 200 characters';
}

export function minutesProblem(minutes: unknown): string | null {
  return Number.isInteger(minutes) && (minutes as number) >= 5 && (minutes as number) <= 240
    ? null
    : 'Minutes per car must be a whole number from 5 to 240';
}

export interface BranchSummary {
  branchCode: string;
  branchName: string;
  location: string | null;
  avgServiceMinutes: number;
  isActive: boolean;
  createdAt: string;
  activeStaff: number;
  activeAdmins: number;
  activeBookings: number;
  pendingInvites: number;
}

/** Every branch with the counts the Branches page shows. */
export async function listBranches(): Promise<BranchSummary[]> {
  const result = await db.query(
    `SELECT b.branch_code, b.branch_name, b.location, b.avg_service_minutes, b.is_active, b.created_at,
            (SELECT COUNT(*) FROM users u
              WHERE u.branch_code = b.branch_code AND u.disabled_at IS NULL)::int AS active_staff,
            (SELECT COUNT(*) FROM users u
              WHERE u.branch_code = b.branch_code AND u.disabled_at IS NULL AND u.role = 'admin')::int AS active_admins,
            (SELECT COUNT(*) FROM bookings k
              WHERE k.branch_code = b.branch_code AND k.status IN ('queued', 'in_service'))::int AS active_bookings,
            (SELECT COUNT(*) FROM account_tokens t
              WHERE t.branch_code = b.branch_code AND t.kind = 'invite'
                AND t.used_at IS NULL AND t.expires_at > NOW())::int AS pending_invites
     FROM branches b
     ORDER BY b.is_active IS NOT FALSE DESC, b.branch_code`
  );
  return result.rows.map((r) => ({
    branchCode: r.branch_code,
    branchName: r.branch_name,
    location: r.location,
    avgServiceMinutes: r.avg_service_minutes ?? 20,
    isActive: r.is_active !== false,
    createdAt: r.created_at,
    activeStaff: r.active_staff,
    activeAdmins: r.active_admins,
    activeBookings: r.active_bookings,
    pendingInvites: r.pending_invites,
  }));
}
