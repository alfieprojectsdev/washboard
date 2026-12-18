// The SQL behind scripts/make-admin.mjs, split out so tests can run it on PGlite.
// `client` is anything with query(text, params) returning { rows }.

/**
 * Make @username in branch an active admin, or with platform: true, a
 * platform admin (role platform_admin, no branch). Returns { ok, message }.
 */
export async function makeAdmin(client, { branch, username, platform = false }) {
  const code = branch.toUpperCase();
  const name = username.toLowerCase();

  if (!platform) {
    const result = await client.query(
      `UPDATE users SET role = 'admin', disabled_at = NULL
       WHERE branch_code = $1 AND username = $2
       RETURNING name`,
      [code, name]
    );
    return result.rows.length === 0
      ? { ok: false, message: `No account @${name} in branch ${code}.` }
      : { ok: true, message: `${result.rows[0].name} (@${name}) is now an active admin of ${code}.` };
  }

  // Login checks the typed branch's account before a platform admin's, so a
  // platform admin's username must not be in use anywhere else.
  const clash = await client.query(
    `SELECT branch_code FROM users WHERE username = $1 AND (branch_code IS NULL OR branch_code <> $2)`,
    [name, code]
  );
  if (clash.rows.length > 0) {
    const where = clash.rows.map((r) => r.branch_code ?? 'platform admins').join(', ');
    return { ok: false, message: `@${name} is also used in: ${where}. Rename one account first.` };
  }

  const result = await client.query(
    `UPDATE users SET role = 'platform_admin', branch_code = NULL, disabled_at = NULL
     WHERE branch_code = $1 AND username = $2
     RETURNING user_id, name`,
    [code, name]
  );
  if (result.rows.length === 0) return { ok: false, message: `No account @${name} in branch ${code}.` };
  // A reset link a branch admin made earlier would otherwise let its holder
  // set the platform admin's password.
  await client.query(`DELETE FROM account_tokens WHERE kind = 'reset' AND user_id = $1 AND used_at IS NULL`, [
    result.rows[0].user_id,
  ]);
  return {
        ok: true,
        message: `${result.rows[0].name} (@${name}) is now a platform admin (all branches). Log in with any branch code.`,
      };
}
