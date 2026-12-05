'use client';

import { useEffect, useRef, useState } from 'react';
import { messengerHref } from '@/lib/messenger';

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
  cancelledByName: string | null;
  cancelledAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  estimatedWaitMinutes: number | null;
}

interface BookingsTableProps {
  bookings: Booking[];
  avgServiceMinutes: number;
  onUpdate: (
    bookingId: number,
    updates: { status?: string; position?: number; cancelledReason?: string; notes?: string }
  ) => Promise<{ success: boolean; error?: string }>;
}

// Reasons for cancelling one booking. Shop-wide closure reasons live in
// ShopStatusToggle.tsx. The column is free text, so older rows may hold other values.
const CANCEL_REASONS = [
  'Customer no-show',
  'Customer cancelled',
  'Duplicate booking',
  'Shop closed unexpectedly',
  'Other',
];

const btn = 'h-11 rounded-xl px-4 text-[15px] font-semibold disabled:cursor-not-allowed disabled:opacity-60';
const quiet = `${btn} border border-line-strong bg-white font-medium text-ink hover:bg-canvas`;

function waitText(minutes: number | null): string {
  if (!minutes) return 'next up';
  if (minutes < 60) return `about ${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `about ${h} h ${m} min` : `about ${h} h`;
}

const timeFmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

function MessengerContact({ handle, name }: { handle: string | null; name: string | null }) {
  if (!handle) return null;
  const href = messengerHref(handle);
  if (!href) {
    // Not a Facebook/Messenger address (e.g. just a name): show what they
    // typed so staff can search for it in Messenger.
    return (
      <span className="max-w-[16rem] truncate text-sm text-slate-700" title={`Messenger: ${handle}`}>
        Messenger: &ldquo;{handle}&rdquo; (search in Messenger)
      </span>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Message ${name || 'customer'} on Messenger`}
      className="flex h-11 items-center gap-2 rounded-xl border border-line-strong px-3.5 font-semibold text-brand-ink hover:bg-brand-tint"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
      </svg>
      Message
    </a>
  );
}

/** "More" menu: the rarely-used queue actions, so each row has one big button. */
function MoreMenu({
  canMoveUp,
  canMoveDown,
  disabled,
  onMoveUp,
  onMoveDown,
  onCancel,
}: {
  canMoveUp: boolean;
  canMoveDown: boolean;
  disabled: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onCancel: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const item = 'block w-full px-4 py-3 text-left text-[15px] hover:bg-canvas disabled:cursor-not-allowed disabled:text-slate-400';
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={quiet}
      >
        More
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-48 overflow-hidden rounded-xl border border-line bg-white py-1 shadow-lg">
          <button type="button" role="menuitem" className={item} disabled={!canMoveUp} onClick={pick(onMoveUp)}>
            Move up
          </button>
          <button type="button" role="menuitem" className={item} disabled={!canMoveDown} onClick={pick(onMoveDown)}>
            Move down
          </button>
          <button type="button" role="menuitem" className={`${item} text-danger`} onClick={pick(onCancel)}>
            Cancel booking…
          </button>
        </div>
      )}
    </div>
  );
}

