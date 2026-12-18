# Platform admin and branches: design

Status: proposal, 2026-12-18. Nothing here is built yet. Review the open
questions at the end first; two of them change who gets the first account.

## What exists today

- `users.role` is `'receptionist' | 'admin'` (CHECK `valid_role` in migration
  001, and the same list on `account_tokens.role` in 003).
- Every user has one `branch_code` (NOT NULL), and logs in with branch code,
  username and password. Usernames are unique per branch
  (`idx_users_branch_username`).
- `getUserBySessionId()` re-reads the user row on every request and returns
  the user's `branch_code` as `session.branchCode`. Every queue, link, shop
  status and staff route scopes its queries to that value, so the tenant
  never comes from request input.
- `sessions` already has a `branch_code` column (FK to `branches`). Today it
  always equals the user's branch and nothing reads it.
- Branches exist only as rows. `MAIN` is seeded by 001. `branches.is_active`
  is read in one place: owner-setup signup refuses an inactive branch. A
  branch admin can't edit their branch's name or `avg_service_minutes`.
- The booking PATCH route already checks `booking.branch_code` against the
  session's branch inside the branch lock, so a stale tab can't move a car in
  another branch.

## The proposal in one paragraph

Add a third role, `platform_admin`. A platform admin belongs to no branch
(`users.branch_code` is NULL) and picks a **working branch**, which is stored
on their session row (`sessions.branch_code`, the column that's already
there). `getUserBySessionId()` returns that working branch as
`session.branchCode`, so every existing route keeps working unchanged, and
inside the working branch a platform admin has the branch admin's powers. On
top of that they get a Branches page to create, edit, deactivate and
reactivate branches and to invite each branch's first admin. Branch admins
and receptionists see no difference.

## Why not a `user_branches` grant table

A grant table (`user_id, branch_code, role`) would also let one person manage
two branches without managing all of them. It costs more than it buys right
now:

- Logins would need a global identity. Usernames are unique per branch today,
  so every account would move to globally unique usernames, and the login
  form would drop the branch code field. That changes the receptionist's
  login during the field test.
- `role` would move off `users`, so every role check, the staff list, the
  last-admin count and both token tables would change.
- Nobody has asked for "manager of two branches out of five". One car wash
  with a second branch fits the simpler model.

The working-branch-on-the-session part of this design is exactly what a
grant table would need too, so moving to grants later replaces "platform
admins may pick any branch" with "users may pick a branch they hold a grant
for", and the routes don't change again.

## Schema: migration 004

`src/lib/migrations/004_platform_admin.sql`, re-runnable:

```sql
-- Platform admins belong to no branch; everyone else belongs to exactly one.
ALTER TABLE users ALTER COLUMN branch_code DROP NOT NULL;

ALTER TABLE users DROP CONSTRAINT IF EXISTS valid_role;
ALTER TABLE users ADD CONSTRAINT valid_role
  CHECK (role IN ('receptionist', 'admin', 'platform_admin'));

ALTER TABLE users DROP CONSTRAINT IF EXISTS branch_matches_role;
ALTER TABLE users ADD CONSTRAINT branch_matches_role
  CHECK ((role = 'platform_admin') = (branch_code IS NULL));

-- The (branch_code, username) index treats NULLs as distinct, so platform
-- admins need their own uniqueness.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_platform_username
  ON users(username) WHERE branch_code IS NULL;
```

Notes:

- `DROP NOT NULL` is a catalog change. Each `ADD CONSTRAINT ... CHECK` scans
  `users`, which has a handful of rows. Every existing row passes both checks
  (all have a branch and role `receptionist` or `admin`), so the migration
  can't fail on production data unless a row has a role outside today's CHECK,
  which the CHECK already prevents.
- `account_tokens` doesn't change. A platform admin inviting a branch's first
  admin creates an ordinary `invite` token with that branch's code and role
  `admin`. Invites and resets for platform admin accounts are out of scope
  (see "Creating platform admins").
- No change to `branches`: `branch_name`, `location`, `avg_service_minutes`
  and `is_active` already exist, and its `updated_at` trigger is in 001.
- `src/lib/migrations/down/004_platform_admin_down.sql` drops the index and
  `branch_matches_role`, restores the two-role CHECK and `SET NOT NULL`. It
  refuses (the `SET NOT NULL` fails) while platform admin rows exist; the file
  says to delete or convert them first.

Old code keeps working on the new schema: the build runs 004 before the new
deployment goes live, and until someone creates a platform admin there are no
NULL branch codes for old code to trip over.

## Sessions and the working branch

