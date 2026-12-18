'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import BookingsTable from './BookingsTable';
import ShopStatusToggle from './ShopStatusToggle';
import StaffHeader from './StaffHeader';
import { trackEvent } from '@/components/GoatCounterAnalytics';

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
  avgServiceMinutes: number;
}

interface Booking {
  id: number;
  branchCode: string;
  plate: string;
  vehicleMake: string;
  vehicleModel: string;
  customerName: string | null;
  customerMessenger: string | null;
  preferredTime: string | null;
  status: 'queued' | 'in_service' | 'done' | 'cancelled';
  position: number;
  cancelledReason: string | null;
  cancelledBy: number | null;
  cancelledByName: string | null;
  cancelledAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  estimatedWaitMinutes: number | null;
}

interface ShopStatus {
  isOpen: boolean;
  reason: string | null;
  updatedAt: string;
  updatedByName: string | null;
}

type Status = 'queued' | 'in_service' | 'done' | 'cancelled';
type Counts = Record<Status, number>;

interface DashboardClientProps {
  user: User;
  branch: Branch;
}

const POLL_MS = 10_000;

const TABS: { status: Status; label: string }[] = [
  { status: 'queued', label: 'Waiting' },
  { status: 'in_service', label: 'In service' },
  { status: 'done', label: 'Done' },
  { status: 'cancelled', label: 'Cancelled' },
];

