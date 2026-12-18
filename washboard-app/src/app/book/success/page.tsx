'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import CustomerShell, { aboutMinutes, plural } from '@/components/customer/CustomerShell';

interface QueueStatus {
  status: 'queued' | 'in_service' | 'done' | 'cancelled';
  position: number | null;
  inService: boolean;
  completed?: boolean;
  cancelled?: boolean;
  estimatedWaitMinutes?: number;
  /** Sent while queued. */
  shop?: { isOpen: boolean; reason: string | null };
  booking?: {
    plate: string;
    vehicleMake: string;
    vehicleModel: string;
    branchName: string;
    hasMessenger: boolean;
  };
}

const POLL_MS = 10_000;

/**
 * What the page is doing about updates:
 * - live: polling every 10 s
 * - paused: no #t= token in the address, so it can't ask the server
 * - offline: the last poll failed; it keeps trying
 * - finished: done or cancelled, nothing more to fetch
 */
type Feed = 'live' | 'paused' | 'offline' | 'finished';

function Pill({ tone, children }: { tone: 'ok' | 'warn'; children: React.ReactNode }) {
  const styles =
    tone === 'ok' ? 'bg-ok-bg text-[#166534]' : 'bg-warn-bg text-warn-ink';
  const dot = tone === 'ok' ? 'bg-ok-dot' : 'bg-[#c2410c]';
  return (
    <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-semibold ${styles}`}>
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
      {children}
    </span>
  );
}

function secondsAgo(from: Date | null, now: number): string | null {
  if (!from) return null;
  const s = Math.max(0, Math.round((now - from.getTime()) / 1000));
  return s < 60 ? `${s} seconds ago` : `${Math.floor(s / 60)} min ago`;
}

function BookingSuccessContent() {
  const searchParams = useSearchParams();
  const bookingId = searchParams.get('booking');
  const positionStr = searchParams.get('position');
  const initialPosition = positionStr ? parseInt(positionStr, 10) : null;

  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [queueStatus, setQueueStatus] = useState<QueueStatus | null>(null);
  const [feed, setFeed] = useState<Feed>('live');
  const [notFound, setNotFound] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // The booking's magic link token rides in the fragment (#t=...), which
  // browsers never send to the server, to analytics or in Referer headers.
  // Read it after mount: after a client-side navigation the hash is only
  // set once the new page has rendered.
  useEffect(() => {
    const t = window.location.hash.match(/[#&]t=([A-Za-z0-9_-]{128})/)?.[1] ?? null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the fragment only exists after mount
    setToken(t);
    // The #t= fragment stops Next from scrolling a pushed page to the top.
    window.scrollTo(0, 0);
    if (!t) setFeed('paused');
  }, []);

  const poll = useCallback(async () => {
    if (!bookingId || !token) return;
    try {
      const response = await fetch(
        `/api/bookings/${bookingId}/status?token=${encodeURIComponent(token)}`,
        { cache: 'no-store' }
      );
      if (response.status === 404) {
        setNotFound(true);
        setFeed('finished');
        return;
      }
      if (!response.ok) {
        setFeed('offline');
        return;
      }
      const data: QueueStatus = await response.json();
      setQueueStatus(data);
      setUpdatedAt(new Date());
      setFeed(data.status === 'done' || data.status === 'cancelled' ? 'finished' : 'live');
    } catch {
      setFeed('offline');
    }
  }, [bookingId, token]);

  // Fetch straight away (a reopened bookmark would otherwise show its
  // booking-time position for up to 10 s), then every 10 s, and again the
  // moment the tab is visible after being in the background.
  const finished = feed === 'finished';
  useEffect(() => {
    if (!token || finished) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount
    poll();
    const timer = setInterval(poll, POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && poll();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token, finished, poll]);

  // Keeps "Updated N seconds ago" honest between polls.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (!bookingId || !initialPosition) {
    return (
      <CustomerShell>
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
          <h1 className="font-display text-2xl font-bold">No booking on this page</h1>
          <p className="text-base leading-relaxed text-slate-700">
            This address is missing the booking details. Open the confirmation link you got after booking, or ask at the counter.
          </p>
        </div>
      </CustomerShell>
    );
  }

  if (notFound) {
    return (
      <CustomerShell>
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
          <h1 className="font-display text-2xl font-bold">We can&apos;t find this booking</h1>
          <p className="text-base leading-relaxed text-slate-700">Ask at the counter; they can see every booking in the queue.</p>
        </div>
      </CustomerShell>
    );
  }

  const status = queueStatus?.status ?? 'queued';
  const position = queueStatus?.position ?? initialPosition;
  const ahead = Math.max(position - 1, 0);
  const wait = queueStatus?.estimatedWaitMinutes;
  const booking = queueStatus?.booking;
  const shopClosed = status === 'queued' && queueStatus?.shop?.isOpen === false;

  const headerRight =
    feed === 'paused' ? (
      <Pill tone="warn">Paused</Pill>
    ) : feed === 'offline' ? (
      <Pill tone="warn">Reconnecting</Pill>
    ) : feed === 'live' ? (
      <Pill tone="ok">Live</Pill>
    ) : null;

  // No booking number here: staff never see it, and next to the place in the
  // queue it reads as a second, different place.
  const details = booking && (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white px-4.5 py-4">
      <div className="flex justify-between gap-4 text-sm">
        <span className="text-muted">Car</span>
        <span className="text-right font-semibold">
          {booking.vehicleMake} {booking.vehicleModel} · {booking.plate}
        </span>
      </div>
      <div className="flex justify-between gap-4 text-sm">
        <span className="text-muted">Messenger</span>
        <span className="text-right font-semibold">
          {booking.hasMessenger ? 'Staff will message you' : 'Not given'}
        </span>
      </div>
    </div>
  );

  let hero: React.ReactNode;
  if (status === 'in_service') {
    hero = (
      <div className="flex flex-col items-center gap-2 rounded-[20px] border-2 border-brand bg-white p-6 text-center">
        <span className="font-display text-3xl font-bold text-brand">It&apos;s your turn</span>
        <span className="text-base text-slate-700">Your car is being washed now.</span>
      </div>
    );
  } else if (status === 'done') {
    hero = (
      <div className="flex flex-col items-center gap-2 rounded-[20px] border border-ok-line bg-ok-bg p-6 text-center">
        <span className="font-display text-3xl font-bold text-ok-ink">All done</span>
        <span className="text-base text-ok-ink">Your car is ready. Thanks for coming.</span>
      </div>
    );
  } else if (status === 'cancelled') {
    hero = (
      <div className="flex flex-col items-center gap-2 rounded-[20px] border border-warn-line bg-warn-bg p-6 text-center">
        <span className="font-display text-3xl font-bold text-warn-ink">Booking cancelled</span>
        <span className="text-base text-warn-text">The shop cancelled this booking. Ask at the counter if you weren&apos;t expecting this.</span>
      </div>
    );
  } else {
    hero = (
      <div className="flex flex-col items-center gap-1.5 rounded-[20px] border border-line bg-white p-6 text-center">
        <span className="text-sm text-muted">Your place in the queue</span>
        <span className="font-display text-[88px] font-bold leading-none text-brand" aria-live="polite">
          {position}
        </span>
        <span className="text-base font-semibold">
          {ahead === 0 ? "You're next" : `${plural(ahead, 'car')} ahead of you`}
        </span>
        {/* A closed shop isn't washing, so the estimate would be wrong. */}
        {!shopClosed && wait !== undefined && wait > 0 && <span className="text-[15px] text-slate-700">{aboutMinutes(wait)}</span>}
      </div>
    );
  }

  const ago = secondsAgo(updatedAt, now);

  return (
    <CustomerShell branchName={booking?.branchName} headerRight={headerRight}>
      {feed === 'paused' && (
        <div className="flex flex-col gap-1.5 rounded-2xl border border-warn-line bg-warn-bg px-4 py-3.5">
          <span className="text-[15px] font-semibold text-warn-ink">This page stopped updating</span>
          <span className="text-sm leading-relaxed text-warn-text">
            It lost the part of the address that proves it&apos;s your booking. Open the confirmation link again, or ask at the counter. Below is your position when you booked, not now.
          </span>
        </div>
      )}
      {feed === 'offline' && (
        <div className="rounded-2xl border border-warn-line bg-warn-bg px-4 py-3 text-sm text-warn-ink" role="status">
          Can&apos;t reach the queue right now. Still trying every 10 seconds{ago ? `; last update ${ago}` : ''}.
        </div>
      )}

      {shopClosed && (
        <div className="flex flex-col gap-1.5 rounded-2xl border border-warn-line bg-warn-bg px-4 py-3.5" role="status">
          <span className="text-base font-semibold text-warn-ink">The shop is closed right now</span>
          {queueStatus?.shop?.reason && (
            <span className="text-[15px] text-warn-ink">
              <strong>Reason:</strong> {queueStatus.shop.reason}
            </span>
          )}
          <span className="text-sm leading-relaxed text-warn-text">
            You&apos;re still in the queue. This message goes away by itself when the shop reopens.
          </span>
        </div>
      )}

      {hero}
      {details}

      {(status === 'queued' || status === 'in_service') && feed !== 'paused' && (
        <p className="text-sm leading-relaxed text-muted">
          You can leave and come back. Keep this page open, or bookmark it, to see your place update.
        </p>
      )}

      {feed === 'live' && ago && <p className="text-[13px] text-muted">Updated {ago}</p>}
    </CustomerShell>
  );
}

export default function BookingSuccessPage() {
  return (
    <Suspense fallback={<CustomerShell><p className="text-muted">Loading…</p></CustomerShell>}>
      <BookingSuccessContent />
    </Suspense>
  );
}
