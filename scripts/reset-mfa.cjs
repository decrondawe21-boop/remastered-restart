// Emergency operator-only recovery. No action occurs without both confirmation
// flags. This does not change passwords, roles, or client records.
const { loadDotEnv } = require('../server/env.cjs');
const { getPool } = require('../server/db.cjs');

const args = process.argv.slice(2);
const valueFor = (flag) => args[args.indexOf(flag) + 1];
const userId = args.includes('--user-id') ? valueFor('--user-id') : '';
const confirmation = args.includes('--confirm-user-id') ? valueFor('--confirm-user-id') : '';
if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(userId)) {
  console.error('Usage: node scripts/reset-mfa.cjs --user-id UUID [--execute --confirm-user-id SAME_UUID]');
  process.exit(1);
}
if (args.includes('--execute') && confirmation !== userId) {
  console.error('No change made: --confirm-user-id must exactly match --user-id.');
  process.exit(1);
}

loadDotEnv();
(async () => {
  const connection = await getPool().getConnection();
  try {
    await connection.beginTransaction();
    const [users] = await connection.execute('SELECT id, role FROM users WHERE id = ? LIMIT 1', [userId]);
    if (!users[0]) throw new Error('Account not found.');
    if (!args.includes('--execute')) {
      await connection.rollback();
      console.log(`Dry run: MFA would be reset for account ${userId}. Its sessions and recovery codes would be revoked. No change made.`);
      return;
    }
    await connection.execute('INSERT IGNORE INTO user_mfa (user_id) VALUES (?)', [userId]);
    await connection.execute('SELECT user_id FROM user_mfa WHERE user_id = ? FOR UPDATE', [userId]);
    await connection.execute(
      `UPDATE user_mfa SET secret_encrypted = NULL, pending_secret_encrypted = NULL, pending_expires_at = NULL,
       enabled_at = NULL, recovery_codes = NULL, session_version = session_version + 1,
       last_counter = -1, failed_attempts = 0, locked_until = NULL WHERE user_id = ?`, [userId]
    );
    await connection.execute('DELETE FROM auth_mfa_challenges WHERE user_id = ?', [userId]);
    await connection.commit();
    console.log(`MFA reset for account ${userId}. Existing sessions and recovery codes revoked. Admin/editor accounts must enroll again at their next login.`);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
    await getPool().end();
  }
})().catch(() => {
  console.error('MFA reset did not complete. Check the account ID, database connection and operator permissions.');
  process.exitCode = 1;
});
