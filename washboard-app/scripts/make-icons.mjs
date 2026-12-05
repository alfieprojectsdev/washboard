#!/usr/bin/env node
// Renders the app icons from public/icons/icon.svg and maskable.svg:
//   src/app/icon.svg        favicon for modern browsers (copied as is)
//   src/app/favicon.ico     32x32, for everything else
//   src/app/apple-icon.png  180x180, iOS home screen (full bleed; iOS rounds it)
//   public/icons/icon-192.png, icon-512.png, maskable-512.png  for the web manifest
//
//   node scripts/make-icons.mjs     (needs Edge, or PW_CHANNEL=chrome, and ffmpeg)
import { copyFileSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICONS = path.join(APP, 'public', 'icons');
const rounded = readFileSync(path.join(ICONS, 'icon.svg'), 'utf8');
const maskable = readFileSync(path.join(ICONS, 'maskable.svg'), 'utf8');
// Square, unrounded: for iOS, which applies its own mask.
const square = rounded.replace(' rx="112"', '');

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge' });
const page = await browser.newPage();
async function render(svg, size, out) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`
  );
  await page.screenshot({ path: out, omitBackground: true });
  console.log('wrote', path.relative(APP, out));
}
await render(rounded, 192, path.join(ICONS, 'icon-192.png'));
await render(rounded, 512, path.join(ICONS, 'icon-512.png'));
await render(maskable, 512, path.join(ICONS, 'maskable-512.png'));
await render(square, 180, path.join(APP, 'src', 'app', 'apple-icon.png'));
const tmp = path.join(ICONS, '.favicon-32.png');
await render(rounded, 32, tmp);
await browser.close();

const ico = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', tmp, path.join(APP, 'src', 'app', 'favicon.ico')], { stdio: 'inherit' });
rmSync(tmp);
if (ico.status !== 0) throw new Error('ffmpeg failed to write favicon.ico');
console.log('wrote src/app/favicon.ico');
copyFileSync(path.join(ICONS, 'icon.svg'), path.join(APP, 'src', 'app', 'icon.svg'));
console.log('wrote src/app/icon.svg');