function minutesText(m: number): string {
  if (m < 60) return `about ${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `about ${h} h ${r} min` : `about ${h} h`;
}

export default function DashboardClient({ user, branch }: DashboardClientProps) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [shopStatus, setShopStatus] = useState<ShopStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<Status>('queued');
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [offline, setOffline] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const filterRef = useRef<Status>('queued');

  /** A 401 means the session ended (logged out elsewhere, removed, expired). */
  const sessionEnded = (response: Response) => {
    if (response.status === 401) {
      window.location.href = '/login';
      return true;
    }
    return false;
  };

  const fetchBookings = useCallback(async (status: Status = filterRef.current) => {
    try {
      const response = await fetch(`/api/bookings?status=${status}`, { cache: 'no-store' });
      if (sessionEnded(response)) return false;
      if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!response.ok || !data.success) {
        // The server answered, so this isn't an outage: say what it said.
        setOffline(false);
        setListError(data.error || "Couldn't load this list.");
        return false;
      }
      // A slow answer for a tab the user has already left must not overwrite it.
      if (status === filterRef.current) {
        setBookings(data.bookings);
        if (data.counts) setCounts(data.counts);
        setLastUpdate(new Date());
        setSwitching(false);
      }
      setListError(null);
      setOffline(false);
      return true;
    } catch (err) {
      console.error('Error fetching bookings:', err);
      setOffline(true);
      return false;
    }
  }, []);

  const fetchShopStatus = useCallback(async () => {
    try {
      const response = await fetch(`/api/shop-status?branchCode=${branch.branchCode}`, { cache: 'no-store' });
      const data = await response.json();
      if (response.ok && data.success) setShopStatus(data.status);
    } catch (err) {
      console.error('Error fetching shop status:', err);
    }
  }, [branch.branchCode]);

  const refresh = useCallback(() => Promise.all([fetchBookings(), fetchShopStatus()]), [fetchBookings, fetchShopStatus]);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
    const interval = setInterval(refresh, POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const selectTab = (status: Status) => {
    filterRef.current = status;
    setStatusFilter(status);
    setSwitching(true);
    fetchBookings(status).then((ok) => {
      if (!ok) setSwitching(false);
    });
  };

  const handleUpdateBooking = async (
    bookingId: number,
    updates: { status?: string; position?: number; cancelledReason?: string; notes?: string }
  ) => {
    try {
      const response = await fetch(`/api/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      if (sessionEnded(response)) return { success: false };
      const data = await response.json();
      if (response.ok && data.success) {
        trackEvent('booking-updated', {
          hasStatusChange: !!updates.status,
          hasPositionChange: !!updates.position,
          hasCancellation: updates.status === 'cancelled',
          hasNotes: !!updates.notes,
        });
        await fetchBookings();
        return { success: true };
      }
      return { success: false, error: data.error };
    } catch (err) {
      console.error('Error updating booking:', err);
      setOffline(true);
      return { success: false, error: "Couldn't reach the queue, so nothing changed. Try again." };
    }
  };

  const handleUpdateShopStatus = async (isOpen: boolean, reason?: string) => {
    try {
      const response = await fetch('/api/shop-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isOpen, reason }),
      });
      if (sessionEnded(response)) return { success: false };
      const data = await response.json();
      if (response.ok && data.success) {
        trackEvent('shop-status-changed', { isOpen, hasReason: !!reason });
        setShopStatus(data.status);
        return { success: true };
      }
      return { success: false, error: data.error };
    } catch (err) {
      console.error('Error updating shop status:', err);
      return { success: false, error: "Couldn't reach the server, so the shop status didn't change." };
    }
  };

  const waiting = counts?.queued ?? 0;
  const inService = counts?.in_service ?? 0;
  const summary = `${waiting} waiting · ${inService} in service · ${
    waiting + inService === 0 ? 'no wait for a new car' : `${minutesText((waiting + inService) * branch.avgServiceMinutes)} for a new car`
  }`;

  const ago = lastUpdate ? Math.max(0, Math.round((now - lastUpdate.getTime()) / 1000)) : null;
  const agoText = ago === null ? '' : ago < 60 ? `${ago} s ago` : `${Math.floor(ago / 60)} min ago`;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <StaffHeader branchName={branch.branchName} branchCode={branch.branchCode} userName={user.name} role={user.role} current="queue" />

      {offline && (
        <div role="status" className="border-b border-warn-line bg-warn-bg">
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-3 px-4 py-2.5 text-sm text-warn-ink sm:px-6">
            <strong>Can&apos;t reach the queue.</strong>
            <span>
              You&apos;re still logged in.{' '}
              {lastUpdate
                ? `Showing the queue from ${lastUpdate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}; `
                : ''}
              retrying every 10 seconds.
            </span>
            <button
              type="button"
              onClick={refresh}
              className="ml-auto h-9 rounded-[10px] border border-warn-line bg-white px-3.5 font-semibold text-warn-ink"
            >
              Retry now
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto flex max-w-[1200px] flex-col gap-5 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-stretch gap-4">
          <ShopStatusToggle shopStatus={shopStatus} summary={summary} onUpdate={handleUpdateShopStatus} />
          <Link
            href="/dashboard/magic-links#new"
            className="flex min-h-16 flex-[1_1_240px] items-center justify-center gap-2.5 rounded-2xl bg-brand px-5 text-base font-semibold text-white hover:bg-brand-dark"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            New customer link
          </Link>
        </div>

        <div role="tablist" aria-label="Bookings" className="flex flex-wrap items-center gap-2">
          {TABS.map(({ status, label }) => {
            const selected = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => selectTab(status)}
                className={`h-10 rounded-full border px-3.5 ${
                  selected
                    ? 'border-brand bg-brand font-semibold text-white'
                    : 'border-line-strong bg-white font-medium text-ink hover:bg-canvas'
                }`}
              >
                {label}
                {counts ? ` · ${counts[status]}` : ''}
              </button>
            );
          })}
          {agoText && <span className="ml-auto text-[13px] text-muted">Updated {agoText}</span>}
        </div>

        {listError && (
          <div role="alert" className="rounded-2xl border border-warn-line bg-warn-bg px-4 py-3 text-sm text-warn-ink">
            {listError}
          </div>
        )}

        {loading || switching ? (
          <div className="rounded-2xl border border-line bg-white p-8 text-center text-muted" role="status">
            Loading the queue…
          </div>
        ) : (
          <BookingsTable bookings={bookings} avgServiceMinutes={branch.avgServiceMinutes} onUpdate={handleUpdateBooking} />
        )}
      </main>
    </div>
  );
}
