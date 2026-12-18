'use client';

import { useState, FormEvent } from 'react';
import { trackEvent } from '@/components/GoatCounterAnalytics';
import { primaryButton } from '@/components/customer/CustomerShell';

/** Why a submit didn't create a booking, for the page to pick the right screen. */
export type SubmitProblem =
  | { kind: 'closed'; reason: string | null }
  | { kind: 'link'; code: 'NOT_FOUND' | 'EXPIRED' | 'ALREADY_USED' | 'BRANCH_INACTIVE' };

/** What the customer has typed. */
export interface BookingDraft {
  plate: string;
  vehicleMake: string;
  vehicleModel: string;
  customerName: string;
  customerMessenger: string;
  preferredTime: string;
  notes: string;
}

interface BookingFormProps {
  branchCode: string;
  token: string;
  initialData?: {
    customerName?: string;
    customerMessenger?: string;
  };
  /**
   * Fields typed so far. The page holds them, because it swaps the form out
   * while the shop is closed and they must still be there when it reopens.
   */
  draft: Partial<BookingDraft>;
  onDraftChange: (change: Partial<BookingDraft>) => void;
  onSuccess: (bookingId: number, position: number) => void;
  /** The shop closed or the link stopped working between page load and submit. */
  onProblem?: (problem: SubmitProblem) => void;
}

const LINK_CODES = ['NOT_FOUND', 'EXPIRED', 'ALREADY_USED', 'BRANCH_INACTIVE'] as const;

const input =
  'w-full rounded-xl border bg-white px-3.5 text-ink placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20';

