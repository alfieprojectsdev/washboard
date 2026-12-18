-- Migration 004 (down): remove the platform admin role.
--
-- Fails at SET NOT NULL while any platform admin rows exist. Delete them or
-- turn them back into branch accounts first, e.g.
--   UPDATE users SET role = 'admin', branch_code = 'MAIN' WHERE role = 'platform_admin';
-- (Their sessions point at a branch already, so they keep working.)

BEGIN;

DROP INDEX IF EXISTS idx_users_platform_username;
ALTER TABLE users DROP CONSTRAINT IF EXISTS branch_matches_role;
ALTER TABLE users DROP CONSTRAINT IF EXISTS valid_role;
ALTER TABLE users ADD CONSTRAINT valid_role CHECK (role IN ('receptionist', 'admin'));
ALTER TABLE users ALTER COLUMN branch_code SET NOT NULL;

COMMIT;
