const fs = require('node:fs/promises');
const path = require('node:path');
const { loadDotEnv } = require('../server/env.cjs');
const { getPool } = require('../server/db.cjs');

loadDotEnv();

(async () => {
  const sql = await fs.readFile(path.join(__dirname, '..', 'db', 'mfa.sql'), 'utf8');
  const connection = await getPool().getConnection();
  try {
    for (const statement of sql.split(';').map((value) => value.trim()).filter(Boolean)) {
      await connection.query(statement);
    }
    console.log('MFA migration completed: user_mfa and auth_mfa_challenges. Existing accounts and client data preserved.');
  } finally {
    connection.release();
    await getPool().end();
  }
})().catch(() => {
  console.error('MFA migration failed. Check database connectivity and migration permissions.');
  process.exitCode = 1;
});