export default function BookingForm({
  token,
  initialData,
  draft,
  onDraftChange,
  onSuccess,
  onProblem,
}: BookingFormProps) {
  const formData: BookingDraft = {
    plate: '',
    vehicleMake: '',
    vehicleModel: '',
    customerName: initialData?.customerName || '',
    customerMessenger: initialData?.customerMessenger || '',
    preferredTime: '',
    notes: '',
    ...draft,
  };

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const validate = () => {
    const newErrors: Record<string, string> = {};
    if (!formData.plate.trim()) newErrors.plate = 'Enter the plate number';
    if (!formData.vehicleMake.trim()) newErrors.vehicleMake = 'Enter the make';
    if (!formData.vehicleModel.trim()) newErrors.vehicleModel = 'Enter the model';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    setSubmitError('');

    let response: Response;
    let data: { error?: string; code?: string; booking?: { id: number; position: number } };
    try {
      response = await fetch('/api/bookings/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          plate: formData.plate.trim(),
          vehicleMake: formData.vehicleMake.trim(),
          vehicleModel: formData.vehicleModel.trim(),
          customerName: formData.customerName.trim() || undefined,
          customerMessenger: formData.customerMessenger.trim() || undefined,
          preferredTime: formData.preferredTime || undefined,
          notes: formData.notes.trim() || undefined,
        }),
      });
      data = await response.json().catch(() => ({}));
    } catch {
      setLoading(false);
      setSubmitError("We couldn't reach the queue. Your link wasn't used, so you can try again.");
      return;
    }

    if (response.ok && data.booking) {
      trackEvent('booking-submitted', {
        hasCustomerName: !!formData.customerName.trim(),
        hasMessenger: !!formData.customerMessenger.trim(),
        hasPreferredTime: !!formData.preferredTime,
        hasNotes: !!formData.notes.trim(),
      });
      onSuccess(data.booking.id, data.booking.position);
      return;
    }

    setLoading(false);
    if (data.code === 'SHOP_CLOSED' && onProblem) {
      onProblem({ kind: 'closed', reason: data.error ?? null });
      return;
    }
    if (onProblem && LINK_CODES.includes(data.code as (typeof LINK_CODES)[number])) {
      onProblem({ kind: 'link', code: data.code as (typeof LINK_CODES)[number] });
      return;
    }
    if (response.status >= 500) {
      setSubmitError("The booking system didn't answer. Your link wasn't used, so you can try again.");
      return;
    }
    setSubmitError(data.error || 'Something went wrong. Please try again.');
  };

  const handleChange = (field: keyof BookingDraft, value: string) => {
    onDraftChange({ [field]: value });
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const fieldError = (field: string) =>
    errors[field] ? (
      <span id={`${field}-error`} className="text-sm font-normal text-danger">
        {errors[field]}
      </span>
    ) : null;

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col gap-4">
      <div>
        <h1 className="font-display text-[26px] font-bold leading-tight">Join the queue</h1>
        <p className="mt-1 text-sm text-muted">Takes 20 seconds. This link works once.</p>
      </div>

      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Plate number
        <input
          type="text"
          value={formData.plate}
          onChange={(e) => handleChange('plate', e.target.value)}
          placeholder="ABC 1234"
          maxLength={20}
          autoCapitalize="characters"
          autoComplete="off"
          aria-invalid={!!errors.plate}
          aria-describedby={errors.plate ? 'plate-error' : undefined}
          className={`${input} h-13 text-xl font-semibold uppercase tracking-wider ${errors.plate ? 'border-danger' : 'border-line-strong'}`}
        />
        {fieldError('plate')}
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">
          Make
          <input
            type="text"
            value={formData.vehicleMake}
            onChange={(e) => handleChange('vehicleMake', e.target.value)}
            placeholder="Toyota"
            maxLength={50}
            aria-invalid={!!errors.vehicleMake}
            aria-describedby={errors.vehicleMake ? 'vehicleMake-error' : undefined}
            className={`${input} h-12 text-base ${errors.vehicleMake ? 'border-danger' : 'border-line-strong'}`}
          />
          {fieldError('vehicleMake')}
        </label>
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">
          Model
          <input
            type="text"
            value={formData.vehicleModel}
            onChange={(e) => handleChange('vehicleModel', e.target.value)}
            placeholder="Vios"
            maxLength={50}
            aria-invalid={!!errors.vehicleModel}
            aria-describedby={errors.vehicleModel ? 'vehicleModel-error' : undefined}
            className={`${input} h-12 text-base ${errors.vehicleModel ? 'border-danger' : 'border-line-strong'}`}
          />
          {fieldError('vehicleModel')}
        </label>
      </div>

      <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-white px-3.5 py-3">
        <span className="text-sm font-semibold">Want a message when you&apos;re nearly up?</span>
        <label className="flex flex-col gap-1.5 text-[13px] text-slate-700">
          Messenger link (optional)
          <input
            type="text"
            value={formData.customerMessenger}
            onChange={(e) => handleChange('customerMessenger', e.target.value)}
            placeholder="m.me/yourname"
            maxLength={255}
            className={`${input} h-11 border-line-strong text-[15px]`}
          />
        </label>
        <span className="text-xs text-muted">Staff message you by hand when you&apos;re about two cars away.</span>
      </div>

      <details className="group rounded-xl border border-line bg-white px-3.5 py-3">
        <summary className="cursor-pointer text-sm font-semibold text-ink">
          More details (optional)
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-[13px] text-slate-700">
            Your name
            <input
              type="text"
              value={formData.customerName}
              onChange={(e) => handleChange('customerName', e.target.value)}
              maxLength={100}
              autoComplete="name"
              className={`${input} h-11 border-line-strong text-[15px]`}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] text-slate-700">
            When you&apos;d like to arrive
            <input
              type="datetime-local"
              value={formData.preferredTime}
              onChange={(e) => handleChange('preferredTime', e.target.value)}
              className={`${input} h-11 border-line-strong text-[15px]`}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] text-slate-700">
            Notes for the staff
            <textarea
              value={formData.notes}
              onChange={(e) => handleChange('notes', e.target.value)}
              rows={3}
              className={`${input} border-line-strong py-2.5 text-[15px]`}
            />
          </label>
        </div>
      </details>

      {submitError && (
        <div role="alert" className="rounded-xl border border-warn-line bg-warn-bg px-4 py-3 text-sm text-warn-ink">
          {submitError}
        </div>
      )}

      <button type="submit" disabled={loading} className={`${primaryButton} mt-auto`}>
        {loading ? 'Joining…' : 'Join the queue'}
      </button>
    </form>
  );
}
