// The read-only feedback viewer (`npm run feedback`, scripts/feedback-dashboard.mjs),
// adapted from patas's src/lib/feedback-view.ts. It runs on the owner's machine
// only and is never deployed: a row can hold a contact someone left for a
// reply, which is personal data, and the page has no login. Only SELECTs here.
//
// `db` is anything with node-pg's query(text, params). Tests pass PGlite.

export const FEEDBACK_KINDS = ['problem', 'idea', 'other'];
export const FEEDBACK_DAYS = 180; // keep in step with src/lib/feedback.ts
export const PAGE_SIZE = 100;

export function parseFilter(params) {
  const kind = params.get('kind');
  const before = Number(params.get('before'));
  return {
    kind: FEEDBACK_KINDS.includes(kind) ? kind : null,
    q: (params.get('q') ?? '').trim().slice(0, 200),
    before: Number.isSafeInteger(before) && before > 0 ? before : null,
  };
}

/** Newest first, PAGE_SIZE + 1 rows (the extra one says there's an older page). */
export function listQuery(f) {
  const where = [];
  const params = [];
  if (f.kind) {
    params.push(f.kind);
    where.push(`f.kind = $${params.length}`);
  }
  if (f.q) {
    params.push(f.q.toLowerCase());
    const p = `$${params.length}`;
    where.push(
      `(position(${p} in lower(f.message)) > 0 or position(${p} in lower(coalesce(f.contact, ''))) > 0` +
        ` or position(${p} in lower(coalesce(f.page, ''))) > 0 or position(${p} in lower(coalesce(u.name, ''))) > 0)`
    );
  }
  if (f.before) {
    params.push(f.before);
    where.push(`f.id < $${params.length}`);
  }
  const text =
    'select f.id, f.kind, f.message, f.contact, f.page, f.user_agent, f.branch_code, f.created_at,' +
    ' u.name as staff_name, u.username as staff_username' +
    ' from feedback f left join users u on u.user_id = f.user_id' +
    (where.length ? ` where ${where.join(' and ')}` : '') +
    ` order by f.id desc limit ${PAGE_SIZE + 1}`;
  return { text, params };
}

export async function loadFeedback(db, f) {
  const q = listQuery(f);
  const [list, byKind] = await Promise.all([
    db.query(q.text, q.params),
    db.query(
      "select kind, count(*)::int as n, (count(*) filter (where created_at > now() - interval '7 days'))::int as week" +
        ' from feedback group by kind'
    ),
  ]);
  const counts = { problem: 0, idea: 0, other: 0 };
  let week = 0;
  for (const r of byKind.rows) {
    counts[r.kind] = Number(r.n);
    week += Number(r.week);
  }
  const rows = list.rows.slice(0, PAGE_SIZE).map((r) => ({ ...r, id: Number(r.id), created_at: new Date(r.created_at) }));
  return { rows, more: list.rows.length > PAGE_SIZE, counts, week };
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** A rough device label from the user agent, enough to tell a phone from a laptop. */
export function device(ua) {
  if (!ua) return '';
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  const browser = /FBAN|FBAV|FB_IAB/.test(ua) ? 'Facebook in-app' : /Edg(A|iOS)?\//.test(ua) ? 'Edge'
    : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Chrome\/|CriOS\//.test(ua) ? 'Chrome'
    : /Firefox\/|FxiOS\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return [browser, os].filter(Boolean).join(' on ') || ua.slice(0, 60);
}

/** Who sent it: a logged-in staff member, or an anonymous visitor (usually a customer). */
export function sender(r) {
  if (r.staff_name) return `${r.staff_name} (@${r.staff_username}, ${r.branch_code ?? '?'})`;
  return r.page && r.page.startsWith('/book') ? 'Customer' : 'Visitor';
}

const LABEL = { problem: 'Problem', idea: 'Idea', other: 'Other' };
const when = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });

function href(f, change) {
  const g = { ...f, ...change };
  const p = new URLSearchParams();
  if (g.kind) p.set('kind', g.kind);
  if (g.q) p.set('q', g.q);
  if (g.before) p.set('before', String(g.before));
  const s = p.toString();
  return s ? `/?${s}` : '/';
}

