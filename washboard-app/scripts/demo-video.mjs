#!/usr/bin/env node
/**
 * Builds the onboarding demo videos from a scripted run through a LOCAL
 * washboard, with the counter PC and a customer's phone recorded at once.
 *
 *   npm run demo            # both cuts
 *   npm run demo -- --cut=full|phone
 *
 * Output (out/ is git-ignored):
 *   out/demo/washboard-demo.mp4        1920x1080, about 65 s: counter PC left, phone right
 *   out/demo/washboard-how-to-book.mp4 1080x1920, about 30 s: the phone only, for customers
 *   plus a poster .jpg for each
 *
 * Wording and timing live in scripts/demo/storyboard.json.
 *
 * Needs the same local setup as scripts/capture-guide-screenshots.mjs (a local
 * Postgres and the app on BASE_URL, default http://localhost:3000), ffmpeg on
 * PATH, and Edge (PW_CHANNEL=chrome for Chrome). Record against a production
 * build (`next build`, then `next start`) with
 * NEXT_PUBLIC_APP_URL=https://washboard.ithinkandicode.space set for both, so
 * the link and QR code on screen show the real domain; the phone still opens
 * each link on BASE_URL.
 *
 * ⚠ It EMPTIES the database's users, bookings, links, sessions and feedback
 * first, so it refuses any DATABASE_URL host but localhost / 127.0.0.1.
 * Accounts get random passwords that are never written down.
 *
 * The customer's status page polls every 10 seconds. So the video doesn't sit
 * through that wait, the script fires the page's own "tab became visible"
 * refresh after each change at the counter; the caption says "within 10
 * seconds", which is what a real customer sees.
 */
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import pg from 'pg';
import { chromium } from 'playwright';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sb = JSON.parse(readFileSync(path.join(APP, 'scripts', 'demo', 'storyboard.json'), 'utf8'));
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const OUT = path.join(APP, sb.outputDir);
const WORK = path.join(OUT, '.build');
const cutArg = process.argv.find((a) => a.startsWith('--cut='))?.slice(6);
const CUTS = cutArg ? cutArg.split(',') : ['full', 'phone'];
const log = (m) => console.log(`[demo] ${m}`);

// ---------- Guards ----------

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
if (!['localhost', '127.0.0.1'].includes(new URL(BASE).hostname)) {
  console.error('BASE_URL must be a local washboard: the run creates bookings and closes the shop.');
  process.exit(1);
}
if (spawnSync('ffmpeg', ['-version']).error) {
  console.error('ffmpeg is not on PATH.');
  process.exit(1);
}
try {
  const r = await fetch(`${BASE}/api/health?db=1`, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
} catch (e) {
  console.error(`Can't reach ${BASE} with a working database (${e.message}). Start next dev against DATABASE_URL first.`);
  process.exit(1);
}

function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status !== 0) throw new Error(`ffmpeg exited with ${r.status}: ffmpeg ${args.join(' ').slice(0, 300)}`);
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------- Seed an empty shop ----------

const pw = randomBytes(12).toString('base64url');
const db = new pg.Client({ connectionString: DATABASE_URL });
await db.connect();
await db.query('TRUNCATE feedback, account_tokens, bookings, customer_magic_links, sessions, rate_limits, users RESTART IDENTITY CASCADE');
await db.query("INSERT INTO shop_status (branch_code, is_open) VALUES ('MAIN', TRUE) ON CONFLICT (branch_code) DO UPDATE SET is_open = TRUE, reason = NULL");
const hash = await bcrypt.hash(pw, 10);
await db.query(
  `INSERT INTO users (branch_code, username, password_hash, name, role) VALUES
   ('MAIN', 'maria_owner', $1, 'Maria Santos', 'admin'), ('MAIN', 'rico_desk', $1, 'Rico Reyes', 'receptionist')`,
  [hash]
);

// ---------- Browsers ----------

