import BranchesClient from '@/components/BranchesClient';
import db from '@/lib/db';
import { requirePagePlatformAdmin } from '@/lib/auth/page-session';

/** Branch management. Platform admins only; everyone else is sent back to the dashboard. */
export default async function BranchesPage() {
  const user = await requirePagePlatformAdmin();
  const branch = await db.query('SELECT branch_name FROM branches WHERE branch_code = $1', [user.branchCode]);
  return (
    <BranchesClient
      user={{ name: user.name, role: user.role }}
      workingBranch={{ branchCode: user.branchCode, branchName: branch.rows[0]?.branch_name ?? user.branchCode }}
    />
  );
}
