'use client';

import { useEffect, useState } from 'react';

const SWITCH_KEY = 'washboard:branch-switch';

/**
 * A platform admin's working branch lives on the session, so switching in one
 * tab changes it for every tab of this login. Other tabs reload when that
 * happens, so no page shows one branch's name over another branch's data.
 */
export function useReloadOnBranchSwitch(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === SWITCH_KEY) window.location.reload();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [enabled]);
}

/** Switch the working branch, tell other tabs, and go to `then` (default: reload). */
export async function switchBranch(branchCode: string, then?: string): Promise<string | null> {
  try {
    const response = await fetch('/api/session/branch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branch_code: branchCode }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return data.error || "Couldn't switch branch";
  } catch {
    return 'No connection. Please try again.';
  }
  try {
    localStorage.setItem(SWITCH_KEY, `${branchCode}:${Date.now()}`);
  } catch {
    // Private mode without storage: other tabs just won't reload by themselves.
  }
  if (then) window.location.href = then;
  else window.location.reload();
  return null;
}

interface BranchOption {
  branchCode: string;
  branchName: string;
  isActive: boolean;
}

/** The header's branch name, as a picker. Platform admins only. */
export default function BranchPicker({ branchName, branchCode }: { branchName: string; branchCode: string }) {
  const [branches, setBranches] = useState<BranchOption[] | null>(null);
  const [current, setCurrent] = useState(branchCode);
  const [error, setError] = useState('');
  useReloadOnBranchSwitch(true);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/branches', { cache: 'no-store' })
      .then((r) => r.json())
      .then((list) => {
        if (!cancelled && list?.success) setBranches(list.data.branches);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!branches) {
    return <span className="font-display text-lg font-bold leading-tight text-ink">{branchName}</span>;
  }

  return (
    <div className="flex flex-col">
      <label htmlFor="working-branch" className="sr-only">
        Working branch
      </label>
      <select
        id="working-branch"
        value={current}
        onChange={async (e) => {
          const next = e.target.value;
          setError('');
          setCurrent(next);
          const problem = await switchBranch(next);
          if (problem) {
            // The session still works in the old branch: show that one.
            setCurrent(branchCode);
            setError(problem);
          }
        }}
        className="-ml-1 rounded-lg border border-transparent bg-transparent py-0.5 pl-1 pr-7 font-display text-lg font-bold leading-tight text-ink hover:border-line-strong focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20"
      >
        {branches.map((b) => (
          <option key={b.branchCode} value={b.branchCode}>
            {b.branchName} ({b.branchCode}){b.isActive ? '' : ', deactivated'}
          </option>
        ))}
      </select>
      {error && (
        <span role="alert" className="text-sm text-danger">
          {error}
        </span>
      )}
    </div>
  );
}