- `getUserBySessionId()` becomes one query joining `sessions`, `users` and
  `branches`. For branch staff, `branchCode` is `users.branch_code`, as now.
  For a platform admin it's `sessions.branch_code`. `SessionData` keeps
  `branchCode: string`, so no route sees a NULL.
- The same query enforces deactivation: branch staff whose branch has
  `is_active = FALSE` get no session (the session row is deleted, as for a
  removed account). Platform admins are exempt, so they can open an inactive
  branch to reactivate or inspect it.
- `POST /api/session/branch { branch_code }` (platform admins only, 403 for
  everyone else) checks the branch exists and runs
  `UPDATE sessions SET branch_code = $1 WHERE sid = $2`. Active or inactive
  branches are both allowed.
- The working branch is per session, so switching in one tab switches every
  tab of that login. A dashboard left open on branch A then shows branch B on
  its next 10-second poll. Writes from a stale tab fail safe: the booking
  PATCH already returns 404 for a booking outside the session's branch, and
  the shop status, links and staff routes act on the session's branch, which
  is what the header now shows. The header shows the working branch's name in
  large type for this reason.

## Logging in

The login form doesn't change (branch code, username, password; `MAIN`
prefilled). The query becomes:

```sql
SELECT ... FROM users u
LEFT JOIN branches b ON b.branch_code = u.branch_code
WHERE u.username = $2 AND u.disabled_at IS NULL
  AND (u.branch_code = $1 OR u.branch_code IS NULL)
ORDER BY u.branch_code IS NULL   -- a branch account with that name wins
LIMIT 1
```

- A platform admin can type any branch code. If it names a branch, that's
  their first working branch; if not, they start in `MAIN` (or the first
  branch by code if `MAIN` is gone).
- If a branch account and a platform admin share a username, typing that
  branch's code picks the branch account and checks its password. Nobody gets
  the platform admin's access without the platform admin's password. To keep
  this from happening at all, creating a platform admin refuses a username
  that exists in any branch, and invite signup refuses a username a platform
  admin holds.
- Branch staff of an inactive branch get the same generic
  `INVALID_CREDENTIALS` as a wrong password.
- Still one query and one bcrypt compare, so timing and the generic error are
  unchanged.

## Roles and guards

New helpers in `src/lib/auth/session.ts`:

- `isBranchAdmin(user)`: `role` is `admin` or `platform_admin`.
- `requireAdmin()` accepts both roles (so the Staff page and its five routes
  work for a platform admin in their working branch).
- `requirePlatformAdmin()` and `requirePagePlatformAdmin()`: platform admins
  only; 403 / redirect to `/dashboard` for everyone else.

Rules, with what enforces each:

| Rule | Where |
|---|---|
| Branch admins and receptionists can't see or change platform admins | Staff queries filter `branch_code = <session branch>`; a NULL never matches. Tested. |
| Nobody invites a platform admin through an invite link | `account_tokens.role` CHECK stays `receptionist`/`admin`; the invite route only accepts those two. |
| No self role or access change | Unchanged. A platform admin's own row never appears in a branch's staff list anyway. |
| Staff changes lock the branch row, then re-check the actor | Unchanged lock. The actor re-check becomes `role = 'platform_admin' OR (role = 'admin' AND branch_code = <session branch>)`. |
| A branch keeps one active admin (`LAST_ADMIN`) | Unchanged for branch admins. **Platform admins are exempt**, so they can cut off a departing branch's only manager at once; the branch is then run by the platform admin until a new admin accepts an invite. (Open question 3.) |
| Branch codes are fixed once created | `bookings`, `users`, links, sessions and tokens reference `branch_code` without `ON UPDATE CASCADE`, and booking URLs contain it (`/book/MAIN/...`). The edit route doesn't accept a code. |
| Branches are never deleted | No delete route. Deactivate instead; bookings and accounts stay. |

The Branches page itself doesn't use `LAST_ADMIN`; a new branch has no admin
until its invite is used, and that's fine because its platform admin can run
it meanwhile.

## What deactivating a branch does

In one transaction holding the branch row lock (`SELECT ... FOR UPDATE`, the
same lock queue writes and staff changes take):

1. `is_active = FALSE`.
2. Delete the sessions of that branch's users (platform admins' sessions stay,
   even if it's their working branch).

And from then on:

- Its staff can't log in (above).
- `POST /api/magic-links/validate` and `POST /api/bookings/submit` refuse its
  links with "This branch isn't taking bookings". `POST
  /api/magic-links/generate` refuses too, so a platform admin working there
  can't make links that won't work.
- Its pending invite and reset links stop working while it's inactive
  (`peekAccountToken` and `claimAccountToken` join `branches` and require
  `is_active`). They work again if it's reactivated before they expire.
