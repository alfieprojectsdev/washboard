-- Migration 004: platform admins (manage every branch; belong to none)
-- Date: 2026-12-18
-- Safe to re-run. Design: docs/PLATFORM_ADMIN.md.
--
-- A platform admin has role 'platform_admin' and branch_code NULL. The
-- branch they are working in is kept on their session row
-- (sessions.branch_code), so every route keeps reading one branch from the
-- session. Everyone else still belongs to exactly one branch.

ALTER TABLE users ALTER COLUMN branch_code DROP NOT NULL;

ALTER TABLE users DROP CONSTRAINT IF EXISTS valid_role;
ALTER TABLE users ADD CONSTRAINT valid_role
  CHECK (role IN ('receptionist', 'admin', 'platform_admin'));

ALTER TABLE users DROP CONSTRAINT IF EXISTS branch_matches_role;
ALTER TABLE users ADD CONSTRAINT branch_matches_role
  CHECK ((role = 'platform_admin') = (branch_code IS NULL));

-- idx_users_branch_username treats NULL branch codes as distinct, so
-- platform admin usernames need their own unique index.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_platform_username
  ON users(username) WHERE branch_code IS NULL;
