'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import BookingForm, { type BookingDraft, type SubmitProblem } from '@/components/BookingForm';
import CustomerShell, {
  aboutMinutes,
  plural,
  primaryButton,
  secondaryButton,
} from '@/components/customer/CustomerShell';

type LinkError = 'NOT_FOUND' | 'EXPIRED' | 'ALREADY_USED' | 'BRANCH_INACTIVE';

interface LinkInfo {
  branchName: string;
  expiresAt: string;
  customerName?: string;
  customerMessenger?: string;
  shop: { isOpen: boolean; reason: string | null; since: string | null };
  queue: { ahead: number; waitMinutes: number };
}

type View =
  | { name: 'loading' }
  | { name: 'offline'; attempt: number }
  | { name: 'invalid'; error: LinkError }
  | { name: 'ready'; info: LinkInfo };

/** Automatic retries when the server can't be reached, 10 s apart. */
const MAX_ATTEMPTS = 5;
const RETRY_SECONDS = 10;
/** How often the page checks whether the shop has closed or reopened. */
const SHOP_RECHECK_MS = 60_000;

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const dayTimeFmt = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

export default function BookingPage() {
  const params = useParams();
  const token = params.token as string;
  const branchCode = params.branchCode as string;
  const router = useRouter();

  const [view, setView] = useState<View>({ name: 'loading' });
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [countdown, setCountdown] = useState(RETRY_SECONDS);
  const [draft, setDraft] = useState<Partial<BookingDraft>>({});
  const attemptRef = useRef(0);
  const latestCheckRef = useRef(0);

  /**
   * Ask the server about the link. A network error or 5xx means the queue
   * couldn't be reached, which is not the same as a bad link: the customer is
   * told their link is fine and the page retries by itself.
   *
   * `formOpen` is the minute-by-minute check behind an open form. It may only
   * update the shop and queue: a blip must not take the form away, and a link
   * that reads as used is usually this customer's own submit going through
   * (submitting reports a dead link anyway).
   */
  const check = useCallback(async ({ formOpen = false } = {}) => {
    const thisCheck = ++latestCheckRef.current;
    let response: Response;
    try {
      response = await fetch('/api/magic-links/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
        cache: 'no-store',
      });
    } catch {
      response = new Response(null, { status: 599 });
    }

    // A newer check has started, so this answer may be out of date.
    if (thisCheck !== latestCheckRef.current) return;
    if (formOpen && !response.ok) return;

    if (response.status === 400) {
      setView({ name: 'invalid', error: 'NOT_FOUND' });
      return;
    }
    if (!response.ok) {
      attemptRef.current += 1;
      setCountdown(RETRY_SECONDS);
      setView({ name: 'offline', attempt: attemptRef.current });
      return;
    }

    let data;
    try {
      ({ data } = await response.json());
    } catch {
      // A 200 that isn't our JSON (captive portal, proxy page): treat as offline.
      if (formOpen) return;
      attemptRef.current += 1;
      setCountdown(RETRY_SECONDS);
      setView({ name: 'offline', attempt: attemptRef.current });
      return;
    }
    if (thisCheck !== latestCheckRef.current) return;
    if (formOpen && !data?.valid) return;
    attemptRef.current = 0;
    setCheckedAt(new Date());
    if (!data?.valid) {
      setView({ name: 'invalid', error: data?.error ?? 'NOT_FOUND' });
      return;
    }
    setView({
      name: 'ready',
      info: {
        branchName: data.branchName,
        expiresAt: data.expiresAt,
        customerName: data.link?.customerName ?? undefined,
        customerMessenger: data.link?.customerMessenger ?? undefined,
        shop: data.shop,
        queue: data.queue,
      },
    });
  }, [token]);

  useEffect(() => {
    // Fetch-on-mount: state is set after the request resolves, not synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    check();
  }, [check]);

  // Offline: count down and retry, up to MAX_ATTEMPTS.
  const offlineAttempt = view.name === 'offline' ? view.attempt : 0;
  useEffect(() => {
    if (!offlineAttempt || offlineAttempt >= MAX_ATTEMPTS) return;
    const tick = setInterval(() => setCountdown((s) => Math.max(s - 1, 0)), 1000);
    return () => clearInterval(tick);
  }, [offlineAttempt]);

  // Retry when the countdown runs out (kept out of the updater above, which
  // React may call more than once).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- check() sets state after its request resolves
    if (offlineAttempt && offlineAttempt < MAX_ATTEMPTS && countdown === 0) check();
  }, [countdown, offlineAttempt, check]);

  // Has the shop closed or reopened? Look every minute, and when the tab comes
  // back into view.
  const isReady = view.name === 'ready';
  const formOpen = view.name === 'ready' && view.info.shop.isOpen;
  useEffect(() => {
    if (!isReady) return;
    const recheck = () => check({ formOpen });
    const timer = setInterval(recheck, SHOP_RECHECK_MS);
    const onVisible = () => document.visibilityState === 'visible' && recheck();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isReady, formOpen, check]);

  const handleSuccess = (bookingId: number, position: number) => {
    // The token rides in the fragment: the status page needs it to poll, and
    // fragments are never sent to the server.
    router.push(`/book/success?booking=${bookingId}&position=${position}#t=${token}`);
  };

  const handleProblem = (problem: SubmitProblem) => {
    if (problem.kind === 'link') {
      setView({ name: 'invalid', error: problem.code });
    } else if (view.name === 'ready') {
      // Show "closed" at once with the reason the submit gave, then ask the
      // server for the closing time and link expiry.
      setView({
        name: 'ready',
        info: { ...view.info, shop: { isOpen: false, reason: problem.reason, since: null } },
      });
      check();
    }
  };

  // Each state is a different screen: start it at the top.
  const screen = view.name === 'ready' ? (view.info.shop.isOpen ? 'open' : 'closed') : view.name;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  if (view.name === 'loading') {
    return (
      <CustomerShell>
        <p className="text-muted" role="status">
          Checking your link…
        </p>
      </CustomerShell>
    );
  }

  if (view.name === 'offline') {
    const gaveUp = view.attempt >= MAX_ATTEMPTS;
    return (
      <CustomerShell>
        <div className="flex flex-col gap-3">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-muted">
            <path d="M2 8.8a15 15 0 0 1 20 0" />
            <path d="M5.5 12.4a10 10 0 0 1 13 0" />
            <path d="M9 16a5 5 0 0 1 6 0" />
            <path d="M3 3l18 18" />
          </svg>
          <h1 className="font-display text-[26px] font-bold leading-tight">We can&apos;t reach the queue right now</h1>
          <p className="text-base leading-relaxed text-slate-700">
            Your link is fine. The booking system didn&apos;t answer, which usually clears up within a minute.
          </p>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-4" role="status" aria-live="polite">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-brand">
            <path d="M21 12a9 9 0 1 1-3-6.7" />
            <path d="M21 3v6h-6" />
          </svg>
          <div className="flex flex-col gap-0.5">
            <span className="text-[15px] font-semibold">
              {gaveUp ? 'Stopped trying for now' : `Trying again in ${countdown} seconds`}
            </span>
            <span className="text-[13px] text-muted">
              Attempt {Math.min(view.attempt, MAX_ATTEMPTS)} of {MAX_ATTEMPTS}
            </span>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-muted">
          Still not working? Show this screen to the person at the counter; they can add you to the queue by hand.
        </p>

        <button
          type="button"
          className={`${primaryButton} mt-auto`}
          onClick={() => {
            attemptRef.current = 0;
            check();
          }}
        >
          Try now
        </button>
      </CustomerShell>
    );
  }

  if (view.name === 'invalid') {
    const copy: Record<LinkError, { title: string; body: string }> = {
      ALREADY_USED: {
        title: 'This link has already been used',
        body: 'Each link books one car. If that was you, your booking is safe; open the confirmation page you saw after booking. Otherwise ask at the counter for a new link.',
      },
      EXPIRED: {
        title: 'This link has expired',
        body: 'Links last 24 hours. Ask at the counter for a new one.',
      },
      BRANCH_INACTIVE: {
        title: "This branch isn't taking bookings",
        body: 'Online booking is switched off here for now. Please ask at the counter.',
      },
      NOT_FOUND: {
        title: "This link doesn't work",
        body: 'Check that the whole link was copied, or ask at the counter for a new one.',
      },
    };
    const { title, body } = copy[view.error] ?? copy.NOT_FOUND;
    return (
      <CustomerShell>
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
          <h1 className="font-display text-2xl font-bold leading-tight">{title}</h1>
          <p className="text-base leading-relaxed text-slate-700">{body}</p>
        </div>
      </CustomerShell>
    );
  }

  const { info } = view;

  if (!info.shop.isOpen) {
    return (
      <CustomerShell branchName={info.branchName}>
        <div className="flex flex-col gap-3 rounded-2xl border border-warn-line bg-warn-bg p-5">
          <div className="flex items-center gap-2.5">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-warn-text">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            <h1 className="font-display text-2xl font-bold text-warn-ink">Closed right now</h1>
          </div>
          {info.shop.reason && (
            <p className="text-base text-warn-ink">
              <strong>Reason:</strong> {info.shop.reason}
            </p>
          )}
          {info.shop.since && (
            <p className="text-sm text-warn-text">Closed since {timeFmt.format(new Date(info.shop.since))}</p>
          )}
        </div>

        <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-white px-5 py-4">
          <h2 className="text-base font-semibold">Your link still works</h2>
          <p className="text-[15px] leading-relaxed text-slate-700">
            Nothing was used up. Open this same link again when the shop reopens, any time before{' '}
            <strong>{dayTimeFmt.format(new Date(info.expiresAt))}</strong>.
          </p>
          <p className="text-sm leading-relaxed text-muted">
            This page checks every minute and switches to the booking form by itself when the shop opens.
          </p>
        </div>

        {checkedAt && (
          <p className="flex items-center gap-2 text-[13px] text-muted" role="status" aria-live="polite">
            <span className="h-2 w-2 rounded-full bg-slate-400" aria-hidden="true" />
            Last checked {timeFmt.format(checkedAt)}
          </p>
        )}

        <button type="button" className={`${secondaryButton} mt-auto`} onClick={() => check()}>
          Check again
        </button>
      </CustomerShell>
    );
  }

  const ahead = info.queue.ahead;
  return (
    <CustomerShell
      branchName={info.branchName}
      headerBelow={
        <div className="flex items-center gap-2.5 rounded-xl border border-ok-line bg-ok-bg px-3 py-2.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-ok-dot" aria-hidden="true" />
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-ok-ink">Open now</span>
            <span className="text-[13px] text-ok-dot">
              {ahead === 0
                ? 'No cars waiting, you would be next'
                : `${plural(ahead, 'car')} ahead of you · ${aboutMinutes(info.queue.waitMinutes)}`}
            </span>
          </div>
        </div>
      }
    >
      <BookingForm
        branchCode={branchCode}
        token={token}
        initialData={{ customerName: info.customerName, customerMessenger: info.customerMessenger }}
        draft={draft}
        onDraftChange={(change) => setDraft((prev) => ({ ...prev, ...change }))}
        onSuccess={handleSuccess}
        onProblem={handleProblem}
      />
    </CustomerShell>
  );
}
