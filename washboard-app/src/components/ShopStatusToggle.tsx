'use client';

import { useState } from 'react';

interface ShopStatus {
  isOpen: boolean;
  reason: string | null;
  updatedAt: string;
  updatedByName: string | null;
}

interface ShopStatusToggleProps {
  shopStatus: ShopStatus | null;
  /** e.g. "3 waiting · 1 in service · about 60 min for a new car" */
  summary?: string;
  onUpdate: (isOpen: boolean, reason?: string) => Promise<{ success: boolean; error?: string }>;
}

const CLOSURE_REASONS = [
  'Full queue / No available slots',
  'Under maintenance',
  'Power outage',
  'Water supply issue',
  'Staff shortage',
  'Weather interruption',
  'Closed early',
  'Holiday / Special event',
];

const button =
  'h-11 rounded-xl border px-4 text-[15px] font-semibold disabled:cursor-not-allowed disabled:opacity-60';

export default function ShopStatusToggle({ shopStatus, summary, onUpdate }: ShopStatusToggleProps) {
  const [showReasonModal, setShowReasonModal] = useState(false);
  const [selectedReason, setSelectedReason] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState('');

  const handleUpdateStatus = async (isOpen: boolean, reason?: string) => {
    setIsUpdating(true);
    setError('');
    const result = await onUpdate(isOpen, reason);
    setIsUpdating(false);
    if (!result.success) {
      setError(result.error || "Couldn't change the shop status. Try again.");
      return;
    }
    setShowReasonModal(false);
    setSelectedReason('');
  };

  if (!shopStatus) {
    return (
      <div className="rounded-2xl border border-line bg-white px-5 py-4 text-muted">Checking the shop status…</div>
    );
  }

  const updated = new Date(shopStatus.updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  return (
    <>
      <div
        className={`flex min-w-0 flex-[999_1_520px] flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border px-5 py-4 ${
          shopStatus.isOpen ? 'border-line bg-white' : 'border-warn-line bg-warn-bg'
        }`}
      >
        <div className="flex flex-col gap-0.5">
          <span
            className={`flex items-center gap-2 font-semibold ${shopStatus.isOpen ? 'text-ok-ink' : 'text-warn-ink'}`}
          >
            <span
              className={`h-3 w-3 rounded-full ${shopStatus.isOpen ? 'bg-ok-dot' : 'bg-[#c2410c]'}`}
              aria-hidden="true"
            />
            {shopStatus.isOpen ? 'Open · taking bookings' : `Closed · ${shopStatus.reason || 'no reason given'}`}
          </span>
          <span className={`text-[13px] ${shopStatus.isOpen ? 'text-muted' : 'text-warn-text'}`}>
            {shopStatus.isOpen
              ? summary
              : `Since ${updated}${shopStatus.updatedByName ? ` (${shopStatus.updatedByName})` : ''}. New customers see why. Links and places in the queue are kept.`}
          </span>
        </div>
        {error && !showReasonModal && (
          <span role="alert" className="text-sm text-danger">
            {error}
          </span>
        )}
        {shopStatus.isOpen ? (
          <button
            type="button"
            onClick={() => setShowReasonModal(true)}
            disabled={isUpdating}
            className={`${button} ml-auto border-line-strong bg-white text-ink hover:bg-canvas`}
          >
            Close shop…
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleUpdateStatus(true)}
            disabled={isUpdating}
            className={`${button} ml-auto border-transparent bg-ok-dot text-white hover:bg-ok-ink`}
          >
            {isUpdating ? 'Reopening…' : 'Reopen shop'}
          </button>
        )}
      </div>

      {showReasonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="close-shop-title" className="w-full max-w-md rounded-2xl bg-white shadow-xl">
            <div className="p-6">
              <h3 id="close-shop-title" className="font-display text-xl font-bold text-ink">
                Close the shop
              </h3>
              <p className="mt-1 text-sm text-muted">
                New bookings stop, and customers see the reason. Links and places in the queue are kept. Pick “Full queue” if you’re still washing: customers already waiting won’t be told you’re closed.
              </p>
              <fieldset className="mt-4 flex flex-col gap-2">
                <legend className="mb-2 text-sm font-semibold text-ink">Why?</legend>
                {CLOSURE_REASONS.map((reason) => (
                  <label
                    key={reason}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ${
                      selectedReason === reason ? 'border-brand bg-brand-tint text-brand-ink' : 'border-line text-ink hover:bg-canvas'
                    }`}
                  >
                    <input
                      type="radio"
                      name="closure-reason"
                      value={reason}
                      checked={selectedReason === reason}
                      onChange={(e) => setSelectedReason(e.target.value)}
                      className="h-4 w-4 accent-brand"
                    />
                    {reason}
                  </label>
                ))}
              </fieldset>
              {error && (
                <p role="alert" className="mt-3 text-sm text-danger">
                  {error}
                </p>
              )}
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleUpdateStatus(false, selectedReason)}
                  disabled={!selectedReason || isUpdating}
                  className={`${button} border-transparent bg-danger text-white hover:bg-red-800`}
                >
                  {isUpdating ? 'Closing…' : 'Close shop'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowReasonModal(false);
                    setSelectedReason('');
                    setError('');
                  }}
                  disabled={isUpdating}
                  className={`${button} border-line-strong bg-white text-ink hover:bg-canvas`}
                >
                  Keep open
                </button>
                {!selectedReason && <span className="text-[13px] text-muted">Pick a reason first.</span>}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
