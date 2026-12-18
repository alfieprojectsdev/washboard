'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import StaffHeader from '@/components/StaffHeader';

type Kind = 'problem' | 'idea' | 'other';

interface Item {
  id: number;
  kind: Kind;
  message: string;
  contact: string | null;
  page: string | null;
  branchCode: string | null;
  createdAt: string;
  sender: string;
  device: string;
}

interface Filter {
  kind: Kind | null;
  q: string;
}

const KINDS: { key: Kind; label: string }[] = [
  { key: 'problem', label: 'Problems' },
  { key: 'idea', label: 'Ideas' },
  { key: 'other', label: 'Other' },
];

const PILL: Record<Kind, string> = {
  problem: 'border-red-200 bg-red-50 text-danger',
  idea: 'border-ok-line bg-ok-bg text-ok-ink',
  other: 'border-line-strong bg-canvas text-ink',
};

const button =
  'inline-flex h-11 items-center justify-center rounded-xl border border-line-strong bg-white px-4 font-semibold text-ink hover:bg-canvas focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 disabled:opacity-60';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });

function url(filter: Filter, before?: number) {
  const p = new URLSearchParams();
  if (filter.kind) p.set('kind', filter.kind);
  if (filter.q) p.set('q', filter.q);
  if (before) p.set('before', String(before));
  return `/api/feedback/list?${p}`;
}

async function load(f: Filter, before?: number) {
  const response = await fetch(url(f, before), { cache: 'no-store' });
  if (response.status === 401) {
    window.location.assign('/login');
    return null;
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) throw new Error(data.error || "Couldn't load feedback");
  return data.data as { items: Item[]; more: boolean; counts: Record<Kind, number>; week: number };
}

/** Read-only feedback from every branch, for platform admins. */
export default function FeedbackClient({
  user,
  workingBranch,
}: {
  user: { name: string; role: string };
  workingBranch: { branchCode: string; branchName: string };
}) {
  const [filter, setFilter] = useState<Filter>({ kind: null, q: '' });
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<Item[] | null>(null);
  const [more, setMore] = useState(false);
  const [counts, setCounts] = useState<Record<Kind, number>>({ problem: 0, idea: 0, other: 0 });
  const [week, setWeek] = useState(0);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  // The filter on screen now, so a slow "Older" answer for a filter the
  // admin has since left is dropped instead of appended.
  const current = useRef(filter);
  current.current = filter;

  useEffect(() => {
    let cancelled = false;
    setItems(null);
    setError('');
    load(filter)
      .then((data) => {
        if (cancelled || !data) return;
        setItems(data.items);
        setMore(data.more);
        setCounts(data.counts);
        setWeek(data.week);
      })
      .catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [filter]);

  const older = async () => {
    if (!items?.length) return;
    setLoadingMore(true);
    try {
      const asked = filter;
      const data = await load(asked, items[items.length - 1].id);
      if (data && current.current === asked) {
        setItems((shown) => [...(shown ?? []), ...data.items]);
        setMore(data.more);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingMore(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFilter({ ...filter, q: search.trim() });
  };

  const total = counts.problem + counts.idea + counts.other;
  const tab = (active: boolean) =>
    `h-10 rounded-full border px-3.5 text-sm font-semibold ${
      active ? 'border-brand bg-brand-tint text-brand-ink' : 'border-line-strong bg-white text-ink hover:bg-canvas'
    }`;

  return (
    <div className="min-h-screen bg-canvas">
      <StaffHeader
        branchName={workingBranch.branchName}
        branchCode={workingBranch.branchCode}
        userName={user.name}
        role={user.role}
        current="feedback"
      />

      <main className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6">
        <h1 className="font-display text-2xl font-bold text-ink">Feedback</h1>
        <p className="mb-4 mt-1 text-sm text-muted">
          From every branch. {week} in the last 7 days. Messages are deleted after 180 days. Times in Manila.
        </p>

        <div role="tablist" aria-label="Feedback kind" className="mb-3 flex flex-wrap items-center gap-2">
          <button type="button" role="tab" aria-selected={!filter.kind} className={tab(!filter.kind)} onClick={() => setFilter({ ...filter, kind: null })}>
            All {total}
          </button>
          {KINDS.map((k) => (
            <button
              key={k.key}
              type="button"
              role="tab"
              aria-selected={filter.kind === k.key}
              className={tab(filter.kind === k.key)}
              onClick={() => setFilter({ ...filter, kind: k.key })}
            >
              {k.label} {counts[k.key]}
            </button>
          ))}
        </div>

        <form onSubmit={submit} role="search" className="mb-4 flex gap-2">
          <label htmlFor="feedback-search" className="sr-only">
            Search feedback
          </label>
          <input
            id="feedback-search"
            type="search"
            maxLength={200}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search messages, contacts, pages, staff"
            className="h-11 min-w-0 flex-1 rounded-xl border border-line-strong bg-white px-3.5 text-ink placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20"
          />
          <button type="submit" className={button}>
            Search
          </button>
          {filter.q && (
            <button
              type="button"
              className={button}
              onClick={() => {
                setSearch('');
                setFilter({ ...filter, q: '' });
              }}
            >
              Clear
            </button>
          )}
        </form>

        {error && (
          <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}

        {items === null && !error && (
          <div className="rounded-2xl border border-line bg-white p-8 text-center text-muted" role="status">
            Loading feedback…
          </div>
        )}

        {items && items.length === 0 && (
          <div className="rounded-2xl border border-line bg-white p-8 text-center text-muted">
            {filter.q || filter.kind ? 'Nothing matches.' : 'No feedback yet.'}
          </div>
        )}

        {items && items.length > 0 && (
          <ul className="flex flex-col gap-2.5" aria-label="Feedback">
            {items.map((item) => (
              <li key={item.id} className="rounded-2xl border border-line bg-white px-5 py-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                  <span className={`rounded-full border px-2.5 py-0.5 font-semibold ${PILL[item.kind]}`}>
                    {KINDS.find((k) => k.key === item.kind)?.label.replace(/s$/, '') ?? item.kind}
                  </span>
                  <time dateTime={item.createdAt}>{when(item.createdAt)}</time>
                  <span>{item.sender}</span>
                  {(item.sender === 'Customer' || item.sender === 'Visitor') && item.branchCode && <span>{item.branchCode}</span>}
                  {item.page && <code className="text-xs">{item.page}</code>}
                  {item.device && <span>{item.device}</span>}
                  <span className="ml-auto">#{item.id}</span>
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words text-ink">{item.message}</p>
                {item.contact && <p className="mt-1 text-sm text-muted">Reply to: {item.contact}</p>}
              </li>
            ))}
          </ul>
        )}

        {more && (
          <div className="mt-4 text-center">
            <button type="button" disabled={loadingMore} onClick={older} className={button}>
              {loadingMore ? 'Loading…' : 'Older'}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