export function renderPage(v, f, source) {
  const total = FEEDBACK_KINDS.reduce((n, k) => n + v.counts[k], 0);
  const tabs = [
    `<a class="${f.kind ? '' : 'on'}" href="${esc(href(f, { kind: null, before: null }))}">All <b>${total}</b></a>`,
    ...FEEDBACK_KINDS.map(
      (k) => `<a class="${f.kind === k ? 'on' : ''}" href="${esc(href(f, { kind: k, before: null }))}">${LABEL[k]} <b>${v.counts[k]}</b></a>`
    ),
  ].join('');
  const items = v.rows
    .map(
      (r) => `<article class="${r.kind}">
  <header><span class="kind">${LABEL[r.kind]}</span><time datetime="${r.created_at.toISOString()}">${esc(when.format(r.created_at))}</time><span class="who">${esc(sender(r))}</span>${r.page ? `<code>${esc(r.page)}</code>` : ''}<span class="ua" title="${esc(r.user_agent ?? '')}">${esc(device(r.user_agent))}</span><span class="id">#${r.id}</span></header>
  <p>${esc(r.message)}</p>
  ${r.contact ? `<p class="contact">Reply to: ${esc(r.contact)}</p>` : ''}
</article>`
    )
    .join('\n');
  const empty = f.q || f.kind ? 'Nothing matches.' : 'No feedback yet.';
  const older = v.more ? `<p class="more"><a href="${esc(href(f, { before: v.rows[v.rows.length - 1].id }))}">Older</a></p>` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Washboard feedback</title>
<style>
:root { --bg: #f6f8fb; --card: #fff; --ink: #111827; --muted: #4b5563; --line: #e5e7eb; --problem: #b91c1c; --idea: #15803d; --other: #4f46e5; color-scheme: light dark; }
@media (prefers-color-scheme: dark) { :root { --bg: #0f1218; --card: #171b23; --ink: #e5e7eb; --muted: #9ca3af; --line: #2a303b; --problem: #fca5a5; --idea: #86efac; --other: #a5b4fc; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 15px/1.5 system-ui, sans-serif; }
main { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; }
h1 { font-size: 22px; margin: 0 0 4px; }
.sub { color: var(--muted); margin: 0 0 16px; font-size: 13px; }
nav { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
nav a { padding: 4px 10px; border: 1px solid var(--line); border-radius: 999px; color: inherit; text-decoration: none; font-size: 14px; }
nav a.on { background: var(--ink); color: var(--bg); border-color: var(--ink); }
form { display: flex; gap: 6px; margin-bottom: 16px; }
input[type=search] { flex: 1; min-width: 0; padding: 6px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); color: inherit; font: inherit; }
button { padding: 6px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); color: inherit; font: inherit; cursor: pointer; }
article { background: var(--card); border: 1px solid var(--line); border-left: 4px solid var(--other); border-radius: 8px; padding: 10px 14px; margin-bottom: 10px; }
article.problem { border-left-color: var(--problem); } article.idea { border-left-color: var(--idea); }
article header { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; color: var(--muted); font-size: 13px; }
.kind { font-weight: 600; color: var(--ink); } .id { margin-left: auto; }
article p { margin: 6px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.contact { color: var(--muted); font-size: 14px; }
code { font-size: 12px; }
.more { text-align: center; }
</style></head>
<body><main>
<h1>Washboard feedback</h1>
<p class="sub">${esc(source)} · ${v.week} in the last 7 days · rows are deleted after ${FEEDBACK_DAYS} days · times in Manila</p>
<nav>${tabs}</nav>
<form method="get" action="/">${f.kind ? `<input type="hidden" name="kind" value="${f.kind}">` : ''}<input type="search" name="q" value="${esc(f.q)}" placeholder="Search messages, contacts, pages, staff" aria-label="Search"><button>Search</button>${f.q ? `<a href="${esc(href(f, { q: '', before: null }))}">Clear</a>` : ''}</form>
${items || `<p>${empty}</p>`}
${older}
</main></body></html>`;
}
