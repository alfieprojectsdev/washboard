'use client';

import { startTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { DropIcon } from '@/components/customer/CustomerShell';

/**
 * Shown when a staff page can't load, almost always because the database
 * didn't answer. Staff used to be sent to /login instead, which looked like
 * they had been logged out.
 */
export default function DashboardError({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  useEffect(() => {
    console.error('Staff page failed to load:', error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 text-ink">
      <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-warn-line bg-white p-6">
        <div className="flex items-center gap-2.5">
          <DropIcon />
          <h1 className="font-display text-2xl font-bold">Can&apos;t reach the queue</h1>
        </div>
        <p className="text-base leading-relaxed text-slate-700">
          The server didn&apos;t answer. You&apos;re probably still logged in; this usually clears up within a minute.
        </p>
        <p className="text-sm leading-relaxed text-muted">
          Customers who open a link meanwhile see a &quot;can&apos;t reach the queue&quot; page that retries by itself.
        </p>
        <button
          type="button"
          onClick={() =>
            // The error came from a server component: re-run it, not only the boundary.
            startTransition(() => {
              router.refresh();
              reset();
            })
          }
          className="h-12 rounded-xl bg-brand px-5 font-semibold text-white hover:bg-brand-dark"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
