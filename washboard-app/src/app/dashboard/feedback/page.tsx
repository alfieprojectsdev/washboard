import FeedbackClient from '@/components/FeedbackClient';
import db from '@/lib/db';
import { requirePagePlatformAdmin } from '@/lib/auth/page-session';

/** Feedback from every branch. Platform admins only; everyone else is sent back to the dashboard. */
export default async function FeedbackPage() {
  const user = await requirePagePlatformAdmin();
  const branch = await db.query('SELECT branch_name FROM branches WHERE branch_code = $1', [user.branchCode]);
  return (
    <FeedbackClient
      user={{ name: user.name, role: user.role }}
      workingBranch={{ branchCode: user.branchCode, branchName: branch.rows[0]?.branch_name ?? user.branchCode }}
    />
  );
}
