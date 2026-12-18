'use client';

import { FormEvent, useEffect, useState } from 'react';
import StaffHeader from '@/components/StaffHeader';
import { switchBranch } from '@/components/BranchPicker';
import type { BranchSummary } from '@/lib/branches';

interface NewInvite {
  branchCode: string;
  branchName: string;
  url: string;
  qrCode: string;
  expiresAt: string;
  note: string | null;
}

const button =
  'inline-flex h-11 items-center justify-center rounded-xl border border-line-strong bg-white px-4 font-semibold text-ink hover:bg-canvas focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 disabled:opacity-60';
const primary =
  'inline-flex h-11 items-center justify-center rounded-xl bg-brand px-5 font-semibold text-white hover:bg-brand-dark focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 disabled:opacity-60';
const input =
  'h-11 w-full rounded-xl border border-line-strong bg-white px-3.5 text-ink placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20';
const label = 'mb-1 block text-sm font-semibold text-ink';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-2">
      <input
        readOnly
        value={url}
        aria-label="Invite link"
        onFocus={(e) => e.target.select()}
        className="h-11 min-w-0 flex-1 rounded-xl border border-line-strong bg-canvas px-3 font-mono text-xs text-ink"
      />
      <button
        type="button"
        className={button}
        onClick={async () => {
          await navigator.clipboard.writeText(url).catch(() => {});
          setCopied(true);
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

/** Edit a branch's name, location and minutes per car (the code is fixed). */
function EditBranch({
  branch,
  busy,
  onSave,
  onCancel,
}: {
  branch: BranchSummary;
  busy: boolean;
  onSave: (change: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(branch.branchName);
  const [location, setLocation] = useState(branch.location ?? '');
  const [minutes, setMinutes] = useState(String(branch.avgServiceMinutes));
  const id = (field: string) => `edit-${branch.branchCode}-${field}`;
  return (
    <form
      className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[2fr_2fr_1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ branch_name: name, location, avg_service_minutes: Number(minutes) });
      }}
    >
      <div>
        <label htmlFor={id('name')} className={label}>
          Name
        </label>
        <input id={id('name')} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </div>
      <div>
        <label htmlFor={id('location')} className={label}>
          Location
        </label>
        <input id={id('location')} maxLength={200} value={location} onChange={(e) => setLocation(e.target.value)} className={input} />
      </div>
      <div>
        <label htmlFor={id('minutes')} className={label}>
          Minutes per car
        </label>
        <input
          id={id('minutes')}
          type="number"
          required
          min={5}
          max={240}
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          className={input}
        />
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={primary}>
          Save
        </button>
        <button type="button" onClick={onCancel} className={button}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/**
 * Platform admins: create branches, edit or deactivate them, invite each
 * branch's admin, and open a branch to work in it.
 */
export default function BranchesClient({
  user,
  workingBranch,
}: {
  user: { name: string; role: string };
  workingBranch: { branchCode: string; branchName: string };
}) {
  const [branches, setBranches] = useState<BranchSummary[] | null>(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [invite, setInvite] = useState<NewInvite | null>(null);
  const [form, setForm] = useState({ code: '', name: '', location: '', minutes: '20' });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/branches', { cache: 'no-store' })
      .then(async (response) => {
        if (response.status === 401) {
          window.location.href = '/login';
          return;
        }
        const data = await response.json();
        if (cancelled) return;
        if (!response.ok || !data.success) throw new Error(data.error || "Couldn't load branches");
        setBranches(data.data.branches);
      })
      .catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const call = async (url: string, init: RequestInit) => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json' } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || 'Something went wrong');
        return null;
      }
      setReload((n) => n + 1);
      return data;
    } catch {
      setError('No connection. Please try again.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const data = await call('/api/branches', {
      method: 'POST',
      body: JSON.stringify({
        branch_code: form.code,
        branch_name: form.name,
        location: form.location,
        avg_service_minutes: Number(form.minutes),
      }),
    });
    if (data) setForm({ code: '', name: '', location: '', minutes: '20' });
  };

  const save = async (branch: BranchSummary, change: Record<string, unknown>) => {
    if (await call(`/api/branches/${branch.branchCode}`, { method: 'PATCH', body: JSON.stringify(change) })) setEditing(null);
  };

  const setActive = async (branch: BranchSummary, active: boolean) => {
    if (!active) {
      const queued = branch.activeBookings > 0 ? ` ${plural(branch.activeBookings, 'car is', 'cars are')} still in its queue.` : '';
      const ok = confirm(
        `Deactivate ${branch.branchName}?${queued} Its staff will be signed out and can't log in, and its booking and invite links stop working until you reactivate it.`
      );
      if (!ok) return;
    }
    await call(`/api/branches/${branch.branchCode}`, { method: 'PATCH', body: JSON.stringify({ is_active: active }) });
  };

  const inviteAdmin = async (branch: BranchSummary) => {
    const data = await call(`/api/branches/${branch.branchCode}/invites`, { method: 'POST', body: '{}' });
    if (data) setInvite(data.data.invite);
  };

  const open = async (branch: BranchSummary) => {
    setBusy(true);
    const problem = await switchBranch(branch.branchCode, '/dashboard');
    if (problem) {
      setError(problem);
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas">
      <StaffHeader
        branchName={workingBranch.branchName}
        branchCode={workingBranch.branchCode}
        userName={user.name}
        role={user.role}
        current="branches"
      />

      <main className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6">
        <h1 className="mb-4 font-display text-2xl font-bold text-ink">Branches</h1>

        {error && (
          <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}

        <section aria-labelledby="new-branch" className="mb-8 rounded-2xl border border-line bg-white p-5">
          <h2 id="new-branch" className="font-display text-lg font-bold text-ink">
            New branch
          </h2>
          <p className="mt-1 text-sm text-muted">
            The code goes into booking links and staff type it to log in, so it can&apos;t be changed later. A new
            branch starts open; nobody can book until its staff make booking links.
          </p>
          <form onSubmit={create} className="mt-4 grid gap-3 sm:grid-cols-[1fr_2fr_2fr_1fr_auto] sm:items-end">
            <div>
              <label htmlFor="branch-code" className={label}>
                Code
              </label>
              <input
                id="branch-code"
                required
                maxLength={20}
                pattern="[A-Za-z0-9\-]{2,20}"
                title="2-20 letters, numbers or hyphens"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="e.g. NORTH"
                className={`${input} font-mono uppercase`}
              />
            </div>
            <div>
              <label htmlFor="branch-name" className={label}>
                Name
              </label>
              <input
                id="branch-name"
                required
                maxLength={100}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. North Branch"
                className={input}
              />
            </div>
            <div>
              <label htmlFor="branch-location" className={label}>
                Location <span className="font-normal text-muted">(optional)</span>
              </label>
              <input
                id="branch-location"
                maxLength={200}
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className={input}
              />
            </div>
            <div>
              <label htmlFor="branch-minutes" className={label}>
                Minutes per car
              </label>
              <input
                id="branch-minutes"
                type="number"
                required
                min={5}
                max={240}
                value={form.minutes}
                onChange={(e) => setForm({ ...form, minutes: e.target.value })}
                className={input}
              />
            </div>
            <button type="submit" disabled={busy} className={primary}>
              Create branch
            </button>
          </form>
        </section>

        {invite && (
          <section
            aria-label="New admin invite"
            className="mb-6 flex flex-col gap-4 rounded-2xl border border-ok-line bg-ok-bg p-5 sm:flex-row sm:items-start"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL QR code */}
            <img
              src={invite.qrCode}
              alt="QR code of the invite link"
              className="h-48 w-48 shrink-0 self-center rounded-xl border border-line bg-white sm:self-start"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <p className="font-semibold text-ok-ink">
                Admin invite for {invite.branchName} (shown once). Send it to the person who will run the branch.
              </p>
              <CopyLink url={invite.url} />
              <p className="text-sm text-ok-ink">
                Works once and expires {when(invite.expiresAt)}. To revoke it, open the branch and go to Staff.
              </p>
              <div>
                <button type="button" className={button} onClick={() => setInvite(null)}>
                  Done
                </button>
              </div>
            </div>
          </section>
        )}

        {branches === null && !error && (
          <div className="rounded-2xl border border-line bg-white p-8 text-center text-muted" role="status">
            Loading branches…
          </div>
        )}

        {branches && (
          <ul className="flex flex-col gap-2.5" aria-label="Branches">
            {branches.map((branch) => {
              const here = branch.branchCode === workingBranch.branchCode;
              return (
                <li key={branch.branchCode} className="rounded-2xl border border-line bg-white px-5 py-4">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                    <div className="flex min-w-[14rem] flex-1 flex-col gap-0.5">
                      <span className="text-lg font-semibold text-ink">
                        {branch.branchName} <span className="font-mono text-base font-normal text-muted">{branch.branchCode}</span>
                      </span>
                      <span className="text-sm text-muted">
                        {branch.location || 'No location'} · {branch.avgServiceMinutes} min per car
                      </span>
                    </div>
                    <div className="flex min-w-[13rem] flex-col items-start gap-1">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-sm font-semibold ${
                          branch.isActive ? 'border-ok-line bg-ok-bg text-ok-ink' : 'border-line-strong bg-canvas text-muted'
                        }`}
                      >
                        {branch.isActive ? 'Active' : 'Deactivated'}
                        {here ? ' · you are working here' : ''}
                      </span>
                      <span className="text-sm text-muted">
                        {plural(branch.activeStaff, 'account')} ·{' '}
                        {branch.activeAdmins === 0 ? (
                          <span className="font-semibold text-warn-text">no admin yet</span>
                        ) : (
                          plural(branch.activeAdmins, 'admin')
                        )}{' '}
                        · {branch.activeBookings} in queue
                        {branch.pendingInvites > 0 ? ` · ${plural(branch.pendingInvites, 'invite')} waiting` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {!here && (
                        <button type="button" disabled={busy} onClick={() => open(branch)} className={button}>
                          Open
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setEditing(editing === branch.branchCode ? null : branch.branchCode)}
                        aria-expanded={editing === branch.branchCode}
                        className={button}
                      >
                        Edit
                      </button>
                      {branch.isActive && (
                        <button type="button" disabled={busy} onClick={() => inviteAdmin(branch)} className={button}>
                          Invite admin
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setActive(branch, !branch.isActive)}
                        className={`${button} ${branch.isActive ? 'text-danger' : ''}`}
                      >
                        {branch.isActive ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </div>
                  </div>
                  {editing === branch.branchCode && (
                    <EditBranch
                      branch={branch}
                      busy={busy}
                      onSave={(change) => save(branch, change)}
                      onCancel={() => setEditing(null)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