rmSync(WORK, { recursive: true, force: true });
mkdirSync(path.join(WORK, 'desk'), { recursive: true });
mkdirSync(path.join(WORK, 'phone'), { recursive: true });

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge' });
async function context(opts) {
  const ctx = await browser.newContext({ colorScheme: 'light', ...opts });
  await ctx.route(/goatcounter/, (r) => r.abort()); // recordings never count as visits
  await ctx.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style');
      // Hide the Next dev badge and the text caret.
      st.textContent = 'nextjs-portal{display:none!important} *{caret-color:transparent!important}';
      document.head.appendChild(st);
    });
  });
  return ctx;
}
const deskCtx = await context({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 });
const phoneCtx = await context({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const desk = await deskCtx.newPage();
const phone = await phoneCtx.newPage();
for (const p of [desk, phone]) p.setDefaultTimeout(20_000);

// Rico logs in at the counter; two cars are already in the queue.
{
  const r = await deskCtx.request.post(`${BASE}/api/auth/login`, { data: { branch_code: 'MAIN', username: 'rico_desk', password: pw } });
  if (!r.ok()) throw new Error(`login failed: ${r.status()}`);
}
async function apiLink(name, messenger) {
  const r = await deskCtx.request.post(`${BASE}/api/magic-links/generate`, { data: { branchCode: 'MAIN', customerName: name, customerMessenger: messenger } });
  return (await r.json()).data.link.url.split('/').pop();
}
for (const who of [sb.people.inService, sb.people.noShow]) {
  const token = await apiLink(who.name, who.messenger);
  const r = await deskCtx.request.post(`${BASE}/api/bookings/submit`, {
    data: { token, plate: who.plate, vehicleMake: who.make, vehicleModel: who.model, customerName: who.name, customerMessenger: who.messenger },
  });
  if (!r.ok()) throw new Error(`seed booking failed: ${r.status()}`);
}
await db.query("UPDATE bookings SET status = 'in_service' WHERE plate = $1", [sb.people.inService.plate]);
const closedLinkToken = await apiLink('Walk-in', undefined);

// Hide the floating Feedback button in recordings (it covers the phone's footer).
for (const ctx of [deskCtx, phoneCtx]) {
  await ctx.addInitScript(() => {
    new MutationObserver(() => {
      for (const b of document.querySelectorAll('button')) if (b.textContent?.trim() === 'Feedback') b.style.display = 'none';
    }).observe(document, { childList: true, subtree: true });
  });
}

await desk.goto(`${BASE}/dashboard`);
await desk.getByText(sb.people.noShow.plate).waitFor();
await phone.setContent(`<!doctype html><html><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#f5f7fa;font-family:Inter,system-ui,sans-serif;color:#475569">
<svg width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#0b5cc2" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z"/></svg>
<div style="font-size:24px;font-weight:600;color:#0f172a">Waiting for a customer</div><div style="font-size:17px">They scan the QR code at the counter</div></body></html>`);

// ---------- Recorder ----------

/** Screenshots on a loop; an unchanged frame is skipped and the previous one held longer. */
function recorder(page, dir, t0) {
  const frames = [];
  let running = true;
  let n = 0;
  const loop = (async () => {
    let prev = '';
    while (running) {
      const shot = await page.screenshot({ type: 'jpeg', quality: 90, timeout: 0 }).catch(() => null);
      if (!shot) {
        await new Promise((r) => setTimeout(r, 40));
        continue;
      }
      const t = (performance.now() - t0) / 1000;
      const h = createHash('sha1').update(shot).digest('hex');
      if (h === prev) continue;
      prev = h;
      const file = `f${String(++n).padStart(5, '0')}.jpg`;
      writeFileSync(path.join(dir, file), shot);
      frames.push({ file, t });
    }
  })();
  return { frames, stop: async () => { running = false; await loop; } };
}

const T0 = performance.now();
const marks = {};
const mark = (name) => { marks[name] = (performance.now() - T0) / 1000; log(`mark ${name} @ ${marks[name].toFixed(1)}s`); };
const wait = (ms) => desk.waitForTimeout(ms);
const { typeDelayMs, beat, hold, longHold } = sb.pacing;
const deskRec = recorder(desk, path.join(WORK, 'desk'), T0);
const phoneRec = recorder(phone, path.join(WORK, 'phone'), T0);

/** The status page's own visibility refresh, instead of waiting out its 10 s poll. */
async function refreshPhone(expectText) {
  await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await phone.getByText(expectText, { exact: false }).first().waitFor();
}
const card = (plate) => desk.locator('li').filter({ hasText: plate });
const tab = (name) => desk.getByRole('tab', { name: new RegExp(`^${name}`) });

// ---------- The run ----------

// try/finally: a failed run must not leave the local shop closed.
try {
const c = sb.people.customer;
mark('start');
await wait(beat);

// 1. Make a link.
await desk.getByRole('link', { name: 'New customer link' }).click();
await desk.getByPlaceholder('John Doe').waitFor();
await wait(beat);
await desk.getByPlaceholder('John Doe').pressSequentially(c.name, { delay: typeDelayMs });
await desk.getByPlaceholder('m.me/johndoe or fb.com/johndoe').pressSequentially(c.messenger, { delay: typeDelayMs / 2 });
await desk.getByRole('button', { name: 'Make link and QR code' }).click();
await desk.getByText(/^Link ready/).waitFor();
const linkText = await desk.locator('body').innerText();
// The link shows NEXT_PUBLIC_APP_URL's domain when that's set; the phone opens the same path on BASE.
const customerUrl = BASE + new URL(linkText.match(/https?:\/\/\S+\/book\/MAIN\/[A-Za-z0-9_-]{128}/)[0]).pathname;
const qr = desk.locator('img[alt*="QR" i]').first();
if (await qr.count()) await qr.scrollIntoViewIfNeeded();
await wait(hold);

// 2. The customer scans and books.
mark('book');
await phone.goto(customerUrl);
await phone.getByPlaceholder('ABC 1234').waitFor();
await wait(beat);
await phone.getByPlaceholder('ABC 1234').pressSequentially(c.plate, { delay: typeDelayMs });
await phone.getByPlaceholder('Toyota').pressSequentially(c.make, { delay: typeDelayMs });
await phone.getByPlaceholder('Vios').pressSequentially(c.model, { delay: typeDelayMs });
await wait(beat);
await phone.getByRole('button', { name: 'Join the queue' }).click();
await phone.getByText('Your place in the queue').waitFor();
await phone.getByText('Updated').waitFor();
mark('booked');
await desk.goto(`${BASE}/dashboard`);
await card(c.plate).waitFor();
await wait(hold);

// 3. Their place updates by itself: finish the car being washed, cancel a no-show.
await tab('In service').click();
await card(sb.people.inService.plate).waitFor();
await wait(beat);
await card(sb.people.inService.plate).getByRole('button', { name: 'Finish' }).click();
await desk.getByText('Nothing here right now.').waitFor();
await refreshPhone('1 car ahead of you');
mark('advanced1');
await wait(beat);
await tab('Waiting').click();
const noShow = card(sb.people.noShow.plate);
await noShow.waitFor();
await wait(beat);
await noShow.getByRole('button', { name: 'More' }).click();
await wait(beat / 2);
await noShow.getByRole('menuitem', { name: 'Cancel booking…' }).click();
await wait(beat);
await noShow.getByRole('button', { name: 'Customer no-show' }).click();
await wait(beat);
await noShow.getByRole('button', { name: 'Cancel booking' }).click();
await noShow.waitFor({ state: 'detached' });
await refreshPhone("You're next");
mark('advanced2');
await wait(hold);

// 4. Message a customer who's nearly up (Messenger itself isn't opened).
mark('message');
const msg = card(c.plate).getByRole('link', { name: /Message/ });
await msg.hover();
await msg.evaluate((el) => { el.style.boxShadow = '0 0 0 4px rgba(11,92,194,.35)'; });
await wait(longHold);
await msg.evaluate((el) => { el.style.boxShadow = ''; });

// 5. Start washing, then Finish.
mark('service');
await card(c.plate).getByRole('button', { name: 'Start washing' }).click();
await desk.getByText('Nothing here right now.').waitFor();
await refreshPhone("It's your turn");
mark('turn');
await wait(hold);
await tab('In service').click();
await card(c.plate).waitFor();
await wait(beat);
await card(c.plate).getByRole('button', { name: 'Finish' }).click();
await desk.getByText('Nothing here right now.').waitFor();
await refreshPhone('All done');
mark('done');
await wait(hold);

// 6. Close the shop; a new customer opens a link.
mark('close');
await tab('Waiting').click();
await desk.getByRole('button', { name: 'Close shop…' }).click();
await wait(beat);
await desk.getByRole('dialog').getByLabel(sb.closeReason).check();
await wait(beat);
await desk.getByRole('dialog').getByRole('button', { name: 'Close shop' }).click();
await desk.getByText(`Closed · ${sb.closeReason}`).waitFor();
await phone.goto(`${BASE}/book/MAIN/${closedLinkToken}`);
await phone.getByText('Closed right now').waitFor();
await wait(longHold);
mark('end');

} finally {
  await deskRec.stop();
  await phoneRec.stop();
  await db.query("UPDATE shop_status SET is_open = TRUE, reason = NULL WHERE branch_code = 'MAIN'").catch(() => {});
  await db.end();
}
const DURATION = marks.end;
log(`recorded ${DURATION.toFixed(1)}s: ${deskRec.frames.length} desk frames, ${phoneRec.frames.length} phone frames`);

// ---------- Frames → constant-rate video ----------

function framesToVideo(rec, dir, out, end) {
  // The concat demuxer drops the first entry's duration (the phone came out
  // 12.8 s short and ran early), so the first frame goes in once more as a
  // one-frame lead-in.
  const lead = 1 / sb.fps;
  const lines = [`file '${rec.frames[0].file}'`, `duration ${lead.toFixed(4)}`];
  rec.frames.forEach((f, i) => {
    const next = i + 1 < rec.frames.length ? rec.frames[i + 1].t : end;
    const from = i === 0 ? lead : f.t;
    lines.push(`file '${f.file}'`, `duration ${Math.max(next - from, 0.001).toFixed(4)}`);
  });
  lines.push(`file '${rec.frames.at(-1).file}'`);
  writeFileSync(path.join(dir, 'list.txt'), lines.join('\n'));
  ffmpeg(['-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-vf', `scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=${sb.fps},format=yuv420p`,
    '-c:v', 'libx264', '-crf', '16', '-preset', 'medium', '-t', end.toFixed(3), out]);
}
const deskMp4 = path.join(WORK, 'desk.mp4');
const phoneMp4 = path.join(WORK, 'phone.mp4');
framesToVideo(deskRec, path.join(WORK, 'desk'), deskMp4, DURATION);
framesToVideo(phoneRec, path.join(WORK, 'phone'), phoneMp4, DURATION);

// ---------- Layers (cards, captions, backgrounds) rendered as PNGs ----------

const FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;700&display=block">';
const COL = { brand: '#0b5cc2', ink: '#0f172a', muted: '#475569', canvas: '#f5f7fa', line: '#e2e8f0' };
const drop = (s) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${COL.brand}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z"/></svg>`;
const doc = (w, h, body, opaque = true) => `<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>
html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:${opaque ? COL.canvas : 'transparent'}}
body{position:relative;color:${COL.ink};font-family:Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.d{font-family:'Space Grotesk',Inter,system-ui,sans-serif;letter-spacing:-0.01em}.abs{position:absolute}
</style></head><body>${body}</body></html>`;

const lp = await browser.newPage();
await lp.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue().catch(() => r.abort()));
async function png(file, w, h, body, opaque = true) {
  await lp.setViewportSize({ width: w, height: h });
  await lp.setContent(doc(w, h, body, opaque), { waitUntil: 'load' }).catch(() => {});
  await lp.evaluate(() => document.fonts.ready);
  await lp.screenshot({ path: file, omitBackground: !opaque });
  return file;
}
function cardBody(w, h, cd) {
  const big = w > h ? 120 : 132;
  return `<div class="abs" style="inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px;text-align:center;padding:0 90px">
${drop(w > h ? 120 : 160)}
<div class="d" style="font-size:${big}px;font-weight:700;line-height:1.02">${esc(cd.title)}</div>
<div style="font-size:${w > h ? 46 : 54}px;line-height:1.3;color:${COL.muted};max-width:${w > h ? 1300 : 900}px">${esc(cd.subtitle)}</div>
${cd.footnote ? `<div class="d" style="margin-top:20px;background:${COL.brand};color:#fff;font-size:${w > h ? 40 : 44}px;font-weight:700;padding:20px 44px;border-radius:999px">${esc(cd.footnote)}</div>` : ''}
</div>`;
}
function captionBody(w, band, cap) {
  return `<div class="abs" style="left:0;right:0;top:0;height:${band}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:0 60px">
<div class="d" style="font-size:${w > 1500 ? 54 : 64}px;font-weight:700;line-height:1.08">${cap.step ? `<span style="color:${COL.brand}">${esc(cap.step)}.</span> ` : ''}${esc(cap.title)}</div>
${cap.sub ? `<div style="font-size:${w > 1500 ? 30 : 38}px;line-height:1.25;color:${COL.muted}">${esc(cap.sub)}</div>` : ''}</div>`;
}
function stillVideo(img, seconds, w, h, out) {
  ffmpeg(['-loop', '1', '-framerate', String(sb.fps), '-t', String(seconds), '-i', img,
    '-vf', `scale=${w}:${h},fade=t=in:st=0:d=0.35:c=0xF5F7FA,fade=t=out:st=${(seconds - 0.35).toFixed(2)}:d=0.35:c=0xF5F7FA,format=yuv420p`,
    '-c:v', 'libx264', '-crf', '16', '-r', String(sb.fps), out]);
  return out;
}
function concat(parts, out) {
  ffmpeg([...parts.flatMap((p) => ['-i', p]), '-filter_complex',
    `${parts.map((_, i) => `[${i}:v]`).join('')}concat=n=${parts.length}:v=1:a=0[v]`, '-map', '[v]',
    '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-movflags', '+faststart', '-pix_fmt', 'yuv420p', out]);
}
function poster(video, at, out) {
  ffmpeg(['-ss', String(at), '-i', video, '-frames:v', '1', '-q:v', '3', out]);
}

mkdirSync(OUT, { recursive: true });

// ---------- Cut: full (side by side) ----------

if (CUTS.includes('full')) {
  const { width: W, height: H } = sb.full;
  const BAND = 190;
  const DH = 760, DW = Math.round((DH * 1280) / 800) & ~1; // desk 1216x760
  const PH = DH, PW = Math.round((PH * 390) / 844) & ~1; // phone 350x760
  const GAP = 70;
  const X0 = Math.round((W - (DW + GAP + PW)) / 2);
  const Y = BAND + 20;
  const PX = X0 + DW + GAP;
  const label = (x, w, text) => `<div class="abs" style="left:${x}px;width:${w}px;top:${Y + DH + 22}px;text-align:center;font-size:26px;font-weight:600;color:${COL.muted}">${esc(text)}</div>`;
  const bg = await png(path.join(WORK, 'full-bg.png'), W, H, `
<div class="abs" style="left:${X0 - 8}px;top:${Y - 8}px;width:${DW + 16}px;height:${DH + 16}px;border-radius:18px;background:#0f172a;box-shadow:0 24px 60px rgba(15,23,42,.18)"></div>
<div class="abs" style="left:${PX - 12}px;top:${Y - 12}px;width:${PW + 24}px;height:${PH + 24}px;border-radius:46px;background:#0f172a;box-shadow:0 24px 60px rgba(15,23,42,.18)"></div>
${label(X0, DW, 'Counter PC')}${label(PX, PW, "Customer's phone")}`);
  const mask = await png(path.join(WORK, 'phone-mask.png'), PW, PH, `<style>html,body{background:#000}</style><div class="abs" style="inset:0;border-radius:36px;background:#fff"></div>`);
  const caps = [];
  for (const [i, cap] of sb.full.captions.entries()) {
    if (!(cap.from in marks) || !(cap.to in marks)) throw new Error(`caption ${i}: unknown mark ${cap.from}/${cap.to}`);
    caps.push({ file: await png(path.join(WORK, `full-cap-${i}.png`), W, H, captionBody(W, BAND, cap), false), from: marks[cap.from], to: marks[cap.to] });
  }
  const inputs = ['-loop', '1', '-i', bg, '-i', deskMp4, '-i', phoneMp4, '-loop', '1', '-i', mask, ...caps.flatMap((c) => ['-loop', '1', '-i', c.file])];
  let f = `[1:v]scale=${DW}:${DH}:flags=lanczos[d];[2:v]scale=${PW}:${PH}:flags=lanczos,format=rgba[p0];[3:v]format=gray,scale=${PW}:${PH}[m];[p0][m]alphamerge[p];`;
  f += `[0:v][d]overlay=${X0}:${Y}[a];[a][p]overlay=${PX}:${Y}[b0]`;
  caps.forEach((c, i) => {
    f += `;[b${i}][${4 + i}:v]overlay=0:0:enable='between(t,${c.from.toFixed(2)},${(c.to - 0.01).toFixed(2)})'[b${i + 1}]`;
  });
  const demo = path.join(WORK, 'full-demo.mp4');
  ffmpeg([...inputs, '-filter_complex', f, '-map', `[b${caps.length}]`, '-t', DURATION.toFixed(3), '-r', String(sb.fps),
    '-c:v', 'libx264', '-crf', '16', '-preset', 'medium', '-pix_fmt', 'yuv420p', demo]);
  const title = stillVideo(await png(path.join(WORK, 'full-title.png'), W, H, cardBody(W, H, sb.cards.title)), sb.cards.title.seconds, W, H, path.join(WORK, 'full-title.mp4'));
  const end = stillVideo(await png(path.join(WORK, 'full-end.png'), W, H, cardBody(W, H, sb.cards.end)), sb.cards.end.seconds, W, H, path.join(WORK, 'full-end.mp4'));
  const out = path.join(OUT, 'washboard-demo.mp4');
  concat([title, demo, end], out);
  poster(out, sb.cards.title.seconds + marks.advanced1, path.join(OUT, 'washboard-demo-poster.jpg'));
  log(`wrote ${path.relative(APP, out)} (${(sb.cards.title.seconds + DURATION + sb.cards.end.seconds).toFixed(1)}s)`);
}

// ---------- Cut: phone only (how to book) ----------

if (CUTS.includes('phone')) {
  const { width: W, height: H } = sb.phone;
  const BAND = 330;
  const PH = 1460, PW = Math.round((PH * 390) / 844) & ~1; // 674x1460
  const PX = Math.round((W - PW) / 2), Y = BAND + 40;
  const bg = await png(path.join(WORK, 'phone-bg.png'), W, H, `
<div class="abs" style="left:${PX - 16}px;top:${Y - 16}px;width:${PW + 32}px;height:${PH + 32}px;border-radius:72px;background:#0f172a;box-shadow:0 30px 80px rgba(15,23,42,.2)"></div>`);
  const mask = await png(path.join(WORK, 'phone-mask-tall.png'), PW, PH, `<style>html,body{background:#000}</style><div class="abs" style="inset:0;border-radius:58px;background:#fff"></div>`);
  const pieces = [];
  for (const [i, seg] of sb.phone.segments.entries()) {
    if (!(seg.from in marks) || !(seg.to in marks)) throw new Error(`phone segment ${i}: unknown mark`);
    const ss = Math.max(0, marks[seg.from] - (seg.padBefore ?? 0));
    const to = Math.min(DURATION, marks[seg.to] + (seg.padAfter ?? 0));
    if (to - ss < 0.5) throw new Error(`phone segment ${i} (${seg.from}..${seg.to}) is under 0.5 s; give it padBefore/padAfter`);
    const cap = await png(path.join(WORK, `phone-cap-${i}.png`), W, H, captionBody(W, BAND, seg), false);
    const out = path.join(WORK, `phone-seg-${i}.mp4`);
    ffmpeg(['-loop', '1', '-i', bg, '-ss', ss.toFixed(3), '-t', (to - ss).toFixed(3), '-i', phoneMp4, '-loop', '1', '-i', mask, '-loop', '1', '-i', cap,
      '-filter_complex', `[1:v]scale=${PW}:${PH}:flags=lanczos,format=rgba,setpts=PTS-STARTPTS[p0];[2:v]format=gray,scale=${PW}:${PH}[m];[p0][m]alphamerge[p];[0:v][p]overlay=${PX}:${Y}[a];[a][3:v]overlay=0:0,fade=t=in:st=0:d=0.25:c=0xF5F7FA[v]`,
      '-map', '[v]', '-t', (to - ss).toFixed(3), '-r', String(sb.fps), '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', out]);
    pieces.push(out);
  }
  const title = stillVideo(await png(path.join(WORK, 'phone-title.png'), W, H, cardBody(W, H, sb.cards.titlePhone)), sb.cards.titlePhone.seconds, W, H, path.join(WORK, 'phone-title.mp4'));
  const end = stillVideo(await png(path.join(WORK, 'phone-end.png'), W, H, cardBody(W, H, { ...sb.cards.end, title: 'Ask at the counter for your link', subtitle: 'Bookings, your place in the queue, and nothing to install' })), sb.cards.end.seconds, W, H, path.join(WORK, 'phone-end.mp4'));
  const out = path.join(OUT, 'washboard-how-to-book.mp4');
  concat([title, ...pieces, end], out);
  poster(out, sb.cards.titlePhone.seconds + 1.5, path.join(OUT, 'washboard-how-to-book-poster.jpg'));
  const len = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out]).stdout.toString().trim();
  log(`wrote ${path.relative(APP, out)} (${Number(len).toFixed(1)}s)`);
}

await browser.close();
if (!process.argv.includes('--keep')) rmSync(WORK, { recursive: true, force: true });
log('done');
