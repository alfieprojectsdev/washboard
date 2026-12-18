'use client';

import { useEffect, useState } from 'react';
import StaffHeader from './StaffHeader';
import MagicLinkGenerator from './MagicLinkGenerator';
import MagicLinksTable from './MagicLinksTable';

interface User {
  userId: number;
  username: string;
  name: string;
  email: string | null;
  role: string;
  branchCode: string;
}

interface Branch {
  branchCode: string;
  branchName: string;
  location: string | null;
}

interface MagicLink {
  id: number;
  branchCode: string;
  token: string;
  customerName: string | null;
  customerMessenger: string | null;
  expiresAt: string;
  usedAt: string | null;
  bookingId: number | null;
  bookingPlate: string | null;
  createdAt: string;
  createdByName: string;
  status: 'active' | 'expired' | 'used';
  bookingUrl: string;
}

const LINK_TABS = [
  { status: 'active', label: 'Not used yet' },
  { status: 'used', label: 'Booked' },
  { status: 'expired', label: 'Expired' },
  { status: 'all', label: 'All' },
];

interface MagicLinksClientProps {
  user: User;
  branch: Branch;
}

export default function MagicLinksClient({ user, branch }: MagicLinksClientProps) {
  const [magicLinks, setMagicLinks] = useState<MagicLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('active');
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());

  // Fetch magic links
  const fetchMagicLinks = async (status: string = statusFilter) => {
    try {
      const response = await fetch(`/api/magic-links/list?status=${status}`);
      const data = await response.json();

      if (response.ok && data.success) {
        setMagicLinks(data.magicLinks);
        setLastUpdate(new Date());
        setError(null);
      } else {
        setError(data.error || 'Failed to fetch magic links');
      }
    } catch (err) {
      console.error('Error fetching magic links:', err);
      setError('Network error while fetching magic links');
    }
  };

  // Initial load
  useEffect(() => {
    const loadData = async () => {
      await fetchMagicLinks();
      setLoading(false);
    };

    loadData();
  }, []);

  // Polling for real-time updates (every 30 seconds)
  useEffect(() => {
    const interval = setInterval(() => {
      fetchMagicLinks();
    }, 30000);

    return () => clearInterval(interval);
  }, [statusFilter]);

  // Handle new link generated
  const handleLinkGenerated = () => {
    // Show the new link straight away: switch to Active (where it lands)
    // rather than waiting for the 30 s refresh.
    setStatusFilter('active');
    fetchMagicLinks('active');
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-muted" role="status">
        Loading booking links…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas">
      <StaffHeader branchName={branch.branchName} branchCode={branch.branchCode} userName={user.name} role={user.role} current="links" />

      {/* Main Content */}
      <main className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6">
        <h1 className="mb-4 font-display text-2xl font-bold text-ink">Booking links</h1>
        {/* Generator Section */}
        <div id="new" className="mb-8 scroll-mt-4">
          <MagicLinkGenerator
            branchCode={branch.branchCode}
            onLinkGenerated={handleLinkGenerated}
          />
        </div>

        <div role="tablist" aria-label="Booking links" className="mb-4 flex flex-wrap items-center gap-2">
          {LINK_TABS.map(({ status, label }) => {
            const selected = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setStatusFilter(status);
                  fetchMagicLinks(status);
                }}
                className={`h-10 rounded-full border px-3.5 ${
                  selected
                    ? 'border-brand bg-brand font-semibold text-white'
                    : 'border-line-strong bg-white font-medium text-ink hover:bg-canvas'
                }`}
              >
                {label}
                {selected && ` · ${magicLinks.length}`}
              </button>
            );
          })}
          <span className="ml-auto text-sm text-muted">
            Updated {lastUpdate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · refreshes every 30 s
          </span>
        </div>

        {error && (
          <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}

        {/* Magic Links Table */}
        <MagicLinksTable magicLinks={magicLinks} />
      </main>
    </div>
  );
}
