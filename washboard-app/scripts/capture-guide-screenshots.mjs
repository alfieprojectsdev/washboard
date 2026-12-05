#!/usr/bin/env node
// Regenerates the owner-guide screenshots in docs/images/guide/ by running the
// happy path through a local washboard with Playwright and the Edge that ships
// with Windows (channel 'msedge'; set PW_CHANNEL=chrome to use Chrome).
//
//   1. a local Postgres: e.g. `npx pglite-server --db=./.uat-db --max-connections=10`
//      (from a scratch folder), then `DATABASE_URL=... npm run db:migrate`
//   2. `next dev` with DATABASE_URL pointing at it, NEXT_PUBLIC_APP_URL=http://localhost:3000,
//      OWNER_SETUP_CODE set, and FEEDBACK_WEBHOOK_URL / NEXT_PUBLIC_GOATCOUNTER_CODE unset
//   3. DATABASE_URL=... OWNER_SETUP_CODE=... node scripts/capture-guide-screenshots.mjs
//
// ⚠ It EMPTIES the database's users, bookings, links, sessions and feedback
// first, so it refuses any host but localhost / 127.0.0.1. Accounts get fresh
// random passwords each run; nothing is written down.
import { mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { chromium } from 'playwright';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATABASE_URL = process.env.DATABASE_URL;
const dbHost = (() => {
  try {
    return new URL(DATABASE_URL).hostname;
  } catch {
    return null;
  }
})();
if (!DATABASE_URL || !['localhost', '127.0.0.1'].includes(dbHost)) {
  console.error('DATABASE_URL must point at a local database (localhost or 127.0.0.1); this script wipes it.');
  process.exit(1);
}
if (!process.env.OWNER_SETUP_CODE) {
  console.error('OWNER_SETUP_CODE must match the one next dev was started with.');
  process.exit(1);
}
const pw = () => randomBytes(12).toString('base64url');
const creds = {
  ownerSetupCode: process.env.OWNER_SETUP_CODE,
  owner: { username: 'maria_owner', name: 'Maria Santos', password: pw() },
  receptionist: { username: 'rico_desk', name: 'Rico Reyes', password: pw() },
};
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const OUT = path.join(APP, 'docs', 'images', 'guide');
mkdirSync(OUT, { recursive: true });

// Start from an empty shop each run.
const reset = new pg.Client({ connectionString: DATABASE_URL });
await reset.connect();
await reset.query("TRUNCATE feedback, account_tokens, bookings, customer_magic_links, sessions, rate_limits, users RESTART IDENTITY CASCADE");
// shop_status references users, so the CASCADE above empties it too.
await reset.query("INSERT INTO shop_status (branch_code, is_open) VALUES ('MAIN', TRUE) ON CONFLICT (branch_code) DO UPDATE SET is_open = TRUE, reason = NULL");
await reset.end();

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge' });
const hideDevBadge = (ctx) => ctx.addInitScript(() => { addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'nextjs-portal{display:none!important}'; document.head.appendChild(st); }); }).then(() => ctx);
const desktop = () => browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' }).then(hideDevBadge);
const phone = () =>
  browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'light' }).then(hideDevBadge);
const shot = async (page, name, opts = {}) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), ...opts });
  console.log('saved', name);
};
const field = (page, label) => page.getByLabel(label, { exact: true });

// 1-2. Login page, then the owner sets up the shop.
const ownerCtx = await desktop();
const owner = await ownerCtx.newPage();
await owner.goto(`${BASE}/login`);
await shot(owner, '01-login');
await owner.goto(`${BASE}/signup`);
await field(owner, 'Owner setup code').fill(creds.ownerSetupCode);
await owner.getByPlaceholder('3-50 letters, numbers, _ or -').fill(creds.owner.username);
await field(owner, 'Full name').fill(creds.owner.name);
await field(owner, 'Password (12+ characters)').fill(creds.owner.password);
await field(owner, 'Confirm password').fill(creds.owner.password);
await shot(owner, '02-owner-setup');
await owner.getByRole('button', { name: 'Create account' }).click();
await owner.waitForURL('**/dashboard');