- Customers already in its queue keep their status page; nothing deletes
  bookings. The Branches page shows how many cars are still queued and asks
  for confirmation before deactivating a branch that has any.

Reactivating sets `is_active = TRUE`; staff log in again with their existing
passwords.

## API

All JSON, standard `{ success, data }` / `{ error, code }` shape, platform
admins only (`requirePlatformAdmin`), `Cache-Control: no-store`.

| Method and path | Body | Does |
|---|---|---|
| `GET /api/branches` | | Every branch with: code, name, location, `avg_service_minutes`, `is_active`, created date, active staff count, active admin count, active bookings count, pending invites count. |
| `POST /api/branches` | `branch_code, branch_name, location?, avg_service_minutes?` | Creates the branch and its `shop_status` row in one transaction. 400 `INVALID_BRANCH_CODE`, 409 `BRANCH_EXISTS`. |
| `PATCH /api/branches/:code` | any of `branch_name, location, avg_service_minutes, is_active` | Edits under the branch lock; deactivation as above. 404 for an unknown code. |
| `POST /api/branches/:code/invites` | `note?` | An `admin` invite for that branch, same token rules as the Staff page (7 days, single use, shown once, hash stored). Returns the link for the page to show with its QR code. |
| `POST /api/session/branch` | `branch_code` | Switches the working branch. |

Validation:

- `branch_code`: uppercased and trimmed, `^[A-Z0-9-]{2,20}$` (fits
  `VARCHAR(20)`, safe in a URL path).
- `branch_name`: 1 to 100 characters after trimming.
- `location`: optional, at most 200 characters.
- `avg_service_minutes`: integer 5 to 240, default 20 (MAIN's value).

A new branch's `shop_status` starts open, like `MAIN`. It can't take bookings
until someone there makes a booking link, so open-by-default lets nobody in.
(Open question 4.)

## Pages

All in the redesign's look (`StaffHeader`, the `line`/`ink`/`muted`/`brand`
tokens, the table styling from `MagicLinksTable` and `StaffClient`).

- **`/dashboard/branches`** (platform admins only). A table of branches with
  status, staff and queue counts. Above it, a "New branch" form (code, name,
  location, minutes per car). Each row has:
  - Open: switches the working branch and goes to the queue.
  - Edit: name, location, minutes per car, inline.
  - Invite admin: shows the one-time link and QR code, the same card the
    Staff page shows after creating an invite.
  - Deactivate / Reactivate, with the confirmation above.
  A branch with no active admin shows "No admin yet" with the invite button
  next to it.
- **`StaffHeader`**, for platform admins only: the branch name becomes a
  branch picker (a native `<select>`, so it works with a keyboard and screen
  reader) that calls `POST /api/session/branch` and reloads the page; the nav
  gains "Branches"; the role line reads "platform admin". Branch staff see
  the header exactly as now.
- `/dashboard`, `/dashboard/magic-links`, `/dashboard/staff` and
  `/dashboard/account` don't change; they already render
  `session.branchCode`.

## Creating platform admins

There's no invite link for platform admins in this version. Two ways in:

1. **`OWNER_SETUP_CODE` creates a platform admin** instead of a branch admin.
   The `/signup` setup form drops its branch code field. Everything else
   about the variable stays as it is: unset means closed, set it only for
   the minute it takes, 3 tries per hour per IP. Branch admins now come from
   invites (the Branches page, or the Staff page). This keeps a
   no-developer recovery path: if the only platform admin forgets their
   password, whoever has Vercel access sets the code and creates a new one.
2. **`scripts/make-admin.mjs --platform <BRANCH> <username>`** turns an
   existing branch account into a platform admin (role `platform_admin`,
   `branch_code` NULL, re-enabled). The account leaves that branch's staff
   list; its old bookings and links still show its name. It refuses if a
   platform admin already has that username. Without `--platform` the script
   works as today (make an account an active branch admin), so the runbook
   step and the owner guide's recovery note stay true.

Removing a platform admin, or resetting their password, is a database job
(`UPDATE users SET disabled_at = NOW() ...`) in this version. If there will be
more than one or two platform admins, a "Platform admins" section on the
Branches page is the next step, and it needs `account_tokens.branch_code` to
become nullable.

## Rollout on the live database

The field test with the receptionist account can carry on throughout:
receptionists' and branch admins' flows don't change, and the one shared
code path (login) is covered by the existing login tests plus new ones.

1. Open the PR with migration 004, the code and the tests.
2. **Alfie: Neon dry run.** Create a Neon branch of production and run
   `DATABASE_URL="<branch string>" npm run db:migrate` from `washboard-app`;
   `004_platform_admin.sql` should print `ran`. Run it a second time to see it
   re-runs cleanly. Delete the Neon branch. (Steps in
   `PRODUCTION_READINESS.md`, "Changing the schema after launch".)
