'use client';

import { useState } from 'react';
import QRCode from 'qrcode';
import { trackEvent } from '@/components/GoatCounterAnalytics';
import { messengerHref } from '@/lib/messenger';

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

interface MagicLinksTableProps {
  magicLinks: MagicLink[];
}

const smallButton =
  'inline-flex h-11 items-center justify-center rounded-xl border border-line-strong bg-white px-4 font-semibold text-ink hover:bg-canvas focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 disabled:opacity-60';

const STATUS: Record<MagicLink['status'], { label: string; pill: string }> = {
  active: { label: 'Not used yet', pill: 'border-ok-line bg-ok-bg text-ok-ink' },
  used: { label: 'Booked', pill: 'border-line bg-canvas text-ink' },
  expired: { label: 'Expired', pill: 'border-warn-line bg-warn-bg text-warn-ink' },
};

function when(iso: string): string {
  return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function timeLeft(expiresAt: string): string {
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return 'expired';
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `${h} h ${m} min left` : `${m} min left`;
}

export default function MagicLinksTable({ magicLinks }: MagicLinksTableProps) {
  const [openQR, setOpenQR] = useState<number | null>(null);
  const [qrCodes, setQrCodes] = useState<Record<number, string>>({});
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [problem, setProblem] = useState<{ id: number; text: string } | null>(null);

  // Made on demand, so every link can show one (not only the first few).
  const toggleQR = async (link: MagicLink) => {
    setProblem(null);
    if (openQR === link.id) {
      setOpenQR(null);
      return;
    }
    if (!qrCodes[link.id]) {
      try {
        const dataUrl = await QRCode.toDataURL(link.bookingUrl, { width: 500, margin: 2 });
        setQrCodes((codes) => ({ ...codes, [link.id]: dataUrl }));
      } catch (err) {
        console.error('Failed to generate QR code:', err);
        setProblem({ id: link.id, text: "Couldn't draw the QR code. Copy the link instead." });
        return;
      }
    }
    trackEvent('qr-code-displayed');
    setOpenQR(link.id);
  };

  const copy = async (link: MagicLink) => {
    setProblem(null);
    try {
      await navigator.clipboard.writeText(link.bookingUrl);
      trackEvent('magic-link-copied');
      setCopiedId(link.id);
    } catch {
      setProblem({ id: link.id, text: "Couldn't copy. Show the QR code and select the link under it." });
    }
  };

  if (magicLinks.length === 0) {
    return (
      <div className="rounded-2xl border border-line bg-white p-8 text-center text-muted" role="status">
        No links here.
      </div>
    );
  }

  return (
    <ul className="flex flex-col gap-2.5" aria-label="Booking links">
      {magicLinks.map((link) => {
        const status = STATUS[link.status];
        const messenger = messengerHref(link.customerMessenger);
        const qr = openQR === link.id ? qrCodes[link.id] : undefined;
        return (
          <li key={link.id} className="rounded-2xl border border-line bg-white px-5 py-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <div className="flex min-w-[12rem] flex-1 flex-col gap-0.5">
                <span className="text-lg font-semibold text-ink">{link.customerName || 'Walk-in'}</span>
                <span className="text-sm text-muted">
                  Made {when(link.createdAt)} by {link.createdByName}
                  {messenger && (
                    <>
                      {' · '}
                      <a href={messenger} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-ink underline">
                        Messenger
                      </a>
                    </>
                  )}
                </span>
              </div>

              <div className="flex min-w-[11rem] flex-col items-start gap-1">
                <span className={`rounded-full border px-2.5 py-0.5 text-sm font-semibold ${status.pill}`}>{status.label}</span>
                <span className="text-sm text-muted">
                  {link.status === 'active' && `${timeLeft(link.expiresAt)} · until ${when(link.expiresAt)}`}
                  {link.status === 'expired' && `Ran out ${when(link.expiresAt)}`}
                  {link.status === 'used' && (
                    <>
                      {link.bookingPlate && (
                        <span className="font-semibold tracking-wide text-ink">{link.bookingPlate}</span>
                      )}
                      {link.usedAt && `${link.bookingPlate ? ' · ' : ''}${when(link.usedAt)}`}
                    </>
                  )}
                </span>
              </div>

              {link.status === 'active' && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => toggleQR(link)}
                    aria-expanded={openQR === link.id}
                    className={smallButton}
                  >
                    {openQR === link.id ? 'Hide QR code' : 'Show QR code'}
                  </button>
                  <button type="button" onClick={() => copy(link)} className={smallButton}>
                    {copiedId === link.id ? 'Copied' : 'Copy link'}
                  </button>
                </div>
              )}
            </div>

            {problem?.id === link.id && (
              <p role="alert" className="mt-3 text-sm text-danger">
                {problem.text}
              </p>
            )}

            {qr && (
              <div className="mt-4 flex flex-col gap-4 border-t border-line pt-4 sm:flex-row sm:items-start">
                {/* eslint-disable-next-line @next/next/no-img-element -- data URL QR code */}
                <img
                  src={qr}
                  alt={`QR code of the booking link${link.customerName ? ` for ${link.customerName}` : ''}`}
                  width={256}
                  height={256}
                  className="h-64 w-64 shrink-0 self-center rounded-xl border border-line bg-white sm:self-start"
                />
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <p className="text-ink">Ask the customer to point their phone camera at the QR code.</p>
                  <code className="block break-all rounded-xl border border-line bg-canvas px-3 py-2 text-xs text-ink">
                    {link.bookingUrl}
                  </code>
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
