/**
 * Account roles. Safe to import from client components (no server imports).
 *
 * - receptionist: runs the queue and booking links in their branch.
 * - admin: also manages their branch's staff (the "shop owner" in the UI).
 * - platform_admin: belongs to no branch; works in one branch at a time (the
 *   working branch, kept on their session) with an admin's powers there, and
 *   creates and manages branches. See docs/PLATFORM_ADMIN.md.
 */
export type Role = 'receptionist' | 'admin' | 'platform_admin';

export const PLATFORM_ADMIN = 'platform_admin';

/** What the screens call each role. */
export const ROLE_LABELS: Record<string, string> = {
  receptionist: 'receptionist',
  admin: 'admin',
  platform_admin: 'platform admin',
};

export const roleLabel = (role: string) => ROLE_LABELS[role] ?? role;

/** Admin powers in the session's branch: branch admins and platform admins. */
export const isBranchAdmin = (user: { role: string }) => user.role === 'admin' || user.role === PLATFORM_ADMIN;

export const isPlatformAdmin = (user: { role: string }) => user.role === PLATFORM_ADMIN;
