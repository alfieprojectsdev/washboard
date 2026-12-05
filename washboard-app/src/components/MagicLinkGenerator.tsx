'use client';

import { useEffect, useRef, useState } from 'react';
import { trackEvent } from '@/components/GoatCounterAnalytics';

interface MagicLinkGeneratorProps {
  branchCode: string;
  onLinkGenerated: () => void;
}

interface NewLink {
  url: string;
  qrCode: string;
  expiresAt: string;
  customerName: string | null;
}

const input =
  'h-12 w-full rounded-xl border border-line-strong bg-white px-3 text-base text-ink placeholder:text-slate-500 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20 disabled:opacity-60';
const smallButton =
  'inline-flex h-11 items-center justify-center rounded-xl border border-line-strong bg-white px-4 font-semibold text-ink hover:bg-canvas focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/30';

export default function MagicLinkGenerator({ branchCode, onLinkGenerated }: MagicLinkGeneratorProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerMessenger, setCustomerMessenger] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newLink, setNewLink] = useState<NewLink | null>(null);
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  // Bring the QR code into view as soon as it exists: it's what the customer scans.
  useEffect(() => {
    if (newLink) resultRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [newLink]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsGenerating(true);

    const name = customerName.trim() || undefined;
    const messenger = customerMessenger.trim() || undefined;

    try {
      const response = await fetch('/api/magic-links/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // 500 px so the code stays sharp on a large or high-density screen.
        body: JSON.stringify({ branchCode, customerName: name, customerMessenger: messenger, qrSize: 500 }),
      });
      const data = await response.json().catch(() => null);

      if (response.ok && data?.success) {
        setNewLink({
          url: data.data.link.url,
          qrCode: data.data.qrCode,
          expiresAt: data.data.link.expiresAt,
          customerName: name ?? null,
        });
        setCopied(null);
        trackEvent('magic-link-generated', { hasCustomerName: !!name, hasMessenger: !!messenger });
        setCustomerName('');
        setCustomerMessenger('');
        onLinkGenerated();
      } else {
        setError(data?.error || "Couldn't make the link. Try again.");
      }
    } catch (err) {
      console.error('Error generating magic link:', err);
      setError("Couldn't reach Washboard. Check the internet connection and try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!newLink) return;
    try {
      await navigator.clipboard.writeText(newLink.url);
      trackEvent('magic-link-copied');
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  };

  return (
    <section className="rounded-2xl border border-line bg-white p-5 sm:p-6">
      <h2 className="font-display text-xl font-bold text-ink">New customer link</h2>
      <p className="mt-1 text-sm text-muted">
        Each link books one car and stops working after 24 hours. The customer scans the QR code, or you send them the
        link.
      </p>

      <form onSubmit={handleGenerate} className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="link-name" className="mb-1.5 block text-sm font-medium text-ink">
            Customer name <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            id="link-name"
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="John Doe"
            className={input}
            disabled={isGenerating}
          />
        </div>
        <div>
          <label htmlFor="link-messenger" className="mb-1.5 block text-sm font-medium text-ink">
            Messenger <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            id="link-messenger"
            type="text"
            value={customerMessenger}
            onChange={(e) => setCustomerMessenger(e.target.value)}
            placeholder="m.me/johndoe or fb.com/johndoe"
            aria-describedby="link-messenger-hint"
            className={input}
            disabled={isGenerating}
          />
          <p id="link-messenger-hint" className="mt-1 text-xs text-muted">
            m.me/username or fb.com/username
          </p>
        </div>
        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={isGenerating}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-6 text-base font-semibold text-white hover:bg-brand-dark focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 disabled:cursor-not-allowed disabled:opacity-60 md:w-auto"
          >
            {isGenerating ? 'Making the link…' : 'Make link and QR code'}
          </button>
        </div>
      </form>

      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      {newLink && (
        <div
          ref={resultRef}
          role="status"
          className="mt-5 flex scroll-mt-4 flex-col gap-5 rounded-2xl border border-ok-line bg-ok-bg p-4 sm:flex-row sm:items-start sm:p-5"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- data URL QR code from the API */}
          <img
            src={newLink.qrCode}
            alt="QR code of the new booking link"
            width={256}
            height={256}
            className="h-64 w-64 shrink-0 self-center rounded-xl border border-line bg-white sm:self-start"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <p className="font-display text-lg font-bold text-ok-ink">
              Link ready{newLink.customerName ? ` for ${newLink.customerName}` : ''}
            </p>
            <p className="text-ink">
              Ask the customer to point their phone camera at the QR code. Or copy the link and send it to them on
              Messenger.
            </p>
            <code className="block break-all rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink">
              {newLink.url}
            </code>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={handleCopy} className={smallButton}>
                {copied === 'yes' ? 'Copied' : 'Copy link'}
              </button>
              <button type="button" onClick={() => setNewLink(null)} className={smallButton}>
                Done
              </button>
              {copied === 'failed' && (
                <span className="text-sm text-danger">Couldn&apos;t copy. Select the link above and copy it.</span>
              )}
            </div>
            <p className="text-sm text-ok-ink">Works once, until {new Date(newLink.expiresAt).toLocaleString()}.</p>
          </div>
        </div>
      )}
    </section>
  );
}