// 3. Staff page: invite a receptionist.
await owner.goto(`${BASE}/dashboard/staff`);
await owner.getByPlaceholder('e.g. Rico, weekend shift').fill('Rico, weekday shift');
await owner.getByRole('button', { name: 'Create invite link' }).click();
const inviteInput = owner.locator('input[value*="/signup#invite="]');
await inviteInput.waitFor();
// Same path and #invite= fragment, opened on BASE (the link may show NEXT_PUBLIC_APP_URL's domain).
const inviteShown = new URL(await inviteInput.inputValue());
const inviteUrl = BASE + inviteShown.pathname + inviteShown.hash;
await shot(owner, '03-staff-invite', { fullPage: true });

// 4. Rico joins from the invite on his phone.
const ricoPhone = await (await phone()).newPage();
await ricoPhone.goto(inviteUrl);
await ricoPhone.getByPlaceholder('3-50 letters, numbers, _ or -').waitFor();
await ricoPhone.getByPlaceholder('3-50 letters, numbers, _ or -').fill(creds.receptionist.username);
await field(ricoPhone, 'Full name').fill(creds.receptionist.name);
await field(ricoPhone, 'Password (12+ characters)').fill(creds.receptionist.password);
await field(ricoPhone, 'Confirm password').fill(creds.receptionist.password);
await shot(ricoPhone, '04-invite-signup');
await ricoPhone.getByRole('button', { name: 'Create account' }).click();
await ricoPhone.waitForURL('**/dashboard');