3. Review per the repo's SOP, merge. The production build applies 004, then
   Vercel deploys.
4. Create the first platform admin, either way from "Creating platform
   admins". With the script:
   ```bash
   DATABASE_URL="<pooled string>" node scripts/make-admin.mjs --platform MAIN <username>
   ```
5. Smoke-test as the platform admin: switch to MAIN and back; open Branches;
   create the second branch for real (codes can't be deleted, so don't make a
   `TEST` branch on production unless you're happy to leave it deactivated);
   create an admin invite and open it in a private window far enough to see
   the branch name, then revoke it from that branch's Staff page; edit the
   branch's minutes per car.
6. Log in as the field-test receptionist and confirm the dashboard is
   unchanged.

Rollback: revert the PR. Old code runs fine on the new schema as long as no
code path meets a NULL `branch_code`, so before reverting, convert or disable
platform admins (`UPDATE users SET disabled_at = NOW() WHERE role =
'platform_admin'`); disabled rows are never read by old code's session or
login queries. Running the down migration is optional.

## Tests (PGlite)

New `src/__tests__/branches/` plus additions to the auth and staff suites:

- Migration: `schema.test.ts` already re-runs every file. Add: inserting a
  platform admin with a branch code, or a branch user without one, violates
  `branch_matches_role`; two platform admins can't share a username.
- Login: platform admin logs in with any existing branch code and gets it as
  working branch; with an unknown code starts in `MAIN`; a same-named branch
  account wins for its branch; branch staff of an inactive branch get
  `INVALID_CREDENTIALS`.
- Sessions: deactivating a branch ends its staff's sessions but not a
  platform admin's; `POST /api/session/branch` works for platform admins,
  403 for admins and receptionists, 404 for an unknown branch.
- Branches API: 401/403 for anonymous, receptionist and branch admin on every
  route; create (with `shop_status` row), duplicate 409, bad code 400, edit,
  deactivate and reactivate; admin invite for a new branch, then signup
  through it lands in that branch as `admin`.
- Guards: a branch admin's staff list doesn't include platform admins, and
  PATCH / reset-link on a platform admin's id is 404; a platform admin in
  their working branch can do everything a branch admin can; a platform
  admin may remove a branch's last admin; a branch admin still can't
  (`LAST_ADMIN`).
- Inactive branch: link validate, booking submit and link generate refuse;
  invite peek and claim refuse, and work again after reactivation.
- Setup code creates a platform admin; invite signup refuses a username a
  platform admin holds.
- `make-admin.mjs --platform` is plain SQL; one test runs it against PGlite
  the way `migrate.test.ts` runs the migration CLI, if that harness allows,
  otherwise it's covered by a manual run in the smoke test.

## Docs that change with it

- `/privacy`: who can see customer details becomes "staff of the branch you
  booked at, and the business's platform admins". Account data is unchanged
  (a platform admin's account holds the same fields, with no branch).
- `washboard-app/docs/carwash_owner_guide.md`: a "Running more than one
  branch" section (Branches page, switching, inviting a branch's admin,
  deactivating), and the setup-code paragraph updated for point 1 above.
- `CLAUDE.md`: role list, admin and platform admin endpoints, the working
  branch rule ("the tenant comes from the session, which for platform admins
  is the working branch").
- `docs/PRODUCTION_READINESS.md`: replace the "Admins manage their own branch
  only. There is no cross-branch owner view" tradeoff, and add the per-login
  working branch tradeoff.

## Open questions for Alfie

1. **Who is the platform admin?** You (running Washboard for the car wash),
   the car wash's owner, or both? Either works with this design. But a
   platform admin sees every branch in the database, so if Washboard ever
   serves a second, unrelated car wash business, both businesses would share
   platform admins. That needs an organisations table above branches, which
   this design leaves out.
2. **Does the current MAIN admin become the platform admin?** With
   `--platform` their account leaves MAIN's staff list, and MAIN has no branch
   admin of its own until someone accepts an admin invite (the platform admin
   covers it meanwhile). The alternative is a fresh platform admin account
   via `OWNER_SETUP_CODE`, leaving MAIN's admin where they are.
3. **Platform admins exempt from `LAST_ADMIN`?** Proposed yes, so a departing
   manager can be cut off without waiting for their replacement to sign up.
4. **New branches open or closed by default?** Proposed open, like `MAIN`.
5. **What does the UI call the role?** The code uses `platform_admin`. The
   owner guide and error messages already call branch admins "the shop
   owner", so "Owner" would be confusing on screen. Proposed label: "Head
   office". "Platform admin" is fine if only you will see it.
