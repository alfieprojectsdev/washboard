'use client';

import Link from 'next/link';
import { DropIcon } from '@/components/customer/CustomerShell';
import BranchPicker from '@/components/BranchPicker';
import { isBranchAdmin, isPlatformAdmin, roleLabel } from '@/lib/auth/roles';

type Section = 'queue' | 'links' | 'staff' | 'branches' | 'feedback' | 'account';

/**
 * Top bar for the staff pages: branch, who is logged in, and the sections.
 * For a platform admin the branch name is a picker for the working branch.
 */
export default function StaffHeader({
  branchName,
  branchCode,
  userName,
  role,
  current,
}: {
  branchName: string;
  /** The working branch's code, for a platform admin's branch picker. */
  branchCode?: string;
  userName: string;
  role: string;
  current: Section;
}) {
  const logout = async () => {
    // Go to the login page even if the request fails (offline).
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    window.location.href = '/login';
  };

  const items: { key: Section; href: string; label: string }[] = [
    { key: 'queue', href: '/dashboard', label: 'Queue' },
    { key: 'links', href: '/dashboard/magic-links', label: 'Booking links' },
    ...(isBranchAdmin({ role }) ? [{ key: 'staff' as const, href: '/dashboard/staff', label: 'Staff' }] : []),
    ...(isPlatformAdmin({ role })
      ? [
          { key: 'branches' as const, href: '/dashboard/branches', label: 'Branches' },
          { key: 'feedback' as const, href: '/dashboard/feedback', label: 'Feedback' },
        ]
      : []),
    { key: 'account', href: '/dashboard/account', label: 'Account' },
  ];

  const pill = 'rounded-[10px] px-3.5 py-2.5 text-sm font-medium';

  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <DropIcon />
          <div className="flex flex-col">
            {isPlatformAdmin({ role }) && branchCode ? (
              <BranchPicker branchName={branchName} branchCode={branchCode} />
            ) : (
              <span className="font-display text-lg font-bold leading-tight text-ink">{branchName}</span>
            )}
            <span className="text-[13px] text-muted">
              {userName} · {roleLabel(role)}
            </span>
          </div>
        </div>
        <nav aria-label="Staff pages" className="flex flex-wrap gap-1">
          {items.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              aria-current={current === item.key ? 'page' : undefined}
              className={`${pill} ${
                current === item.key ? 'bg-brand-tint text-brand-ink' : 'text-slate-700 hover:bg-canvas'
              }`}
            >
              {item.label}
            </Link>
          ))}
          <button type="button" onClick={logout} className={`${pill} text-slate-700 hover:bg-canvas`}>
            Log out
          </button>
        </nav>
      </div>
    </header>
  );
}