export default function BookingsTable({ bookings, onUpdate }: BookingsTableProps) {
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [updatingIds, setUpdatingIds] = useState<Set<number>>(new Set());
  const [rowError, setRowError] = useState<{ id: number; message: string } | null>(null);

  const run = async (bookingId: number, updates: Parameters<BookingsTableProps['onUpdate']>[1]) => {
    setUpdatingIds((prev) => new Set(prev).add(bookingId));
    setRowError(null);
    const result = await onUpdate(bookingId, updates);
    setUpdatingIds((prev) => {
      const next = new Set(prev);
      next.delete(bookingId);
      return next;
    });
    if (!result.success) {
      setRowError({ id: bookingId, message: result.error || "That didn't go through. Try again." });
    }
    return result.success;
  };

  const confirmCancel = async (bookingId: number) => {
    if (await run(bookingId, { status: 'cancelled', cancelledReason: cancelReason })) {
      setCancellingId(null);
      setCancelReason('');
    }
  };

  if (bookings.length === 0) {
    return (
      <div className="rounded-2xl border border-line bg-white p-8 text-center text-muted">Nothing here right now.</div>
    );
  }

  const queued = bookings.filter((b) => b.status === 'queued');
  const lastQueuedId = queued[queued.length - 1]?.id;
  const firstQueuedId = queued[0]?.id;
  // A waiting car can move up past other waiting cars, not past one being washed.
  const firstQueuedPosition = queued[0]?.position ?? 1;

  return (
    <ul className="flex flex-col gap-2.5">
      {bookings.map((booking) => {
        const busy = updatingIds.has(booking.id);
        const isFirst = booking.id === firstQueuedId;
        const cancelling = cancellingId === booking.id;
        const who = booking.customerName ? ` · ${booking.customerName}` : '';

        let sub = `${booking.vehicleMake} ${booking.vehicleModel}${who}`;
        if (booking.status === 'queued') sub += ` · ${waitText(booking.estimatedWaitMinutes)}`;
        if (booking.status === 'in_service') sub += ' · being washed';
        if (booking.status === 'done') sub += ` · done ${timeFmt(booking.updatedAt)}`;
        if (booking.status === 'cancelled') {
          sub += ` · cancelled ${timeFmt(booking.cancelledAt)}${booking.cancelledByName ? ` by ${booking.cancelledByName}` : ''}`;
        }

        return (
          <li
            key={booking.id}
            className={`flex flex-col gap-3.5 rounded-2xl bg-white px-5 py-4 ${
              isFirst && !cancelling ? 'border-2 border-brand' : 'border border-line'
            }`}
          >
            <div className="flex flex-wrap items-center gap-4">
              {(booking.status === 'queued' || booking.status === 'in_service') && (
                <span
                  className={`w-11 font-display text-[32px] font-bold ${isFirst ? 'text-brand' : 'text-slate-700'}`}
                  aria-label={`Position ${booking.position}`}
                >
                  {booking.position}
                </span>
              )}
              <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-0.5">
                <span className="text-lg font-semibold tracking-wide text-ink">{booking.plate}</span>
                <span className="text-sm text-muted">{sub}</span>
                {booking.status === 'cancelled' && booking.cancelledReason && (
                  <span className="text-sm text-slate-700">Reason: {booking.cancelledReason}</span>
                )}
                {booking.notes && <span className="text-sm text-slate-700">Note: {booking.notes}</span>}
              </div>

              {cancelling ? (
                <span className="text-sm font-semibold text-danger">Cancelling</span>
              ) : (
                <>
                  {(booking.status === 'queued' || booking.status === 'in_service') && (
                    <MessengerContact handle={booking.customerMessenger} name={booking.customerName} />
                  )}
                  {booking.status === 'queued' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => run(booking.id, { status: 'in_service' })}
                        className={`${btn} ${
                          isFirst
                            ? 'bg-brand px-5 text-white hover:bg-brand-dark'
                            : 'border border-brand bg-white px-5 text-brand-ink hover:bg-brand-tint'
                        }`}
                      >
                        {busy ? 'Saving…' : 'Start washing'}
                      </button>
                      <MoreMenu
                        disabled={busy}
                        canMoveUp={booking.position > firstQueuedPosition}
                        canMoveDown={booking.id !== lastQueuedId}
                        onMoveUp={() => run(booking.id, { position: booking.position - 1 })}
                        onMoveDown={() => run(booking.id, { position: booking.position + 1 })}
                        onCancel={() => {
                          setCancellingId(booking.id);
                          setCancelReason('');
                          setRowError(null);
                        }}
                      />
                    </>
                  )}
                  {booking.status === 'in_service' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => run(booking.id, { status: 'done' })}
                      className={`${btn} bg-ok-dot px-5 text-white hover:bg-ok-ink`}
                    >
                      {busy ? 'Saving…' : 'Finish'}
                    </button>
                  )}
                </>
              )}
            </div>

            {rowError?.id === booking.id && (
              <p role="alert" className="text-sm text-danger">
                {rowError.message}
              </p>
            )}

            {cancelling && (
              <fieldset className="m-0 flex flex-col gap-2.5 border-0 p-0">
                <legend className="mb-2.5 p-0 text-sm font-semibold text-ink">Why is this booking cancelled?</legend>
                <div className="flex flex-wrap gap-2">
                  {CANCEL_REASONS.map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      aria-pressed={cancelReason === reason}
                      onClick={() => setCancelReason(reason)}
                      className={`h-11 rounded-full px-3.5 text-[15px] ${
                        cancelReason === reason
                          ? 'border-2 border-brand bg-brand-tint font-semibold text-brand-ink'
                          : 'border border-line-strong bg-white text-ink hover:bg-canvas'
                      }`}
                    >
                      {reason}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={!cancelReason || busy}
                    onClick={() => confirmCancel(booking.id)}
                    className={`${btn} bg-danger text-white hover:bg-red-800`}
                  >
                    {busy ? 'Cancelling…' : 'Cancel booking'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setCancellingId(null);
                      setCancelReason('');
                    }}
                    className={quiet}
                  >
                    Keep it
                  </button>
                  <span className="text-[13px] text-muted">
                    {cancelReason
                      ? `Cars behind move up one place. ${booking.customerName ? `${booking.customerName}'s` : "The customer's"} page shows it's cancelled.`
                      : 'Pick a reason first.'}
                  </span>
                </div>
              </fieldset>
            )}
          </li>
        );
      })}
    </ul>
  );
}
