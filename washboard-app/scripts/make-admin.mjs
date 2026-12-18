#!/usr/bin/env node
// Recovery tool: make an existing account an active admin, e.g. to promote
// the owner's pre-2026 receptionist account, or when the only admin has been
// removed or locked out. Day-to-day staff changes belong on the Staff page.
//
//   DATABASE_URL=postgres://... node scripts/make-admin.mjs MAIN owner_username
//
// With --platform, the account becomes a platform admin instead: it leaves
// the branch's staff list, manages every branch, and logs in with any branch
// code. Its old bookings and links keep its name. (docs/PLATFORM_ADMIN.md)
//
//   DATABASE_URL=postgres://... node scripts/make-admin.mjs --platform MAIN username
//
// If the owner has forgotten their password too, a no-developer alternative
// is to set OWNER_SETUP_CODE in Vercel, create a new platform admin at
// /signup, and delete the variable again.
import pg from 'pg';
import { makeAdmin } from './make-admin-core.mjs';

const args = process.argv.slice(2);
const platform = args.includes('--platform');
const [branch, username] = args.filter((a) => a !== '--platform');
if (!branch || !username || !process.env.DATABASE_URL) {
  console.error('usage: DATABASE_URL=... node scripts/make-admin.mjs [--platform] <BRANCH_CODE> <username>');
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const result = await makeAdmin(client, { branch, username, platform });
  if (result.ok) console.log(result.message);
  else {
    console.error(result.message);
    process.exitCode = 1;
  }
} finally {
  await client.end();
}