// 5. Rico (at the counter PC) makes a booking link for a walk-in.
const deskCtx = await desktop();
const desk = await deskCtx.newPage();
await desk.goto(`${BASE}/login`);
await desk.getByPlaceholder('Branch Code (e.g., MAIN)').fill('MAIN');
await desk.getByPlaceholder('Username').fill(creds.receptionist.username);
await desk.getByPlaceholder('Password').fill(creds.receptionist.password);
await desk.getByRole('button', { name: 'Sign in' }).click();
await desk.waitForURL('**/dashboard');
await desk.goto(`${BASE}/dashboard/magic-links`);
await desk.getByPlaceholder('John Doe').fill('Juan Dela Cruz');
await desk.getByPlaceholder('m.me/johndoe or fb.com/johndoe').fill('m.me/juan.delacruz');
await desk.getByRole('button', { name: 'Make link and QR code' }).click();
await desk.getByText(/^Link ready/).waitFor();
// The link shows NEXT_PUBLIC_APP_URL's domain when that's set; Juan opens the same path on BASE.
const juanUrl = BASE + new URL((await desk.locator('code').filter({ hasText: /\/book\/MAIN\// }).last().innerText()).match(/https?:\/\/\S+\/book\/MAIN\/[A-Za-z0-9_-]{128}/)[0]).pathname;
await shot(desk, '05-magic-link', { fullPage: true });

// Two more customers, made through the API (not pictured).
const more = [];
for (const [name, handle] of [['Ana Lim', ''], ['Carlo Mendoza', 'fb.com/carlo.mendoza']]) {
  const r = await desk.request.post(`${BASE}/api/magic-links/generate`, { data: { branchCode: 'MAIN', customerName: name, customerMessenger: handle || undefined } });
  more.push((await r.json()).data.link.url.split('/').pop());
}

// 6-7. Juan books on his phone and watches the queue.
const juanCtx = await phone();
const juan = await juanCtx.newPage();
await juan.goto(juanUrl);
await juan.getByPlaceholder('ABC 1234').fill('NBC 1234');
await juan.getByPlaceholder('Toyota').fill('Toyota');
await juan.getByPlaceholder('Vios').fill('Vios');
await juan.getByPlaceholder('m.me/yourname').fill('m.me/juan.delacruz');
await shot(juan, '06-booking-form', { fullPage: true });
await juan.getByRole('button', { name: 'Join the queue' }).click();
await juan.waitForURL('**/book/success**').catch(async (e) => { console.log('BODY:', (await juan.locator('body').innerText()).slice(0, 600)); throw e; });

for (const [token, plate, make, model] of [[more[0], 'DAE 5821', 'Honda', 'City'], [more[1], 'ZTX 904', 'Mitsubishi', 'Mirage']]) {
  await desk.request.post(`${BASE}/api/bookings/submit`, { data: { token, plate, vehicleMake: make, vehicleModel: model } });
}
await juan.getByText('Your place in the queue').waitFor({ timeout: 20000 });
await shot(juan, '07-queue-status', { fullPage: true });

// 8-10. The queue, cancelling with a reason, closing the shop.
await desk.goto(`${BASE}/dashboard`);
await desk.getByText('NBC 1234').waitFor();
await shot(desk, '08-dashboard-queue');
const carloRow = desk.locator('li').filter({ hasText: 'ZTX 904' });
await carloRow.getByRole('button', { name: 'More' }).click();
await carloRow.getByRole('menuitem', { name: 'Cancel booking…' }).click();
await carloRow.getByRole('button', { name: 'Customer no-show' }).click();
await shot(desk, '09-cancel-reason');
await carloRow.getByRole('button', { name: 'Keep it' }).click();
await desk.getByRole('button', { name: 'Close shop…' }).click();
await desk.getByLabel('Closed early').check();
await shot(desk, '10-close-shop');
await desk.getByRole('dialog').getByRole('button', { name: 'Keep open' }).click();
// Start Juan's car, so the in-service tab has something in it.
await desk.locator('li').filter({ hasText: 'NBC 1234' }).getByRole('button', { name: 'Start washing' }).click();
await desk.getByRole('tab', { name: /In service/ }).click();
await desk.getByText('NBC 1234').waitFor();
await shot(desk, '11-in-service');

// 12-13. Owner: reset link for Rico, and the Account page.
await owner.goto(`${BASE}/dashboard/staff`);
await owner.locator('tbody tr').filter({ hasText: creds.receptionist.username }).getByRole('button', { name: 'Reset password' }).click();
await owner.getByText(/Reset link for/).waitFor();
await shot(owner, '12-staff-reset', { fullPage: true });
await owner.goto(`${BASE}/dashboard/account`);
await shot(owner, '13-account');

// 14. Feedback from a customer's phone.
await juan.getByRole('button', { name: 'Feedback' }).click();
await juan.getByPlaceholder('What happened, or what would you change?').fill('The QR code was quick to scan. Could you add the shop\u2019s opening hours?');
await shot(juan, '14-feedback');
await juan.getByRole('button', { name: 'Send' }).click();
await juan.waitForTimeout(1500);

// 15. A used link, as the customer sees it.
const reuse = await juanCtx.newPage();
await reuse.goto(juanUrl);
await reuse.getByText('This link has already been used').waitFor();
await shot(reuse, '15-link-used');

// 16. Privacy notice.
await reuse.goto(`${BASE}/privacy`);
await shot(reuse, '16-privacy');

// 17. The local feedback viewer.
const viewer = spawn(process.execPath, [path.join(APP, 'scripts', 'feedback-dashboard.mjs')], {
  env: { ...process.env, PORT: '3200' },
});
await new Promise((resolve, reject) => {
  viewer.stdout.on('data', (d) => String(d).includes('feedback: http') && resolve());
  viewer.on('exit', (code) => reject(new Error(`feedback viewer exited (${code}); is port 3200 free?`)));
});
const v = await (await desktop()).newPage();
await v.goto('http://127.0.0.1:3200/');
await shot(v, '17-feedback-viewer');
viewer.kill();

await browser.close();
console.log('done');
